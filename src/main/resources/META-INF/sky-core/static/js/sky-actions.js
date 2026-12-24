/**
 * Sky Core 调试台扩展动作模块
 * 负责 Mock 数据填充、模拟响应生成、TypeScript 类型生成与 cURL 导出
 */
import {
    buildCurlCommand, copyToClipboard, escapeHtml, generateMockFromTemplate,
    generateTypeScript, highlightJson, kvListToJson, parseHeadersText, renderHistoryPopover, showToast
} from './sky-utils.js?v=59';
import {
    clearHistoryList, deleteHistoryItem, getActiveEnvId, getGlobalHeadersRaw,
    getHistoryList, getHistoryTtlDays, getHostPresets, saveEnvPreset, saveGlobalHeadersRaw
} from './sky-storage.js?v=59';
import { buildAxiosCode, buildFullMarkdown, buildPostmanCollection, extractTokenFromJson } from './sky-codegen.js?v=59';

export function runFillRequestMock(ws) {
    if (!ws.currentEp?.bodyTemplate) return showToast('当前接口无 JSON 请求体模板');
    try {
        ws.setBodyMode('json');
        ws.reqJson.value = JSON.stringify(generateMockFromTemplate(JSON.parse(ws.currentEp.bodyTemplate)), null, 2);
        ws.reqJson.dispatchEvent(new Event('sky-sync'));
        ws.scheduleSave();
        showToast('已填充 Mock 请求数据');
    } catch { showToast('请求模板解析失败'); }
}

export function runFillResponseMock(ws) {
    const raw = ws.currentEp?.responseBodyTemplate || '{"code": 200, "message": "success"}';
    try {
        const text = JSON.stringify(generateMockFromTemplate(JSON.parse(raw)), null, 2);
        ws.renderResponse({ ok: true, status: 200, statusText: 'MOCK', duration: 0, size: text.length, text, isJson: true });
        ws.persistDraft();
        showToast('已生成并保存模拟响应');
    } catch { showToast('响应模板解析失败'); }
}

export function runOpenGeneratedTs(ws) {
    const source = ws.lastResponse?.text || ws.currentEp?.responseBodyTemplate || ws.currentEp?.bodyTemplate;
    if (!source) return showToast('暂无可用于生成 TypeScript 的 JSON 数据');
    try {
        const fn = ws.currentEp?.function;
        const rootName = fn ? `${fn.replace(/^\w/, (c) => c.toUpperCase())}Resp` : 'ApiResponse';
        ws.onOpenTsModal(generateTypeScript(source, rootName));
    } catch (e) { showToast(`TS 生成失败: ${e.message}`); }
}

export function runCopyCurl(ws) {
    const headers = {
        ...parseHeadersText(getGlobalHeadersRaw()),
        ...Object.fromEntries(ws.collectHeaderPairs().map((h) => [h.key, h.value]))
    };
    const cmd = buildCurlCommand({
        method: ws.reqMethod.value,
        url: ws.getFullPreviewUrl(),
        headers,
        bodyMode: ws.bodyMode,
        bodyText: ws.reqJson.value,
        kvPairs: ws.collectKv(ws.kvList)
    });
    copyToClipboard(cmd, 'cURL 已复制');
}

export function runCopyAxios(ws) {
    const headers = {
        ...parseHeadersText(getGlobalHeadersRaw()),
        ...Object.fromEntries(ws.collectHeaderPairs().map((h) => [h.key, h.value]))
    };
    const code = buildAxiosCode({
        method: ws.reqMethod.value,
        url: ws.getFullPreviewUrl(),
        headers,
        bodyMode: ws.bodyMode,
        bodyText: ws.reqJson.value,
        kvPairs: ws.collectKv(ws.kvList)
    });
    copyToClipboard(code, 'Axios 请求代码已复制');
}

export function runExtractToken(ws, onHeadersUpdated) {
    const token = extractTokenFromJson(ws.lastResponse?.text);
    if (!token) return showToast('响应 JSON 中未检测到 token / accessToken 字段');
    const current = parseHeadersText(getGlobalHeadersRaw());
    current.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    const serialized = Object.entries(current).map(([k, v]) => `${k}: ${v}`).join('\n');
    saveGlobalHeadersRaw(serialized);
    // 若当前激活了命名环境组，同步回写其绑定的 Headers，避免切换环境后丢失 Token
    const activeId = getActiveEnvId();
    if (activeId) {
        const preset = getHostPresets().find((p) => p.id === activeId);
        if (preset) saveEnvPreset({ ...preset, headers: serialized });
    }
    ws.updateGlobalHeaderHint();
    if (onHeadersUpdated) onHeadersUpdated();
    showToast('已提取 Token 并同步写入当前环境 Authorization');
}

export function runExportPostman(title, host, controllerGroups) {
    const json = buildPostmanCollection({ title, host, controllerGroups });
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sky-core-postman-v2.1.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已导出 Postman Collection v2.1');
}

export function runExportFullMarkdown(title, host, controllerGroups) {
    const md = buildFullMarkdown({ title, host, controllerGroups });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sky-core-api-docs.md';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('已导出全量 Markdown 文档');
}

export function appendFileInputRow(fileListEl, fieldName = 'file') {
    const row = document.createElement('div');
    row.className = 'kv-row';
    row.innerHTML = `<input class="kv-input mono" data-role="fkey" placeholder="字段名" value="${String(fieldName).replace(/"/g, '&quot;')}"><input class="kv-input" data-role="fval" type="file" multiple><button class="btn btn-ghost btn-icon btn-sm" type="button">×</button>`;
    row.querySelector('button').onclick = () => row.remove();
    fileListEl.appendChild(row);
}

export function collectFileInputRows(fileListEl) {
    return Array.from(fileListEl.querySelectorAll('.kv-row')).map((row) => ({
        key: row.querySelector('[data-role="fkey"]').value.trim(),
        files: row.querySelector('[data-role="fval"]').files
    })).filter((p) => p.key && p.files && p.files.length);
}

export function runSyncBodyMode(ws, nextMode) {
    const isGet = ws.reqMethod.value === 'GET';
    const targetMode = isGet ? 'form' : nextMode;
    const prevMode = ws.bodyMode;
    if (targetMode === 'form' && prevMode === 'json') {
        const existing = ws.collectKv(ws.kvList);
        const rawJson = ws.reqJson.value.trim();
        if (!existing.length && rawJson) {
            try {
                const obj = JSON.parse(rawJson);
                if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                    ws.kvList.innerHTML = '<div class="kv-table-head"><span></span><span>参数名</span><span>参数值</span><span></span></div>';
                    Object.entries(obj).forEach(([k, v]) => {
                        const isEmptyObj = v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0;
                        const strVal = isEmptyObj ? '' : ((v !== null && typeof v === 'object') ? JSON.stringify(v) : String(v ?? ''));
                        ws.appendKvRow(ws.kvList, k, strVal);
                    });
                }
            } catch { /* 非法 JSON 不强行转换 */ }
        }
    } else if (targetMode === 'json' && prevMode === 'form') {
        const existingKv = ws.collectKv(ws.kvList);
        if (!ws.reqJson.value.trim() && existingKv.length) {
            ws.reqJson.value = kvListToJson(existingKv);
            ws.reqJson.dispatchEvent(new Event('sky-sync'));
        }
    }
    ws.setBodyMode(targetMode);
    ws.updateUrlPreview();
    ws.scheduleSave();
}

export function runSyncMethodProtocol(ws) {
    const isGet = ws.reqMethod.value === 'GET';
    document.querySelectorAll('[data-body-mode="json"], [data-body-mode="multipart"]').forEach((b) => b.classList.toggle('hidden', isGet));
    if (isGet && ws.bodyMode !== 'form') runSyncBodyMode(ws, 'form');
}

export function runSearchResponse(ws, keyword) {
    const res = ws.lastResponse;
    ws.resSearchIdx = -1;
    if (!res || !res.text) {
        if (ws.resSearchCount) ws.resSearchCount.textContent = '';
        return;
    }
    const kw = (keyword || '').trim();
    if (!kw) {
        ws.resBody.innerHTML = res.isJson ? highlightJson(res.text) : escapeHtml(res.text);
        if (ws.resSearchCount) ws.resSearchCount.textContent = '';
        return;
    }
    const escapedText = escapeHtml(res.text);
    const escapedKw = escapeHtml(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escapedKw, 'gi');
    let total = 0;
    ws.resBody.innerHTML = escapedText.replace(regex, (m) => { total += 1; return `<mark class="res-mark">${m}</mark>`; });
    if (ws.resSearchCount) ws.resSearchCount.textContent = total > 0 ? `0/${total}` : '0';
    if (total > 0) jumpToNextSearchMark(ws);
}

export function jumpToNextSearchMark(ws) {
    const marks = ws.resBody?.querySelectorAll('mark.res-mark');
    if (!marks || !marks.length) return;
    marks.forEach((m) => m.classList.remove('active'));
    ws.resSearchIdx = ((ws.resSearchIdx ?? -1) + 1) % marks.length;
    const target = marks[ws.resSearchIdx];
    target.classList.add('active');
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (ws.resSearchCount) ws.resSearchCount.textContent = `${ws.resSearchIdx + 1}/${marks.length}`;
}

export function bindTabIndent(textarea) {
    if (!textarea) return;
    textarea.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab') return;
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = `${textarea.value.slice(0, start)}  ${textarea.value.slice(end)}`;
        textarea.dispatchEvent(new Event('sky-sync'));
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        textarea.dispatchEvent(new Event('input'));
    });
}

export function bindClickCopyJsonValue(resBodyEl) {
    if (!resBodyEl) return;
    resBodyEl.addEventListener('click', (e) => {
        if (window.getSelection && window.getSelection().toString()) return;
        const target = e.target;
        if (!target || (!target.classList.contains('json-string') && !target.classList.contains('json-number'))) return;
        let val = target.textContent || '';
        if (target.classList.contains('json-string') && val.startsWith('"') && val.endsWith('"')) {
            try { val = JSON.parse(val); } catch { val = val.slice(1, -1); }
        }
        const preview = String(val).length > 24 ? `${String(val).slice(0, 24)}...` : String(val);
        copyToClipboard(String(val), `已复制值: ${preview}`);
    });
}

export function runFormatJson(textarea, onSaved) {
    try {
        textarea.value = JSON.stringify(JSON.parse(textarea.value), null, 2);
        textarea.dispatchEvent(new Event('sky-sync'));
        if (onSaved) onSaved();
        showToast('JSON 格式化完成');
    } catch (e) { showToast(`JSON 格式错误: ${e.message}`); }
}

export function runToggleHeaderMode(ws, mode, silent = false) {
    const next = mode === 'json' ? 'json' : 'kv';
    if (!silent && next === ws.headerMode) return;
    if (!silent && next === 'json') {
        ws.headerJson.value = kvListToJson(ws.collectKv(ws.headerList));
        ws.headerJson.dispatchEvent(new Event('sky-sync'));
    } else if (!silent && next === 'kv') {
        const raw = ws.headerJson.value.trim();
        if (raw) {
            try {
                const obj = JSON.parse(raw);
                if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('需为 JSON 对象');
                ws.headerList.innerHTML = '';
                Object.entries(obj).forEach(([k, v]) => ws.appendKvRow(ws.headerList, k, String(v ?? ''), 'Header 值'));
            } catch (e) { return showToast(`Header JSON 无效: ${e.message}`); }
        }
    }
    ws.headerMode = next;
    ws.headerList.classList.toggle('hidden', next === 'json');
    ws.headerJson.classList.toggle('hidden', next !== 'json');
    ws.btnAddHeader.classList.toggle('hidden', next === 'json');
    ws.btnFmtHeaderJson.classList.toggle('hidden', next !== 'json');
    document.querySelectorAll('[data-header-mode]').forEach((b) => b.classList.toggle('active', b.dataset.headerMode === next));
}

export function runToggleHistory(ws) {
    if (ws.historyPopover.classList.toggle('hidden')) return;
    const render = () => renderHistoryPopover(ws.historyPopover, getHistoryList(), {
        ttlDays: getHistoryTtlDays(),
        onPick: (item) => {
            if (ws.onMatchHistoryEndpoint) ws.onMatchHistoryEndpoint(item.url);
            ws.reqMethod.value = item.method;
            ws.syncMethodColor();
            ws.reqUrl.value = item.url;
            ws.setBodyMode(item.bodyMode || 'form');
            ws.reqJson.value = item.jsonBody || '';
            ws.reqJson.dispatchEvent(new Event('sky-sync'));
            if (Array.isArray(item.kvPairs)) {
                ws.kvList.innerHTML = '';
                item.kvPairs.forEach((p) => ws.appendKvRow(ws.kvList, p.key, p.value));
            }
            ws.updateUrlPreview();
            ws.historyPopover.classList.add('hidden');
            showToast('已切换到对应接口并恢复历史');
        },
        onDelete: (idx) => { deleteHistoryItem(idx); render(); },
        onClear: () => { clearHistoryList(); render(); showToast('历史记录已清空'); }
    });
    render();
}
