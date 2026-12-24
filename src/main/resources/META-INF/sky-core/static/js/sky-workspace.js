/**
 * Sky Core 统一调试工作台
 * 集成一体化请求地址栏、实时完整 URL 预览、自动持久化草稿与响应恢复
 */
import {
    buildEndpointDocHtml, copyToClipboard, escapeHtml, extractFirstLine,
    formatBytes, highlightJson, kvListToJson, normalizeMethod, parseDetailedParams,
    parseHeadersText, resolveUrl, showToast
} from './sky-utils.js?v=61';
import { buildFinalRequestUrl, exportEndpointMarkdown, responseStore, sendApiRequest } from './sky-client.js?v=61';
import {
    deleteEndpointDraft, getEndpointDraft, getEndpointKey,
    getGlobalHeadersRaw, pushHistory, saveEndpointDraft
} from './sky-storage.js?v=61';
import {
    appendFileInputRow, bindClickCopyJsonValue, bindTabIndent, collectFileInputRows,
    jumpToNextSearchMark, runCopyAxios, runCopyCurl, runExtractToken, runFillRequestMock,
    runFillResponseMock, runFormatJson, runOpenGeneratedTs, runSearchResponse,
    runSyncBodyMode, runSyncMethodProtocol, runToggleHeaderMode, runToggleHistory
} from './sky-actions.js?v=61';
import { bindCurlPaste, renderBinaryResponse } from './sky-enhance.js?v=61';
import { mountJsonEditor, renderActualRequest } from './sky-editor.js?v=61';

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
        this.abortCtrl = null;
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
            resTime: $('res-time'), resSize: $('res-size'), resBody: $('res-body'), resHeaders: $('res-headers'),
            resRequest: $('res-request'), historyPopover: $('history-popover'), paramsLabel: $('params-section-label'),
            btnAddKv: $('btn-add-kv'), btnAddFile: $('btn-add-file'), btnFmtJson: $('btn-format-json'),
            btnMinifyJson: $('btn-minify-json'), headerJson: $('header-json'), btnAddHeader: $('btn-add-header'),
            btnFmtHeaderJson: $('btn-format-header-json'), resSearch: $('res-search'), resSearchCount: $('res-search-count')
        });
        this.reqJsonEditor = mountJsonEditor(this.reqJson);
        this.headerJsonEditor = mountJsonEditor(this.headerJson);
    }

    bindEvents() {
        document.querySelectorAll('.tab-btn').forEach((btn) => { btn.onclick = () => this.switchTab(btn.dataset.tab); });
        document.querySelectorAll('[data-body-mode]').forEach((btn) => { btn.onclick = () => runSyncBodyMode(this, btn.dataset.bodyMode); });
        document.querySelectorAll('[data-header-mode]').forEach((btn) => { btn.onclick = () => runToggleHeaderMode(this, btn.dataset.headerMode); });
        document.querySelectorAll('[data-res-tab]').forEach((btn) => { btn.onclick = () => this.switchResTab(btn.dataset.resTab); });
        this.btnAddKv.onclick = () => this.appendKvRow(this.kvList);
        this.btnAddFile.onclick = () => appendFileInputRow(this.fileList, 'file');
        this.btnAddHeader.onclick = () => this.appendKvRow(this.headerList);
        this.btnFmtHeaderJson.onclick = () => runFormatJson(this.headerJson, () => this.scheduleSave());
        this.btnFmtJson.onclick = () => runFormatJson(this.reqJson, () => this.scheduleSave());
        if (this.btnMinifyJson) this.btnMinifyJson.onclick = () => this.reqJsonEditor?.minify();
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

        this.reqMethod.onchange = () => { this.syncMethodColor(); runSyncMethodProtocol(this); this.updateUrlPreview(); this.scheduleSave(); };
        this.reqUrl.oninput = () => { this.updateUrlPreview(); this.scheduleSave(); };
        this.reqJson.oninput = () => this.scheduleSave();
        this.headerJson.oninput = () => this.scheduleSave();
        bindTabIndent(this.reqJson); bindTabIndent(this.headerJson);
        bindClickCopyJsonValue(this.resBody);
        bindCurlPaste(this);
        this.btnSend.onclick = () => this.sendCurrentRequest();
        if (this.resSearch) {
            this.resSearch.oninput = () => runSearchResponse(this, this.resSearch.value);
            this.resSearch.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); jumpToNextSearchMark(this); } };
        }
        document.addEventListener('click', () => this.historyPopover.classList.add('hidden'));
    }
    selectEndpoint(ep, ignoreDraft = false) {
        this.currentEp = ep;
        if (this.resSearch) this.resSearch.value = '';
        if (this.resSearchCount) this.resSearchCount.textContent = '';
        this.resSearchIdx = -1;
        this.emptyEl.classList.add('hidden'); this.stageEl.classList.remove('hidden');

        const epKey = getEndpointKey(ep);
        const draft = ignoreDraft ? null : getEndpointDraft(epKey);
        const defaultMethod = normalizeMethod(ep.method);
        this.titleEl.textContent = extractFirstLine(ep.description, ep.function || ep.path);
        this.beanTag.textContent = ep.bean ? `${ep.bean}.${ep.function}()` : '';
        // Method 与 URL 始终以接口自身定义为准，避免旧脏草稿导致接口串台
        this.reqMethod.value = defaultMethod;
        this.syncMethodColor();
        this.reqUrl.value = resolveUrl(ep._serviceHost || ep._serviceUrl || this.getHost(), ep.path || ep.url);

        this.kvList.innerHTML = '<div class="kv-table-head"><span></span><span>参数名</span><span>参数值</span><span></span></div>';
        this.headerList.innerHTML = '';
        this.fileList.innerHTML = '';
        const parsedParams = parseDetailedParams(ep.requestParamsDetailed);
        const paramMetaMap = new Map(parsedParams.map((p) => [p.name, p]));
        const kvSource = draft?.kvPairs?.length
            ? draft.kvPairs.map((p) => ({ ...p, value: p.value === '{}' ? '' : p.value }))
            : parsedParams
                .filter((p) => !['Body', 'File', 'Header'].includes(p.location))
                .map((p) => ({ key: p.name, value: p.defaultValue || '', placeholder: (p.required ? '* 必填 · ' : '') + p.desc }));
        kvSource.forEach((p) => this.appendKvRow(this.kvList, p.key, p.value, p.placeholder, p.enabled !== false, paramMetaMap.get(p.key)));
        if (this.kvList.querySelectorAll('.kv-item').length === 0) this.appendKvRow(this.kvList);
        const fileParams = parsedParams.filter((p) => p.location === 'File');
        (fileParams.length ? fileParams : [{ name: 'file' }]).forEach((f) => appendFileInputRow(this.fileList, f.name));
        const headerSource = draft?.headers?.length ? draft.headers : parsedParams
            .filter((p) => p.location === 'Header').map((p) => ({ key: p.name, value: p.defaultValue || '' }));
        headerSource.forEach((h) => this.appendKvRow(this.headerList, h.key, h.value, 'Header 值', h.enabled !== false));
        this.headerJson.value = kvListToJson(draft?.headers || []);
        this.headerJsonEditor?.sync();
        runToggleHeaderMode(this, 'kv', true);
        this.reqJson.value = draft?.jsonBody ?? (ep.bodyTemplate || '');
        this.reqJsonEditor?.sync();
        const defaultMode = defaultMethod === 'GET' ? 'form' : (ep.paramType === 'MULTIPART' ? 'multipart' : (ep.paramType === 'JSON' ? 'json' : 'form'));
        this.setBodyMode(defaultMethod === 'GET' ? 'form' : (draft?.bodyMode || defaultMode));
        runSyncMethodProtocol(this);
        this.docContent.innerHTML = buildEndpointDocHtml(ep);
        if (draft?.lastResponse) { this.renderResponse(draft.lastResponse); this.saveStatus.textContent = '已恢复本地记录'; }
        else { this.resetResponse(); this.saveStatus.textContent = draft ? '已恢复本地草稿' : ''; }
        this.updateGlobalHeaderHint(); this.updateUrlPreview();
    }
    syncHostChange() {
        if (!this.currentEp) return;
        this.reqUrl.value = resolveUrl(this.currentEp._serviceHost || this.currentEp._serviceUrl || this.getHost(), this.currentEp.path || this.currentEp.url);
        this.updateGlobalHeaderHint(); this.updateUrlPreview();
    }

    updateGlobalHeaderHint() {
        const count = Object.keys(parseHeadersText(getGlobalHeadersRaw())).length;
        this.globalHeaderHint.textContent = count > 0 ? `全局 Header +${count}` : '';
    }
    getFullPreviewUrl() {
        const { targetUrl } = buildFinalRequestUrl({ method: this.reqMethod.value, url: this.reqUrl.value.trim(), kvPairs: this.collectKv(this.kvList) });
        return targetUrl.startsWith('/') ? `${window.location.origin}${targetUrl}` : targetUrl;
    }
    updateUrlPreview() {
        const full = this.getFullPreviewUrl();
        const activeCount = this.collectKv(this.kvList).length;
        this.resolvedPreview.innerHTML = `<span class="kv-loc-tag" style="margin-right:6px;">${escapeHtml(this.reqMethod.value)}</span>${escapeHtml(full)}${activeCount ? ` <span style="color:var(--text-muted);">(${activeCount} 参数)</span>` : ''}`;
        this.resolvedPreview.title = full;
    }
    scheduleSave() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.persistDraft(), 350); }
    persistDraft() {
        if (!this.currentEp) return;
        const safeResp = this.lastResponse?.isBinary ? { ...this.lastResponse, blobUrl: '' } : this.lastResponse;
        saveEndpointDraft(getEndpointKey(this.currentEp), {
            method: this.reqMethod.value, url: this.reqUrl.value.trim(), bodyMode: this.bodyMode,
            jsonBody: this.reqJson.value, kvPairs: this.collectKv(this.kvList, true),
            headers: this.collectHeaderPairs(true), lastResponse: safeResp
        });
        this.saveStatus.textContent = `已保存 ${new Date().toTimeString().slice(0, 5)}`;
        if (this.onDraftChanged) this.onDraftChanged();
    }
    resetCurrentDraft() {
        if (!this.currentEp) return;
        deleteEndpointDraft(getEndpointKey(this.currentEp));
        this.selectEndpoint(this.currentEp, true);
        if (this.onDraftChanged) this.onDraftChanged();
        showToast('已重置为接口默认模板');
    }
    syncMethodColor() { this.reqMethod.className = `method-select m-${this.reqMethod.value}`; }
    switchResTab(tab) {
        this.resBody.classList.toggle('hidden', tab !== 'body');
        this.resHeaders.classList.toggle('hidden', tab !== 'headers');
        if (this.resRequest) this.resRequest.classList.toggle('hidden', tab !== 'request');
        document.querySelectorAll('[data-res-tab]').forEach((b) => b.classList.toggle('active', b.dataset.resTab === tab));
    }
    switchTab(tab) {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        ['params', 'headers', 'docs'].forEach((n) => document.getElementById(`tab-${n}`).classList.toggle('hidden', n !== tab));
    }
    setBodyMode(mode) {
        this.bodyMode = ['json', 'multipart'].includes(mode) ? mode : 'form';
        const isJson = this.bodyMode === 'json', isFile = this.bodyMode === 'multipart';
        this.kvSection.classList.toggle('hidden', isJson); this.jsonSection.classList.toggle('hidden', !isJson);
        this.fileSection.classList.toggle('hidden', !isFile); this.btnAddKv.classList.toggle('hidden', isJson);
        this.btnAddFile.classList.toggle('hidden', !isFile); this.btnFmtJson.classList.toggle('hidden', !isJson);
        if (this.btnMinifyJson) this.btnMinifyJson.classList.toggle('hidden', !isJson);
        if (this.paramsLabel) this.paramsLabel.textContent = isJson ? 'JSON 请求体' : (isFile ? '文件上传' : '请求参数');
        document.querySelectorAll('[data-body-mode]').forEach((btn) => btn.classList.toggle('active', btn.dataset.bodyMode === this.bodyMode));
        if (isJson) this.reqJsonEditor?.sync();
    }

    collectHeaderPairs(includeDisabled = false) {
        if (this.headerMode === 'json') return Object.entries(parseHeadersText(this.headerJson.value)).map(([key, value]) => ({ key, value, enabled: true }));
        return this.collectKv(this.headerList, includeDisabled);
    }

    appendKvRow(container, key = '', value = '', placeholder = '参数值', enabled = true, meta = null) {
        const item = document.createElement('div');
        item.className = `kv-item${enabled ? '' : ' kv-disabled'}`;
        const metaHtml = meta ? `<div class="kv-meta-row"><span class="kv-loc-tag${meta.location === 'Path' ? ' is-path' : ''}">${escapeHtml(meta.location || 'Query')}</span><span class="type-pill">${escapeHtml(meta.type || 'String')}</span>${meta.required ? '<span class="kv-req-tag">* 必填</span>' : ''}<span class="kv-desc-text" title="${escapeHtml(meta.desc || '')}">${escapeHtml(meta.desc || '')}</span></div>` : '';
        item.innerHTML = `<div class="kv-row"><input class="kv-check" type="checkbox" data-role="enabled" ${enabled ? 'checked' : ''} title="勾选启用"><input class="kv-input mono" data-role="key" placeholder="参数名" value="${escapeHtml(key)}"><input class="kv-input mono" data-role="val" placeholder="${escapeHtml(placeholder || '参数值')}" value="${escapeHtml(value)}"><button class="btn btn-ghost btn-icon btn-sm" type="button">×</button></div>${metaHtml}`;
        const chk = item.querySelector('[data-role="enabled"]');
        chk.onchange = () => { item.classList.toggle('kv-disabled', !chk.checked); this.updateUrlPreview(); this.scheduleSave(); };
        item.querySelectorAll('.kv-input').forEach((inp) => { inp.oninput = () => { this.updateUrlPreview(); this.scheduleSave(); }; });
        item.querySelector('button').onclick = () => { item.remove(); this.updateUrlPreview(); this.scheduleSave(); };
        container.appendChild(item);
    }

    collectKv(container, includeDisabled = false) {
        return Array.from(container.querySelectorAll('.kv-row')).map((row) => ({
            enabled: row.querySelector('[data-role="enabled"]')?.checked !== false,
            key: row.querySelector('[data-role="key"]').value.trim(),
            value: row.querySelector('[data-role="val"]').value.trim()
        })).filter((pair) => pair.key && (includeDisabled || pair.enabled));
    }

    async sendCurrentRequest() {
        if (this.sending) {
            if (this.abortCtrl) this.abortCtrl.abort();
            return;
        }
        if (!this.reqUrl.value.trim()) return;
        const method = this.reqMethod.value;
        const url = this.reqUrl.value.trim();
        const kvPairs = this.collectKv(this.kvList);
        const { targetUrl } = buildFinalRequestUrl({ method, url, kvPairs });
        const missingPath = targetUrl.match(/\{([^}]+)\}/);
        if (missingPath) return showToast(`请先在参数中填写路径变量 {${missingPath[1]}}`);

        this.sending = true;
        this.abortCtrl = new AbortController();
        const sendLabel = this.btnSend.querySelector('span');
        if (sendLabel) sendLabel.textContent = '取消';
        this.btnSend.classList.add('btn-cancel-req');
        const customHeaders = Object.fromEntries(this.collectHeaderPairs().map((h) => [h.key, h.value]));

        try {
            const res = await sendApiRequest({ method, url, serviceHeaders: this.currentEp?._serviceHeaders || '', customHeaders, bodyMode: this.bodyMode, jsonBody: this.reqJson.value, kvPairs, filePairs: collectFileInputRows(this.fileList), signal: this.abortCtrl.signal });
            this.renderResponse(res);
            if (this.currentEp?.path) responseStore.set(this.currentEp.path, res.text);
            if (res.statusText !== 'Canceled') pushHistory({ method, url, bodyMode: this.bodyMode, jsonBody: this.reqJson.value, kvPairs });
            this.persistDraft();
        } finally {
            this.sending = false;
            this.abortCtrl = null;
            this.btnSend.classList.remove('btn-cancel-req');
            if (sendLabel) sendLabel.textContent = '发送';
        }
    }

    renderResponse(res) {
        if (this.lastResponse?.blobUrl && this.lastResponse.blobUrl !== res.blobUrl) URL.revokeObjectURL(this.lastResponse.blobUrl);
        this.lastResponse = res;
        this.resStatus.className = `status-pill ${res.ok ? 'status-ok' : 'status-err'}`;
        this.resStatus.textContent = res.status ? `${res.status} ${res.statusText || ''}`.trim() : 'Network Error';
        this.resTime.textContent = `${res.duration} ms`; this.resSize.textContent = formatBytes(res.size);
        if (res.isBinary) {
            renderBinaryResponse(this.resBody, res);
        } else {
            this.resBody.innerHTML = res.isJson ? highlightJson(res.text) : escapeHtml(res.text || '(空响应)');
            if (this.resSearch && this.resSearch.value.trim()) runSearchResponse(this, this.resSearch.value);
        }
        const hasHdr = res.headers && Object.keys(res.headers).length;
        this.resHeaders.innerHTML = hasHdr ? highlightJson(JSON.stringify(res.headers, null, 2)) : '暂无响应头信息。';
        renderActualRequest(this.resRequest, res.actualRequest || null);
    }
    resetResponse() {
        this.lastResponse = null;
        this.resSearchIdx = -1;
        if (this.resSearchCount) this.resSearchCount.textContent = '';
        this.resStatus.className = 'status-pill status-idle'; this.resStatus.textContent = '待发送';
        this.resTime.textContent = '0 ms'; this.resSize.textContent = '0 B';
        this.resBody.textContent = '点击「发送」或按 ⌘+Enter 发起请求，响应结果将自动保存并在此展示。';
        this.resHeaders.textContent = '暂无响应头信息。';
        renderActualRequest(this.resRequest, null);
    }
}
