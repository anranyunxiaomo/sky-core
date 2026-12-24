/**
 * Sky Core 左侧分组导航与搜索过滤模块
 */
import { extractFirstLine, normalizeMethod } from './sky-utils.js?v=61';
import { getAllDrafts, getEndpointKey, getFavorites, isFavorite, toggleFavorite } from './sky-storage.js?v=61';

export class SidebarView {
    constructor({ listEl, statsEl, onSelect }) {
        this.listEl = listEl;
        this.statsEl = statsEl;
        this.onSelect = onSelect;
        this.groups = {};
        this.activeKey = '';
        this.keyword = '';
        this.methodFilter = 'ALL';
        this.serviceFilter = 'ALL';
        this.allCollapsed = false;
        if (this.statsEl) {
            this.statsEl.style.cursor = 'pointer';
            this.statsEl.title = '点击一键全部折叠 / 展开分组';
            this.statsEl.onclick = () => this.toggleAllGroups();
        }
    }

    toggleAllGroups() {
        this.setAllGroupsCollapsed(!this.allCollapsed);
    }

    /** 统一设置所有模块分组（含常用收藏）的展开或收起状态 */
    setAllGroupsCollapsed(collapsed) {
        this.allCollapsed = Boolean(collapsed);
        const state = this.allCollapsed ? 'collapsed' : 'expanded';
        localStorage.setItem('sky_group___favorites__', state);
        Object.keys(this.groups).forEach((g) => localStorage.setItem(`sky_group_${g}`, state));
        const nodes = this.listEl.querySelectorAll('.nav-group');
        if (nodes.length) {
            nodes.forEach((node) => node.classList.toggle('collapsed', this.allCollapsed));
        } else {
            this.render();
        }
    }

    setData(controllerGroups) {
        this.groups = controllerGroups || {};
        this.render();
    }

    setKeyword(keyword) {
        this.keyword = (keyword || '').trim().toLowerCase();
        this.render();
    }

    setMethodFilter(method) {
        this.methodFilter = method || 'ALL';
        this.render();
    }

    setServiceFilter(serviceId) {
        this.serviceFilter = serviceId || 'ALL';
        this.render();
    }

    setActive(ep) {
        this.activeKey = getEndpointKey(ep);
        this.listEl.querySelectorAll('.nav-item').forEach((node) => {
            node.classList.toggle('active', node.dataset.key === this.activeKey);
        });
    }

    renderError(message, onRetry) {
        this.listEl.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'empty-state';

        const h3 = document.createElement('h3');
        h3.textContent = '接口元数据加载失败';
        const p = document.createElement('p');
        p.textContent = message || '请检查后端服务是否正常运行';
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary btn-sm';
        btn.textContent = '重新加载';
        btn.onclick = onRetry;

        box.append(h3, p, btn);
        this.listEl.appendChild(box);
    }

    render() {
        this.listEl.innerHTML = '';
        let totalCount = 0;
        let visibleGroups = 0;

        // 置顶常用收藏分组
        const favKeys = new Set(getFavorites());
        if (favKeys.size > 0) {
            const favEndpoints = Object.entries(this.groups).flatMap(([g, list]) =>
                (list || []).filter((ep) => favKeys.has(getEndpointKey(ep)) && this.matches(extractFirstLine(g, g), ep))
            );
            if (favEndpoints.length) {
                visibleGroups += 1;
                this.listEl.appendChild(this.createGroupNode('__favorites__', '★ 常用收藏', favEndpoints));
            }
        }

        Object.entries(this.groups).forEach(([rawGroupName, endpoints]) => {
            const groupTitle = extractFirstLine(rawGroupName, rawGroupName);
            const filtered = (endpoints || []).filter((ep) => this.matches(groupTitle, ep));
            if (filtered.length === 0) return;

            visibleGroups += 1;
            totalCount += filtered.length;
            this.listEl.appendChild(this.createGroupNode(rawGroupName, groupTitle, filtered));
        });

        this.statsEl.textContent = `${totalCount} APIs`;

        if (visibleGroups === 0) {
            const empty = document.createElement('div');
            empty.className = 'empty-state';
            empty.innerHTML = `<h3>未找到匹配接口</h3><p>${this.keyword || this.methodFilter !== 'ALL' ? '请尝试更换筛选条件' : '当前服务暂无已注册的业务接口'}</p>`;
            this.listEl.appendChild(empty);
        }
    }

    matches(groupTitle, ep) {
        if (this.serviceFilter !== 'ALL' && (ep._serviceId || '__local__') !== this.serviceFilter) {
            return false;
        }
        if (this.methodFilter !== 'ALL' && normalizeMethod(ep.method) !== this.methodFilter) {
            return false;
        }
        if (!this.keyword) return true;
        const haystack = [groupTitle, ep.path, ep.method, ep.description, ep.function]
            .join(' ')
            .toLowerCase();
        return haystack.includes(this.keyword);
    }

    createGroupNode(rawGroupName, groupTitle, endpoints) {
        const storageKey = `sky_group_${rawGroupName}`;
        const collapsed = !this.keyword && localStorage.getItem(storageKey) === 'collapsed';

        const group = document.createElement('div');
        group.className = `nav-group${collapsed ? ' collapsed' : ''}`;

        const header = document.createElement('button');
        header.type = 'button';
        header.className = 'nav-group-header';

        const chevron = document.createElement('span');
        chevron.className = 'nav-chevron';
        chevron.textContent = '▾';

        const title = document.createElement('span');
        title.className = 'nav-group-title';
        title.textContent = groupTitle;
        title.title = groupTitle;

        const count = document.createElement('span');
        count.className = 'nav-count';
        count.textContent = String(endpoints.length);

        header.append(chevron, title, count);
        header.onclick = () => {
            const nextCollapsed = group.classList.toggle('collapsed');
            localStorage.setItem(storageKey, nextCollapsed ? 'collapsed' : 'expanded');
        };

        const collapseWrap = document.createElement('div');
        collapseWrap.className = 'nav-items-collapse';

        const itemsWrap = document.createElement('div');
        itemsWrap.className = 'nav-items';

        endpoints.forEach((ep) => {
            itemsWrap.appendChild(this.createEndpointNode(ep));
        });

        collapseWrap.appendChild(itemsWrap);
        group.append(header, collapseWrap);
        return group;
    }

    createEndpointNode(ep) {
        const method = normalizeMethod(ep.method);
        const key = getEndpointKey(ep);
        const hasDraft = Boolean(getAllDrafts()[key]);

        const item = document.createElement('div');
        item.className = `nav-item${key === this.activeKey ? ' active' : ''}`;
        item.dataset.key = key;
        item.onclick = () => this.onSelect(ep);

        const badge = document.createElement('span');
        badge.className = `method-badge method-${method}`;
        badge.textContent = method;

        const textWrap = document.createElement('div');
        textWrap.className = 'nav-item-text';

        const pathEl = document.createElement('div');
        pathEl.className = 'nav-item-path mono';
        pathEl.textContent = ep.path || ep.url;
        pathEl.title = ep.path || ep.url;

        const descEl = document.createElement('div');
        descEl.className = 'nav-item-desc';
        if (ep._serviceId && ep._serviceId !== '__local__' && ep._serviceName) {
            const svcTag = document.createElement('span');
            svcTag.className = 'nav-svc-tag';
            svcTag.textContent = ep._serviceName;
            descEl.appendChild(svcTag);
        }
        descEl.appendChild(document.createTextNode(extractFirstLine(ep.description, ep.function || '')));

        textWrap.append(pathEl, descEl);
        item.append(badge, textWrap);
        if (hasDraft) {
            const dot = document.createElement('span');
            dot.className = 'draft-dot';
            dot.title = '已保存本地调试数据';
            item.appendChild(dot);
        }
        const starred = isFavorite(key);
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = `fav-btn${starred ? ' active' : ''}`;
        favBtn.textContent = starred ? '★' : '☆';
        favBtn.title = starred ? '取消收藏' : '收藏置顶';
        favBtn.onclick = (e) => {
            e.stopPropagation();
            toggleFavorite(key);
            this.render();
        };
        item.appendChild(favBtn);
        return item;
    }
}
