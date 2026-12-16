import { browserLanguage, translateKey } from './lib/i18n.mjs';

// Move the existing primary button, rather than adding a second action or handler.
export function bindToolLayout(scope, primary, signal) {
    const layout = scope.querySelector('.tool-layout');
    if (!layout) return;
    const mobile = matchMedia('(max-width:760px)');
    const tabs = document.createElement('div');
    tabs.className = 'tool-view-tabs';
    tabs.setAttribute('role', 'group');
    const buttons = ["common.input", "common.result"].map((label, index) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'btn';
        button.dataset.view = index ? 'result' : 'input';
        button.dataset.label = label;
        button.addEventListener('click', () => select(button.dataset.view), {signal});
        tabs.append(button);
        return button;
    });
    function labels() {
        const lang = browserLanguage();
        tabs.setAttribute('aria-label', translateKey("labels.tool-view", lang));
        for (const button of buttons) button.textContent = translateKey(button.dataset.label, lang);
    }
    function select(view, scroll = true) {
        layout.dataset.view = view;
        scope.dataset.toolView = view;
        for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.view === view));
        if (scroll && mobile.matches) tabs.scrollIntoView({block: 'start', behavior: 'instant'});
    }
    labels(); select('input', false);
    layout.before(tabs);
    const bar = document.createElement('div');
    bar.className = 'tool-action-bar';
    const status = scope.querySelector('#status');
    bar.append(status);
    const cancel = scope.querySelector('#cancel-regex');
    if (cancel) bar.append(cancel);
    if (primary) {
        const oldActions = primary.parentElement;
        primary.dataset.primaryAction = '';
        bar.append(primary);
        if (!oldActions.children.length && oldActions.classList.contains('actions')) oldActions.hidden = true;
        primary.addEventListener('click', () => {
            if (mobile.matches) {
                select('result');
                // Focus cannot remain on a button that disappears in the result view.
                buttons[1].focus({preventScroll: true});
            }
        }, {signal});
    }
    layout.after(bar);
    document.addEventListener('site:language', labels, {signal});
}
