import { readFile } from 'node:fs/promises';
import { catalogs } from '../src/lib/catalogs.mjs';
import { duplicateJsonKeys, jsonTokens } from '../src/lib/validation.mjs';

const placeholders = text => [...text.matchAll(/\{([a-z]+)\}/g)].map(match => match[1]).sort().join(',');
export function validateCatalogs(values) {
    if (Object.keys(values).sort().join(',') !== 'de,en,tr') throw Error('Expected en, tr and de catalogs');
    const keys = Object.keys(values.en).sort();
    if (!keys.length) throw Error('Empty English catalog');
    for (const [language, catalog] of Object.entries(values)) {
        if (Object.keys(catalog).sort().join('\n') !== keys.join('\n')) {
            throw Error(`Catalog keys do not match: ${language}`);
        }
        for (const key of keys) {
            if (!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(key)) throw Error(`Invalid catalog key: ${key}`);
            if (typeof catalog[key] !== 'string' || !catalog[key].trim()) throw Error(`Empty translation: ${language}:${key}`);
            if (/[\uE000\uE001]/u.test(catalog[key])) throw Error(`Reserved template delimiter: ${language}:${key}`);
            if (placeholders(catalog[key]) !== placeholders(values.en[key])) throw Error(`Placeholder mismatch: ${language}:${key}`);
        }
    }
}
export async function compileCatalogs() {
    for (const language of Object.keys(catalogs)) {
        const raw = await readFile(new URL(`../src/locales/${language}.json`, import.meta.url), 'utf8');
        if (duplicateJsonKeys(jsonTokens(raw)).length) throw Error(`Duplicate catalog key: ${language}`);
    }
    validateCatalogs(catalogs);
    return 'export const catalogs = Object.freeze({\n' +
        Object.entries(catalogs).map(([lang, entries]) => `    ${lang}: Object.freeze(${JSON.stringify(entries)})`).join(',\n') +
        '\n});\n';
}
