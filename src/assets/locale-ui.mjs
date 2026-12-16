import { detectLanguage, languages, readPreference, savePreference, languageKey, translateKey, translatePattern } from './lib/i18n.mjs';

// Keep the original DOM nodes. Only initial translatable template text and
// presentation attributes may change; never replace a form or its values.
const records = new Set();
const root = document.documentElement;
const attributes = ['aria-label','title','placeholder','alt','data-empty'];
function collect(scope) {
    const collected = [];
    function capture(read, write, element, localizeValue) {
        const record = {read,write,element,localizeValue,last:read()};
        records.add(record);
        collected.push(record);
    }
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_COMMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const key = /^i18n:([a-z0-9.-]+)$/.exec(node.data)?.[1];
        const text = node.nextSibling;
        if (key && text?.nodeType === Node.TEXT_NODE)
            capture(() => text.data, value => {text.data = value;}, text, lang => translateKey(key,lang));
    }
    for (const attr of attributes) {
        for (const el of scope.querySelectorAll(`[data-i18n-${attr}]`)) {
            const pattern = el.getAttribute(`data-i18n-${attr}`);
            capture(() => el.getAttribute(attr), value => el.setAttribute(attr,value), el, lang => translatePattern(pattern,lang));
        }
    }
    return collected;
}
function translateRecords(items, lang) {
    for (const record of items) {
        if (!record.element.isConnected || record.read() !== record.last) continue;
        const localized = record.localizeValue(lang);
        record.write(localized); record.last = localized;
    }
}
collect(root);
// New tool content is registered once and released with its workspace.
export function registerLocale(scope) {
    const collected = collect(scope);
    translateRecords(collected, root.lang);
    return () => { for (const record of collected) records.delete(record); };
}
function translatePage(lang) {
    root.lang = lang;
    translateRecords(records, lang);
    const title = root.dataset.i18nPageTitle;
    if (title) document.title = translatePattern(title,lang);
}
function storage(name) {try{return globalThis[name];}catch{return null;}}
const local=storage('localStorage'),session=storage('sessionStorage');
const menu=document.querySelector('.language-switch');
const remember=document.querySelector('#language-remember');
const indicator=document.querySelector('#language-current');
const warning=document.querySelector('#language-storage-error');
const choices=[...document.querySelectorAll('[name=site-language]')];
let preference=readPreference(local,session),active;
function apply() {
    const lang=preference.mode==='auto'?detectLanguage(navigator.languages?.length?navigator.languages:[navigator.language]):preference.mode;
    for(const option of choices)option.checked=option.value===preference.mode;
    remember.checked=preference.remember;remember.disabled=preference.mode==='auto';
    indicator.textContent=lang.toUpperCase();
    if(lang===active)return;
    active=lang;translatePage(lang);
    document.dispatchEvent(new CustomEvent('site:language',{detail:{language:lang}}));
}
function choose(mode,persist) {
    preference=savePreference(local,session,mode,persist);
    warning.hidden=preference.ok;apply();
}
for(const option of choices)option.addEventListener('change',()=>{if(option.checked)choose(option.value,remember.checked);});
remember.addEventListener('change',()=>choose(preference.mode,remember.checked));
addEventListener('languagechange',()=>{if(preference.mode==='auto')apply();});
addEventListener('storage',event=>{
    if(event.storageArea===local&&(event.key===languageKey||event.key===null)) {
        // A deliberate tab-only choice takes precedence over another tab.
        if(preference.mode!=='auto'&&!preference.remember)return;
        preference=readPreference(local,session);apply();
    }
});
addEventListener('pageshow',event=>{
    if(event.persisted){preference=readPreference(local,session);apply();}
});
apply();menu.hidden=false;
