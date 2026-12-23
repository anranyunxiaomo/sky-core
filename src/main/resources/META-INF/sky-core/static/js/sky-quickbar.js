/**
 * Sky Core 快捷操作模块
 * 负责多接口快捷标签栏（Recent Tabs）、顶栏环境速切浮层与响应区全屏切换
 */
import { escapeHtml, extractFirstLine, normalizeMethod, showToast } from './sky-utils.js?v=32';
import { getEndpointKey, getHostPresets } from './sky-storage.js?v=32';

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

export function bindEnvQuickSwitcher({ chipEl, popoverEl, getActiveHost, onSwitchEnv, onOpenConfig }) {
    if (!chipEl || !popoverEl) return;
    const renderPopover = () => {
        const current = getActiveHost() || '';
        const presets = getHostPresets();
        const items = [{ url: '', label: '当前站点（默认）', headers: '' }, ...presets.map((p) => ({
            url: p.url, label: p.url, headers: p.headers || ''
        }))];
        popoverEl.innerHTML = `<div class="env-pop-title">快速切换环境</div>` + items.map((item, idx) => {
            const active = item.url === current ? ' active' : '';
            const tag = item.headers.trim() ? '<span class="env-pop-tag">含 Headers</span>' : '';
            return `<button class="env-pop-item${active}" type="button" data-env-idx="${idx}"><span class="mono env-pop-url">${escapeHtml(item.label)}</span>${tag}</button>`;
        }).join('') + `<div class="env-pop-foot"><button class="btn btn-ghost btn-sm" type="button" data-open-cfg="1" style="width:100%;">管理环境与全局配置…</button></div>`;

        popoverEl.querySelectorAll('[data-env-idx]').forEach((btn) => {
            btn.onclick = () => {
                const target = items[Number(btn.dataset.envIdx)];
                popoverEl.classList.add('hidden');
                onSwitchEnv(target.url, target.headers);
                showToast(`已切换至：${target.label}`);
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
