/**
 * Sky Core 仪表盘主入口
 * 负责初始化、配置与本地存储中心、环境预设切换与全局快捷键
 */
import { copyToClipboard, normalizeContextPath, parseHeadersText, showToast } from './sky-utils.js?v=14';
import { fetchApiMetadata, refreshServerCache } from './sky-client.js?v=15';
import {
    addHostPreset, clearStoredData, exportAllConfig, getGlobalHeadersRaw,
    getHistoryTtlDays, getHostPresets, getSavedHost, getStorageStats,
    importAllConfig, removeHostPreset, saveGlobalHeadersRaw, saveHistoryTtlDays, saveHost
} from './sky-storage.js?v=14';
import { SidebarView } from './sky-sidebar.js?v=14';
import { WorkspaceView } from './sky-workspace.js?v=14';
import { runExportPostman, runFormatJson } from './sky-actions.js?v=14';

function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }
function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.classList.add('hidden'));
    document.getElementById('history-popover')?.classList.add('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('api-search');
    const sidebarEl = document.getElementById('sidebar');
    const envHostLabel = document.getElementById('env-host-label');
    const btnOpenSettings = document.getElementById('btn-open-settings');
    const inputHost = document.getElementById('input-host');
    const inputHeaders = document.getElementById('input-global-headers');
    const inputSwaggerUrl = document.getElementById('input-swagger-url');
    const selectHistoryTtl = document.getElementById('select-history-ttl');
    const presetContainer = document.getElementById('host-presets');
    const statsLabel = document.getElementById('storage-stats-label');

    let activeHost = getSavedHost() || window.SKY_BASE_URL || '';
    let allEndpoints = [];
    let latestGroups = {};

    const updateTopbarState = () => {
        envHostLabel.textContent = activeHost || window.location.origin;
        const headerCount = Object.keys(parseHeadersText(getGlobalHeadersRaw())).length;
        const label = btnOpenSettings.querySelector('span');
        if (label) label.textContent = headerCount > 0 ? `配置与存储 (${headerCount})` : '配置与存储';
    };

    const renderPresets = () => {
        const presets = getHostPresets();
        presetContainer.innerHTML = '';
        presets.forEach((url) => {
            const chip = document.createElement('div');
            chip.className = 'btn btn-sm';
            chip.innerHTML = `<span class="mono">${url}</span><span data-del="1" style="color:var(--text-muted); margin-left:4px;">×</span>`;
            chip.onclick = (e) => {
                if (e.target.dataset.del) {
                    removeHostPreset(url);
                    renderPresets();
                    return;
                }
                inputHost.value = url;
            };
            presetContainer.appendChild(chip);
        });
    };

    const openConfigCenter = () => {
        inputHost.value = activeHost;
        inputHeaders.value = getGlobalHeadersRaw();
        inputSwaggerUrl.value = `${window.location.origin}${normalizeContextPath()}v2/api-docs`;
        selectHistoryTtl.value = String(getHistoryTtlDays());
        const { draftCount, historyCount } = getStorageStats();
        statsLabel.textContent = `本地存储：${draftCount} 个接口草稿 · ${historyCount} 条历史`;
        renderPresets();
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

    const sidebar = new SidebarView({
        listEl: document.getElementById('sidebar-list'),
        statsEl: document.getElementById('sidebar-stats'),
        onSelect: (ep) => {
            sidebar.setActive(ep);
            workspace.selectEndpoint(ep);
            sidebarEl.classList.remove('open');
        }
    });

    const loadMetadata = async () => {
        try {
            const data = await fetchApiMetadata();
            if (!activeHost && data.baseUrl) activeHost = data.baseUrl;
            updateTopbarState();
            latestGroups = data.controllerGroups || {};
            sidebar.setData(latestGroups);
            allEndpoints = Object.values(latestGroups).flat();
            const firstGroup = Object.values(data.controllerGroups || {}).find((list) => list && list.length);
            if (firstGroup && !workspace.currentEp) {
                sidebar.setActive(firstGroup[0]);
                workspace.selectEndpoint(firstGroup[0]);
            }
        } catch (err) {
            sidebar.renderError(err.message, loadMetadata);
        }
    };

    searchInput.addEventListener('input', () => sidebar.setKeyword(searchInput.value));
    document.querySelectorAll('[data-method-filter]').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('[data-method-filter]').forEach((b) => b.classList.toggle('active', b === btn));
            sidebar.setMethodFilter(btn.dataset.methodFilter);
        };
    });
    document.getElementById('btn-export-postman').onclick = () => runExportPostman('Sky Core API', activeHost, latestGroups);
    document.getElementById('btn-mobile-menu').onclick = () => sidebarEl.classList.toggle('open');
    document.getElementById('btn-env-chip').onclick = openConfigCenter;
    btnOpenSettings.onclick = openConfigCenter;

    document.getElementById('btn-add-preset').onclick = () => {
        if (!inputHost.value.trim()) return showToast('请先输入 Host 地址');
        addHostPreset(inputHost.value.trim());
        renderPresets();
        showToast('已保存环境预设');
    };

    document.getElementById('btn-format-global-headers').onclick = () => runFormatJson(inputHeaders);

    document.getElementById('btn-save-settings').onclick = () => {
        activeHost = inputHost.value.trim();
        saveHost(activeHost);
        saveGlobalHeadersRaw(inputHeaders.value);
        saveHistoryTtlDays(selectHistoryTtl.value);
        updateTopbarState();
        workspace.syncHostChange();
        closeModal('modal-settings');
        showToast('配置已保存并生效');
    };

    document.getElementById('btn-copy-swagger').onclick = () => copyToClipboard(inputSwaggerUrl.value, 'Swagger 地址已复制');

    document.getElementById('btn-refresh-cache').onclick = async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            await refreshServerCache();
            await loadMetadata();
            showToast('后端接口缓存已刷新');
        } catch (err) {
            showToast(err.message);
        } finally {
            btn.disabled = false;
        }
    };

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
            activeHost = getSavedHost() || activeHost;
            updateTopbarState();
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
        }
    });

    updateTopbarState();
    loadMetadata();
});
