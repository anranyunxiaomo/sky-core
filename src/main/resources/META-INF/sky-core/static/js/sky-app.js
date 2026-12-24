/**
 * Sky Core 仪表盘主入口
 * 负责初始化、配置与本地存储中心、环境预设切换与全局快捷键
 */
import { copyToClipboard, normalizeContextPath, parseHeadersText, showToast } from './sky-utils.js?v=61';
import { fetchApiMetadata, refreshServerCache } from './sky-client.js?v=61';
import {
    clearStoredData, exportAllConfig, getActiveEnvId, getEndpointKey, getGlobalHeadersRaw,
    getHistoryTtlDays, getHostPresets, getLastActiveKey, getSavedHost, getStorageStats,
    hydrateFromServerConfig, importAllConfig, saveActiveEnvId, saveGlobalHeadersRaw,
    saveHistoryTtlDays, saveHost, saveLastActiveKey
} from './sky-storage.js?v=61';
import { SidebarView } from './sky-sidebar.js?v=61';
import { WorkspaceView } from './sky-workspace.js?v=61';
import { runExportFullMarkdown, runExportPostman, runFormatJson } from './sky-actions.js?v=61';
import { bindSplitResizer } from './sky-enhance.js?v=61';
import { bindEnvQuickSwitcher, bindResponseExpand, bindSearchAndTheme, createEnvGroupEditor, QuickTabsBar } from './sky-quickbar.js?v=61';
import { aggregateServiceMetadata, bindHeadersFormatActions, clearRemoteMetaCache, createServiceManager } from './sky-services.js?v=61';

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }
function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.classList.add('hidden'));
    document.getElementById('history-popover')?.classList.add('hidden');
    document.getElementById('env-popover')?.classList.add('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('api-search');
    const sidebarEl = document.getElementById('sidebar');
    const envHostLabel = document.getElementById('env-host-label');
    const btnOpenSettings = document.getElementById('btn-open-settings');
    const inputHeaders = document.getElementById('input-global-headers');
    const inputSwaggerUrl = document.getElementById('input-swagger-url');
    const selectHistoryTtl = document.getElementById('select-history-ttl');
    const statsLabel = document.getElementById('storage-stats-label');

    let activeHost = getSavedHost() || window.SKY_BASE_URL || normalizeContextPath().replace(/\/$/, '');
    let activeEnvId = getActiveEnvId();
    let allEndpoints = [];
    let latestGroups = {};

    const updateTopbarState = () => {
        const activePreset = getHostPresets().find((p) => p.id === activeEnvId);
        envHostLabel.textContent = activePreset ? `${activePreset.name}${activePreset.url && activePreset.url !== activePreset.name ? ` · ${activePreset.url}` : ''}` : (activeHost || window.location.origin);
    };

    const applyEnvState = (envId, url, headers) => {
        activeEnvId = envId || '';
        activeHost = url || '';
        saveActiveEnvId(activeEnvId);
        saveHost(activeHost);
        saveGlobalHeadersRaw(headers || '');
        updateTopbarState();
        workspace.syncHostChange();
    };

    const envEditor = createEnvGroupEditor({
        containerEl: document.getElementById('host-presets'),
        nameEl: document.getElementById('input-env-name'),
        hostEl: document.getElementById('input-host'),
        headersEl: inputHeaders,
        btnNewEl: document.getElementById('btn-new-env'),
        btnSavePresetEl: document.getElementById('btn-add-preset'),
        onApplyEnv: (preset) => applyEnvState(preset.id, preset.url, preset.headers),
        onPresetDeleted: (deletedId) => {
            if (activeEnvId === deletedId) applyEnvState('', '', '');
        }
    });

    const openEnvCenter = () => {
        envEditor.load(activeEnvId, activeHost, getGlobalHeadersRaw());
        openModal('modal-env');
    };

    const openConfigCenter = () => {
        inputSwaggerUrl.value = `${window.location.origin}${normalizeContextPath()}v2/api-docs`;
        selectHistoryTtl.value = String(getHistoryTtlDays());
        const { draftCount, historyCount } = getStorageStats();
        statsLabel.textContent = `本地存储：${draftCount} 个接口草稿 · ${historyCount} 条历史`;
        openModal('modal-settings');
    };

    const workspace = new WorkspaceView({
        getHost: () => activeHost,
        onOpenTsModal: (tsCode) => {
            document.getElementById('output-ts-code').value = tsCode;
            openModal('modal-ts');
        },
        onDraftChanged: () => sidebar.render(),
        onGlobalHeadersChanged: () => updateTopbarState(),
        onMatchHistoryEndpoint: (historyUrl) => {
            const matched = allEndpoints.find((ep) => ep.path && historyUrl.includes(ep.path));
            if (matched) {
                sidebar.setActive(matched);
                workspace.selectEndpoint(matched, true);
            }
            return matched || null;
        }
    });

    const selectEndpoint = (ep) => {
        serviceMgr.hidePage();
        sidebar.setActive(ep);
        workspace.selectEndpoint(ep);
        quickTabs.open(ep);
        sidebarEl.classList.remove('open');
        saveLastActiveKey(getEndpointKey(ep));
    };

    const quickTabs = new QuickTabsBar({
        barEl: document.getElementById('ep-tabs-bar'),
        onSelect: selectEndpoint
    });

    const sidebar = new SidebarView({
        listEl: document.getElementById('sidebar-list'),
        statsEl: document.getElementById('sidebar-stats'),
        onSelect: selectEndpoint
    });

    const loadMetadata = async () => {
        try {
            const data = await fetchApiMetadata();
            if (hydrateFromServerConfig(data.serverConfig)) {
                activeEnvId = getActiveEnvId();
                const matchedEnv = getHostPresets().find((p) => p.id === activeEnvId);
                if (matchedEnv) {
                    activeHost = matchedEnv.url || activeHost;
                    if (!getGlobalHeadersRaw() && matchedEnv.headers) saveGlobalHeadersRaw(matchedEnv.headers);
                }
            }
            if (!activeHost && data.baseUrl) activeHost = data.baseUrl;
            updateTopbarState();
            const { mergedGroups, statusMap } = await aggregateServiceMetadata(data.controllerGroups || {});
            latestGroups = mergedGroups;
            serviceMgr.updateStatus(statusMap);
            sidebar.setData(latestGroups);
            allEndpoints = Object.values(latestGroups).flat();
            quickTabs.setEndpoints(allEndpoints);
            if (window.location.hash) {
                history.replaceState(null, '', window.location.pathname + window.location.search);
            }
            if (!workspace.currentEp && allEndpoints.length) {
                const lastKey = getLastActiveKey();
                const lastMatch = lastKey && allEndpoints.find((ep) => getEndpointKey(ep) === lastKey);
                selectEndpoint(lastMatch || allEndpoints[0]);
            }
        } catch (err) {
            sidebar.renderError(err.message, loadMetadata);
        }
    };

    const serviceMgr = createServiceManager({
        selectEl: document.getElementById('select-service-filter'),
        btnOpenEl: document.getElementById('btn-manage-services'),
        pageEl: document.getElementById('stage-services'),
        viewListEl: document.getElementById('svc-view-list'),
        viewDetailEl: document.getElementById('svc-view-detail'),
        detailTitleEl: document.getElementById('svc-detail-title'),
        listEl: document.getElementById('remote-services-list'),
        nameEl: document.getElementById('input-svc-name'),
        urlEl: document.getElementById('input-svc-url'),
        envListEl: document.getElementById('svc-env-list'),
        envNameEl: document.getElementById('input-svc-env-name'),
        hostEl: document.getElementById('input-svc-host'),
        headersEl: document.getElementById('input-svc-headers'),
        btnNewEnvEl: document.getElementById('btn-new-svc-env'),
        btnSaveEnvEl: document.getElementById('btn-save-svc-env'),
        btnAddEl: document.getElementById('btn-add-service'),
        btnResetEl: document.getElementById('btn-reset-service'),
        btnBackListEl: document.getElementById('btn-svc-back-list'),
        btnBackDebugEl: document.getElementById('btn-svc-back-debug'),
        onChanged: () => loadMetadata(),
        onFilterChange: (svcId) => sidebar.setServiceFilter(svcId),
        onEnterPage: () => { document.getElementById('stage-empty')?.classList.add('hidden'); document.getElementById('stage-workspace')?.classList.add('hidden'); },
        onExitPage: () => { if (workspace.currentEp) document.getElementById('stage-workspace')?.classList.remove('hidden'); else document.getElementById('stage-empty')?.classList.remove('hidden'); }
    });

    bindSearchAndTheme({
        searchInput,
        clearBtn: document.getElementById('btn-clear-search'),
        themeBtn: document.getElementById('btn-toggle-theme'),
        sidebar
    });
    document.querySelectorAll('[data-method-filter]').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('[data-method-filter]').forEach((b) => b.classList.toggle('active', b === btn));
            sidebar.setMethodFilter(btn.dataset.methodFilter);
        };
    });
    document.getElementById('btn-export-postman').onclick = () => runExportPostman('Sky Core API', activeHost, latestGroups);
    document.getElementById('btn-export-full-md').onclick = () => runExportFullMarkdown('Sky Core API', activeHost, latestGroups);
    document.getElementById('btn-mobile-menu').onclick = () => sidebarEl.classList.toggle('open');
    btnOpenSettings.onclick = openConfigCenter;

    bindEnvQuickSwitcher({
        chipEl: document.getElementById('btn-env-chip'),
        popoverEl: document.getElementById('env-popover'),
        getActiveEnvId: () => activeEnvId,
        getActiveHost: () => activeHost,
        onSwitchEnv: (target) => {
            activeEnvId = target.id || '';
            activeHost = target.url || '';
            saveActiveEnvId(activeEnvId);
            saveHost(activeHost);
            saveGlobalHeadersRaw(target.headers || '');
            updateTopbarState();
            workspace.syncHostChange();
        },
        onOpenConfig: openEnvCenter
    });

    const respExpander = bindResponseExpand(document.getElementById('btn-expand-resp'), document.getElementById('workbench-split'));
    const runRefreshApis = async (btn) => {
        if (btn) btn.disabled = true;
        try {
            clearRemoteMetaCache();
            await refreshServerCache();
            await loadMetadata();
            showToast('后端接口列表已刷新');
        } catch (err) {
            showToast(err.message);
        } finally {
            if (btn) btn.disabled = false;
        }
    };
    const btnRefreshSidebar = document.getElementById('btn-refresh-apis');
    if (btnRefreshSidebar) btnRefreshSidebar.onclick = () => runRefreshApis(btnRefreshSidebar);
    const btnToggleAll = document.getElementById('btn-toggle-all');
    if (btnToggleAll) {
        btnToggleAll.onclick = () => {
            sidebar.toggleAllGroups();
            btnToggleAll.title = sidebar.allCollapsed ? '全部展开模块' : '全部收起模块';
            btnToggleAll.innerHTML = sidebar.allCollapsed
                ? '<svg class="icon" viewBox="0 0 24 24" style="width:13px; height:13px;"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>'
                : '<svg class="icon" viewBox="0 0 24 24" style="width:13px; height:13px;"><path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/></svg>';
        };
    }

    bindHeadersFormatActions(inputHeaders, document.getElementById('btn-global-hdr-kv'), document.getElementById('btn-format-global-headers'), runFormatJson);
    selectHistoryTtl.onchange = () => {
        saveHistoryTtlDays(selectHistoryTtl.value);
        showToast('历史清理周期已更新');
    };

    document.getElementById('btn-copy-swagger').onclick = () => copyToClipboard(inputSwaggerUrl.value, 'Swagger 地址已复制');

    document.getElementById('btn-refresh-cache').onclick = (e) => runRefreshApis(e.currentTarget);

    document.getElementById('btn-export-config').onclick = () => {
        const blob = new Blob([exportAllConfig()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'sky-core-config.json';
        a.click();
        URL.revokeObjectURL(a.href);
        showToast('已导出本地配置文件');
    };

    const fileInput = document.getElementById('file-import-config');
    document.getElementById('btn-import-config').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
            importAllConfig(await file.text());
            activeEnvId = getActiveEnvId();
            activeHost = getSavedHost() || activeHost;
            updateTopbarState();
            workspace.syncHostChange();
            sidebar.render();
            if (workspace.currentEp) workspace.selectEndpoint(workspace.currentEp);
            closeModal('modal-settings');
            showToast('配置与本地数据已导入');
        } catch (err) {
            showToast(`导入失败: ${err.message}`);
        } finally {
            fileInput.value = '';
        }
    };

    document.getElementById('btn-clear-storage').onclick = () => {
        clearStoredData();
        sidebar.render();
        if (workspace.currentEp) workspace.selectEndpoint(workspace.currentEp, true);
        statsLabel.textContent = '本地存储：0 个接口草稿 · 0 条历史';
        showToast('已清空接口草稿与历史记录');
    };

    document.getElementById('btn-copy-ts').onclick = () => copyToClipboard(document.getElementById('output-ts-code').value, 'TypeScript 代码已复制');
    document.querySelectorAll('[data-close-modal]').forEach((btn) => { btn.onclick = () => closeModal(btn.dataset.closeModal); });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => { bd.onclick = (e) => { if (e.target === bd) bd.classList.add('hidden'); }; });

    document.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            searchInput.focus();
            searchInput.select();
        } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            workspace.sendCurrentRequest();
        } else if (e.key === 'Escape') {
            closeAllModals();
            if (respExpander) respExpander.collapse();
        }
    });

    bindSplitResizer(document.getElementById('workbench-split'), document.getElementById('split-resizer'));
    updateTopbarState();
    loadMetadata();
});
