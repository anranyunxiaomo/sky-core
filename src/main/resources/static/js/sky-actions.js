/**
 * Sky Core 调试台扩展动作模块
 * 负责 Mock 数据填充、模拟响应生成、TypeScript 类型生成与 cURL 导出
 */
import {
    buildCurlCommand, copyToClipboard, generateMockFromTemplate,
    generateTypeScript, kvListToJson, parseHeadersText, renderHistoryPopover, showToast
} from './sky-utils.js?v=14';
import {
    clearHistoryList, deleteHistoryItem, getGlobalHeadersRaw,
    getHistoryList, getHistoryTtlDays, saveGlobalHeadersRaw
} from './sky-storage.js?v=14';
import { buildAxiosCode, buildPostmanCollection, extractTokenFromJson } from './sky-codegen.js?v=12';

export function runFillRequestMock(ws) {
    if (!ws.currentEp?.bodyTemplate) return showToast('当前接口无 JSON 请求体模板');
    try {
        ws.setBodyMode('json');
        ws.reqJson.value = JSON.stringify(generateMockFromTemplate(JSON.parse(ws.currentEp.bodyTemplate)), null, 2);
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
    ws.updateGlobalHeaderHint();
    if (onHeadersUpdated) onHeadersUpdated();
    showToast('已提取 Token 并写入全局 Authorization');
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

export function runFormatJson(textarea, onSaved) {
    try {
        textarea.value = JSON.stringify(JSON.parse(textarea.value), null, 2);
        if (onSaved) onSaved();
        showToast('JSON 格式化完成');
    } catch (e) { showToast(`JSON 格式错误: ${e.message}`); }
}

export function runToggleHeaderMode(ws, mode, silent = false) {
    const next = mode === 'json' ? 'json' : 'kv';
    if (!silent && next === ws.headerMode) return;
    if (!silent && next === 'json') {
        ws.headerJson.value = kvListToJson(ws.collectKv(ws.headerList));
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
