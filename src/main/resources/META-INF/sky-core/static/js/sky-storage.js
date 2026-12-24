/**
 * Sky Core 本地持久化与配置中心存储模块
 * 统一管理目标 Host、环境预设、全局 Headers、单接口调试草稿/响应、历史记录及导入导出
 */
const KEYS = {
    HOST: 'sky_target_host',
    PRESETS: 'sky_host_presets',
    ACTIVE_ENV: 'sky_active_env_id',
    SERVICES: 'sky_remote_services',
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
    if (!ep) return '';
    const base = `${ep.method || 'GET'}::${ep.path || ep.url || ''}`;
    return ep._serviceId && ep._serviceId !== '__local__' ? `${ep._serviceId}::${base}` : base;
}

export function getSavedHost() {
    return localStorage.getItem(KEYS.HOST) || '';
}

export function saveHost(host) {
    localStorage.setItem(KEYS.HOST, (host || '').trim());
}

function normalizePreset(item, idx) {
    if (typeof item === 'string') {
        return { id: `env_legacy_${idx}_${item}`, name: item, url: item, headers: '' };
    }
    if (!item || typeof item !== 'object') return null;
    const url = String(item.url || '').trim();
    const name = String(item.name || '').trim() || url || `环境 ${idx + 1}`;
    const id = String(item.id || `env_${idx}_${name}_${url}`);
    return { id, name, url, headers: String(item.headers || '') };
}

export function getActiveEnvId() {
    return localStorage.getItem(KEYS.ACTIVE_ENV) || '';
}

let syncTimer = null;

function getApiBase() {
    const p = window.location.pathname || '/';
    const idx = p.lastIndexOf('/');
    return idx >= 0 ? p.slice(0, idx + 1) : '/';
}

/** 防抖静默将环境配置组与远程服务列表同步至服务端本地文件 */
export function syncConfigToServer() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
        const payload = {
            hostPresets: getHostPresets(),
            activeEnvId: getActiveEnvId(),
            remoteServices: getRemoteServices()
        };
        fetch(`${getApiBase()}swagger-resources/sky-config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(() => { /* 服务端未开启持久化时静默降级为纯本地存储 */ });
    }, 300);
}

/** 启动时与服务端配置双向校准：服务端有数据则恢复，服务端为空且本地有数据则自动回写上云 */
export function hydrateFromServerConfig(serverConfig) {
    if (!serverConfig || typeof serverConfig !== 'object') return false;
    const srvPresets = Array.isArray(serverConfig.hostPresets) ? serverConfig.hostPresets : [];
    const srvServices = Array.isArray(serverConfig.remoteServices) ? serverConfig.remoteServices : [];
    const localPresets = getHostPresets();
    const localServices = getRemoteServices();

    if (srvPresets.length === 0 && srvServices.length === 0) {
        if (localPresets.length > 0 || localServices.length > 0) syncConfigToServer();
        return false;
    }
    let changed = false;
    if (srvPresets.length > 0) {
        const map = new Map(localPresets.map((p) => [p.id, p]));
        srvPresets.forEach((p, i) => { const n = normalizePreset(p, i); if (n) map.set(n.id, n); });
        localStorage.setItem(KEYS.PRESETS, JSON.stringify(Array.from(map.values()).slice(0, 12)));
        if (!getActiveEnvId() && typeof serverConfig.activeEnvId === 'string' && serverConfig.activeEnvId) {
            localStorage.setItem(KEYS.ACTIVE_ENV, serverConfig.activeEnvId);
        }
        changed = true;
    }
    if (srvServices.length > 0) {
        const sMap = new Map(localServices.map((s) => [s.id, s]));
        srvServices.forEach((s) => { if (s && s.url) sMap.set(String(s.id || s.url), s); });
        localStorage.setItem(KEYS.SERVICES, JSON.stringify(Array.from(sMap.values())));
        changed = true;
    }
    return changed;
}

export function saveActiveEnvId(id) {
    if (id) localStorage.setItem(KEYS.ACTIVE_ENV, String(id));
    else localStorage.removeItem(KEYS.ACTIVE_ENV);
    syncConfigToServer();
}

export function getHostPresets() {
    const list = readJson(KEYS.PRESETS, []);
    if (!Array.isArray(list)) return [];
    // 兼容旧版纯字符串与 { url, headers }，统一升级为 { id, name, url, headers }
    return list.map((item, idx) => normalizePreset(item, idx)).filter((x) => x && (x.url || x.name));
}

export function saveEnvPreset({ id, name, url, headers = '' }) {
    const cleanUrl = (url || '').trim();
    const cleanName = (name || '').trim() || cleanUrl;
    if (!cleanName && !cleanUrl) return null;
    const list = getHostPresets();
    const existingIdx = id ? list.findIndex((item) => item.id === id) : -1;
    const preset = {
        id: existingIdx >= 0 ? list[existingIdx].id : `env_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        url: cleanUrl,
        headers: headers || ''
    };
    if (existingIdx >= 0) list[existingIdx] = preset;
    else list.unshift(preset);
    localStorage.setItem(KEYS.PRESETS, JSON.stringify(list.slice(0, 12)));
    syncConfigToServer();
    return preset;
}

export function removeHostPreset(idOrUrl) {
    const list = getHostPresets().filter((item) => item.id !== idOrUrl && item.url !== idOrUrl);
    localStorage.setItem(KEYS.PRESETS, JSON.stringify(list));
    if (getActiveEnvId() === idOrUrl) saveActiveEnvId('');
    else syncConfigToServer();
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

function normalizeServiceEnvs(s, cleanUrl) {
    if (Array.isArray(s.envs) && s.envs.length) {
        return s.envs.map((e, i) => ({
            id: String(e.id || `senv_${i}`),
            name: String(e.name || '').trim() || `环境 ${i + 1}`,
            host: String(e.host || '').trim().replace(/\/+$/, '') || cleanUrl,
            headers: String(e.headers || '')
        }));
    }
    return [{ id: 'senv_default', name: '默认环境', host: String(s.host || '').trim().replace(/\/+$/, '') || cleanUrl, headers: String(s.headers || '') }];
}

export function getRemoteServices() {
    const list = readJson(KEYS.SERVICES, []);
    if (!Array.isArray(list)) return [];
    return list.filter((s) => s && s.url).map((s, i) => {
        const cleanUrl = String(s.url || '').trim().replace(/\/+$/, '');
        const envs = normalizeServiceEnvs(s, cleanUrl);
        const activeEnvId = envs.some((e) => e.id === s.activeEnvId) ? s.activeEnvId : envs[0].id;
        return { id: String(s.id || `svc_${i}_${cleanUrl}`), name: String(s.name || '').trim() || cleanUrl, url: cleanUrl, enabled: s.enabled !== false, activeEnvId, envs };
    });
}

export function saveRemoteService({ id, name, url, activeEnvId, envs, enabled = true }) {
    const cleanUrl = (url || '').trim().replace(/\/+$/, '');
    if (!cleanUrl) return null;
    const cleanName = (name || '').trim() || cleanUrl;
    const cleanEnvs = normalizeServiceEnvs({ envs }, cleanUrl);
    const validActive = cleanEnvs.some((e) => e.id === activeEnvId) ? activeEnvId : cleanEnvs[0].id;
    const list = getRemoteServices();
    const idx = id ? list.findIndex((s) => s.id === id) : -1;
    const item = {
        id: idx >= 0 ? list[idx].id : `svc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName, url: cleanUrl, enabled, activeEnvId: validActive, envs: cleanEnvs
    };
    if (idx >= 0) list[idx] = item; else list.push(item);
    localStorage.setItem(KEYS.SERVICES, JSON.stringify(list));
    syncConfigToServer();
    return item;
}

export function toggleRemoteService(id) {
    const list = getRemoteServices().map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    localStorage.setItem(KEYS.SERVICES, JSON.stringify(list));
    syncConfigToServer();
    return list;
}

export function removeRemoteService(id) {
    const list = getRemoteServices().filter((s) => s.id !== id);
    localStorage.setItem(KEYS.SERVICES, JSON.stringify(list));
    syncConfigToServer();
    return list;
}

export function exportAllConfig() {
    return JSON.stringify({
        version: '1.3',
        exportedAt: new Date().toISOString(),
        host: getSavedHost(),
        activeEnvId: getActiveEnvId(),
        hostPresets: getHostPresets(),
        remoteServices: getRemoteServices(),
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
    if (typeof data.activeEnvId === 'string') saveActiveEnvId(data.activeEnvId);
    if (Array.isArray(data.hostPresets)) localStorage.setItem(KEYS.PRESETS, JSON.stringify(data.hostPresets));
    if (Array.isArray(data.remoteServices)) localStorage.setItem(KEYS.SERVICES, JSON.stringify(data.remoteServices));
    if (typeof data.globalHeaders === 'string') saveGlobalHeadersRaw(data.globalHeaders);
    if (Array.isArray(data.favorites)) localStorage.setItem(KEYS.FAVORITES, JSON.stringify(data.favorites));
    if (data.drafts && typeof data.drafts === 'object') localStorage.setItem(KEYS.DRAFTS, JSON.stringify(data.drafts));
    if (Array.isArray(data.history)) localStorage.setItem(KEYS.HISTORY, JSON.stringify(data.history));
    syncConfigToServer();
}

export function clearStoredData() {
    localStorage.removeItem(KEYS.DRAFTS);
    localStorage.removeItem(KEYS.HISTORY);
}
