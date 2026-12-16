import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as t from '../src/lib/tools.mjs';
const cases = readFileSync(new URL('./fixtures/v5.jsonl', import.meta.url), 'utf8').trimEnd().split('\n').map(JSON.parse);
const calculate = {
    chmod: i => i.operation === 'octal' ? t.chmodFromBits(t.bitsFromChmod(i.mode), t.specialFromChmod(i.mode)) : undefined,
    cidr: i => t.subnet(i.cidr),
    ipv6: i => t.ipv6Subnet(i.cidr),
    cron: (i, now) => t.nextRunsAtOffset(i.expression, new Date(now), i.count, 0).map(d => d.toISOString()),
    encode: i => t.encodeText(i.text, i.operation),
    text: i => i.operation === 'stats' ? t.textStats(i.text) : t.textTransform(i.text, i.mode),
    json: i => t.jsonFormat(i.text, i.indent === 'compact', {two:2,four:4,tab:'\t',compact:2}[i.indent], i.sort),
    timestamp: i => (i.operation === 'unix' ? t.unixToDate(i.value, i.unit) : t.dateToUnix(i.value).date).toISOString(),
    hash: i => t.hashBytes(new TextEncoder().encode(i.data.value), i.algorithm),
    random: i => t.generatePassword(i.length, i.groups),
    bytes: i => t.convertBytes(i.value, i.unit),
    transfer: i => t.transferTime(i.size, i.size_unit, i.rate, i.rate_unit, i.efficiency, i.streams),
    base: i => t.convertBase(i.value, i.radix, i.width),
    url: i => i.operation === 'inspect' ? t.inspectUrl(i.url) : t.appendUrlParams(i.url, i.parameters),
    jwt: (i, now) => t.jwtDecode(i.token, new Date(now)),
    color: i => t.colorConvert(i.value),
    timer: i => t.systemdTimer(i.service, i.schedule, i.time, i.persistent, i.delay),
    duration: i => t.durationConvert(i.value, i.unit),
    'date-diff': i => t.dateDifference(i.start, i.end),
    csv: i => (i.operation === 'csv_to_json' ? t.csvToJson : t.jsonToCsv)(i.text, {comma:',',semicolon:';',tab:'\t'}[i.delimiter]),
    headers: i => t.inspectHeaders(i.value, i.hide_sensitive),
    regex: i => t.regexMatches(i.pattern, i.flags, i.text),
};
assert.equal(cases.length, 4542);
assert.equal(new Set(cases.map(c => c.name)).size, 22);
for (const name of new Set(cases.map(c => c.name))) {
    const selected = cases.filter(c => c.name === name);
    test(`v5 reference: ${name} (${selected.length} cases)`, async () => {
        for (const c of selected) {
            const run = async () => calculate[name](c.input, c.now_millis);
            if (c.expected.ok) assert.deepEqual(await run(), c.expected.value, JSON.stringify(c.input));
            else await assert.rejects(run, { message: c.expected.legacy_message }, JSON.stringify(c.input));
        }
    });
}
