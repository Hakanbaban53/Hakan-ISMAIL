import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import * as t from '../src/lib/tools.mjs';
import * as a from '../src/lib/admin-tools.mjs';

test('cron macro expansion preserves schedules and treats reboot as non-calendar',()=>{
    assert.equal(t.expandCronMacro('@weekly'),'0 0 * * 0');
    assert.equal(t.expandCronMacro('@annually'),'0 0 1 1 *');
    assert.equal(t.expandCronMacro('@reboot'),'@reboot');
    assert.throws(()=>t.expandCronMacro('@unknown'));
});
test('network comparison and subtraction handle exact IPv4 and IPv6 boundaries',()=>{
    assert.match(t.networkCompare('10.0.0.1/24','10.0.0.128/25'),/Shared addresses: 128/);
    assert.match(t.networkCompare('::/0','ffff::/16',6),/First network contains second/);
    assert.match(t.networkCompare('192.0.2.0/24','192.0.3.0/24'),/Disjoint/);
    assert.equal(t.networkSubtract('192.0.2.0/24','192.0.2.64/26\n192.0.2.0/26'),'192.0.2.128/25');
    assert.equal(t.networkSubtract('::/126','::1/128\n::3/128',6),'::/128\n::2/128');
    assert.equal(t.networkSubtract('::/128','::/0',6),'No addresses remain.');
    assert.equal(t.networkSubtract('255.255.255.255/32','192.0.2.0/24'),'255.255.255.255/32');
});
test('IPv4 subtraction property: result is exactly the remaining parent addresses',()=>{
    const ip=n=>`192.0.2.${n}`;
    for(let seed=1;seed<=64;seed++) {
        const excluded=new Set(Array.from({length:20},(_,i)=>(seed*37+i*13)%256));
        const text=[...excluded].map(n=>ip(n)+'/32').join('\n');
        const result=t.networkSubtract('192.0.2.0/24',text);
        const actual=new Set();
        for(const prefix of result.split('\n')) {
            const net=t.subnet(prefix), first=t.ipv4ToInt(net.network.split('/')[0])&255;
            for(let n=first;n<first+net.total;n++) {assert.ok(!actual.has(n));actual.add(n);}
        }
        assert.deepEqual([...actual].sort((x,y)=>x-y),Array.from({length:256},(_,i)=>i).filter(n=>!excluded.has(n)));
    }
});
test('symbolic chmod applies explicit classes, X, copy, special bits and sequential operations',()=>{
    assert.equal(t.symbolicChmod('644','u+x,g-w').octal,'744');
    assert.equal(t.symbolicChmod('644','a+X',true).octal,'755');
    assert.equal(t.symbolicChmod('644','a+X',false).octal,'644');
    assert.equal(t.symbolicChmod('640','g=u,o=g').octal,'666');
    assert.equal(t.symbolicChmod('755','u+s,g+s,o+t').octal,'7755');
    assert.equal(t.symbolicChmod('4755','u=rw').octal,'655');
    for(const v of ['+x','a+ur','u?x','u+bad'])assert.throws(()=>t.symbolicChmod('644',v));
});
test('exact timestamps preserve nanoseconds, negatives and unit conversions',()=>{
    assert.match(t.preciseTimestamp('1767225600123456789','nanoseconds'),/2026-01-01T00:00:00\.123456789Z/);
    assert.match(t.preciseTimestamp('-1','nanoseconds'),/1969-12-31T23:59:59\.999999999Z\nseconds: -0\.000000001/);
    assert.match(t.preciseTimestamp('1234','microseconds'),/nanoseconds: 1234000/);
    assert.throws(()=>t.preciseTimestamp('1.2','seconds'));
    assert.throws(()=>t.preciseTimestamp('8640000000000000000001','nanoseconds'));
});
test('default JSON formatting preserves precision and reports duplicate escaped keys',()=>{
    const raw='{"n":9007199254740993,"\\u006e":1e999,"nested":[{"x":1,"x":2}]}';
    assert.equal(t.safeJsonFormat(raw,true),raw);
    assert.match(t.inspectJson(raw),/Duplicate object keys.*"n", "x"/);
    assert.match(t.inspectJson(raw),/Unsafe integer or non-finite number lexemes: 2/);
    assert.throws(()=>t.safeJsonFormat(raw,false,2,true),/Sorting would discard/);
    assert.equal(t.safeJsonFormat('{"z":1,"a":2}',true,2,true),'{"a":2,"z":1}');
    assert.throws(()=>t.inspectJson('{"x":}'));
});
test('binary Base64 and hex conversions preserve non-UTF-8 bytes',()=>{
    assert.equal(t.encodeText('00 FF 80','hexb64'),'AP+A');
    assert.equal(t.encodeText('AP+A','b64hex'),'00 ff 80');
    assert.throws(()=>t.encodeText('AP+A','b64d'));
    assert.throws(()=>t.encodeText('0','hexb64'));
});
test('UUID inspection decodes exact v7 timestamp and labels reserved values',()=>{
    const v=t.uuidV7(1767225600123);
    assert.match(t.inspectUuid(v),/2026-01-01T00:00:00\.123Z/);
    assert.equal(t.inspectUuid('00000000-0000-0000-0000-000000000000'),'Nil UUID');
    assert.equal(t.inspectUuid('ffffffff-ffff-ffff-ffff-ffffffffffff'),'Max UUID');
    assert.throws(()=>t.inspectUuid('wrong'));
});
test('block alignment is exact for large values, partial bytes and zero',()=>{
    assert.match(t.blockAlignment('4097','B',4096),/Blocks: 2\nAllocated bytes: 8192\nPadding bytes: 4095/);
    assert.match(t.blockAlignment('1','bit',512),/Required whole bytes: 1/);
    assert.match(t.blockAlignment('9007199254740993','B',4096),/Required whole bytes: 9007199254740993/);
    assert.match(t.blockAlignment('0','B',512),/Blocks: 0/);
    assert.throws(()=>t.blockAlignment('1','B',0));
});
test('RTT/window estimate uses shared link cap, not multiplied nominal rate',()=>{
    const output=t.transferWindow(100,'Mbps',40,256,1,100);
    assert.match(output,/Bandwidth-delay product: 500000 B/);
    assert.match(output,/upper bound: 52.4288 Mbps/);
    assert.match(t.transferWindow(100,'Mbps',40,256,8,50),/upper bound: 50 Mbps/);
    assert.throws(()=>t.transferWindow(100,'Mbps',0,256,1,100));
});
test('integer bit inspector gives width-limited signed, endian and population count',()=>{
    const out=t.integerBits('FF00',16,16);
    assert.match(out,/Unsigned: 65280\nSigned: -256/);
    assert.match(out,/Big endian: FF 00\nLittle endian: 00 FF/);
    assert.match(out,/Set bits: 8\nNOT \(width limited\): 0x00FF/);
    assert.throws(()=>t.integerBits('256',10,8));
});
test('URL origin comparison normalizes default ports and does not disclose credentials',()=>{
    const out=t.compareUrls('https://u:secret@example.org:443/a','https://example.org/b');
    assert.match(out,/Same origin: yes\nSame path: no/);assert.doesNotMatch(out,/secret/);
    assert.match(t.compareUrls('http://example.org','https://example.org'),/Same origin: no/);
});
const key='ab'.repeat(32), now=new Date('2026-01-01T00:00:00Z');
function jwt(header,payload,secret=key,algorithm='sha256') {
    const enc=x=>Buffer.from(x).toString('base64url');
    const message=enc(header)+'.'+enc(payload);
    return message+'.'+createHmac(algorithm,Buffer.from(secret,'hex')).update(message).digest('base64url');
}
const header='{"alg":"HS256"}', payload='{"exp":1767225660,"nbf":1767225540,"iss":"example","aud":["client"]}';
const options={algorithm:'HS256',key,now,issuer:'example',audience:'client'};
test('JWT HMAC verification agrees with independent Node crypto signatures',async()=>{
    assert.match(await t.verifyJwtHmac(jwt(header,payload),options),/HMAC signature valid.*\nExpiration: checked\nNot-before: checked\nIssuer: matched\nAudience: matched/);
    for(const [algorithm,hash,bytes] of [['HS384','sha384',48],['HS512','sha512',64]]) {
        const k='ab'.repeat(bytes);
        assert.match(await t.verifyJwtHmac(jwt(JSON.stringify({alg:algorithm}),payload,k,hash),{...options,algorithm,key:k}),/HMAC signature valid/);
    }
});
test('JWT verification rejects altered signatures, weak keys, confusion and unsafe JOSE extensions',async()=>{
    const token=jwt(header,payload);
    await assert.rejects(t.verifyJwtHmac(token,{...options,key:'cd'.repeat(32)}),/Signature/);
    await assert.rejects(t.verifyJwtHmac(token,{...options,key:'ab'}),/hexadecimal key/);
    await assert.rejects(t.verifyJwtHmac(token,{...options,algorithm:'HS512'}),/header/);
    for(const bad of ['{"alg":"none"}','{"alg":"HS256","crit":[]}','{"alg":"HS256","b64":false}','{"alg":"none","\\u0061lg":"HS256"}'])await assert.rejects(t.verifyJwtHmac(jwt(bad,payload),options));
    await assert.rejects(t.verifyJwtHmac(jwt(header,'{"exp":1767225660,"exp":1767225661}'),options),/Duplicate/);
});
test('JWT verification validates expiry, not-before, issuer, audience and clock skew',async()=>{
    const token=jwt(header,payload);
    await assert.rejects(t.verifyJwtHmac(token,{...options,issuer:'other'}),/Issuer/);
    await assert.rejects(t.verifyJwtHmac(token,{...options,audience:'other'}),/Audience/);
    await assert.rejects(t.verifyJwtHmac(token,{...options,now:new Date('2026-01-01T00:01:00Z')}),/expired/);
    assert.match(await t.verifyJwtHmac(token,{...options,now:new Date('2026-01-01T00:01:00Z'),leeway:1}),/valid/);
    await assert.rejects(t.verifyJwtHmac(jwt(header,'{}'),options),/Expiration/);
    await assert.rejects(t.verifyJwtHmac(jwt(header,'{"exp":1767225660,"nbf":1767225601}'),options),/not yet valid/);
    await assert.rejects(t.verifyJwtHmac(jwt(header,'{"exp":"1767225660"}'),options),/NumericDate/);
});
test('frequency distinguishes code points and composite color handles opacity endpoints',()=>{
    assert.match(t.textFrequency('😀😀a'),/U\+1F600  2/);
    assert.match(t.colorComposite('#000','#fff',50),/HEX: #808080/);
    assert.match(t.colorComposite('#000','#fff',100),/Contrast: 21.00:1/);
    assert.match(t.colorComposite('#000','#fff',0),/Contrast: 1.00:1/);
    assert.throws(()=>t.colorComposite('#000','#fff',101));
});
test('calendar timers accept explicit timezone and accuracy, reject injected directives',()=>{
    const out=t.systemdTimer('backup.service','daily','09:00',true,0,{zone:'Europe/Istanbul',accuracy:1});
    assert.match(out,/OnCalendar=\*-\*-\* 09:00:00 Europe\/Istanbul\nAccuracySec=1s/);
    assert.throws(()=>t.systemdTimer('backup.service','daily','09:00',true,0,{zone:'UTC\nUnit=x.service'}));
});
test('compound elapsed duration handles exact decimals and rejects sub-nanosecond values',()=>{
    assert.match(t.exactDuration('1h 30min 250ms','units'),/Nanoseconds: 5400250000000/);
    assert.match(t.exactDuration('-1s 1ns','units'),/Nanoseconds: -1000000001/);
    assert.throws(()=>t.exactDuration('0.1ns','units'));
});
test('calendar workweek is configurable, endpoints and holidays remain explicit',()=>{
    assert.match(t.calendarDifference('2026-01-02','2026-01-05',{business:true,workdays:[0,6],inclusive:true}),/Business days: 2/);
    assert.match(t.calendarDifference('2026-01-02','2026-01-05',{business:true,workdays:[0,6],holidays:['2026-01-04'],inclusive:true}),/Business days: 1/);
    assert.throws(()=>t.calendarDifference('2026-01-02','2026-01-05',{business:true,workdays:[]}));
});
test('CSV detection validates quoted delimiters, refuses ambiguity, and caps expansion',()=>{
    assert.equal(t.detectCsvDelimiter('name;value\n"a,b";2'),';');
    assert.equal(t.detectCsvDelimiter('name\tvalue\na\t2'),'\t');
    assert.throws(()=>t.detectCsvDelimiter('a,b;c\n1,2;3'),/ambiguous/);
    assert.throws(()=>t.jsonToCsv(JSON.stringify(Array.from({length:500},(_,i)=>({['key'+i]:1})))),/output cells/);
});
test('HTTP observations distinguish cache directives, framing and CORS without exposing secrets',()=>{
    const out=t.analyzeHeaders('HTTP/1.1 200 OK\nCache-Control: public, private, max-age=60\nSet-Cookie: secret=x\nContent-Length: 1\nTransfer-Encoding: chunked\nAccess-Control-Allow-Origin: *\nAccess-Control-Allow-Credentials: true');
    for(const text of ['conflicting cache','message framing','personalized responses','Wildcard CORS','CSP: not present'])assert.ok(out.includes(text),text);
    assert.doesNotMatch(out,/secret=x/);
    assert.match(t.analyzeHeaders('GET /?token=secret HTTP/1.1\nCache-Control: no-cache'),/Request or header-only/);
});
test('regex line tests reset state and match output is bounded',()=>{
    assert.match(t.regexTestLines('^a','g','abc\nabc\nbcd'),/2\/3 lines match/);
    assert.throws(()=>t.regexTestLines('a','g','a\n'.repeat(501)));
    assert.throws(()=>t.regexMatches('(?=(.{3000}))','g','a'.repeat(5000)),/output/i);
});
test('VLSM JSON output carries exact normalized networks and remaining capacity',()=>{
    const data=JSON.parse(a.vlsmPlan('192.0.2.5/24','LAN: 30',{format:'json'}));
    assert.equal(data.parent,'192.0.2.0/24');assert.equal(data.allocated,32);assert.equal(data.unallocated,224);assert.equal(data.subnets[0].requested,30);assert.equal(data.subnets[0].usable,30);
});
test('nftables port expression normalizes ranges and never emits a complete rule',()=>{
    assert.equal(a.portSet('80,81,443,8000-8002','TCP'),'tcp dport { 80-81, 443, 8000-8002 }');
    assert.throws(()=>a.portSet(''));
});
test('DNS TXT and SRV support quoted data, byte limits and service-label validation',()=>{
    assert.equal(a.dnsRecord('TXT','_dmarc.example.org','v=DMARC1; p=reject',300),'_dmarc.example.org. 300 IN TXT "v=DMARC1; p=reject"');
    assert.equal(a.dnsRecord('TXT','example.org','"\\\n',0),'example.org. 0 IN TXT "\\034\\092\\010"');
    assert.equal(a.dnsRecord('SRV','_sip._tcp.example.org','sip.example.org',60,10,{weight:20,port:5060}),'_sip._tcp.example.org. 60 IN SRV 10 20 5060 sip.example.org.');
    assert.throws(()=>a.dnsRecord('TXT','example.org','é'.repeat(128),60));
    assert.throws(()=>a.dnsRecord('SRV','sip.example.org','sip.example.org',60));
});
test('RAID hot spares exclude active capacity and reservation is explicit',()=>{
    const out=a.raidCapacity('5','4 4 4 6','TB',{spares:1,reserve:10});
    assert.match(out,/Estimated usable: 8000000000000 B/);
    assert.match(out,/Hot spares.*6000000000000 B/);
    assert.match(out,/Capacity after reservation: 7200000000000 B/);
    assert.throws(()=>a.raidCapacity('6','4 4 4 4','TB',{spares:1}));
});
test('systemd service advanced options keep defaults, non-root and compatible restart policy',()=>{
    const config={description:'Task',executable:'/usr/bin/true',user:'backup',type:'oneshot',remain:true,online:true,writable:'/var/lib/backup'};
    const out=a.serviceUnit(config);
    for(const line of ['Type=oneshot','RemainAfterExit=yes','Wants=network-online.target','ReadWritePaths=/var/lib/backup'])assert.ok(out.includes(line));
    assert.throws(()=>a.serviceUnit({...config,restart:'always'}));
    assert.throws(()=>a.serviceUnit({...config,writable:'/var/lib/x\nUser=root'}));
});
test('journal query adds shell-quoted identifier, PID and ordering with conflict checks',()=>{
    assert.match(a.journalQuery({identifier:"a'b",pid:123,reverse:true}),/--reverse --identifier='a'\\''b' _PID=123$/);
    assert.throws(()=>a.journalQuery({reverse:true,follow:true}));
    assert.throws(()=>a.journalQuery({pid:'1;id'}));
});
