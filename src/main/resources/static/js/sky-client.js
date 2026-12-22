/**
 * Sky Core 通信客户端
 * 负责拉取接口元数据、构造最终请求 URL、执行 HTTP 调试请求与导出 Markdown
 */
import { normalizeContextPath, parseHeadersText } from './sky-utils.js?v=14';
import { getGlobalHeadersRaw } from './sky-storage.js?v=14';

export const responseStore = new Map();

export function buildFinalRequestUrl({ method, url, kvPairs }) {
    let targetUrl = (url || '').trim();
    const usedPathKeys = new Set();

    (kvPairs || []).forEach(({ key, value }) => {
        if (!key) return;
        const holder = `{${key}}`;
        if (targetUrl.includes(holder)) {
            targetUrl = targetUrl.split(holder).join(encodeURIComponent(value || ''));
            usedPathKeys.add(key);
        }
    });

    if (method === 'GET' || method === 'HEAD') {
        const params = new URLSearchParams();
        (kvPairs || []).forEach(({ key, value }) => {
            if (key && !usedPathKeys.has(key) && value !== '') {
                params.append(key, value);
            }
        });
        const qs = params.toString();
        if (qs) targetUrl += (targetUrl.includes('?') ? '&' : '?') + qs;
    }

    return { targetUrl, usedPathKeys };
}

export async function fetchApiMetadata() {
    const res = await fetch(`${normalizeContextPath()}swagger-resources/sky-meta`);
    if (!res.ok) throw new Error(`元数据请求失败 (${res.status})`);
    return res.json();
}

export async function refreshServerCache() {
    const res = await fetch(`${normalizeContextPath()}swagger-resources/sky-refresh`);
    if (!res.ok) throw new Error(`缓存刷新失败 (${res.status})`);
    return res.json();
}

export function exportEndpointMarkdown(ep) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `${normalizeContextPath()}swagger-resources/sky-export-md`;
    form.style.display = 'none';

    const urlInput = document.createElement('input');
    urlInput.name = 'url';
    urlInput.value = ep.url || ep.path || '';
    form.appendChild(urlInput);

    const cachedResp = responseStore.get(ep.path || '');
    if (cachedResp) {
        const respInput = document.createElement('input');
        respInput.name = 'responseBody';
        respInput.value = cachedResp;
        form.appendChild(respInput);
    }

    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
}

export async function sendApiRequest({ method, url, customHeaders, bodyMode, jsonBody, kvPairs, filePairs }) {
    const globalHeaders = parseHeadersText(getGlobalHeadersRaw());
    const mergedHeaders = { ...globalHeaders, ...(customHeaders || {}) };
    const { targetUrl, usedPathKeys } = buildFinalRequestUrl({ method, url, kvPairs });

    const opts = { method, headers: mergedHeaders };
    const hasContentType = Object.keys(mergedHeaders).some((k) => k.toLowerCase() === 'content-type');

    if (method !== 'GET' && method !== 'HEAD') {
        if (bodyMode === 'multipart') {
            // FormData 由浏览器自动生成 multipart boundary，移除手动 Content-Type
            Object.keys(opts.headers).forEach((k) => { if (k.toLowerCase() === 'content-type') delete opts.headers[k]; });
            const fd = new FormData();
            (kvPairs || []).forEach(({ key, value }) => { if (key && !usedPathKeys.has(key)) fd.append(key, value); });
            (filePairs || []).forEach(({ key, files }) => {
                if (key && files) Array.from(files).forEach((f) => fd.append(key, f));
            });
            opts.body = fd;
        } else if (bodyMode === 'json') {
            if (!hasContentType) opts.headers['Content-Type'] = 'application/json';
            opts.body = jsonBody || '';
        } else {
            if (!hasContentType) opts.headers['Content-Type'] = 'application/x-www-form-urlencoded';
            const params = new URLSearchParams();
            (kvPairs || []).forEach(({ key, value }) => {
                if (key && !usedPathKeys.has(key)) params.append(key, value);
            });
            opts.body = params;
        }
    }

    const start = performance.now();
    try {
        const res = await fetch(targetUrl, opts);
        const duration = Math.round(performance.now() - start);
        const ct = res.headers.get('content-type') || '';
        const resHeaders = {};
        res.headers.forEach((v, k) => { resHeaders[k] = v; });
        let text = await res.text();
        let isJson = false;

        const trimmed = text.trim();
        if (ct.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
                text = JSON.stringify(JSON.parse(text), null, 2);
                isJson = true;
            } catch { /* 保持原始文本 */ }
        }

        return {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            duration,
            size: new Blob([text]).size,
            text,
            headers: resHeaders,
            isJson,
            finalUrl: targetUrl
        };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            statusText: 'Network Error',
            duration: Math.round(performance.now() - start),
            size: 0,
            text: `请求失败: ${err.message}`,
            isJson: false,
            finalUrl: targetUrl
        };
    }
}
