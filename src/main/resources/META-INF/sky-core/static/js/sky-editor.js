/**
 * Sky Core 原生零依赖 JSON 语法高亮编辑器与「实际请求」渲染模块
 * 采用透明 Textarea 覆盖同步高亮层，保留原生输入法、选中、撤销与 Tab 缩进
 */
import { escapeHtml, highlightJson, showToast } from './sky-utils.js?v=61';

/**
 * 将普通 textarea 增强为带行号、实时语法高亮与 JSON 校验状态条的编辑器
 *
 * @param {HTMLTextAreaElement} textareaEl 目标文本框
 * @returns {{ sync: () => void, minify: () => void } | null}
 */
export function mountJsonEditor(textareaEl) {
    if (!textareaEl || textareaEl.dataset.jsonMounted) return null;
    textareaEl.dataset.jsonMounted = '1';

    const wrap = document.createElement('div');
    wrap.className = 'json-editor-wrap';

    const body = document.createElement('div');
    body.className = 'json-editor-body';

    const gutter = document.createElement('div');
    gutter.className = 'json-gutter mono';
    gutter.setAttribute('aria-hidden', 'true');

    const stage = document.createElement('div');
    stage.className = 'json-editor-stage';

    const pre = document.createElement('pre');
    pre.className = 'json-highlight-layer mono';
    pre.setAttribute('aria-hidden', 'true');

    const statusBar = document.createElement('div');
    statusBar.className = 'json-status-bar mono';

    textareaEl.parentNode.insertBefore(wrap, textareaEl);
    textareaEl.classList.add('json-editor-input');
    stage.appendChild(pre);
    stage.appendChild(textareaEl);
    body.appendChild(gutter);
    body.appendChild(stage);
    wrap.appendChild(body);
    wrap.appendChild(statusBar);

    const sync = () => {
        const val = textareaEl.value || '';
        // 末尾补零宽换行避免最后一行空行与 pre 高度错位
        const displayVal = val.endsWith('\n') ? `${val} ` : (val || ' ');
        pre.innerHTML = highlightJson(displayVal);

        const lineCount = Math.max(1, val.split('\n').length);
        let nums = '';
        for (let i = 1; i <= lineCount; i++) nums += `${i}\n`;
        gutter.textContent = nums;

        const trimmed = val.trim();
        if (!trimmed) {
            statusBar.className = 'json-status-bar mono';
            statusBar.textContent = '空 JSON（支持自动格式化与语法高亮）';
        } else {
            try {
                JSON.parse(trimmed);
                statusBar.className = 'json-status-bar mono is-ok';
                statusBar.textContent = `✓ JSON 合法 · ${lineCount} 行 · ${trimmed.length} 字符`;
            } catch (err) {
                statusBar.className = 'json-status-bar mono is-err';
                statusBar.textContent = `✕ 语法错误：${err.message}`;
            }
        }
    };

    const syncScroll = () => {
        pre.scrollTop = textareaEl.scrollTop;
        pre.scrollLeft = textareaEl.scrollLeft;
        gutter.scrollTop = textareaEl.scrollTop;
    };

    textareaEl.addEventListener('input', () => { sync(); syncScroll(); });
    textareaEl.addEventListener('scroll', syncScroll);
    textareaEl.addEventListener('sky-sync', () => { sync(); syncScroll(); });
    sync();

    return {
        sync: () => { sync(); syncScroll(); },
        minify: () => {
            const raw = textareaEl.value.trim();
            if (!raw) return;
            try {
                textareaEl.value = JSON.stringify(JSON.parse(raw));
                sync();
                textareaEl.dispatchEvent(new Event('input'));
                showToast('JSON 已压缩为单行');
            } catch (e) {
                showToast(`JSON 格式错误: ${e.message}`);
            }
        }
    };
}

/**
 * 渲染响应区「实际请求」透视面板
 *
 * @param {HTMLElement} containerEl 容器节点
 * @param {object|null} req         实际发出的请求快照
 */
export function renderActualRequest(containerEl, req) {
    if (!containerEl) return;
    if (!req) {
        containerEl.innerHTML = '<div class="empty-state" style="padding:28px;"><p>发送请求后将在此展示最终请求地址、合并后的全部请求头与实际请求体。</p></div>';
        return;
    }
    const headersJson = Object.keys(req.headers || {}).length
        ? highlightJson(JSON.stringify(req.headers, null, 2))
        : '<span style="color:var(--text-muted);">无自定义请求头</span>';

    let bodyHtml = '<span style="color:var(--text-muted);">无请求体</span>';
    if (req.body) {
        const trimmed = String(req.body).trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
                bodyHtml = highlightJson(JSON.stringify(JSON.parse(trimmed), null, 2));
            } catch {
                bodyHtml = highlightJson(trimmed);
            }
        } else {
            bodyHtml = escapeHtml(req.body);
        }
    }

    containerEl.innerHTML = `
        <div class="actual-req-card">
            <div class="actual-req-head">
                <span class="method-badge m-${escapeHtml(req.method || 'GET')}">${escapeHtml(req.method || 'GET')}</span>
                <span class="mono actual-req-url" title="${escapeHtml(req.url || '')}">${escapeHtml(req.url || '-')}</span>
            </div>
        </div>
        <div class="actual-req-section">
            <div class="actual-req-title">实际请求头（含全局 Headers 合并）</div>
            <pre class="response-pre actual-req-pre">${headersJson}</pre>
        </div>
        <div class="actual-req-section">
            <div class="actual-req-title">实际请求体（${escapeHtml(req.bodyMode || 'form')}）</div>
            <pre class="response-pre actual-req-pre">${bodyHtml}</pre>
        </div>`;
}
