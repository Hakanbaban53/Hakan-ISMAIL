import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { catalogs } from '../src/lib/catalogs.mjs';
import { translateKey, translatePattern, message, localError } from '../src/lib/i18n.mjs';
import { compileCatalogs, validateCatalogs } from '../scripts/catalogs.mjs';
import { l, plain, renderMarkup, escapeData } from '../src/pages/localization.mjs';
import { tools, toolMarkup, toolContent } from '../src/pages/tools.mjs';
import { parseHttpUrl, inspectUrl, appendUrlParams, compareUrls, cleanUrl } from '../src/lib/tools.mjs';

test('three semantic JSON catalogs compile without runtime data fetches', async () => {
    validateCatalogs(catalogs);
    assert.ok(Object.keys(catalogs.en).length >= 1140);
    assert.equal(translateKey('common.copy','tr'),'Kopyala');
    assert.equal(translateKey('common.copy','de'),'Kopieren');
    assert.equal(translateKey('Copy','tr'),'Copy'); // Not a semantic ID.
    assert.equal(translatePattern(l('search.tools')+'…','tr'),'Araç ara…');
    assert.equal(plain(l('tools.journal.title')),'Journal query builder');
    const compiled = await compileCatalogs();
    assert.doesNotMatch(compiled,/\b(?:import|fetch)\s*\(/);
    const module = await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
    assert.deepEqual(module.catalogs,catalogs);
});
test('catalog validator rejects missing/extra languages, keys, blank strings, bad IDs and placeholder drift', () => {
    const valid = {en:{'test.value':'{count} tools'},tr:{'test.value':'{count} araç'},de:{'test.value':'{count} Werkzeuge'}};
    assert.doesNotThrow(()=>validateCatalogs(valid));
    for (const broken of [
        {...valid, de:{}},
        {...valid, de:{...valid.de,'extra.key':'extra'}},
        {...valid, de:{'test.value':' '}},
        {...valid, de:{'test.value':'Werkzeuge'}},
        {...valid, de:{'test.value':'{count} {count} Werkzeuge'}},
        {...valid, de:{'test.value':'{count} \uE000 Werkzeuge'}},
        {en:valid.en,tr:valid.tr},
        {en:{'English phrase':'test'},tr:{'English phrase':'test'},de:{'English phrase':'test'}},
    ]) assert.throws(()=>validateCatalogs(broken));
    assert.throws(()=>l('nonexistent.key'),/Unknown localization ID/);
});
test('template compiler annotates only explicit keys, safely escapes text and preserves form values', () => {
    const raw = `<label for="mode">${l('common.copy')}</label><select id="mode"><option value="today" selected>${l('labels.today')}</option></select><input value="Copy" placeholder="${l('search.tools')}…"><pre>Copy</pre><div>${escapeData('Copy <script>\uE000common.copy\uE001')}</div>`;
    const html=renderMarkup(raw);
    assert.match(html, /<!--i18n:common.copy-->Copy<!--\/i18n-->/);
    assert.match(html, /<option value="today" selected><!--i18n:labels.today-->Today<!--\/i18n--><\/option>/);
    assert.match(html, /value="Copy" placeholder="Search tools…" data-i18n-placeholder="\uE000search.tools\uE001…"/);
    assert.match(html, /<pre>Copy<\/pre>/);
    assert.match(html, /Copy &lt;script&gt;&#57344;common.copy&#57345;/);
    assert.equal(renderMarkup(raw,false).includes('<!--i18n:'),false);
    assert.doesNotMatch(renderMarkup('<p>Copy</p>'), /i18n:/);
    assert.equal(translatePattern(l('projects.personal')+' · Rust','tr'),'Kişisel proje · Rust');
});
test('tool registry references catalog IDs and all 28 templates have explicit localizations', () => {
    for(const tool of tools) {
        assert.ok(Object.hasOwn(catalogs.en,tool.category));
        const markup=toolMarkup(tool.id), english=toolContent(tool.id);
        assert.ok(plain(tool.name));assert.ok(plain(tool.description));
        assert.doesNotMatch(english, /[\uE000\uE001]/u);
        assert.match(renderMarkup(markup), /<!--i18n:/);
        assert.doesNotMatch(renderMarkup(markup), /data-i18n-value/);
    }
    assert.match(toolContent('journal'), /<option value="today" selected>Today<\/option>/);
});
test('explicit semantic IDs in browser source exist in all catalogs', async () => {
    const dir=new URL('../src/assets/',import.meta.url);
    let count=0;
    for(const name of await readdir(dir)) {
        if(!/\.(?:mjs|js)$/.test(name))continue;
        const text=await readFile(new URL(name,dir),'utf8');
        for(const [,key] of text.matchAll(/["']((?:runtime\.(?:errors|status|labels|cron)|labels|common|navigation|pages|tools|categories|search|projects)\.[a-z0-9.-]+)["']/g)) {
            assert.ok(Object.hasOwn(catalogs.en,key),`${name}: ${key}`);
            count++;
        }
    }
    assert.ok(count>100);
});
test('technical legacy contracts and explicit UI keys coexist', () => {
    assert.equal(message('At {time} {zone} on {days}.',{time:'12:00',zone:'UTC',days:'Montag'},'de'),
        message('runtime.cron.at-time-on-days',{time:'12:00',zone:'UTC',days:'Montag'},'de'));
    assert.equal(localError('Pointer does not resolve.','en'),'Pointer does not resolve.');
    assert.notEqual(localError('Pointer does not resolve.','tr'),'Pointer does not resolve.');
    assert.equal(localError('runtime.status.nothing-to-copy','en'),'Nothing to copy.');
});
test('URL parsing shares protocol and size checks while preserving operation-specific credential policy', () => {
    const credentialled='https://user:secret@example.com/a?x=1';
    assert.equal(parseHttpUrl(' https://example.com/a ').href,'https://example.com/a');
    assert.throws(()=>parseHttpUrl('javascript:alert(1)'),/Only HTTP and HTTPS/);
    assert.throws(()=>appendUrlParams(credentialled,'x=2'),/without embedded credentials/);
    assert.doesNotMatch(inspectUrl(credentialled),/user:secret/);
    assert.doesNotMatch(compareUrls(credentialled,'https://example.com/a'),/user:secret/);
    assert.equal(cleanUrl(credentialled),'https://example.com/a?x=1');
    for (const fn of [parseHttpUrl,inspectUrl,cleanUrl]) assert.throws(()=>fn('x'.repeat(100001)),/too large/);
});
