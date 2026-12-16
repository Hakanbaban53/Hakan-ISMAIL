import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {journalTimeRange,journalPresets} from '../src/assets/tool-controls.mjs';
import {journalQuery} from '../src/lib/admin-tools.mjs';
import {tools,toolContent} from '../src/pages/tools.mjs';
import {translateStatic} from '../src/lib/i18n.mjs';

test('journal presets use target-host systemd syntax, not translated values',()=>{
    assert.deepEqual(journalTimeRange('today'),{since:'today',until:''});
    assert.deepEqual(journalTimeRange('yesterday'),{since:'yesterday',until:'today'});
    assert.deepEqual(journalTimeRange('all'),{since:'',until:''});
    for(const [mode,expected] of [['quarter','-15min'],['hour','-1h'],['day','-24h'],['week','-7d']]) {
        const range=journalTimeRange(mode);assert.equal(range.since,expected);
        assert.ok(journalQuery(range).includes(`--since='${expected}'`));
    }
    assert.equal(journalQuery(journalTimeRange('all')).includes('--since'),false);
    assert.throws(()=>journalTimeRange('__proto__'));
    assert.equal(Object.keys(journalPresets).length,7);
});
test('journal date picker preserves wall clock and validates ordered range',()=>{
    const range=journalTimeRange('custom',{start:'2026-03-29T01:30',end:'2026-03-29T03:30:15'});
    assert.deepEqual(range,{since:'2026-03-29 01:30:00',until:'2026-03-29 03:30:15'});
    assert.ok(journalQuery(range).includes("--since='2026-03-29 01:30:00' --until='2026-03-29 03:30:15'"));
    assert.deepEqual(journalTimeRange('custom',{end:'2026-01-01T00:00'}),{since:'',until:'2026-01-01 00:00:00'});
    assert.throws(()=>journalTimeRange('custom'),/Select a start/);
    assert.throws(()=>journalTimeRange('custom',{start:'2026-02-01T00:00',end:'2026-01-01T00:00'}),/End must not precede/);
    assert.doesNotThrow(()=>journalTimeRange('custom',{start:'2026-01-01T00:00:00',end:'2026-01-01T00:00'}));
});
test('manual journal expressions retain shell quoting and expert flexibility',()=>{
    const output=journalQuery(journalTimeRange('manual',{since:"today's time",until:'now'}));
    assert.ok(output.includes("--since='today'\\''s time'"));
    assert.ok(output.includes("--until='now'"));
    assert.throws(()=>journalQuery(journalTimeRange('manual',{since:'a\nb'})));
});
test('localized controls preserve raw values and all 28 tools have unique output controls',()=>{
    const journal=toolContent('journal');
    assert.match(journal,/<option value="today" selected>Today<\/option>/);
    assert.match(journal,/type="datetime-local"/);
    assert.match(journal,/id="journal-manual-range" hidden/);
    for(const lang of ['tr','de'])for(const key of ['Today','Last hour','Choose dates and times','Manual journalctl expression','Common values','Use result as input']) assert.notEqual(translateStatic(key,lang),key);
    assert.equal(translateStatic('journalctl --since=today','tr'),'journalctl --since=today');
    for(const tool of tools) {
        const markup=toolContent(tool.id);const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
        assert.equal(new Set(ids).size,ids.length,tool.id);assert.ok(ids.includes('output'),tool.id);
        assert.match(markup,/data-copy="output"/);assert.match(markup,/data-download="output"/);
    }
});

test('switching color formats preserves the displayed sRGB color', async()=>{
    const {colorModelValue,colorInput}=await import('../src/lib/tools.mjs');
    for(const hex of ['#3584e4','#ff0000','#ffffff','#000000','#7fa2c9','#01fe80']) {
        for(const model of ['hex','rgb','hsl','oklab','oklch']) {
            const raw=colorModelValue(hex,'hex',model);
            assert.equal(colorInput(raw,model).toLowerCase(),hex,model);
        }
    }
    assert.throws(()=>colorModelValue('#xyz','hex','rgb'));
});
