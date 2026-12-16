import { registerLocale } from './locale-ui.mjs';
import { captureDraft, restoreDraft } from './workspace-drafts.mjs';
import { translateKey } from './lib/i18n.mjs';

// The catalog remains mounted. Only the selected tool's existing static template
// is instantiated. No network request, router framework or duplicated handlers.
export function initWorkspace() {
    const catalog = document.querySelector('#tool-catalog');
    if (!catalog) return;
    const workspace = document.querySelector('#tool-workspace');
    const content = document.querySelector('#workspace-content');
    const back = document.querySelector('#workspace-back');
    const main = document.querySelector('main');
    const title = document.querySelector('#workspace-title');
    const templates = new Map([...document.querySelectorAll('[data-workspace-tool]')].map(el => [el.dataset.workspaceTool, el]));
    const catalogURL = new URL(location.href);
    if (!['http:', 'https:'].includes(catalogURL.protocol)) return; // Static/offline document fallback.
    const links = [...document.querySelectorAll('[data-tool-card],[data-quick-tool]')];
    // Relative links must continue to resolve against the catalog after pushState.
    for (const link of document.querySelectorAll('a[href]')) {
        if (!link.getAttribute('href').startsWith('#')) link.href = link.href;
    }
    const toolURLs = new Map(links.filter(el => el.hasAttribute('data-tool-card')).map(el => [el.dataset.toolId, el.href]));
    let selected = null, teardown = null, releaseLocale = null, generation = 0, focusBefore = null, scrollBefore = 0;

    const drafts = new Map();
    function releaseTool() {
        if (selected) {
            const draft = captureDraft(content, selected);
            if (draft) drafts.set(selected, draft); else drafts.delete(selected);
        }
        teardown?.(); releaseLocale?.(); teardown = releaseLocale = null;
    }
    function showCatalog() {
        generation++;
        releaseTool();
        content.replaceChildren();
        delete content.dataset.toolView;
        workspace.hidden = true;
        delete workspace.dataset.entering;
        catalog.hidden = false;
        document.body.classList.remove('workspace-active');
        delete document.body.dataset.tool;
        selected = null;
        back.hidden = title.hidden = true;
        document.title = translateKey("pages.tools.title", document.documentElement.lang);
        main.scrollTop = 0;
        window.scrollTo(0, scrollBefore);
        const visible = focusBefore?.isConnected && focusBefore.getClientRects().length;
        (visible ? focusBefore : document.querySelector('#tool-search'))?.focus({preventScroll: true});
        focusBefore = null;
    }
    async function showTool(id, source) {
        if (!templates.has(id)) return;
        const ticket = ++generation;
        if (!selected) {
            focusBefore = source?.closest('[data-tool-card]') || links.find(el => el.dataset.toolId === id) || document.activeElement;
            scrollBefore = window.scrollY;
        }
        releaseTool();
        selected = id;
        content.replaceChildren(templates.get(id).content.cloneNode(true));
        const restored = restoreDraft(content, drafts.get(id));
        releaseLocale = registerLocale(content);
        catalog.hidden = true;
        workspace.hidden = false;
        document.body.classList.add('workspace-active');
        document.body.dataset.tool = id;
        workspace.dataset.entering = '';
        main.scrollTop = 0;
        const heading = content.querySelector('h1');
        back.hidden = title.hidden = false;
        title.textContent = heading.textContent;
        document.title = translateKey(`tools.${id}.page-title`);
        heading.focus({preventScroll: true});
        document.dispatchEvent(new Event('site:workspace'));
        try {
            const { mountTool } = await import('./tool-ui.js');
            if (ticket !== generation) return;
            teardown = mountTool(content, id, {restored});
        } catch (error) {
            if (ticket !== generation) return;
            showCatalog();
            location.assign(toolURLs.get(id)); // Keep standalone route as a fallback.
        }
    }
    function open(id, source) {
        if (!toolURLs.has(id)) return;
        if (id === selected) return;
        const state = {workspaceTool: id};
        try {
            if (selected) history.replaceState(state, '', toolURLs.get(id));
            else history.pushState(state, '', toolURLs.get(id));
        } catch { location.assign(toolURLs.get(id)); return; }
        showTool(id, source);
    }
    function close() {
        if (!selected) return;
        if (history.state?.workspaceTool === selected) history.back();
        else { history.replaceState(null, '', catalogURL); showCatalog(); }
    }
    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('[data-tool-card],[data-quick-tool]');
        if (link && !link.target && !link.hasAttribute('download')) {
            const id = link.dataset.toolId || link.dataset.quickTool;
            if (!templates.has(id)) return;
            event.preventDefault();
            document.querySelector('#quick-access')?.close();
            open(id, link);
        }
    });
    back.addEventListener('click', close);
    workspace.addEventListener('animationend', () => { delete workspace.dataset.entering; });
    document.addEventListener('keydown', event => {
        if (!selected || event.defaultPrevented || event.key !== 'Escape' || document.querySelector('#quick-access')?.open || document.querySelector('.language-switch')?.open) return;
        // Escape must not dismiss a tool while editing text or picking a value.
        if (event.target.closest('input,textarea,select,[contenteditable]')) return;
        event.preventDefault(); close();
    });
    addEventListener('pagehide', () => drafts.clear());
    addEventListener('popstate', () => {
        const id = history.state?.workspaceTool;
        if (templates.has(id) && location.href === toolURLs.get(id)) showTool(id);
        else if (selected) showCatalog();
    });
    document.addEventListener('site:language', () => {
        if (selected) {
            title.textContent = content.querySelector('h1').textContent;
            document.title = translateKey(`tools.${selected}.page-title`);
        } else document.title = translateKey("pages.tools.title", document.documentElement.lang);
    });
}
