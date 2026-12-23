/**
 * Sky Core 本地持久化与配置中心存储模块
 * 统一管理目标 Host、环境预设、全局 Headers、单接口调试草稿/响应、历史记录及导入导出
 */
const KEYS = {
    HOST: 'sky_target_host',
    PRESETS: 'sky_host_presets',
    HEADERS: 'sky_global_headers',
    DRAFTS: 'sky_endpoint_drafts',
    HISTORY: 'sky_request_history',
    HISTORY_TTL: 'sky_history_ttl_days',
    FAVORITES: 'sky_favorite_endpoints',
    LAST_ACTIVE: 'sky_last_active_endpoint'
};

const MAX_HISTORY = 15;
const DEFAULT_HISTORY_TTL_DAYS = 7;

function readJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

export function getLastActiveKey() {
    return localStorage.getItem(KEYS.LAST_ACTIVE) || '';
}

export function saveLastActiveKey(epKey) {
    if (epKey) localStorage.setItem(KEYS.LAST_ACTIVE, epKey);
}

export function getEndpointKey(ep) {
    return ep ? `${ep.method || 'GET'}::${ep.path || ep.url || ''}` : '';
}

export function getSavedHost() {
    return localStorage.getItem(KEYS.HOST) || '';
}

export function saveHost(host) {
    localStorage.setItem(KEYS.HOST, (host || '').trim());
}

export function getHostPresets() {
    const list = readJson(KEYS.PRESETS, []);
    if (!Array.isArray(list)) return [];
    // 兼容旧版纯字符串预设与新版 { url, headers } 对象预设
    return list.map((item) => (typeof item === 'string' ? { url: item, headers: '' } : item)).filter((x) => x && x.url);
}

export function addHostPreset(url, headers = '') {
    const clean = (url || '').trim();
    if (!clean) return getHostPresets();
    const list = getHostPresets().filter((item) => item.url !== clean);
    list.unshift({ url: clean, headers: headers || '' });
    localStorage.setItem(KEYS.PRESETS, JSON.stringify(list.slice(0, 8)));
    return list;
}

export function removeHostPreset(url) {
    const list = getHostPresets().filter((item) => item.url !== url);
    localStorage.setItem(KEYS.PRESETS, JSON.stringify(list));
    return list;
}

export function getGlobalHeadersRaw() {
    return localStorage.getItem(KEYS.HEADERS) || '';
}

export function saveGlobalHeadersRaw(raw) {
    localStorage.setItem(KEYS.HEADERS, raw || '');
}

export function getAllDrafts() {
    const map = readJson(KEYS.DRAFTS, {});
    return map && typeof map === 'object' ? map : {};
}

export function getEndpointDraft(epKey) {
    return epKey ? getAllDrafts()[epKey] || null : null;
}

export function saveEndpointDraft(epKey, draft) {
    if (!epKey) return;
    const all = getAllDrafts();
    all[epKey] = { ...draft, savedAt: Date.now() };
    localStorage.setItem(KEYS.DRAFTS, JSON.stringify(all));
}

export function deleteEndpointDraft(epKey) {
    if (!epKey) return;
    const all = getAllDrafts();
    delete all[epKey];
    localStorage.setItem(KEYS.DRAFTS, JSON.stringify(all));
}

export function getHistoryTtlDays() {
    const val = Number(localStorage.getItem(KEYS.HISTORY_TTL));
    return Number.isFinite(val) && val >= 0 ? val : DEFAULT_HISTORY_TTL_DAYS;
}

export function saveHistoryTtlDays(days) {
    const num = Number(days);
    localStorage.setItem(KEYS.HISTORY_TTL, String(Number.isFinite(num) && num >= 0 ? num : DEFAULT_HISTORY_TTL_DAYS));
}

export function getHistoryList() {
    const list = readJson(KEYS.HISTORY, []);
    if (!Array.isArray(list)) return [];
    const ttlDays = getHistoryTtlDays();
    if (ttlDays <= 0) return list;
    const cutoff = Date.now() - ttlDays * 24 * 60 * 60 * 1000;
    const valid = list.filter((item) => !item.timestamp || item.timestamp >= cutoff);
    if (valid.length !== list.length) {
        localStorage.setItem(KEYS.HISTORY, JSON.stringify(valid));
    }
    return valid;
}

export function pushHistory(entry) {
    const list = getHistoryList().filter((item) => !(item.method === entry.method && item.url === entry.url));
    list.unshift({ ...entry, timestamp: Date.now() });
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(list.slice(0, MAX_HISTORY)));
}

export function deleteHistoryItem(index) {
    const list = getHistoryList();
    if (index >= 0 && index < list.length) {
        list.splice(index, 1);
        localStorage.setItem(KEYS.HISTORY, JSON.stringify(list));
    }
    return list;
}

export function clearHistoryList() {
    localStorage.removeItem(KEYS.HISTORY);
}

export function getFavorites() {
    const list = readJson(KEYS.FAVORITES, []);
    return Array.isArray(list) ? list : [];
}

export function isFavorite(epKey) {
    return epKey ? getFavorites().includes(epKey) : false;
}

export function toggleFavorite(epKey) {
    if (!epKey) return false;
    const list = getFavorites();
    const exists = list.includes(epKey);
    const next = exists ? list.filter((k) => k !== epKey) : [epKey, ...list];
    localStorage.setItem(KEYS.FAVORITES, JSON.stringify(next));
    return !exists;
}

export function getStorageStats() {
    return {
        draftCount: Object.keys(getAllDrafts()).length,
        historyCount: getHistoryList().length
    };
}

export function exportAllConfig() {
    return JSON.stringify({
        version: '1.1',
        exportedAt: new Date().toISOString(),
        host: getSavedHost(),
        hostPresets: getHostPresets(),
        globalHeaders: getGlobalHeadersRaw(),
        favorites: getFavorites(),
        drafts: getAllDrafts(),
        history: getHistoryList()
    }, null, 2);
}

export function importAllConfig(jsonText) {
    const data = JSON.parse(jsonText);
    if (!data || typeof data !== 'object') throw new Error('配置文件格式无效');
    if (typeof data.host === 'string') saveHost(data.host);
    if (Array.isArray(data.hostPresets)) localStorage.setItem(KEYS.PRESETS, JSON.stringify(data.hostPresets));
    if (typeof data.globalHeaders === 'string') saveGlobalHeadersRaw(data.globalHeaders);
    if (Array.isArray(data.favorites)) localStorage.setItem(KEYS.FAVORITES, JSON.stringify(data.favorites));
    if (data.drafts && typeof data.drafts === 'object') localStorage.setItem(KEYS.DRAFTS, JSON.stringify(data.drafts));
    if (Array.isArray(data.history)) localStorage.setItem(KEYS.HISTORY, JSON.stringify(data.history));
}

export function clearStoredData() {
    localStorage.removeItem(KEYS.DRAFTS);
    localStorage.removeItem(KEYS.HISTORY);
}
