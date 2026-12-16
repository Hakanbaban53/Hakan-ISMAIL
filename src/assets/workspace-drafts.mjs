// Drafts are scoped to this document, never written to browser storage.
export const privateTools = new Set(['hash', 'jwt', 'random', 'url', 'headers']);
const fields = scope => [...scope.querySelectorAll(selector)].filter(el => !el.closest('.ux-generated,[data-result-preview]'));
const selector = 'input:not([type=file]):not([type=password]), textarea, select, details';

export function captureDraft(scope, tool) {
    if (privateTools.has(tool)) return null;
    const values = fields(scope).map(el => {
        if (el.tagName === 'DETAILS') return el.open;
        if (['checkbox', 'radio'].includes(el.type)) return el.checked;
        return el.value;
    });
    return values.reduce((sum,value)=>sum+(typeof value==='string'?value.length:0),0)<=1000000 ? values : null;
}

export function restoreDraft(scope, draft) {
    if (!draft) return false;
    const controls = fields(scope);
    if (controls.length !== draft.length) return false;
    controls.forEach((el, i) => {
        if (el.tagName === 'DETAILS') el.open = draft[i];
        else if (['checkbox', 'radio'].includes(el.type)) el.checked = draft[i];
        else el.value = draft[i];
    });
    return true;
}
