/**
 * Sky Core 统一调试工作台
 * 集成一体化请求地址栏、实时完整 URL 预览、自动持久化草稿与响应恢复
 */
import {
    buildEndpointDocHtml, copyToClipboard, escapeHtml, extractFirstLine,
    formatBytes, highlightJson, kvListToJson, normalizeMethod, parseDetailedParams,
    parseHeadersText, resolveUrl, showToast
} from './sky-utils.js?v=14';
import { buildFinalRequestUrl, exportEndpointMarkdown, responseStore, sendApiRequest } from './sky-client.js?v=15';
import {
    deleteEndpointDraft, getEndpointDraft, getEndpointKey,
    getGlobalHeadersRaw, pushHistory, saveEndpointDraft
} from './sky-storage.js?v=14';
import {
    appendFileInputRow, collectFileInputRows, runCopyAxios, runCopyCurl, runExtractToken,
    runFillRequestMock, runFillResponseMock, runFormatJson, runOpenGeneratedTs,
    runToggleHeaderMode, runToggleHistory
} from './sky-actions.js?v=14';

export class WorkspaceView {
    constructor({ getHost, onOpenTsModal, onDraftChanged, onMatchHistoryEndpoint, onGlobalHeadersChanged }) {
        this.getHost = getHost;
        this.onOpenTsModal = onOpenTsModal;
        this.onDraftChanged = onDraftChanged;
        this.onMatchHistoryEndpoint = onMatchHistoryEndpoint;
        this.onGlobalHeadersChanged = onGlobalHeadersChanged;
        this.currentEp = null;
        this.bodyMode = 'form';
        this.headerMode = 'kv';
        this.sending = false;
        this.lastResponse = null;
        this.saveTimer = null;
        this.bindElements();
        this.bindEvents();
    }

    bindElements() {
        const $ = (id) => document.getElementById(id);
        Object.assign(this, {
            emptyEl: $('stage-empty'), stageEl: $('stage-workspace'), titleEl: $('ep-title'),
            beanTag: $('ep-bean-tag'), saveStatus: $('save-status'), reqMethod: $('req-method'),
            reqUrl: $('req-url'), resolvedPreview: $('resolved-url-preview'),
            globalHeaderHint: $('global-header-hint'), reqJson: $('req-json'), kvList: $('kv-list'),
            headerList: $('header-list'), kvSection: $('kv-section'), jsonSection: $('json-section'),
            fileSection: $('file-section'), fileList: $('file-list'),
            docContent: $('doc-content'), btnSend: $('btn-send'), resStatus: $('res-status'),
            resTime: $('res-time'), resSize: $('res-size'), resBody: $('res-body'),
            resHeaders: $('res-headers'), historyPopover: $('history-popover'),
            paramsLabel: $('params-section-label'), btnAddKv: $('btn-add-kv'),
            btnAddFile: $('btn-add-file'), btnFmtJson: $('btn-format-json'),
            headerJson: $('header-json'), btnAddHeader: $('btn-add-header'),
            btnFmtHeaderJson: $('btn-format-header-json')
        });
    }

    bindEvents() {
        document.querySelectorAll('.tab-btn').forEach((btn) => { btn.onclick = () => this.switchTab(btn.dataset.tab); });
        document.querySelectorAll('[data-body-mode]').forEach((btn) => { btn.onclick = () => { this.setBodyMode(btn.dataset.bodyMode); this.scheduleSave(); }; });
        document.querySelectorAll('[data-header-mode]').forEach((btn) => { btn.onclick = () => runToggleHeaderMode(this, btn.dataset.headerMode); });
        document.querySelectorAll('[data-res-tab]').forEach((btn) => { btn.onclick = () => this.switchResTab(btn.dataset.resTab); });
        this.btnAddKv.onclick = () => this.appendKvRow(this.kvList);
        this.btnAddFile.onclick = () => appendFileInputRow(this.fileList, 'file');
        this.btnAddHeader.onclick = () => this.appendKvRow(this.headerList);
        this.btnFmtHeaderJson.onclick = () => runFormatJson(this.headerJson, () => this.scheduleSave());
        this.btnFmtJson.onclick = () => runFormatJson(this.reqJson, () => this.scheduleSave());
        document.getElementById('btn-fill-mock').onclick = () => runFillRequestMock(this);
        document.getElementById('btn-mock-resp').onclick = () => runFillResponseMock(this);
        document.getElementById('btn-set-token').onclick = () => runExtractToken(this, this.onGlobalHeadersChanged);
        document.getElementById('btn-gen-ts').onclick = () => runOpenGeneratedTs(this);
        document.getElementById('btn-copy-curl').onclick = () => runCopyCurl(this);
        document.getElementById('btn-copy-axios').onclick = () => runCopyAxios(this);
        document.getElementById('btn-copy-url').onclick = () => copyToClipboard(this.getFullPreviewUrl(), '完整请求地址已复制');
        document.getElementById('btn-export-md').onclick = () => this.currentEp && exportEndpointMarkdown(this.currentEp);
        document.getElementById('btn-reset-draft').onclick = () => this.resetCurrentDraft();
        document.getElementById('btn-copy-resp').onclick = () => {
            if (!this.lastResponse?.text) return showToast('暂无可复制的响应内容');
            copyToClipboard(this.lastResponse.text, '响应内容已复制');
        };
        document.getElementById('btn-history').onclick = (e) => { e.stopPropagation(); runToggleHistory(this); };

        this.reqMethod.onchange = () => { this.syncMethodColor(); this.updateUrlPreview(); this.scheduleSave(); };
        this.reqUrl.oninput = () => { this.updateUrlPreview(); this.scheduleSave(); };
        this.reqJson.oninput = () => this.scheduleSave();
        this.headerJson.oninput = () => this.scheduleSave();
        this.btnSend.onclick = () => this.sendCurrentRequest();
        document.addEventListener('click', () => this.historyPopover.classList.add('hidden'));
    }
    selectEndpoint(ep, ignoreDraft = false) {
        this.currentEp = ep;
        this.emptyEl.classList.add('hidden');
        this.stageEl.classList.remove('hidden');

        const epKey = getEndpointKey(ep);
        const draft = ignoreDraft ? null : getEndpointDraft(epKey);
        const defaultMethod = normalizeMethod(ep.method);

        this.titleEl.textContent = extractFirstLine(ep.description, ep.function || ep.path);
        this.beanTag.textContent = ep.bean ? `${ep.bean}.${ep.function}()` : '';
        this.reqMethod.value = draft?.method || defaultMethod;
        this.syncMethodColor();
        this.reqUrl.value = draft?.url || resolveUrl(this.getHost(), ep.path || ep.url);

        this.kvList.innerHTML = '';
        this.headerList.innerHTML = '';
        this.fileList.innerHTML = '';
        const parsedParams = parseDetailedParams(ep.requestParamsDetailed);
        const kvSource = draft?.kvPairs?.length
            ? draft.kvPairs
            : parsedParams.filter((p) => p.location !== 'Body' && p.location !== 'File').map((p) => ({ key: p.name, value: '', placeholder: p.desc }));
        kvSource.forEach((p) => this.appendKvRow(this.kvList, p.key, p.value, p.placeholder));
        if (!this.kvList.children.length) this.appendKvRow(this.kvList);

        const fileParams = parsedParams.filter((p) => p.location === 'File');
        (fileParams.length ? fileParams : [{ name: 'file' }]).forEach((f) => appendFileInputRow(this.fileList, f.name));

        (draft?.headers || []).forEach((h) => this.appendKvRow(this.headerList, h.key, h.value, 'Header 值'));
        this.headerJson.value = kvListToJson(draft?.headers || []);
        runToggleHeaderMode(this, 'kv', true);
        this.reqJson.value = draft?.jsonBody ?? (ep.bodyTemplate || '');
        const defaultMode = ep.paramType === 'MULTIPART' ? 'multipart' : (ep.paramType === 'JSON' && defaultMethod !== 'GET' ? 'json' : 'form');
        this.setBodyMode(draft?.bodyMode || defaultMode);
        this.docContent.innerHTML = buildEndpointDocHtml(ep);

        if (draft?.lastResponse) {
            this.renderResponse(draft.lastResponse);
            this.saveStatus.textContent = '已恢复本地记录';
        } else {
            this.resetResponse();
            this.saveStatus.textContent = draft ? '已恢复本地草稿' : '';
        }
        this.updateGlobalHeaderHint();
        this.updateUrlPreview();
    }

    syncHostChange() {
        if (!this.currentEp) return;
        const draft = getEndpointDraft(getEndpointKey(this.currentEp));
        if (!draft?.url) {
            this.reqUrl.value = resolveUrl(this.getHost(), this.currentEp.path || this.currentEp.url);
        }
        this.updateGlobalHeaderHint();
        this.updateUrlPreview();
    }

    updateGlobalHeaderHint() {
        const count = Object.keys(parseHeadersText(getGlobalHeadersRaw())).length;
        this.globalHeaderHint.textContent = count > 0 ? `全局 Header +${count}` : '';
    }

    getFullPreviewUrl() {
        const { targetUrl } = buildFinalRequestUrl({
            method: this.reqMethod.value,
            url: this.reqUrl.value.trim(),
            kvPairs: this.collectKv(this.kvList)
        });
        return targetUrl.startsWith('/') ? `${window.location.origin}${targetUrl}` : targetUrl;
    }

    updateUrlPreview() {
        const full = this.getFullPreviewUrl();
        this.resolvedPreview.textContent = `实际请求地址：${full}`;
        this.resolvedPreview.title = full;
    }

    scheduleSave() {
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.persistDraft(), 350);
    }

    persistDraft() {
        if (!this.currentEp) return;
        const epKey = getEndpointKey(this.currentEp);
        saveEndpointDraft(epKey, {
            method: this.reqMethod.value,
            url: this.reqUrl.value.trim(),
            bodyMode: this.bodyMode,
            jsonBody: this.reqJson.value,
            kvPairs: this.collectKv(this.kvList),
            headers: this.collectHeaderPairs(),
            lastResponse: this.lastResponse
        });
        const now = new Date().toTimeString().slice(0, 5);
        this.saveStatus.textContent = `已保存 ${now}`;
        if (this.onDraftChanged) this.onDraftChanged();
    }

    resetCurrentDraft() {
        if (!this.currentEp) return;
        deleteEndpointDraft(getEndpointKey(this.currentEp));
        this.selectEndpoint(this.currentEp, true);
        if (this.onDraftChanged) this.onDraftChanged();
        showToast('已重置为接口默认模板');
    }
    syncMethodColor() {
        this.reqMethod.className = `method-select m-${this.reqMethod.value}`;
    }
    switchResTab(tab) {
        const isHeaders = tab === 'headers';
        this.resBody.classList.toggle('hidden', isHeaders);
        this.resHeaders.classList.toggle('hidden', !isHeaders);
        document.querySelectorAll('[data-res-tab]').forEach((b) => b.classList.toggle('active', b.dataset.resTab === tab));
    }
    switchTab(tab) {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        ['params', 'headers', 'docs'].forEach((n) => document.getElementById(`tab-${n}`).classList.toggle('hidden', n !== tab));
    }
    setBodyMode(mode) {
        this.bodyMode = ['json', 'multipart'].includes(mode) ? mode : 'form';
        const isJson = this.bodyMode === 'json';
        const isFile = this.bodyMode === 'multipart';
        this.kvSection.classList.toggle('hidden', isJson);
        this.jsonSection.classList.toggle('hidden', !isJson);
        this.fileSection.classList.toggle('hidden', !isFile);
        this.btnAddKv.classList.toggle('hidden', isJson);
        this.btnAddFile.classList.toggle('hidden', !isFile);
        this.btnFmtJson.classList.toggle('hidden', !isJson);
        if (this.paramsLabel) this.paramsLabel.textContent = isJson ? 'JSON 请求体' : (isFile ? '文件上传' : '请求参数');
        document.querySelectorAll('[data-body-mode]').forEach((btn) => btn.classList.toggle('active', btn.dataset.bodyMode === this.bodyMode));
    }

    collectHeaderPairs() {
        if (this.headerMode === 'json') {
            return Object.entries(parseHeadersText(this.headerJson.value)).map(([key, value]) => ({ key, value }));
        }
        return this.collectKv(this.headerList);
    }

    appendKvRow(container, key = '', value = '', placeholder = '参数值') {
        const row = document.createElement('div');
        row.className = 'kv-row';
        row.innerHTML = `<input class="kv-input mono" data-role="key" placeholder="参数名" value="${escapeHtml(key)}"><input class="kv-input mono" data-role="val" placeholder="${escapeHtml(placeholder || '参数值')}" value="${escapeHtml(value)}"><button class="btn btn-ghost btn-icon btn-sm" type="button">×</button>`;
        row.querySelectorAll('input').forEach((inp) => {
            inp.oninput = () => { this.updateUrlPreview(); this.scheduleSave(); };
        });
        row.querySelector('button').onclick = () => { row.remove(); this.updateUrlPreview(); this.scheduleSave(); };
        container.appendChild(row);
    }

    collectKv(container) {
        return Array.from(container.querySelectorAll('.kv-row')).map((row) => ({
            key: row.querySelector('[data-role="key"]').value.trim(),
            value: row.querySelector('[data-role="val"]').value.trim()
        })).filter((pair) => pair.key);
    }

    async sendCurrentRequest() {
        if (this.sending || !this.reqUrl.value.trim()) return;
        this.sending = true;
        this.btnSend.disabled = true;
        const sendLabel = this.btnSend.querySelector('span');
        if (sendLabel) sendLabel.textContent = '发送中...';
        const method = this.reqMethod.value;
        const url = this.reqUrl.value.trim();
        const kvPairs = this.collectKv(this.kvList);
        const { targetUrl } = buildFinalRequestUrl({ method, url, kvPairs });
        const missingPath = targetUrl.match(/\{([^}]+)\}/);
        if (missingPath) {
            this.sending = false;
            this.btnSend.disabled = false;
            if (sendLabel) sendLabel.textContent = '发送';
            return showToast(`请先在参数中填写路径变量 {${missingPath[1]}}`);
        }
        const customHeaders = Object.fromEntries(this.collectHeaderPairs().map((h) => [h.key, h.value]));

        try {
            const res = await sendApiRequest({ method, url, customHeaders, bodyMode: this.bodyMode, jsonBody: this.reqJson.value, kvPairs, filePairs: collectFileInputRows(this.fileList) });
            this.renderResponse(res);
            if (this.currentEp?.path) responseStore.set(this.currentEp.path, res.text);
            pushHistory({ method, url, bodyMode: this.bodyMode, jsonBody: this.reqJson.value, kvPairs });
            this.persistDraft();
        } finally {
            this.sending = false;
            this.btnSend.disabled = false;
            if (sendLabel) sendLabel.textContent = '发送';
        }
    }

    renderResponse(res) {
        this.lastResponse = res;
        this.resStatus.className = `status-pill ${res.ok ? 'status-ok' : 'status-err'}`;
        this.resStatus.textContent = res.status ? `${res.status} ${res.statusText || ''}`.trim() : 'Network Error';
        this.resTime.textContent = `${res.duration} ms`;
        this.resSize.textContent = formatBytes(res.size);
        this.resBody.innerHTML = res.isJson ? highlightJson(res.text) : escapeHtml(res.text || '(空响应)');
        const hasHdr = res.headers && Object.keys(res.headers).length;
        this.resHeaders.innerHTML = hasHdr ? highlightJson(JSON.stringify(res.headers, null, 2)) : '暂无响应头信息。';
    }
    resetResponse() {
        this.lastResponse = null;
        this.resStatus.className = 'status-pill status-idle';
        this.resStatus.textContent = '待发送';
        this.resTime.textContent = '0 ms'; this.resSize.textContent = '0 B';
        this.resBody.textContent = '点击「发送」或按 ⌘+Enter 发起请求，响应结果将自动保存并在此展示。';
        this.resHeaders.textContent = '暂无响应头信息。';
    }
}
