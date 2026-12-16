import test from 'node:test';
import assert from 'node:assert/strict';
import { networkRangeToCidrs, networkAggregate, ipv4Split, ipv4Contains, ipv4ToInt, intToIPv4, subnet, jsonLossless, convertRadix, exactBytes, transferPlan, cleanUrl, jsonToCsv, regexTransform, parseSymbolicPermissions, chmodFromBits, bitsFromChmod, specialFromChmod, applyUmask, timestampZones, hmacBytes, secureToken, uuidV7, unicodeInspect, systemdMonotonicTimer } from '../src/lib/tools.mjs';

test('IPv4 range cover is minimal, aligned and exact across boundary cases',()=>{
    assert.equal(networkRangeToCidrs('0.0.0.0','255.255.255.255'),'0.0.0.0/0');
    assert.equal(networkRangeToCidrs('255.255.255.255','255.255.255.255'),'255.255.255.255/32');
    assert.equal(networkRangeToCidrs('192.0.2.1','192.0.2.6'),'192.0.2.1/32\n192.0.2.2/31\n192.0.2.4/31\n192.0.2.6/32');
    // Exhaust a /28 address space, checking coverage, alignment and irreducibility.
    for(let start=0;start<16;start++)for(let end=start;end<16;end++){
        const lo=0xc0000200+start,hi=0xc0000200+end;
        const blocks=networkRangeToCidrs(intToIPv4(lo),intToIPv4(hi)).split('\n');
        let next=lo;
        for(const block of blocks){const info=subnet(block); assert.equal(ipv4ToInt(info.network.split('/')[0]),next);assert.equal(next%info.total,0);next+=info.total;}
        assert.equal(next,hi+1);
        assert.equal(networkAggregate(blocks.join('\n')),blocks.join('\n'));
    }
    assert.throws(()=>networkRangeToCidrs('10.0.0.2','10.0.0.1'));
    assert.throws(()=>networkRangeToCidrs('999.0.0.1','10.0.0.1'));
});
test('IPv4 split and membership preserve /0, /31 and /32',()=>{
    assert.equal(ipv4Split('192.0.2.17/24',26),'192.0.2.0/26\n192.0.2.64/26\n192.0.2.128/26\n192.0.2.192/26');
    assert.equal(ipv4Split('0.0.0.0/0',1),'0.0.0.0/1\n128.0.0.0/1');
    assert.equal(ipv4Split('255.255.255.254/31',32),'255.255.255.254/32\n255.255.255.255/32');
    assert.equal(ipv4Contains('192.0.2.0/24','192.0.2.255'),true);
    assert.equal(ipv4Contains('192.0.2.0/24','192.0.3.0'),false);
    assert.throws(()=>ipv4Split('0.0.0.0/0',32));assert.throws(()=>ipv4Split('192.0.2.0/24',23));
});
test('CIDR aggregation removes overlaps and never fills gaps',()=>{
    assert.equal(networkAggregate('192.0.2.128/25\n192.0.2.0/25\n192.0.2.42/32'),'192.0.2.0/24');
    assert.equal(networkAggregate('10.0.0.0/25\n10.0.1.0/25'),'10.0.0.0/25\n10.0.1.0/25');
    assert.equal(networkAggregate('0.0.0.0/1\n128.0.0.0/1'),'0.0.0.0/0');
    assert.throws(()=>networkAggregate('::/0',4));assert.throws(()=>networkAggregate(''));assert.throws(()=>networkAggregate('1.2.3.4/32\n'.repeat(1025)));
});
test('IPv6 range and aggregation support 128-bit boundaries',()=>{
    assert.equal(networkRangeToCidrs('::','ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',6),'::/0');
    assert.equal(networkRangeToCidrs('2001:db8::1','2001:db8::6',6),'2001:db8::1/128\n2001:db8::2/127\n2001:db8::4/127\n2001:db8::6/128');
    assert.equal(networkAggregate('2001:db8:0:0:8000::/65\n2001:db8::/65\n2001:db8::3/128',6),'2001:db8::/64');
    assert.equal(networkAggregate('::/1\n8000::/1',6),'::/0');
    assert.throws(()=>networkRangeToCidrs('::2','::1',6));assert.throws(()=>networkRangeToCidrs('::','::',5));
});
test('lossless JSON preserves numbers, duplicates and original escape lexemes',()=>{
    const compact='{"n":9007199254740993123456789,"n":-0,"b":1.000e+500,"s":"a\\u0062 \\"x\\"", "a":[],"o":{},"x":[1,{"y":true},null]}'.replace(', "a"',',"a"');
    const pretty=jsonLossless(compact,false,2);
    assert.equal(jsonLossless(pretty,true),compact);
    assert.match(pretty,/"n": 9007199254740993123456789,/);
    assert.match(pretty,/"n": -0,/);assert.match(pretty,/"b": 1\.000e\+500,/);
    assert.equal(jsonLossless(' { "x" : [ ] } ',false,'\t'),'{\n\t"x": []\n}');
    assert.equal(jsonLossless(' -0.00E-2 ',true),'-0.00E-2');
    for(const invalid of ['{"x":}','[1,]','NaN','"\\q"','true false'])assert.throws(()=>jsonLossless(invalid));
    assert.throws(()=>jsonLossless('['.repeat(129)+'0'+']'.repeat(129)));
});
test('arbitrary radix conversions use BigInt without precision loss',()=>{
    assert.equal(convertRadix('ZZ',36,10),'1295');assert.equal(convertRadix('-101',2,16),'-5');
    const n='1234567890123456789012345678901234567890';
    for(let r=2;r<=36;r++)assert.equal(convertRadix(convertRadix(n,10,r),r,10),n);
    assert.throws(()=>convertRadix('2',2,10));assert.throws(()=>convertRadix('x',37,10));assert.throws(()=>convertRadix('1.5',10,2));
});
test('exact bytes conversion avoids Number rounding and handles fractional bits',()=>{
    assert.match(exactBytes('9007199254740993','B'),/^B: 9007199254740993\nbit: 72057594037927944\n/);
    assert.match(exactBytes('1','bit'),/^B: 0\.125\nbit: 1\n/);
    assert.match(exactBytes('0.1','KiB'),/^B: 102\.4\nbit: 819\.2\n/);
    assert.match(exactBytes('1','PiB'),/^B: 1125899906842624\n/);
    assert.match(exactBytes('1','B'),/PiB: 0\.00000000000000088817841970012523233890533447265625$/);
    for(const bad of ['-1','1e6','Infinity','','.1','1'.repeat(101)])assert.throws(()=>exactBytes(bad,'B'));
});
test('transfer planning solves inverse equations with explicit efficiency',()=>{
    assert.match(transferPlan('10','GB','0','Mbps',50,800,'required-rate'),/^Required nominal speed: 200 Mbps/);
    assert.match(transferPlan('','GB',100,'Mbps',50,800,'max-size'),/^Estimated transferable size: 5 GB/);
    assert.match(transferPlan('0','B','1','MB/s',100,1,'required-rate'),/^Required nominal speed: 0 MB\/s/);
    assert.throws(()=>transferPlan('10','GB',100,'Mbps',0,10,'max-size'));
    assert.throws(()=>transferPlan('10','GB',100,'Mbps',100,0,'max-size'));
    assert.throws(()=>transferPlan('10','GB',100,'Mbps',101,10,'max-size'));
});
test('URL cleaning removes credentials and named parameters without visiting it',()=>{
    assert.equal(cleanUrl('https://u:p@example.org/?z=1&utm_source=a&utm_source=b&a=2&a=3#part',{remove:['utm_source'],sort:true,fragment:true}),'https://example.org/?a=2&a=3&z=1');
    assert.equal(cleanUrl('https://example.org/?x=a%2Fb#part'),'https://example.org/?x=a%2Fb#part');
    assert.equal(cleanUrl('https://u:p@example.org/'),'https://example.org/');
    assert.throws(()=>cleanUrl('file:///etc/passwd'));
});
test('CSV formula-prefix option affects cells and headers only when requested',()=>{
    const data=JSON.stringify([{'=header':'=1+1',a:'  +7',b:'@x',c:'plain',d:'\tvalue',e:'-42',f:'＝1',g:'quoted,"x"'}]);
    const original=jsonToCsv(data), mitigated=jsonToCsv(data,',',true);
    assert.match(original,/"=header"/);assert.match(mitigated,/"'=header"/);assert.match(mitigated,/"'=1\+1"/);
    for(const value of ['  +7','@x','\tvalue','-42','＝1'])assert.ok(mitigated.includes('"\''+value+'"'));
    assert.ok(mitigated.includes('"plain"'));assert.ok(mitigated.includes('"quoted,""x"""'));
    assert.equal(jsonToCsv(data,',',false),original);
});
test('regex replace and split obey literal semantics and output caps',()=>{
    assert.equal(regexTransform('a','g','aba','replace','$&'),'$&b$&');
    assert.equal(regexTransform('a','','aba','replace','X'),'Xba');
    assert.equal(regexTransform('(?:)','gu','😀','replace','.'),'.😀.');
    assert.deepEqual(JSON.parse(regexTransform('(,)','','a,b,c','split')),['a',',','b',',','c']);
    assert.throws(()=>regexTransform('a','g','a'.repeat(1000),'replace','x'.repeat(500)));
    assert.throws(()=>regexTransform(',','','a,'.repeat(1001),'split'));
    assert.throws(()=>regexTransform('a','gg','a','replace','b'));
});

test('ls symbolic parsing round-trips every chmod mode and umask applies only low nine bits',()=>{
    for(let n=0;n<=0o7777;n++){
        const mode=n.toString(8).padStart(3,'0'), original=chmodFromBits(bitsFromChmod(mode),specialFromChmod(mode));
        assert.deepEqual(parseSymbolicPermissions(original.symbolic),original);
    }
    assert.equal(parseSymbolicPermissions('-rwsr-xr-x').octal,'4755');
    assert.equal(parseSymbolicPermissions('drwxrwxrwt').octal,'1777');
    assert.equal(applyUmask('666','0022').octal,'644');assert.equal(applyUmask('777','0077').octal,'700');
    assert.throws(()=>parseSymbolicPermissions('rwxrwxrws'));assert.throws(()=>applyUmask('777','1777'));
});
test('time zone comparison preserves the instant and observes DST',()=>{
    const winter=timestampZones(new Date('2026-01-01T12:00:00Z'),['UTC','America/New_York','Europe/Istanbul']);
    assert.match(winter,/America\/New_York:.*07:00:00 GMT-05:00/);assert.match(winter,/Europe\/Istanbul:.*15:00:00 GMT\+03:00/);
    const summer=timestampZones(new Date('2026-07-01T12:00:00Z'),['America/New_York']);
    assert.match(summer,/08:00:00 GMT-04:00/);assert.throws(()=>timestampZones(new Date(),['Not/AZone']));
});
test('HMAC Web Crypto agrees with RFC 4231 test case 1',async()=>{
    const bytes=new TextEncoder().encode('Hi There'),key='0b'.repeat(20);
    assert.equal(await hmacBytes(bytes,'SHA-256',key,'hex'),'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
    assert.equal(await hmacBytes(bytes,'SHA-384',key,'hex'),'afd03944d84895626b0825f4ab46907f15f9dadbe4101ec682aa034c7cebc59cfaea9ea9076ede7f4af152e8b2fa9cb6');
    assert.equal(await hmacBytes(bytes,'SHA-512',key,'hex'),'87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cde daa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854'.replace(' ',''));
    await assert.rejects(()=>hmacBytes(bytes,'SHA-1',key,'hex'));await assert.rejects(()=>hmacBytes(bytes,'SHA-256','0','hex'));
});
test('UUID v7 exposes correct version, variant and 48-bit timestamp; tokens have expected encoding',()=>{
    const now=1645557742000;
    for(let i=0;i<10;i++){
        const u=uuidV7(now);assert.match(u,/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.equal(parseInt(u.replaceAll('-','').slice(0,12),16),now);
    }
    assert.match(secureToken(32,'hex'),/^[a-f0-9]{64}$/);assert.match(secureToken(32,'base64url'),/^[A-Za-z0-9_-]{43}$/);
    assert.throws(()=>uuidV7(-1));assert.throws(()=>secureToken(8,'hex'));
});
test('Unicode inspector shows UTF-16 offsets for surrogate pairs, marks and invisible code points',()=>{
    const output=unicodeInspect('a😀\u200be\u0301');
    assert.match(output,/0: U\+0061/);assert.match(output,/1: U\+1F600/);assert.match(output,/3: U\+200B/);assert.match(output,/5: U\+0301/);
    assert.match(unicodeInspect('a'.repeat(257)),/First 256 code points only/);
});
test('monotonic systemd timer excludes Persistent and rejects directive injection',()=>{
    const timer=systemdMonotonicTimer('backup.service',60,3600,30,5);
    assert.match(timer,/OnBootSec=60s\nOnUnitActiveSec=3600s\nAccuracySec=30s\nRandomizedDelaySec=5s/);assert.doesNotMatch(timer,/Persistent=/);
    assert.doesNotMatch(systemdMonotonicTimer('backup.service',60,0,30,0),/OnUnitActiveSec=/);
    assert.throws(()=>systemdMonotonicTimer('a.service\nOnCalendar=*',60,0,1,0));assert.throws(()=>systemdMonotonicTimer('a.service',0,0,1,0));
});
