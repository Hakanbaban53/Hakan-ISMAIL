import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cronFieldExpression, parseCron, nextRunsAtOffset, nextRuns, describeCron,
    subnetFromMask, subnet, chmodFromBits, bitsFromChmod, specialFromChmod,
    dateFromISO, dateToUnix, jsonFormat, encodeText, compareDigest, generatePassword,
    convertBytes, transferTime, convertBase, appendUrlParams, jwtDecode, textStats,
    textTransform, colorInput, contrastRatio, ipv6Subnet, durationConvert,
    csvToJson, jsonToCsv, systemdTimer, dateDifference, inspectHeaders, regexMatches,
} from '../src/lib/tools.mjs';

test('visual cron fields: all, selected values, range and step, custom names', () => {
    assert.equal(cronFieldExpression(0,'any'),'*');
    assert.equal(cronFieldExpression(0,'values',{values:[59,0,15,15]}),'0,15,59');
    assert.equal(cronFieldExpression(1,'range',{start:8,end:18,step:2}),'8-18/2');
    assert.equal(cronFieldExpression(2,'range',{start:1,end:31,step:1}),'1-31');
    assert.equal(cronFieldExpression(3,'step',{step:3}),'*/3');
    assert.equal(cronFieldExpression(4,'custom',{custom:'MON-FRI'}),'MON-FRI');
    for(const args of [[5,'any'],[0,'values'],[0,'values',{values:[60]}],[0,'range',{start:10,end:2}],[1,'step',{step:0}],[3,'custom',{custom:'JANJAN'}],[4,'custom',{custom:'SUNMON'}],[0,'unknown']])
        assert.throws(()=>cronFieldExpression(...args));
    assert.throws(()=>parseCron('0 0 1 FEBFEB *'));
});
test('cron previews fixed offsets, strict after, leap century, OR semantics and limits', () => {
    const from=new Date('2026-12-15T06:00:00Z');
    assert.equal(nextRunsAtOffset('0 9 * * *',from,1,180)[0].toISOString(),'2026-12-16T06:00:00.000Z');
    assert.equal(nextRunsAtOffset('0 0 1 JAN *',new Date('2026-12-30Z'),1,330)[0].toISOString(),'2026-12-31T18:30:00.000Z');
    assert.equal(nextRunsAtOffset('0 0 * * SUN',new Date('2026-12-19T23:00Z'),1,-480)[0].toISOString(),'2026-12-20T08:00:00.000Z');
    assert.equal(nextRuns('0 0 29 FEB *',new Date('2096-02-29T00:00:00Z'),1)[0].toISOString(),'2104-02-29T00:00:00.000Z');
    assert.equal(nextRuns('0 0 31 FEB *',from,5).length,0);
    assert.match(describeCron('0 0 1-31 * MON'),/Every day/);
    assert.throws(()=>nextRunsAtOffset('* * * * *',from,5,841));
    assert.throws(()=>nextRuns('* * * * *',from,101));
});
test('dotted IPv4 netmask handles /0, /31, /32 and rejects noncontiguous bits',()=>{
    assert.deepEqual(subnetFromMask('192.168.1.42','255.255.255.0'),subnet('192.168.1.42/24'));
    assert.equal(subnetFromMask('1.2.3.4','0.0.0.0').total,4294967296);
    assert.equal(subnetFromMask('1.2.3.4','255.255.255.254').usable,2);
    assert.equal(subnetFromMask('1.2.3.4','255.255.255.255').usable,1);
    assert.throws(()=>subnetFromMask('1.2.3.4','255.0.255.0'));
});
test('all 4096 chmod modes round trip, special flags and symbolic positions',()=>{
    for(let n=0;n<4096;n++){
        const mode=n.toString(8).padStart(4,'0');
        const result=chmodFromBits(bitsFromChmod(mode),specialFromChmod(mode));
        assert.equal(parseInt(result.octal,8),n);
    }
    assert.equal(chmodFromBits(bitsFromChmod('4755'),specialFromChmod('4755')).symbolic,'rwsr-xr-x');
    assert.equal(chmodFromBits(bitsFromChmod('2640'),specialFromChmod('2640')).symbolic,'rw-r-S---');
    assert.equal(chmodFromBits(bitsFromChmod('1777'),specialFromChmod('1777')).symbolic,'rwxrwxrwt');
    assert.equal(chmodFromBits(bitsFromChmod('1666'),specialFromChmod('1666')).symbolic,'rw-rw-rwT');
});
test('ISO timestamps validate calendar fields and explicit timezone offsets',()=>{
    assert.equal(dateFromISO('2026-01-01T09:00:00+03:00').toISOString(),'2026-01-01T06:00:00.000Z');
    assert.equal(dateFromISO('1970-01-01T00:00:00-05:30').toISOString(),'1970-01-01T05:30:00.000Z');
    assert.equal(dateFromISO('2024-02-29T00:00Z').toISOString(),'2024-02-29T00:00:00.000Z');
    for(const v of ['2026-02-29T00:00Z','2026-01-01T24:00Z','2026-01-01T00:00+15:00','2026-01-01T00:00+05:60','2026-01-01T00:00'])assert.throws(()=>dateFromISO(v));
    assert.throws(()=>dateToUnix('2026-01-01T00:00:60'));
});
test('JSON configurable indentation, nested key ordering and validation',()=>{
    assert.equal(jsonFormat('{"z":1,"a":{"z":1,"a":2}}',false,4,true),'{\n    "a": {\n        "a": 2,\n        "z": 1\n    },\n    "z": 1\n}');
    assert.match(jsonFormat('{"x":1}',false,'\t'),/\n\t"x"/);
    assert.throws(()=>jsonFormat('{}',false,3));
    assert.equal(jsonFormat('{"__proto__":{"x":1}}',true,2,true),'{"__proto__":{"x":1}}');
});
test('encoding operations round trip Unicode, reserved characters, and reject bad bytes',()=>{
    const input='İstanbul 🐧 + & =';
    for(const [enc,dec] of [['b64e','b64d'],['b64ue','b64ud'],['urle','urld'],['forme','formd'],['hexe','hexd']])assert.equal(encodeText(encodeText(input,enc),dec),input);
    assert.equal(encodeText('<script> & "','htmle'),'&lt;script&gt; &amp; &quot;');
    assert.equal(encodeText('a+b c','forme'),'a%2Bb+c');
    for(const [v,o] of [['A','hexd'],['ff','hexd'],['%%%','b64ud'],['%', 'formd'],['x','bad']])assert.throws(()=>encodeText(v,o));
});
test('hash comparison is case-insensitive and validates expected length',()=>{
    assert.equal(compareDigest('abcd',' ABCD '),'Digest matches.');
    assert.equal(compareDigest('abcd','1234'),'Digest does not match.');
    assert.equal(compareDigest('abcd',''),'');
    assert.throws(()=>compareDigest('abcd','abc'));
    assert.throws(()=>compareDigest('abcd','xyz!'));
});
test('password exclusion and selected character sets',()=>{
    for(let i=0;i<20;i++){
        const value=generatePassword(128,['lower','upper','number','symbol'],true);
        assert.doesNotMatch(value,/[0O1Il]/);
        assert.match(value,/[a-z]/);assert.match(value,/[A-Z]/);assert.match(value,/\d/);assert.match(value,/[^a-z0-9]/i);
    }
});
test('storage bit/PB/PiB units and effective bandwidth',()=>{
    assert.match(convertBytes(8,'bit'),/^B: 1\n/);
    assert.match(convertBytes(1,'PB'),/^B: 1000000000000000\n/);
    assert.match(convertBytes(1,'PiB'),/TiB: 1024/);
    assert.match(transferTime(10,'GB',100,'Mbps',50,4),/^0d 0h 26m 40s/);
    assert.match(transferTime(10,'GB',100,'Mbps',50,4),/Per stream \(equal share\): 1.5625 MB\/s/);
    assert.throws(()=>transferTime(1,'GB',1,'Mbps',0));assert.throws(()=>transferTime(1,'GB',1,'Mbps',101));assert.throws(()=>transferTime(1,'GB',1,'Mbps',50,0));
});
test('signed bit patterns and exact range checks',()=>{
    assert.match(convertBase('-1',10,8),/11111111/);
    assert.match(convertBase('-128',10,8),/10000000/);
    assert.match(convertBase('127',10,8),/01111111/);
    assert.throws(()=>convertBase('128',10,8));assert.throws(()=>convertBase('-129',10,8));assert.throws(()=>convertBase('1',10,12));
});
test('URL builder retains repeated keys and encodes reserved data; credentials rejected',()=>{
    const result=new URL(appendUrlParams('https://example.org/?x=1#hash','x=2\nq=a+b&c\nempty='));
    assert.deepEqual(result.searchParams.getAll('x'),['1','2']);assert.equal(result.searchParams.get('q'),'a+b&c');assert.equal(result.hash,'#hash');assert.equal(result.searchParams.get('empty'),'');
    assert.throws(()=>appendUrlParams('javascript:alert(1)','x=y'));assert.throws(()=>appendUrlParams('https://u:p@example.org','x=y'));assert.throws(()=>appendUrlParams('https://example.org','no-equals'));
});
test('JWT time claims are informational and keep signature warning',()=>{
    const header=Buffer.from('{"alg":"none"}').toString('base64url'),payload=Buffer.from('{"exp":100,"nbf":300,"iat":"bad"}').toString('base64url');
    const result=jwtDecode(`${header}.${payload}.`,new Date(200000));
    assert.match(result,/exp: .*\(expired\)/);assert.match(result,/nbf: .*\(not yet valid\)/);assert.match(result,/iat: Invalid NumericDate/);assert.match(result,/Signature not verified/);
});
test('text graphemes and transforms',()=>{
    assert.match(textStats('e\u0301'),/Grapheme clusters: 1/);
    assert.equal(textTransform(' a \r\n b  ','trim'),'a\nb');assert.equal(textTransform('b\na\nb','unique'),'b\na');assert.equal(textTransform('b\na','sort'),'a\nb');assert.equal(textTransform('a🐧','reverse'),'🐧a');assert.equal(textTransform('ab','upper'),'AB');assert.equal(textTransform('AB','lower'),'ab');assert.throws(()=>textTransform('x','bad'));
});
test('color inputs and WCAG contrast calculations',()=>{
    assert.equal(colorInput('255,0,128','rgb'),'#ff0080');assert.equal(colorInput('120,100,50','hsl'),'#00ff00');assert.equal(colorInput('360,100,50','hsl'),'#ff0000');
    assert.match(contrastRatio('#fff','#000'),/Contrast: 21.00:1/);assert.match(contrastRatio('#777','#777'),/AA normal text: Fail/);
    for(const x of [['256,0,0','rgb'],['1.5,0,0','rgb'],['0,101,50','hsl'],['1,2','rgb']])assert.throws(()=>colorInput(...x));
});
test('IPv6 exact subnet arithmetic, compression and edge prefix lengths',()=>{
    assert.match(ipv6Subnet('2001:db8::1/64'),/Network: 2001:0db8:0000:0000:0000:0000:0000:0000\/64/);
    assert.match(ipv6Subnet('::/0'),/Addresses: 340282366920938463463374607431768211456/);
    assert.match(ipv6Subnet('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff/128'),/Addresses: 1\n/);
    assert.match(ipv6Subnet('::1/127'),/Addresses: 2\n/);
    for(const x of ['1::2::3/64','1:2:3/64','::/129','::ffff:192.0.2.1/128','::g/64','fe80::1%eth0/64','1:2:3:4:5:6:7:8::/64'])assert.throws(()=>ipv6Subnet(x));
});
test('duration and UTC date differences, carry rounding and invalid inputs',()=>{
    assert.match(durationConvert(90,'min'),/^0d 1h 30m/);assert.match(durationConvert(1.9999,'s'),/^0d 0h 0m 2s 0ms/);assert.match(durationConvert(1,'w'),/d: 7/);
    assert.match(dateDifference('2024-02-28T12:00','2024-03-01T12:00'),/2d 0h/);assert.match(dateDifference('2026-01-02T00:00','2026-01-01T00:00'),/End precedes start/);
    for(const [v,u] of [[-1,'s'],['','h'],[1,'months'],[1e308,'w']])assert.throws(()=>durationConvert(v,u));
});
test('CSV quoted fields, multiline cells, delimiter and JSON round trip',()=>{
    const csv='name,note\r\n"a,b","hello\nworld"\r\n"a""b",x';
    assert.deepEqual(JSON.parse(csvToJson(csv)),[{name:'a,b',note:'hello\nworld'},{name:'a"b',note:'x'}]);
    assert.deepEqual(JSON.parse(csvToJson('a;b\n1;2',';')),[{a:'1',b:'2'}]);
    assert.deepEqual(JSON.parse(csvToJson(jsonToCsv(JSON.stringify([{x:'a,b',y:'"'}])))),[{x:'a,b',y:'"'}]);
    assert.deepEqual(JSON.parse(csvToJson('__proto__\nvalue')),[JSON.parse('{"__proto__":"value"}')]);
    for(const x of ['','a,a\n1,2','a,b\n1','a\n"x','a\n"x"z','a\nx"y'])assert.throws(()=>csvToJson(x));
    for(const x of ['{}','[]','[1]','[{}]'])assert.throws(()=>jsonToCsv(x));
});
test('systemd calendar timer configuration and injection checks',()=>{
    const result=systemdTimer('backup.service','weekdays','09:30',true,120);
    assert.match(result,/OnCalendar=Mon\.\.Fri \*-\*-\* 09:30:00/);assert.match(result,/Persistent=true/);assert.match(result,/RandomizedDelaySec=120s/);
    for(const s of ['daily','weekly','monthly','yearly'])assert.match(systemdTimer('backup.service',s,'00:00',false,0),/Persistent=false/);
    for(const x of [['a\n[Timer].service','daily','09:00',true,0],['a.service','bad','09:00',true,0],['a.service','daily','24:00',true,0],['a.service','daily','09:00',true,-1]])assert.throws(()=>systemdTimer(...x));
});
test('HTTP header parser retains duplicates and redacts common secrets',()=>{
    const result=inspectHeaders('GET /?token=secret HTTP/1.1\nHost: example.org\nCookie: secret\nSet-Cookie: a\nset-cookie: b');
    assert.match(result,/Fields: 4 \(3 unique\)/);assert.doesNotMatch(result,/secret/);assert.equal((result.match(/set-cookie:/g)||[]).length,2);
    assert.match(inspectHeaders('Authorization: Bearer abc',false),/Bearer abc/);
    assert.throws(()=>inspectHeaders('not a header'));assert.throws(()=>inspectHeaders('A: b\n\nbody'));
});
test('regex worker algorithm handles groups, zero width, flags, caps and syntax errors',()=>{
    assert.match(regexMatches('(\\w+)=(\\d+)','g','count=42 size=1'),/2 matches/);
    assert.match(regexMatches('(?<name>\\w+)','g','abc'),/Named groups: {"name":"abc"}/);
    assert.match(regexMatches('(?:)','gu','🐧'),/2 matches/);
    assert.match(regexMatches('a','g','a'.repeat(110)),/First 100 matches/);
    assert.match(regexMatches('x','','abc'),/0 matches/);
    for(const x of [['(','g','x'],['a','gg','a'],['a','z','a'],['','g','a'],['a','g','x'.repeat(50001)]])assert.throws(()=>regexMatches(...x));
});
