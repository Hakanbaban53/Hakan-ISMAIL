import { catalogs } from './catalogs.mjs';

// Preserve the existing public calculation/error contracts and regression tests.
// New interface code refers to semantic catalog IDs instead of English phrases.
export const isLegacyMessage = key => key.startsWith('runtime.') ||
    /^(?:tool|project|word)\.(?:one|other)$|^technical\.error$/.test(key);
export function legacyCatalog(runtime) {
    return Object.fromEntries(Object.entries(catalogs.en).filter(([key]) => isLegacyMessage(key) === runtime)
        .map(([key, english]) => [
            /^(?:tool|project|word)\.(?:one|other)$|^technical\.error$/.test(key) ? key : english,
            {tr: catalogs.tr[key], de: catalogs.de[key]},
        ]));
}
