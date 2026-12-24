/**
 * Sky Core 代码生成与协议导出模块
 * 负责 Axios 调用代码生成、Postman Collection v2.1 导出与响应 Token 智能提取
 */
import { normalizeMethod, parseDetailedParams, resolveUrl } from './sky-utils.js?v=59';

const TOKEN_KEYS = ['token', 'accesstoken', 'access_token', 'jwt', 'id_token', 'auth_token'];

export function extractTokenFromJson(text) {
    if (!text) return null;
    try {
        const root = JSON.parse(text);
        const queue = [root];
        while (queue.length) {
            const curr = queue.shift();
            if (!curr || typeof curr !== 'object') continue;
            for (const [k, v] of Object.entries(curr)) {
                if (typeof v === 'string' && v.trim() && TOKEN_KEYS.includes(k.toLowerCase())) {
                    return v.trim();
                }
                if (v && typeof v === 'object') queue.push(v);
            }
        }
    } catch { /* 非 JSON 响应忽略 */ }
    return null;
}

export function buildAxiosCode({ method, url, headers, bodyMode, bodyText, kvPairs }) {
    const lower = (method || 'GET').toLowerCase();
    const cleanHeaders = { ...(headers || {}) };
    const lines = [`import axios from 'axios';`, '', `const response = await axios({`, `  method: '${lower}',`, `  url: '${url}',`];

    if (Object.keys(cleanHeaders).length) {
        lines.push(`  headers: ${JSON.stringify(cleanHeaders, null, 2).replace(/\n/g, '\n  ')},`);
    }

    if (lower === 'get' || lower === 'head') {
        const params = Object.fromEntries((kvPairs || []).filter((p) => p.key && !url.includes(`{${p.key}}`)).map((p) => [p.key, p.value]));
        if (Object.keys(params).length) {
            lines.push(`  params: ${JSON.stringify(params, null, 2).replace(/\n/g, '\n  ')},`);
        }
    } else if (bodyMode === 'json' && bodyText && bodyText.trim()) {
        lines.push(`  data: ${bodyText.trim().replace(/\n/g, '\n  ')},`);
    } else if (bodyMode === 'multipart') {
        lines.push(`  data: formData, // 请构造 new FormData() 并 append 文件`);
    } else if (Array.isArray(kvPairs) && kvPairs.length) {
        const data = Object.fromEntries(kvPairs.filter((p) => p.key).map((p) => [p.key, p.value]));
        if (Object.keys(data).length) {
            lines.push(`  data: ${JSON.stringify(data, null, 2).replace(/\n/g, '\n  ')},`);
        }
    }

    lines.push(`});`, `console.log(response.data);`);
    return lines.join('\n');
}

export function buildPostmanCollection({ title, host, controllerGroups }) {
    const base = host || window.location.origin;
    const folders = Object.entries(controllerGroups || {}).map(([groupName, endpoints]) => ({
        name: groupName.split(/\r?\n/)[0].trim() || groupName,
        item: (endpoints || []).map((ep) => {
            const method = normalizeMethod(ep.method);
            const rawUrl = resolveUrl(base, ep.path || ep.url);
            const item = {
                name: (ep.description || ep.function || ep.path).split(/\r?\n/)[0].trim(),
                request: {
                    method,
                    header: [],
                    url: { raw: rawUrl }
                }
            };
            if (ep.paramType === 'JSON' && ep.bodyTemplate) {
                item.request.header.push({ key: 'Content-Type', value: 'application/json' });
                item.request.body = { mode: 'raw', raw: ep.bodyTemplate };
            } else if (ep.paramType === 'MULTIPART') {
                item.request.body = { mode: 'formdata', formdata: [{ key: 'file', type: 'file', src: '' }] };
            }
            return item;
        })
    }));

    return JSON.stringify({
        info: {
            name: title || 'Sky Core API Collection',
            schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
        },
        item: folders
    }, null, 2);
}

export function buildFullMarkdown({ title, host, controllerGroups }) {
    const lines = [`# ${title || 'Sky Core API 接口文档'}`, '', `> 生成时间：${new Date().toLocaleString()} | Base URL：\`${host || window.location.origin}\``, ''];
    Object.entries(controllerGroups || {}).forEach(([groupName, endpoints]) => {
        const modTitle = groupName.split(/\r?\n/)[0].trim() || groupName;
        lines.push(`## ${modTitle}`, '');
        (endpoints || []).forEach((ep) => {
            const method = normalizeMethod(ep.method);
            const epTitle = (ep.description || ep.function || ep.path).split(/\r?\n/)[0].trim();
            lines.push(`### ${epTitle}`, '', `- **方法**：\`${method}\``, `- **路径**：\`${ep.path || ep.url}\``, '');
            const params = parseDetailedParams(ep.requestParamsDetailed);
            if (params.length) {
                lines.push('| 参数名 | 位置 | 类型 | 必填 | 说明 |', '| --- | --- | --- | --- | --- |');
                params.forEach((p) => {
                    const def = p.defaultValue ? `（默认：${p.defaultValue}）` : '';
                    lines.push(`| \`${p.name}\` | ${p.location} | \`${p.type}\` | ${p.required ? '是' : '否'} | ${p.desc}${def} |`);
                });
                lines.push('');
            }
            if (ep.bodyTemplate) {
                lines.push('**请求体示例**', '```json', ep.bodyTemplate, '```', '');
            }
            if (ep.responseBodyTemplate && ep.responseBodyTemplate !== '{}') {
                lines.push('**响应示例**', '```json', ep.responseBodyTemplate, '```', '');
            }
        });
    });
    return lines.join('\n');
}
