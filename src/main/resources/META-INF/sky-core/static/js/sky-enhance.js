/**
 * Sky Core 高级体验增强模块
 * 涵盖 cURL 粘贴自动反向解析、左右分屏拖拽调节与二进制响应渲染
 */
import { escapeHtml, formatBytes, kvListToJson, showToast } from './sky-utils.js?v=32';
import { runSyncMethodProtocol } from './sky-actions.js?v=32';

const SPLIT_STORAGE_KEY = 'sky_split_left_pct';

export function parseCurlCommand(raw) {
    const cleaned = String(raw || '').replace(/\\\r?\n/g, ' ').trim();
    if (!/^curl\s+/i.test(cleaned)) return null;

    let method = '';
    const headers = [];
    let body = '';
    let url = '';

    // 匹配带引号或不带引号的 Token
    const tokens = [];
    const tokenRe = /'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+)/g;
    let m;
    while ((m = tokenRe.exec(cleaned)) !== null) {
        if (m[1] !== undefined) tokens.push(m[1]);
        else if (m[2] !== undefined) tokens.push(m[2].replace(/\\"/g, '"'));
        else tokens.push(m[3]);
    }

    for (let i = 1; i < tokens.length; i++) {
        const t = tokens[i];
        if ((t === '-X' || t === '--request') && tokens[i + 1]) {
            method = tokens[++i].toUpperCase();
        } else if ((t === '-H' || t === '--header') && tokens[i + 1]) {
            const hStr = tokens[++i];
            const idx = hStr.indexOf(':');
            if (idx > 0) headers.push({ key: hStr.slice(0, idx).trim(), value: hStr.slice(idx + 1).trim() });
        } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-urlencode'].includes(t) && tokens[i + 1]) {
            body = tokens[++i];
            if (!method) method = 'POST';
        } else if (!t.startsWith('-') && !url && /^https?:\/\//i.test(t)) {
            url = t;
        }
    }

    if (!url) return null;
    if (!method) method = body ? 'POST' : 'GET';
    return { method, url, headers, body };
}

export function bindCurlPaste(ws) {
    if (!ws.reqUrl) return;
    ws.reqUrl.addEventListener('paste', (e) => {
        const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        if (!/^curl\s+/i.test(text.trim())) return;
        const parsed = parseCurlCommand(text);
        if (!parsed) return;
        e.preventDefault();

        const validMethod = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(parsed.method) ? parsed.method : 'POST';
        ws.reqMethod.value = validMethod;
        ws.syncMethodColor();
        ws.reqUrl.value = parsed.url;

        if (parsed.headers.length) {
            ws.headerList.innerHTML = '';
            parsed.headers.forEach((h) => ws.appendKvRow(ws.headerList, h.key, h.value, 'Header 值'));
            if (ws.headerJson) { ws.headerJson.value = kvListToJson(parsed.headers); ws.headerJson.dispatchEvent(new Event('sky-sync')); }
        }
        if (parsed.body) {
            try {
                ws.reqJson.value = JSON.stringify(JSON.parse(parsed.body), null, 2);
                ws.setBodyMode('json');
            } catch {
                ws.reqJson.value = parsed.body;
                ws.setBodyMode(validMethod === 'GET' ? 'form' : 'json');
            }
            ws.reqJson.dispatchEvent(new Event('sky-sync'));
        }
        runSyncMethodProtocol(ws);
        ws.updateUrlPreview();
        ws.scheduleSave();
        showToast('已自动解析 cURL 并回填请求');
    });
}

export function bindSplitResizer(splitEl, resizerEl) {
    if (!splitEl || !resizerEl) return;
    const saved = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
    if (saved >= 28 && saved <= 72) splitEl.style.setProperty('--split-left', `${saved}%`);

    let dragging = false;
    resizerEl.addEventListener('mousedown', (e) => {
        dragging = true;
        resizerEl.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const rect = splitEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = Math.min(72, Math.max(28, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
        splitEl.style.setProperty('--split-left', `${pct}%`);
        localStorage.setItem(SPLIT_STORAGE_KEY, String(pct));
    });
    window.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        resizerEl.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    });
    resizerEl.addEventListener('dblclick', () => {
        splitEl.style.setProperty('--split-left', '52%');
        localStorage.removeItem(SPLIT_STORAGE_KEY);
    });
}

export function renderBinaryResponse(resBodyEl, res) {
    const safeName = escapeHtml(res.filename || 'download.bin');
    const previewImg = res.isImage && res.blobUrl
        ? `<img src="${res.blobUrl}" alt="${safeName}" style="max-width:100%; max-height:280px; border-radius:10px; border:1px solid var(--border-hairline); margin-bottom:12px;">`
        : '';
    const actionEl = res.blobUrl
        ? `<a class="btn btn-primary" style="height:34px; margin-top:6px;" href="${res.blobUrl}" download="${safeName}">下载文件</a>`
        : `<span style="font-size:12px; color:var(--text-muted); margin-top:4px;">历史缓存记录，重新发送即可重新下载</span>`;
    resBodyEl.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding:28px 16px; text-align:center; gap:8px;">
        ${previewImg}
        <strong style="font-size:13.5px; color:var(--text-primary);">${safeName}</strong>
        <span style="font-size:12px; color:var(--text-muted);">${escapeHtml(res.contentType || 'application/octet-stream')} · ${formatBytes(res.size)}</span>
        ${actionEl}
    </div>`;
}
