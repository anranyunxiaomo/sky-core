/**
 * Sky Core 快捷操作模块
 * 负责多接口快捷标签栏（Recent Tabs）、顶栏环境速切浮层与响应区全屏切换
 */
import { escapeHtml, extractFirstLine, normalizeMethod, showToast } from './sky-utils.js?v=32';
import { getEndpointKey, getHostPresets, removeHostPreset, saveEnvPreset } from './sky-storage.js?v=32';

const OPEN_TABS_KEY = 'sky_open_tabs';
const MAX_TABS = 8;

export class QuickTabsBar {
    constructor({ barEl, onSelect }) {
        this.barEl = barEl;
        this.onSelect = onSelect;
        this.allEndpoints = [];
        this.activeKey = '';
        this.openKeys = this.loadKeys();
    }

    loadKeys() {
        try {
            const parsed = JSON.parse(localStorage.getItem(OPEN_TABS_KEY) || '[]');
            return Array.isArray(parsed) ? parsed.slice(0, MAX_TABS) : [];
        } catch {
            return [];
        }
    }

    saveKeys() {
        localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(this.openKeys.slice(0, MAX_TABS)));
    }

    setEndpoints(endpoints) {
        this.allEndpoints = endpoints || [];
        const validSet = new Set(this.allEndpoints.map((ep) => getEndpointKey(ep)));
        this.openKeys = this.openKeys.filter((k) => validSet.has(k));
        this.saveKeys();
        this.render();
    }

    open(ep) {
        if (!ep) return;
        const key = getEndpointKey(ep);
        this.activeKey = key;
        if (!this.openKeys.includes(key)) {
            this.openKeys.push(key);
            if (this.openKeys.length > MAX_TABS) this.openKeys.shift();
            this.saveKeys();
        }
        this.render();
    }

    close(key) {
        const idx = this.openKeys.indexOf(key);
        if (idx === -1) return;
        this.openKeys.splice(idx, 1);
        this.saveKeys();
        if (this.activeKey === key && this.openKeys.length) {
            const nextKey = this.openKeys[Math.max(0, idx - 1)];
            const nextEp = this.allEndpoints.find((ep) => getEndpointKey(ep) === nextKey);
            if (nextEp) this.onSelect(nextEp);
            return;
        }
        this.render();
    }

    render() {
        if (!this.barEl) return;
        if (this.openKeys.length <= 1) {
            this.barEl.classList.add('hidden');
            this.barEl.innerHTML = '';
            return;
        }
        this.barEl.classList.remove('hidden');
        this.barEl.innerHTML = '';
        this.openKeys.forEach((key) => {
            const ep = this.allEndpoints.find((item) => getEndpointKey(item) === key);
            if (!ep) return;
            const method = normalizeMethod(ep.method);
            const title = extractFirstLine(ep.description, ep.path || ep.function);
            const chip = document.createElement('div');
            chip.className = `ep-tab-chip${key === this.activeKey ? ' active' : ''}`;
            chip.title = `${method} ${ep.path || ep.url || ''}`;
            chip.innerHTML = `<span class="ep-tab-dot m-${method}"></span><span class="ep-tab-name">${escapeHtml(title)}</span><button class="ep-tab-close" type="button" aria-label="关闭标签">×</button>`;
            chip.onclick = (e) => {
                if (e.target.closest('.ep-tab-close')) {
                    e.stopPropagation();
                    this.close(key);
                    return;
                }
                this.onSelect(ep);
            };
            this.barEl.appendChild(chip);
        });
    }
}

export function bindEnvQuickSwitcher({ chipEl, popoverEl, getActiveEnvId, getActiveHost, onSwitchEnv, onOpenConfig }) {
    if (!chipEl || !popoverEl) return;
    const renderPopover = () => {
        const currentId = getActiveEnvId ? getActiveEnvId() : '';
        const currentHost = getActiveHost() || '';
        const presets = getHostPresets();
        const items = [{ id: '', name: '当前站点（默认）', url: '', headers: '' }, ...presets];
        popoverEl.innerHTML = `<div class="env-pop-title">快速切换环境</div>` + items.map((item, idx) => {
            const isActive = currentId ? item.id === currentId : (!item.id && !currentHost);
            const sub = item.url && item.url !== item.name ? `<span class="mono env-pop-sub">${escapeHtml(item.url)}</span>` : '';
            const tag = item.headers && item.headers.trim() ? '<span class="env-pop-tag">含 Headers</span>' : '';
            return `<button class="env-pop-item${isActive ? ' active' : ''}" type="button" data-env-idx="${idx}"><span class="env-pop-info"><span class="env-pop-name">${escapeHtml(item.name)}</span>${sub}</span>${tag}</button>`;
        }).join('') + `<div class="env-pop-foot"><button class="btn btn-ghost btn-sm" type="button" data-open-cfg="1" style="width:100%;">管理环境与全局配置…</button></div>`;

        popoverEl.querySelectorAll('[data-env-idx]').forEach((btn) => {
            btn.onclick = () => {
                const target = items[Number(btn.dataset.envIdx)];
                popoverEl.classList.add('hidden');
                onSwitchEnv(target);
                showToast(`已切换至：${target.name}`);
            };
        });
        const cfgBtn = popoverEl.querySelector('[data-open-cfg]');
        if (cfgBtn) cfgBtn.onclick = () => { popoverEl.classList.add('hidden'); onOpenConfig(); };
    };

    chipEl.onclick = (e) => {
        e.stopPropagation();
        if (popoverEl.classList.contains('hidden')) {
            renderPopover();
            popoverEl.classList.remove('hidden');
        } else {
            popoverEl.classList.add('hidden');
        }
    };
    document.addEventListener('click', (e) => {
        if (!popoverEl.contains(e.target) && e.target !== chipEl) popoverEl.classList.add('hidden');
    });
}

export function bindResponseExpand(btnEl, splitEl) {
    if (!btnEl || !splitEl) return;
    const syncText = () => {
        const expanded = splitEl.classList.contains('resp-expanded');
        btnEl.textContent = expanded ? '还原' : '放大';
        btnEl.title = expanded ? '恢复左右分屏 (Esc)' : '全屏放大查看响应';
    };
    btnEl.onclick = () => { splitEl.classList.toggle('resp-expanded'); syncText(); };
    return {
        collapse: () => { splitEl.classList.remove('resp-expanded'); syncText(); }
    };
}

/** 绑定配置中心内的环境配置组（名称 + Host + Headers）管理 */
export function createEnvGroupEditor({ containerEl, nameEl, hostEl, headersEl, btnNewEl, btnSavePresetEl, onApplyEnv, onPresetDeleted }) {
    let editingEnvId = '';
    const render = () => {
        const presets = getHostPresets();
        containerEl.innerHTML = '';
        if (!presets.length) {
            containerEl.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">暂无已命名的环境组，填写下方信息后点击「保存并应用环境」即可创建</span>';
            return;
        }
        presets.forEach((preset) => {
            const chip = document.createElement('div');
            chip.className = `btn btn-sm preset-chip${preset.id === editingEnvId ? ' active' : ''}`;
            const hasHdr = preset.headers && preset.headers.trim();
            chip.title = `${preset.name}\nHost: ${preset.url || '(默认站点)'}${hasHdr ? '\n已绑定全局 Headers' : ''}`;
            chip.innerHTML = `<span>${escapeHtml(preset.name)}</span>${hasHdr ? '<span class="preset-badge">H</span>' : ''}<span data-del="1" style="color:var(--text-muted); margin-left:4px;">×</span>`;
            chip.onclick = (e) => {
                if (e.target.dataset.del) {
                    removeHostPreset(preset.id);
                    if (editingEnvId === preset.id) editingEnvId = '';
                    render();
                    if (onPresetDeleted) onPresetDeleted(preset.id);
                    return;
                }
                editingEnvId = preset.id;
                nameEl.value = preset.name;
                hostEl.value = preset.url;
                headersEl.value = preset.headers || '';
                render();
                if (onApplyEnv) onApplyEnv(preset);
                showToast(`已切换并应用环境「${preset.name}」`);
            };
            containerEl.appendChild(chip);
        });
    };
    if (btnNewEl) {
        btnNewEl.onclick = () => {
            editingEnvId = '';
            nameEl.value = '';
            hostEl.value = '';
            headersEl.value = '';
            render();
            nameEl.focus();
        };
    }
    if (btnSavePresetEl) {
        btnSavePresetEl.onclick = () => {
            const name = nameEl.value.trim();
            const url = hostEl.value.trim();
            if (!name && !url) return showToast('请先输入环境名称或 Host 地址');
            const saved = saveEnvPreset({ id: editingEnvId, name, url, headers: headersEl.value });
            if (saved) {
                editingEnvId = saved.id;
                nameEl.value = saved.name;
                render();
                if (onApplyEnv) onApplyEnv(saved);
                showToast(`环境「${saved.name}」已保存并生效`);
            }
        };
    }
    return {
        load(activeEnvId, activeHost, rawHeaders) {
            const activePreset = getHostPresets().find((p) => p.id === activeEnvId);
            editingEnvId = activePreset ? activePreset.id : '';
            nameEl.value = activePreset ? activePreset.name : '';
            hostEl.value = activeHost;
            headersEl.value = rawHeaders;
            render();
        }
    };
}
