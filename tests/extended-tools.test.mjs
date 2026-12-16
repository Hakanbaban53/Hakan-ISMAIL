import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeText, textTransform, jsonPointer, ipv6Inspect, ipv6Split, ipv6Contains, exactDuration, calendarDifference } from '../src/lib/tools.mjs';

test('RFC 4648 Base32 and Base32hex vectors and Unicode round trips', () => {
    const values=['','f','fo','foo','foob','fooba','foobar'];
    const standard=['','MY======','MZXQ====','MZXW6===','MZXW6YQ=','MZXW6YTB','MZXW6YTBOI======'];
    const hex=['','CO======','CPNG====','CPNMU===','CPNMUOG=','CPNMUOJ1','CPNMUOJ1E8======'];
    for (let i=0;i<values.length;i++) for (const [mode,expected] of [['base32',standard],['base32hex',hex]]) {
        assert.equal(encodeText(values[i],`${mode}_encode`),expected[i]);
        assert.equal(encodeText(expected[i],`${mode}_decode`),values[i]);
    }
    for (const text of ['Türkçe 😀','\uFEFFstart','e\u0301','\0\n']) for (const mode of ['base32','base32hex']) assert.equal(encodeText(encodeText(text,`${mode}_encode`),`${mode}_decode`),text);
    for (const invalid of ['MY','MZ======','my======','M!======','M======','74======','========']) assert.throws(()=>encodeText(invalid,'base32_decode'));
});

test('entity decoding is limited, nonrecursive and never parses markup',()=>{
    assert.equal(encodeText('&lt;script&gt;&amp;&#39;&#x1F600;','htmld'),"<script>&'😀");
    assert.equal(encodeText('&amp;lt; &nbsp; &#xD800; &#1114112;','htmld'),'&lt; &nbsp; &#xD800; &#1114112;');
});

test('Unicode normalization and grapheme-aware text operations',()=>{
    assert.equal(encodeText('e\u0301','nfc'),'é');
    assert.equal(textTransform('é','nfd'),'e\u0301');
    assert.equal(textTransform('①','nfkc'),'1');
    assert.equal(textTransform('a👩‍💻e\u0301','reverse_graphemes'),'e\u0301👩‍💻a');
    assert.equal(textTransform('a\r\nb\rc\n','lf'),'a\nb\nc\n');
    assert.equal(textTransform('a\r\nb\rc\n','crlf'),'a\r\nb\r\nc\r\n');
    assert.equal(textTransform('\uFEFFa','strip_bom'),'a');
    assert.equal(textTransform(' a  \r\n b ','trim_end'),' a\n b');
    assert.equal(textTransform('a\nc\nb','sort_descending'),'c\nb\na');
});

test('JSON Pointer escaping, roots, arrays, own properties and invalid references',()=>{
    const doc='{"a/b":{"~x":[true,42]},"__proto__":{"value":1},"":null}';
    assert.equal(jsonPointer(doc,'/a~1b/~0x/1'),'42');
    assert.equal(jsonPointer(doc,'/a~1b/~0x/0'),'true');
    assert.equal(jsonPointer(doc,'/'),'null');
    assert.equal(jsonPointer(doc,'/__proto__/value'),'1');
    assert.deepEqual(JSON.parse(jsonPointer(doc,'')),JSON.parse(doc));
    for (const p of ['/a~2b','a','/constructor','/a~1b/~0x/01','/a~1b/~0x/length','/missing','/a~']) assert.throws(()=>jsonPointer(doc,p));
});

test('IPv6 canonical form, earliest tie, single zero group, reverse DNS, split and membership',()=>{
    assert.match(ipv6Inspect('2001:0db8:0:0:1:0:0:1/64'),/Canonical address: 2001:db8::1:0:0:1\nCanonical network: 2001:db8::\/64/);
    assert.match(ipv6Inspect('1:2:3:0:4:5:6:7/128'),/Canonical address: 1:2:3:0:4:5:6:7/);
    assert.match(ipv6Inspect('::1/128'),new RegExp('Reverse DNS: 1\\.'+'0\\.'.repeat(31)+'ip6\\.arpa\\.'));
    assert.equal(ipv6Split('2001:db8::1/126',128),'2001:db8::/128\n2001:db8::1/128\n2001:db8::2/128\n2001:db8::3/128');
    assert.equal(ipv6Split('::/0',0),'::/0');
    assert.equal(ipv6Split('::/0',1),'::/1\n8000::/1');
    assert.equal(ipv6Contains('2001:db8::/32','2001:db8:ffff::1'),true);
    assert.equal(ipv6Contains('2001:db8::/32','2001:db9::'),false);
    assert.equal(ipv6Contains('::/0','ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'),true);
    assert.throws(()=>ipv6Split('::/0',13));assert.throws(()=>ipv6Split('::/64',63));assert.throws(()=>ipv6Contains('::/0',':::'));
});

test('exact signed nanoseconds, ISO elapsed and clock notation',()=>{
    assert.match(exactDuration('P1DT2H3M4.5S','iso'),/Nanoseconds: 93784500000000/);
    assert.match(exactDuration('-01:30:00.5','clock'),/Nanoseconds: -5400500000000/);
    assert.match(exactDuration('1000000001','nanoseconds'),/ISO elapsed: P0DT0H0M1.000000001S/);
    assert.match(exactDuration('PT0S','iso'),/Nanoseconds: 0/);
    for (const invalid of ['P1M','P','PT','P1DT','PT1.1234567890S','PT-1S']) assert.throws(()=>exactDuration(invalid,'iso'));
    for (const invalid of ['01:60:00','01:01:60','01:01:01.1234567890']) assert.throws(()=>exactDuration(invalid,'clock'));
    assert.throws(()=>exactDuration(String(1n<<127n),'nanoseconds'));
});

test('calendar dates, leap years, reversed ranges, business days and holidays',()=>{
    assert.match(calendarDifference('2024-02-28','2024-03-01'),/Calendar days: 2/);
    assert.match(calendarDifference('2024-03-01','2024-02-28',{inclusive:true}),/End precedes start\nCalendar days: 3/);
    assert.match(calendarDifference('2026-01-02','2026-01-05',{business:true}),/Business days: 1/);
    assert.match(calendarDifference('2026-01-02','2026-01-05',{business:true,inclusive:true,holidays:['2026-01-02']}),/Business days: 1/);
    assert.match(calendarDifference('2026-01-03','2026-01-03',{business:true,inclusive:true}),/Business days: 0/);
    assert.throws(()=>calendarDifference('2026-02-29','2026-03-01'));
    assert.throws(()=>calendarDifference('1900-01-01','2026-01-01',{business:true}));
    assert.throws(()=>calendarDifference('2026-01-01','2026-01-02',{business:true,holidays:['bad']}));
});
