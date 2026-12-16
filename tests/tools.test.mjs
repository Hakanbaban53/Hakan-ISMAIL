import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCron, nextRuns, cronExpression, describeCron, jsonFormat, subnet, ipv4ToInt, chmodFromBits, bitsFromChmod, base64Encode, base64Decode, unixToDate, dateToUnix, hashBytes, generatePassword } from '../src/lib/tools.mjs';
const iso = (expr, from, count = 1) => nextRuns(expr, new Date(from), count).map(d => d.toISOString());
test('cron builder modes and invalid intervals', () => { assert.equal(cronExpression('minutes', { interval: 15 }), '*/15 * * * *'); assert.equal(cronExpression('hours', { interval: 2, minute: 10 }), '10 */2 * * *'); assert.equal(cronExpression('weekly', { days: [5, 1, 1], hour: 9, minute: 30 }), '30 9 * * 1,5'); assert.equal(cronExpression('monthly', { day: 31 }), '0 9 31 * *'); assert.throws(() => cronExpression('weekly', { days: [] })); assert.throws(() => cronExpression('minutes', { interval: 0 })); });
test('cron preview strict next minute and UTC rollover', () => { assert.deepEqual(iso('*/15 * * * *', '2026-12-15T23:45:00Z', 2), ['2026-12-16T00:00:00.000Z', '2026-12-16T00:15:00.000Z']); });
test('cron handles names, weekday 7 and leap year', () => { assert.deepEqual(iso('0 9 * * MON-FRI', '2026-12-18T10:00:00Z'), ['2026-12-21T09:00:00.000Z']); assert.equal(iso('0 0 * * 7', '2026-12-15T00:00Z')[0], '2026-12-20T00:00:00.000Z'); assert.equal(iso('0 0 29 FEB *', '2026-01-01T00:00Z')[0], '2028-02-29T00:00:00.000Z'); });
test('cron supports restricted DOM/DOW OR and wildcard intersection', () => { assert.equal(iso('0 0 15 * MON', '2026-12-14T00:00Z')[0], '2026-12-15T00:00:00.000Z'); assert.equal(iso('0 0 */2 * MON', '2026-12-14T00:00Z')[0], '2026-12-21T00:00:00.000Z'); });
test('cron skips nonexistent dates and rejects bad fields', () => { assert.deepEqual(iso('0 0 31 FEB *', '2026-01-01T00:00Z'), []); for (const expr of ['0 0 * *', '60 0 * * *', '0 0 * * 9', '*/0 * * * *', '0 0 4-2 * *', '0 0 * * MONKEY', '0 0 1/2 * *', '* * * * *,'])
    assert.throws(() => parseCron(expr)); assert.match(describeCron('0 9 * * MON-FRI'), /Monday/); });
test('JSON format and validation', () => { assert.equal(jsonFormat('{"x":1}'), '{\n  "x": 1\n}'); assert.equal(jsonFormat(' [ 1, 2 ] ', true), '[1,2]'); assert.throws(() => jsonFormat('{"x":}')); });
test('IPv4 subnet normal and extreme boundaries', () => { const a = subnet('192.168.1.42/24'); assert.equal(a.network, '192.168.1.0/24'); assert.equal(a.broadcast, '192.168.1.255'); assert.equal(a.first, '192.168.1.1'); assert.equal(a.usable, 254); assert.equal(subnet('255.255.255.255/32').first, '255.255.255.255'); assert.equal(subnet('203.0.113.4/31').usable, 2); assert.equal(subnet('1.2.3.4/0').total, 4294967296); assert.throws(() => subnet('1.2.3.4/33')); assert.throws(() => ipv4ToInt('192.168.001.2')); });
test('chmod round-trip for all basic modes', () => { for (let n = 0; n < 512; n++) {
    const mode = n.toString(8).padStart(3, '0');
    assert.equal(chmodFromBits(bitsFromChmod(mode)).octal, mode);
} assert.equal(chmodFromBits(bitsFromChmod('755')).symbolic, 'rwxr-xr-x'); assert.throws(() => bitsFromChmod('888')); });
test('UTF-8 Base64 round-trip and invalid input', () => { for (const str of ['', 'hello', 'İstanbul 🐧', 'a'.repeat(40000)])
    assert.equal(base64Decode(base64Encode(str)), str); assert.throws(() => base64Decode('!invalid')); });
test('timestamp seconds/milliseconds and invalid dates', () => { assert.equal(unixToDate('0').toISOString(), '1970-01-01T00:00:00.000Z'); assert.equal(unixToDate('1234', 'milliseconds').getTime(), 1234); assert.equal(dateToUnix('1970-01-01T00:00:01').seconds, 1); assert.throws(() => dateToUnix('2026-02-31T00:00')); assert.throws(() => unixToDate('')); });
test('SHA-256 known digest', async () => { assert.equal(await hashBytes(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'); });
test('password generation includes selected character groups', () => { for (let i = 0; i < 30; i++) {
    const p = generatePassword(24);
    assert.equal(p.length, 24);
    assert.match(p, /[a-z]/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /\d/);
    assert.match(p, /[!@#$%^&*_=+?\-]/);
} assert.match(generatePassword(8, ['number']), /^\d{8}$/); assert.throws(() => generatePassword(7)); assert.throws(() => generatePassword(12, [])); });
test('cron explanations for each preset and general matching rules', () => { for (const [expr, expected] of [['0 9 * * *', /Every day at 09:00/], ['* * * * *', /Every minute/], ['*/7 * * * *', /Every 7 minutes/], ['15 * * * *', /Every hour at minute 15/], ['0 */3 * * *', /Every 3 hours/], ['0 0 31 * *', /day 31/], ['0 0 15 * MON', /Either the day/], ['0 0 * JAN MON', /Both day fields/]])
    assert.match(describeCron(expr), expected); assert.throws(() => nextRuns('* * * * *', new Date('invalid'))); assert.throws(() => cronExpression('invalid')); });
test('all IPv4 prefix sizes and masks', () => { for (let p = 0; p <= 32; p++) {
    const r = subnet('203.0.113.129/' + p);
    assert.equal(r.total, 2 ** (32 - p));
    assert.equal(r.usable, p >= 31 ? r.total : r.total - 2);
    assert.match(r.mask, /^\d+\.\d+\.\d+\.\d+$/);
} assert.throws(() => subnet('1.2.3.4')); assert.throws(() => subnet('256.0.0.1/24')); });
test('all hash algorithms agree with Node crypto reference', async () => { const { createHash } = await import('node:crypto'); for (const algorithm of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'])
    for (const content of ['', 'İstanbul', 'abc'])
        assert.equal(await hashBytes(new TextEncoder().encode(content), algorithm), createHash(algorithm.toLowerCase().replace('-', '')).update(content).digest('hex')); await assert.rejects(hashBytes(new Uint8Array(), 'MD5')); });
test('timestamp, Base64, permission and random boundary errors', () => { assert.throws(() => unixToDate('1', 'days')); assert.throws(() => unixToDate('1e100')); assert.throws(() => dateToUnix('not-a-date')); assert.throws(() => chmodFromBits([])); assert.throws(() => base64Decode('Y')); assert.throws(() => base64Decode('/w==')); assert.match(generatePassword(128, ['lower']), /^[a-z]{128}$/); assert.throws(() => generatePassword(129)); });

test('daily and custom cron modes match builder and normalize whitespace', () => {
    assert.equal(cronExpression('daily', { hour: 23, minute: 59 }), '59 23 * * *');
    assert.equal(cronExpression('custom', { custom: '  0   9 * * MON-FRI  ' }), '0 9 * * MON-FRI');
    assert.throws(() => cronExpression('custom', { custom: 'not a cron expression' }));
});
