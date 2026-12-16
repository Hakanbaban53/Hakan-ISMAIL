import en from '../locales/en.json' with { type: 'json' };
import tr from '../locales/tr.json' with { type: 'json' };
import de from '../locales/de.json' with { type: 'json' };

// Source catalogs are JSON. The build emits this same interface as a local
// JavaScript module so language switching needs no network request or CSP exception.
export const catalogs = Object.freeze({
    en: Object.freeze(en),
    tr: Object.freeze(tr),
    de: Object.freeze(de),
});
