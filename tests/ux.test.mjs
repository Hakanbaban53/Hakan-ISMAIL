import test from 'node:test';
import assert from 'node:assert/strict';
import { convertTimestampUnit, nextRunsInZone } from '../src/lib/time.mjs';
import { dnsRecord } from '../src/lib/admin-tools.mjs';
import { captureDraft } from '../src/assets/workspace-drafts.mjs';

test('timestamp unit changes preserve Date precision and negative epochs',()=>{
    assert.equal(convertTimestampUnit('1700000000.125','seconds','milliseconds'),'1700000000125');
    assert.equal(convertTimestampUnit('-125','milliseconds','seconds'),'-0.125');
    assert.throws(()=>convertTimestampUnit('bad','seconds','milliseconds'));
});
test('hostname RDATA never accepts an IPv4 literal',()=>{
    for(const type of ['MX','NS','CNAME','SRV','PTR']) {
        const owner=type==='PTR'?'192.0.2.1':type==='SRV'?'_https._tcp.example.org':'example.org';
        assert.throws(()=>dnsRecord(type,owner,'192.0.2.10',300),/DNS hostname/);
    }
    assert.equal(dnsRecord('A','example.org','192.0.2.10',300),'example.org. 300 IN A 192.0.2.10');
});
test('private tool drafts do not read or retain their DOM values',()=>{
    const scope={querySelectorAll(){throw Error('must not read secrets');}};
    for(const name of ['hash','jwt','random'])assert.equal(captureDraft(scope,name),null);
});
test('IANA cron previews skip DST gaps and return both repeated wall times',()=>{
    const format=dates=>dates.map(d=>d.toISOString());
    assert.deepEqual(format(nextRunsInZone('30 2 * * *',new Date('2026-03-07T08:00:00Z'),2,'America/New_York')),['2026-03-09T06:30:00.000Z','2026-03-10T06:30:00.000Z']);
    assert.deepEqual(format(nextRunsInZone('30 1 * * *',new Date('2026-11-01T00:00:00Z'),2,'America/New_York')),['2026-11-01T05:30:00.000Z','2026-11-01T06:30:00.000Z']);
    assert.deepEqual(format(nextRunsInZone('0 9 * * *',new Date('2026-01-01T00:00:00Z'),1,'Europe/Istanbul')),['2026-01-01T06:00:00.000Z']);
    assert.throws(()=>nextRunsInZone('* * * * *',new Date(),1,'Not/AZone'));
});
