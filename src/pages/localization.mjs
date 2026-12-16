import { catalogs } from '../lib/catalogs.mjs';

// Explicit template IDs are expanded only during the build. No text matching
// or HTML replacement is performed in the browser.
const marker = /\uE000([a-z0-9.-]+)\uE001/g;
export const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
// Repository metadata is data, not a template. Escape marker delimiters too.
export const escapeData = text => escapeHtml(text).replace(/\uE000/g, '&#57344;').replace(/\uE001/g, '&#57345;');
export function l(key) {
    if (!Object.hasOwn(catalogs.en, key)) throw Error(`Unknown localization ID: ${key}`);
    return `\uE000${key}\uE001`;
}
export const plain = text => String(text).replace(marker, (_, key) => catalogs.en[key]);
const expand = text => text.replace(marker, (_,key) => escapeHtml(catalogs.en[key]));
const attributes = new Set(['aria-label','title','placeholder','alt','data-empty']);
// Match tags (including quoted attributes) or individual translation markers.
// This consumes trusted template markup, not user-supplied HTML.
const tokens = /<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^>"'])*>|\uE000([a-z0-9.-]+)\uE001/gi;
export function renderMarkup(markup, annotate = true) {
    if (!annotate) return expand(markup);
    return markup.replace(tokens, (token,key) => {
        if (key) return `<!--i18n:${key}-->${escapeHtml(catalogs.en[key])}<!--/i18n-->`;
        return token.replace(/\s([\w:-]+)="([^"]*)"/g, (attribute,name,value) => {
            if (name === 'data-i18n-page-title' || !value.includes('\uE000')) return attribute;
            const localized = ` ${name}="${expand(value)}"`;
            return attributes.has(name) ? localized + ` data-i18n-${name}="${value}"` : localized;
        });
    });
}
