/**
 * Sky Core 多服务聚合拉取与主工作台独立管理页模块
 */
import { escapeHtml, parseHeadersText, showToast } from './sky-utils.js?v=61';
import { getRemoteServices, removeRemoteService, saveRemoteService, toggleRemoteService } from './sky-storage.js?v=61';

const FETCH_TIMEOUT_MS = 5000;
const META_CACHE_KEY = 'sky_remote_meta_cache';

function readMetaCache() {
    try { return JSON.parse(sessionStorage.getItem(META_CACHE_KEY) || '{}') || {}; } catch { return {}; }
}

function writeMetaCache(cache) {
    try { sessionStorage.setItem(META_CACHE_KEY, JSON.stringify(cache)); } catch { /* 忽略配额限制 */ }
}

export function clearRemoteMetaCache() {
    sessionStorage.removeItem(META_CACHE_KEY);
}

/** 绑定 Headers 文本域的「转 KV」与「格式化 JSON」双向互转按钮 */
export function bindHeadersFormatActions(textareaEl, kvBtnEl, jsonBtnEl, fallbackFormat) {
    if (kvBtnEl) kvBtnEl.onclick = () => {
        const parsed = parseHeadersText(textareaEl?.value || '');
        if (!Object.keys(parsed).length) return showToast('暂无可转换的 Headers');
        textareaEl.value = Object.entries(parsed).map(([k, v]) => `${k}: ${v}`).join('\n');
        showToast('已切换为 KV 格式');
    };
    if (jsonBtnEl) jsonBtnEl.onclick = () => {
        const raw = (textareaEl?.value || '').trim();
        if (!raw) return showToast('请输入 Headers 内容');
        const parsed = parseHeadersText(raw);
        if (Object.keys(parsed).length > 0) {
            textareaEl.value = JSON.stringify(parsed, null, 2);
            showToast('已格式化为标准 JSON');
        } else if (fallbackFormat) {
            fallbackFormat(textareaEl);
        } else {
            showToast('Headers 格式无效');
        }
    };
}

async function fetchSingleRemoteMeta(svc, forceRefresh = false) {
    const cache = readMetaCache();
    if (!forceRefresh && cache[svc.url]) {
        return { svc, ok: true, groups: cache[svc.url] };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetch(`${svc.url}/swagger-resources/sky-meta`, { cache: 'no-store', signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const groups = data.controllerGroups || {};
        // 若远程服务返回了服务端保存的 hostPresets，自动同步合并至该服务的 Host 环境列表
        const remotePresets = data.serverConfig?.hostPresets;
        if (Array.isArray(remotePresets) && remotePresets.length) {
            const envMap = new Map((svc.envs || []).map((e) => [e.id, e]));
            let merged = false;
            remotePresets.forEach((p, i) => {
                const eid = String(p.id || `remote_env_${i}`);
                if (!envMap.has(eid)) {
                    envMap.set(eid, { id: eid, name: p.name || p.url || `环境 ${i + 1}`, host: (p.url || svc.url).replace(/\/+$/, ''), headers: p.headers || '' });
                    merged = true;
                }
            });
            if (merged) {
                svc = saveRemoteService({ ...svc, envs: Array.from(envMap.values()) }) || svc;
            }
        }
        cache[svc.url] = groups;
        writeMetaCache(cache);
        return { svc, ok: true, groups };
    } catch (err) {
        return { svc, ok: false, error: err.name === 'AbortError' ? '请求超时' : err.message, groups: {} };
    } finally {
        clearTimeout(timer);
    }
}

export async function aggregateServiceMetadata(localGroups, forceRefresh = false) {
    const remoteList = getRemoteServices().filter((s) => s.enabled);
    const mergedGroups = {};
    const statusMap = new Map();

    Object.entries(localGroups || {}).forEach(([gName, eps]) => {
        mergedGroups[gName] = (eps || []).map((ep) => ({ ...ep, _serviceId: '__local__', _serviceName: '当前服务', _serviceUrl: '' }));
    });
    if (!remoteList.length) return { mergedGroups, statusMap };

    const results = await Promise.all(remoteList.map((svc) => fetchSingleRemoteMeta(svc, forceRefresh)));
    results.forEach(({ svc, ok, error, groups }) => {
        const count = Object.values(groups).reduce((acc, arr) => acc + (arr?.length || 0), 0);
        statusMap.set(svc.id, { ok, count, error });
        if (!ok) return;
        const activeEnv = (svc.envs || []).find((e) => e.id === svc.activeEnvId) || svc.envs?.[0] || {};
        Object.entries(groups).forEach(([gName, eps]) => {
            mergedGroups[`[${svc.name}] ${gName}`] = (eps || []).map((ep) => ({
                ...ep, _serviceId: svc.id, _serviceName: svc.name, _serviceUrl: svc.url,
                _serviceHost: activeEnv.host || svc.url, _serviceHeaders: activeEnv.headers || ''
            }));
        });
    });
    return { mergedGroups, statusMap };
}

export function createServiceManager({ selectEl, btnOpenEl, pageEl, viewListEl, viewDetailEl, detailTitleEl, listEl, nameEl, urlEl, envListEl, envNameEl, hostEl, headersEl, btnNewEnvEl, btnSaveEnvEl, btnAddEl, btnResetEl, btnBackListEl, btnBackDebugEl, onChanged, onFilterChange, onEnterPage, onExitPage }) {
    let lastStatusMap = new Map();
    let editingSvcId = '';
    let draftEnvs = [];
    let editingEnvId = '';

    const showListView = () => { viewListEl?.classList.remove('hidden'); viewDetailEl?.classList.add('hidden'); renderList(); };
    const showDetailView = (title) => {
        if (detailTitleEl) detailTitleEl.textContent = title || '新增服务';
        viewListEl?.classList.add('hidden'); viewDetailEl?.classList.remove('hidden');
        renderEnvChips();
    };
    const loadEnvFields = (env) => {
        if (envNameEl) envNameEl.value = env?.name || '';
        if (hostEl) hostEl.value = env?.host || '';
        if (headersEl) headersEl.value = env?.headers || '';
    };

    const renderEnvChips = () => {
        if (!envListEl) return;
        envListEl.innerHTML = '';
        if (!draftEnvs.length) {
            envListEl.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">默认使用元数据地址</span>';
            return;
        }
        draftEnvs.forEach((env) => {
            const chip = document.createElement('div');
            chip.className = `btn btn-sm preset-chip${env.id === editingEnvId ? ' active' : ''}`;
            const hdrCount = Object.keys(parseHeadersText(env.headers || '')).length;
            chip.title = `${env.name}\nHost: ${env.host}`;
            chip.innerHTML = `<span>${escapeHtml(env.name)}</span>${hdrCount ? `<span class="preset-badge">${hdrCount}H</span>` : ''}<span data-del="1" style="color:var(--text-muted); margin-left:4px;">×</span>`;
            chip.onclick = (e) => {
                if (e.target.dataset.del) {
                    draftEnvs = draftEnvs.filter((x) => x.id !== env.id);
                    if (editingEnvId === env.id) { editingEnvId = draftEnvs[0]?.id || ''; loadEnvFields(draftEnvs[0]); }
                    renderEnvChips();
                    persistEditingService(false);
                    return;
                }
                editingEnvId = env.id; loadEnvFields(env); renderEnvChips();
            };
            envListEl.appendChild(chip);
        });
    };

    const commitCurrentEnv = () => {
        const eName = envNameEl?.value.trim() || '';
        const eHost = hostEl?.value.trim().replace(/\/+$/, '') || '';
        const eHeaders = headersEl?.value || '';
        if (!eName && !eHost && !eHeaders) return;
        const item = { id: editingEnvId || `senv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, name: eName || eHost || '默认环境', host: eHost || urlEl.value.trim().replace(/\/+$/, ''), headers: eHeaders };
        const idx = draftEnvs.findIndex((x) => x.id === item.id);
        if (idx >= 0) draftEnvs[idx] = item; else draftEnvs.push(item);
        editingEnvId = item.id; renderEnvChips();
    };

    const openEditDetail = (svc) => {
        editingSvcId = svc ? svc.id : '';
        nameEl.value = svc ? svc.name : '';
        urlEl.value = svc ? svc.url : '';
        draftEnvs = svc ? (svc.envs || []).map((x) => ({ ...x })) : [];
        editingEnvId = svc ? (svc.activeEnvId || draftEnvs[0]?.id || '') : '';
        loadEnvFields(draftEnvs.find((x) => x.id === editingEnvId));
        if (btnAddEl) btnAddEl.textContent = svc ? '保存修改' : '保存服务';
        showDetailView(svc ? `配置服务：${svc.name}` : '新增远程服务');
    };

    const syncSelect = () => {
        if (!selectEl) return;
        const prev = selectEl.value || 'ALL';
        const services = getRemoteServices().filter((s) => s.enabled);
        selectEl.innerHTML = [
            `<option value="ALL">全部服务${services.length ? ` (${services.length + 1})` : ''}</option>`,
            `<option value="__local__">当前服务</option>`,
            ...services.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
        ].join('');
        const nextVal = Array.from(selectEl.options).some((o) => o.value === prev) ? prev : 'ALL';
        selectEl.value = nextVal;
        if (nextVal !== prev && onFilterChange) onFilterChange(nextVal);
    };

    const renderList = () => {
        if (!listEl) return;
        const services = getRemoteServices();
        if (!services.length) {
            listEl.innerHTML = '<div class="empty-state" style="padding:48px 20px;"><h3>暂未接入远程服务</h3><p>点击右上角「+ 新增服务」接入其他服务。</p></div>';
            return;
        }
        listEl.innerHTML = `<div class="svc-tbl-head"><span>启用</span><span>服务名称</span><span>元数据地址</span><span>当前激活 Host 环境</span><span>状态</span><span>操作</span></div>`;
        services.forEach((svc) => {
            const badge = svc.enabled
                ? '<span class="svc-status-ok">已启用</span>'
                : '<span class="svc-status-off">已停用</span>';
            const envOpts = (svc.envs || []).map((e) => `<option value="${escapeHtml(e.id)}"${e.id === svc.activeEnvId ? ' selected' : ''}>${escapeHtml(e.name)} (${escapeHtml(e.host)})</option>`).join('');
            const row = document.createElement('div');
            row.className = 'svc-tbl-row';
            row.innerHTML = `
                <div><input type="checkbox" ${svc.enabled ? 'checked' : ''} data-toggle="1"></div>
                <div class="svc-tbl-name"><strong>${escapeHtml(svc.name)}</strong><span class="svc-env-count">${(svc.envs || []).length} 套环境</span></div>
                <div class="mono svc-tbl-url" title="${escapeHtml(svc.url)}">${escapeHtml(svc.url)}</div>
                <div><select class="text-input svc-env-select" data-env-sel="1">${envOpts}</select></div>
                <div>${badge}</div>
                <div class="svc-item-ops"><button class="btn btn-sm" type="button" data-edit="1">配置</button><button class="btn btn-ghost btn-sm" type="button" data-del="1">删除</button></div>`;
            row.querySelector('[data-toggle]').onclick = (e) => e.stopPropagation();
            row.querySelector('[data-toggle]').onchange = () => { toggleRemoteService(svc.id); syncSelect(); renderList(); onChanged(); };
            row.querySelector('[data-env-sel]').onclick = (e) => e.stopPropagation();
            row.querySelector('[data-env-sel]').onchange = (e) => { saveRemoteService({ ...svc, activeEnvId: e.target.value }); onChanged(); showToast(`已切换「${svc.name}」激活环境`); };
            row.querySelector('[data-edit]').onclick = (e) => { e.stopPropagation(); openEditDetail(svc); };
            row.querySelector('[data-del]').onclick = (e) => { e.stopPropagation(); removeRemoteService(svc.id); syncSelect(); renderList(); onChanged(); showToast(`已移除服务「${svc.name}」`); };
            row.onclick = () => openEditDetail(svc);
            listEl.appendChild(row);
        });
    };

    if (selectEl) selectEl.onchange = () => onFilterChange(selectEl.value);
    if (btnOpenEl) btnOpenEl.onclick = () => { if (onEnterPage) onEnterPage(); pageEl?.classList.remove('hidden'); showListView(); };
    if (btnBackDebugEl) btnBackDebugEl.onclick = () => { pageEl?.classList.add('hidden'); if (onExitPage) onExitPage(); };
    if (btnBackListEl) btnBackListEl.onclick = showListView;
    if (btnResetEl) btnResetEl.onclick = () => openEditDetail(null);
    const persistEditingService = (notify = true) => {
        const url = urlEl?.value.trim() || '';
        if (!url) return false;
        const saved = saveRemoteService({ id: editingSvcId, name: nameEl.value.trim(), url, activeEnvId: editingEnvId, envs: draftEnvs, enabled: true });
        if (saved) {
            editingSvcId = saved.id;
            syncSelect();
            onChanged();
            if (notify) showToast('环境已保存并同步');
            return true;
        }
        return false;
    };

    if (btnNewEnvEl) btnNewEnvEl.onclick = () => { editingEnvId = ''; loadEnvFields(null); renderEnvChips(); envNameEl?.focus(); };
    if (btnSaveEnvEl) btnSaveEnvEl.onclick = () => {
        commitCurrentEnv();
        if (!persistEditingService(true)) showToast('已暂存，请填写上方元数据 URL 后保存服务');
    };
    bindHeadersFormatActions(headersEl, document.getElementById('btn-svc-hdr-kv'), document.getElementById('btn-svc-hdr-json'));
    if (btnAddEl) {
        btnAddEl.onclick = () => {
            const url = urlEl.value.trim();
            if (!url) return showToast('请输入远程服务元数据地址');
            commitCurrentEnv();
            const saved = saveRemoteService({ id: editingSvcId, name: nameEl.value.trim(), url, activeEnvId: editingEnvId, envs: draftEnvs, enabled: true });
            if (saved) { syncSelect(); showListView(); onChanged(); showToast(`服务「${saved.name}」已保存并生效`); }
        };
    }

    syncSelect();
    return {
        hidePage() { pageEl?.classList.add('hidden'); },
        updateStatus(statusMap) { lastStatusMap = statusMap || new Map(); syncSelect(); if (!pageEl?.classList.contains('hidden')) renderList(); }
    };
}
