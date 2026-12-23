/**
 * Sky Core 前端纯工具函数集合
 * 涵盖 URL 规范化、Headers 解析、JSON 语法高亮、Mock/TS/cURL 生成与 Toast 提示
 */

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function normalizeContextPath() {
    // 优先基于浏览器当前路径推导反代前缀（兼容 Nginx 剥离前缀如 /api/news/swagger-ui.html）
    const pathname = window.location.pathname || '/';
    const stripped = pathname.replace(/\/(swagger-ui\.html|api-dashboard)\/?$/, '');
    if (stripped) {
        return stripped.endsWith('/') ? stripped : `${stripped}/`;
    }
    const raw = typeof window.SKY_CTX === 'string' ? window.SKY_CTX : '/';
    return raw.endsWith('/') ? raw : `${raw}/`;
}

export function resolveUrl(base, path) {
    let b = (base || '').trim();
    const p = (path || '').trim();
    if (!p) return b;
    if (p.startsWith('http://') || p.startsWith('https://')) return p;
    if (b && !b.startsWith('http://') && !b.startsWith('https://') && !b.startsWith('/')) {
        b = `http://${b}`;
    }
    if (b.endsWith('/')) b = b.slice(0, -1);
    const cleanPath = p.startsWith('/') ? p : `/${p}`;
    return b + cleanPath;
}

export function parseHeadersText(raw) {
    const headers = {};
    const text = (raw || '').trim();
    if (!text) return headers;
    if (text.startsWith('{')) {
        try {
            const obj = JSON.parse(text);
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                Object.entries(obj).forEach(([k, v]) => {
                    if (k.trim() && v !== undefined && v !== null) headers[k.trim()] = String(v);
                });
                return headers;
            }
        } catch { /* 非法 JSON 时降级按行解析 */ }
    }
    text.split(/\r?\n/).forEach((line) => {
        const idx = line.indexOf(':');
        if (idx > 0) {
            const key = line.slice(0, idx).trim();
            const val = line.slice(idx + 1).trim();
            if (key) headers[key] = val;
        }
    });
    return headers;
}

export function kvListToJson(kvPairs) {
    const obj = {};
    (kvPairs || []).forEach(({ key, value }) => { if (key) obj[key] = value ?? ''; });
    return Object.keys(obj).length ? JSON.stringify(obj, null, 2) : '{\n  \n}';
}

export function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(2)} KB`;
}
export function extractFirstLine(text, fallback = '') {
    if (!text) return fallback;
    return String(text).split(/\r?\n/).map((s) => s.trim()).find(Boolean) || fallback;
}
export function normalizeMethod(rawMethod) {
    const clean = String(rawMethod || 'GET').replace(/[\[\]\s]/g, '').split(',')[0].toUpperCase();
    return ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(clean) ? clean : 'GET';
}

export function highlightJson(jsonText) {
    // 先在原始 JSON 文本上匹配 Token，再在输出阶段对每个片段 escapeHtml，避免 &quot; 破坏引号正则
    const raw = String(jsonText ?? '');
    const tokenRe = /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = tokenRe.exec(raw)) !== null) {
        if (m.index > last) out += escapeHtml(raw.slice(last, m.index));
        const match = m[0];
        let cls = 'json-number';
        if (match.startsWith('"')) cls = match.endsWith(':') ? 'json-key' : 'json-string';
        else if (match === 'true' || match === 'false') cls = 'json-boolean';
        else if (match === 'null') cls = 'json-null';
        out += `<span class="${cls}">${escapeHtml(match)}</span>`;
        last = tokenRe.lastIndex;
    }
    if (last < raw.length) out += escapeHtml(raw.slice(last));
    return out;
}

export function generateMockFromTemplate(tpl) {
    if (tpl === null || tpl === undefined) return null;
    if (typeof tpl === 'number') return Math.floor(Math.random() * 900) + 10;
    if (typeof tpl === 'boolean') return Math.random() > 0.5;
    if (typeof tpl === 'string') {
        const lower = tpl.toLowerCase();
        if (lower.includes('time') || lower.includes('date')) return new Date().toISOString();
        if (lower.includes('email')) return `dev${Math.floor(Math.random() * 99)}@skycore.dev`;
        if (lower.includes('name')) return `SkyUser_${Math.floor(Math.random() * 100)}`;
        if (lower.includes('id')) return `ID_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        return '示例数据';
    }
    if (Array.isArray(tpl)) {
        return tpl.length ? [generateMockFromTemplate(tpl[0])] : [];
    }
    if (typeof tpl === 'object') {
        const out = {};
        Object.keys(tpl).forEach((k) => {
            out[k] = generateMockFromTemplate(tpl[k]);
        });
        return out;
    }
    return tpl;
}

export function generateTypeScript(jsonStr, rootName = 'ApiModel') {
    const data = JSON.parse(jsonStr);
    const defs = new Map();
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Item');

    const infer = (val, key, parent) => {
        if (val === null || val === undefined) return 'unknown';
        if (Array.isArray(val)) {
            return val.length ? `${infer(val[0], key, parent)}[]` : 'unknown[]';
        }
        if (typeof val === 'object') {
            const name = `${cap(parent)}${cap(key)}`;
            buildInterface(val, name);
            return name;
        }
        return typeof val;
    };

    const buildInterface = (obj, name) => {
        if (defs.has(name)) return;
        const lines = [`export interface ${name} {`];
        Object.keys(obj).forEach((k) => {
            lines.push(`  ${k}: ${infer(obj[k], k, name)};`);
        });
        lines.push('}');
        defs.set(name, lines.join('\n'));
    };

    if (Array.isArray(data)) {
        buildInterface(data[0] || {}, `${rootName}Item`);
        return `${Array.from(defs.values()).join('\n\n')}\n\nexport type ${rootName} = ${rootName}Item[];`;
    }
    buildInterface(data, rootName);
    return Array.from(defs.values()).join('\n\n');
}

export function buildCurlCommand({ method, url, headers, bodyMode, bodyText, kvPairs }) {
    const parts = [`curl -X ${method}`];
    let finalUrl = url;
    const query = new URLSearchParams();

    if (bodyMode === 'form' && Array.isArray(kvPairs)) {
        kvPairs.forEach(({ key, value }) => {
            if (!key) return;
            const holder = `{${key}}`;
            if (finalUrl.includes(holder)) {
                finalUrl = finalUrl.split(holder).join(encodeURIComponent(value));
            } else {
                query.append(key, value);
            }
        });
    }

    if ((method === 'GET' || method === 'HEAD') && query.toString()) {
        finalUrl += (finalUrl.includes('?') ? '&' : '?') + query.toString();
    }
    parts.push(`'${finalUrl}'`);

    Object.entries(headers || {}).forEach(([k, v]) => {
        parts.push(`-H '${k}: ${v}'`);
    });

    if (method !== 'GET' && method !== 'HEAD') {
        if (bodyMode === 'json' && bodyText && bodyText.trim()) {
            if (!Object.keys(headers || {}).some((k) => k.toLowerCase() === 'content-type')) {
                parts.push(`-H 'Content-Type: application/json'`);
            }
            parts.push(`-d '${bodyText.replace(/'/g, "'\\''")}'`);
        } else if (bodyMode === 'form' && query.toString()) {
            parts.push(`-d '${query.toString()}'`);
        }
    }
    return parts.join(' \\\n  ');
}

let toastTimer = null;
export function showToast(message, duration = 2200) {
    const el = document.getElementById('sky-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

export async function copyToClipboard(text, successMsg = '已复制到剪贴板') {
    try {
        await navigator.clipboard.writeText(text);
        showToast(successMsg);
    } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(successMsg);
    }
}

export function parseDetailedParams(raw) {
    if (!raw) return [];
    return raw.split('||').filter(Boolean).map((item) => {
        const [name = '', type = '-', location = 'Query', desc = '-', req = '', defVal = ''] = item.split('|');
        return { name, type, location, desc, required: req === 'true', defaultValue: defVal };
    });
}

export function buildEndpointDocHtml(ep) {
    const reqParams = parseDetailedParams(ep.requestParamsDetailed);
    const respFields = (ep.responseFieldsDetailed || '').split('||').filter(Boolean).map((item) => {
        const [name = '', type = '-', desc = '-'] = item.split('|');
        return { name, type, desc };
    });

    const reqHtml = reqParams.length
        ? `<table class="doc-table doc-table-req"><thead><tr><th>参数名</th><th>位置</th><th>类型</th><th>必填</th><th>说明</th></tr></thead><tbody>${reqParams.map((p) => {
            const reqTag = p.required ? '<span style="color:#dc2626;font-weight:600;">* 必填</span>' : '<span style="color:var(--text-muted);">可选</span>';
            const defNote = p.defaultValue ? ` <span class="type-pill">默认: ${escapeHtml(p.defaultValue)}</span>` : '';
            return `<tr><td class="mono">${escapeHtml(p.name)}</td><td>${escapeHtml(p.location)}</td><td><span class="type-pill" title="${escapeHtml(p.type)}">${escapeHtml(p.type)}</span></td><td>${reqTag}</td><td>${escapeHtml(p.desc)}${defNote}</td></tr>`;
        }).join('')}</tbody></table>`
        : '<p style="color:var(--text-muted); font-size:12.5px;">无显式请求参数</p>';

    const respHtml = respFields.length
        ? `<table class="doc-table doc-table-resp"><thead><tr><th>字段</th><th>类型</th><th>说明</th></tr></thead><tbody>${respFields.map((f) => `<tr><td class="mono">${escapeHtml(f.name)}</td><td><span class="type-pill" title="${escapeHtml(f.type)}">${escapeHtml(f.type)}</span></td><td>${escapeHtml(f.desc)}</td></tr>`).join('')}</tbody></table>`
        : `<p style="color:var(--text-muted); font-size:12.5px;">返回类型：<span class="type-pill">${escapeHtml(ep.returnType || 'void')}</span></p>`;

    return `<div class="section-bar"><span class="section-label">请求参数</span></div>${reqHtml}<div class="section-bar"><span class="section-label">响应结构</span></div>${respHtml}`;
}

export function formatRelativeTime(ts) {
    if (!ts) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return '刚刚';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}时前`;
    return `${Math.floor(diffSec / 86400)}天前`;
}

export function renderHistoryPopover(popoverEl, list, { ttlDays, onPick, onDelete, onClear }) {
    popoverEl.innerHTML = '';
    const header = document.createElement('div');
    header.className = 'history-header';
    const ttlLabel = ttlDays > 0 ? `保留 ${ttlDays} 天` : '永久保留';
    header.innerHTML = `<span>请求历史 · ${ttlLabel}</span>`;
    if (list.length) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn btn-ghost btn-sm btn-danger';
        clearBtn.textContent = '清空';
        clearBtn.onclick = (e) => { e.stopPropagation(); onClear(); };
        header.appendChild(clearBtn);
    }
    popoverEl.appendChild(header);

    if (!list.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:16px; text-align:center; color:var(--text-muted); font-size:12px;';
        empty.textContent = '暂无历史记录';
        popoverEl.appendChild(empty);
        return;
    }
    list.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'history-item';
        row.innerHTML = `<span class="method-badge method-${escapeHtml(item.method)}">${escapeHtml(item.method)}</span><span class="history-url mono">${escapeHtml(item.url)}</span><span class="history-time">${formatRelativeTime(item.timestamp)}</span><button type="button" class="history-del" title="删除此条">×</button>`;
        row.querySelector('.history-del').onclick = (e) => { e.stopPropagation(); onDelete(idx); };
        row.onclick = () => onPick(item);
        popoverEl.appendChild(row);
    });
}
