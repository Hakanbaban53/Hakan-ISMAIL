import { catalogs } from './catalogs.mjs';

export const languages = Object.freeze({en:'English', tr:'Türkçe', de:'Deutsch'});
export const language = value => Object.hasOwn(languages, value) ? value : 'en';
export const browserLanguage = () => language(globalThis.document?.documentElement.lang);
// Only the legacy technical/core boundary accepts English message text.
const englishKeys = new Map(Object.entries(catalogs.en).map(([id, text]) => [text, id]));
export function catalogKey(value) {
    return Object.hasOwn(catalogs.en, value) ? value : englishKeys.get(value);
}
// New presentation code uses only the explicit ID API.
export function translateKey(key, lang = browserLanguage()) {
    return Object.hasOwn(catalogs.en,key) ? catalogs[language(lang)][key] : key;
}
export function translatePattern(pattern, lang = browserLanguage()) {
    return pattern.replace(/\uE000([a-z0-9.-]+)\uE001/g, (_,key) => translateKey(key,lang));
}
export function translate(key, lang = browserLanguage()) {
    const id = catalogKey(key);
    return id ? translateKey(id,lang) : key;
}
export function message(key, params = {}, lang = browserLanguage()) {
    return translate(key, lang).replace(/\{([a-z]+)\}/g, (match, name) => Object.hasOwn(params,name) ? String(params[name]) : match);
}
export function countLabel(count, noun, lang = browserLanguage()) {
    const form = new Intl.PluralRules(lang).select(count) === 'one' ? 'one' : 'other';
    return message(`${noun}.${form}`, {count:new Intl.NumberFormat(lang).format(count)}, lang);
}
export function searchMatches(value, query, lang = browserLanguage()) {
    // A locale fold handles Turkish dotted/dotless I; German ß and accents are
    // also searchable via their common ASCII forms without changing stored text.
    const fold = text => String(text).toLocaleLowerCase(lang).normalize('NFD').replace(/\p{M}/gu,'').replace(/ß/g,'ss');
    return fold(value).includes(fold(query));
}
export function localError(text, lang = browserLanguage()) {
    if (!text) return text;
    const key = catalogKey(text);
    if (key?.startsWith('runtime.')) return translate(key, lang);
    return message('technical.error', {detail: text}, lang);
}

// Compatibility with the older template translation API; not used by the UI.
export function translateStatic(key, lang) {
    const count = /^(\d+) (projects?|tools?)$/.exec(key);
    if (count) return countLabel(Number(count[1]), count[2].startsWith('project')?'project':'tool', lang);
    const owner = /^(Personal project|Zarestia · Team project)( · .+)$/.exec(key);
    if (owner) return translate(owner[1],lang)+owner[2];
    return translate(key,lang);
}

export function detectLanguage(preferred = []) {
    for (const tag of preferred) {
        if (typeof tag !== 'string') continue;
        const primary = tag.toLowerCase().split('-')[0];
        if (Object.hasOwn(languages,primary)) return primary;
    }
    return 'en';
}
export const languageKey = 'hi-language';
export const sessionLanguageKey = 'hi-language-session';
// Read/write failures (private mode, blocked storage) must not block the site.
function readChoice(store,key) {
    try {const value=store.getItem(key);return Object.hasOwn(languages,value)?value:null;} catch {return null;}
}
export function readPreference(local,session) {
    const temporary=readChoice(session,sessionLanguageKey);
    if (temporary) return {mode:temporary,remember:false};
    const saved=readChoice(local,languageKey);
    return {mode:saved??'auto',remember:!!saved};
}
function storeChoice(store,key,value) {
    try {if(value===null)store.removeItem(key);else store.setItem(key,value);return true;} catch {return false;}
}
export function savePreference(local,session,mode,remember) {
    const valid=Object.hasOwn(languages,mode);
    const persistent=valid&&remember;
    const localOK=storeChoice(local,languageKey,persistent?mode:null);
    // If persistent storage fails, retain the choice in the current tab if possible.
    const sessionOK=storeChoice(session,sessionLanguageKey,valid&&(!persistent||!localOK)?mode:null);
    return {mode:valid?mode:'auto',remember:!!persistent&&localOK,ok:localOK&&sessionOK};
}
