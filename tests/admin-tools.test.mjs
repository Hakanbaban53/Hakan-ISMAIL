import test from 'node:test';
import assert from 'node:assert/strict';
import { vlsmPlan, comparePorts, dnsRecord, reverseDns, raidCapacity, serviceUnit, journalQuery } from '../src/lib/admin-tools.mjs';
import { springSamples, springEasing } from '../src/lib/spring.mjs';
import { subnet, ipv4ToInt } from '../src/lib/tools.mjs';

test('VLSM allocates largest first, with exact spare blocks and point-to-point opt-in',()=>{
    const result=vlsmPlan('192.168.10.77/24','Management: 20\nOffice: 100\nLab: 50\nUplink: 2',{pointToPoint:true});
    assert.match(result,/Office: 192\.168\.10\.0\/25/);
    assert.match(result,/Lab: 192\.168\.10\.128\/26/);
    assert.match(result,/Management: 192\.168\.10\.192\/27/);
    assert.match(result,/Uplink: 192\.168\.10\.224\/31/);
    assert.match(result,/Unallocated addresses: 30/);
    assert.match(vlsmPlan('192.0.2.0/30','link: 2'),/link: 192\.0\.2\.0\/30/);
    assert.match(vlsmPlan('0.0.0.0/0','all: 4294967294'),/Unallocated addresses: 0/);
});
test('VLSM property: all allocated and free CIDRs are aligned, disjoint and cover the parent',()=>{
    let seed=25;
    for(let i=0;i<100;i++){
        const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
        const input=Array.from({length:10},(_,j)=>`sub${j}: ${1+rand()%45}`).join('\n');
        const result=vlsmPlan('10.0.0.0/22',input);
        const ranges=[...result.matchAll(/(?:^sub\d+: |^)(\d+\.\d+\.\d+\.\d+\/\d+)$/gm)].map(([,cidr])=>{const s=subnet(cidr);return [ipv4ToInt(s.network.split('/')[0]),s.total];}).sort((a,b)=>a[0]-b[0]);
        let cursor=ipv4ToInt('10.0.0.0');
        for(const [first,size] of ranges){assert.equal(first,cursor);assert.equal(first%size,0);cursor+=size;}
        assert.equal(cursor,ipv4ToInt('10.0.4.0'));
    }
});
test('VLSM rejects overflow, duplicates and invalid requests',()=>{
    for(const args of [['192.0.2.0/30','a: 3'],['192.0.2.0/24','a: 1\nA: 1'],['192.0.2.0/24','a: 0'],['192.0.2.0/24','bad'],['192.0.2.0/24','a: 4294967295']]) assert.throws(()=>vlsmPlan(...args));
});
test('port planner computes exact set operations across inclusive boundaries',()=>{
    const output=comparePorts('22,80,443,8000-8010,8001','443,8080,8005-8015');
    assert.match(output,/A: 14 ports: 22, 80, 443, 8000-8010/);
    assert.match(output,/Union: 20 ports: 22, 80, 443, 8000-8015, 8080/);
    assert.match(output,/Intersection: 7 ports: 443, 8005-8010/);
    assert.match(output,/A only: 7 ports: 22, 80, 8000-8004/);
    assert.match(output,/B only: 6 ports: 8011-8015, 8080/);
    assert.match(comparePorts('1-65535','1,65535','UDP'),/A only: 65533 ports: 2-65534/);
    assert.match(comparePorts('',''),/Union: 0 ports: none/);
    for(const bad of ['0','65536','5-1','22/tcp','1--2','2.5','1;2'])assert.throws(()=>comparePorts(bad,''));
});
test('port set normalization merges adjacent ranges without adding gaps',()=>{
    assert.match(comparePorts('10-20 1-9 22 23 25','20-22'),/A: 23 ports: 1-20, 22-23, 25/);
    assert.match(comparePorts('10-20 1-9 22 23 25','20-22'),/A only: 21 ports: 1-19, 23, 25/);
});
test('DNS builder outputs absolute canonical names and exact reverse DNS',()=>{
    assert.equal(dnsRecord('A','App.Example.Org.','192.0.2.10','3600'),'app.example.org. 3600 IN A 192.0.2.10');
    assert.equal(dnsRecord('AAAA','app.example','2001:0db8:0:0:0:0:0:1',0),'app.example. 0 IN AAAA 2001:db8::1');
    assert.equal(dnsRecord('MX','example.org','mail.example.org',300,5),'example.org. 300 IN MX 5 mail.example.org.');
    assert.equal(dnsRecord('CNAME','app.example','edge.example',60),'app.example. 60 IN CNAME edge.example.');
    assert.equal(dnsRecord('NS','example.org','ns.example.org',600),'example.org. 600 IN NS ns.example.org.');
    assert.equal(dnsRecord('PTR','192.0.2.10','host.example.org',3600),'10.2.0.192.in-addr.arpa. 3600 IN PTR host.example.org.');
    assert.equal(reverseDns('2001:db8::1'),'1.'+'0.'.repeat(23)+'8.b.d.0.1.0.0.2.ip6.arpa.');
});
test('DNS builder rejects bad addresses, TTL, preferences and record injection',()=>{
    for(const args of [['A','a.example','256.0.0.1',30],['AAAA','a.example','::1/64',30],['PTR','::1%eth0','host.example',30],['A','evil\nnew','1.2.3.4',30],['NS','a.example','b.example\nIN A 1.2.3.4',30],['A','a.example','1.2.3.4',2147483648],['MX','a.example','b.example',30,65536],['SOA','a.example','a',30]])assert.throws(()=>dnsRecord(...args));
});
test('RAID capacity keeps parity, mixed-drive waste and exact byte accounting separate',()=>{
    const out=raidCapacity('5','4 4 6 6','TB');
    assert.match(out,/Raw capacity: 20000000000000 B/);
    assert.match(out,/Estimated usable: 12000000000000 B/);
    assert.match(out,/Mirror\/parity overhead: 4000000000000 B/);
    assert.match(out,/Unequal-size unused capacity: 4000000000000 B/);
    assert.match(out,/Utilization: 60.00%/);
    for(const [level,disks,expected] of [['0','1 1',2],['1','1 1 1',1],['5','1 1 1',2],['6','1 1 1 1',2],['10','1 1 1 1 1 1',3]])assert.match(raidCapacity(level,disks,'GiB'),new RegExp(`Estimated usable: ${BigInt(expected)*1073741824n} B`));
    assert.match(raidCapacity('0','0.000000001 0.000000001','GB'),/Estimated usable: 2 B/);
    for(const args of [['10','1 1 1','TB'],['6','1 1 1','TB'],['5','1 1','TB'],['0','0 1','TB'],['0','-1 1','TB'],['0','0.1 0.1','GiB'],['0','1 1','fake']])assert.throws(()=>raidCapacity(...args));
});
const baseService={description:'Worker 100%',executable:'/usr/bin/echo',args:'hello world\n$HOME\n%n\n"quoted"\\path',user:'backup',directory:'/var/lib/backup'};
test('service unit uses non-root user, literal argument escaping and explicit hardening',()=>{
    const out=serviceUnit(baseService);
    assert.match(out,/Description=Worker 100%%/);
    assert.ok(out.includes('ExecStart=/usr/bin/echo "hello world" "$$HOME" "%%n" "\\"quoted\\"\\\\path"'));
    assert.match(out,/User=backup/);assert.match(out,/ProtectSystem=strict/);
    assert.doesNotMatch(serviceUnit({...baseService,harden:false}),/ProtectSystem=/);
});
test('service unit rejects root, directive injection, invalid paths and controls',()=>{
    for(const changes of [{user:'root'},{user:'nobody'},{user:'x\nUser=root'},{executable:'sh -c'},{executable:'/usr/bin/../bin/sh'},{description:'oops\n[Install]'},{description:'oops\\'},{args:'a\u0000b'},{restart:'bad'},{delay:'-1'}])assert.throws(()=>serviceUnit({...baseService,...changes}));
});
test('journal query escapes shell metacharacters and handles multiple units',()=>{
    const result=journalQuery({unit:'sshd.service nginx.service',boot:'-1',since:"today'; echo injected; #",priority:'warning',format:'json',follow:true,user:true});
    assert.equal(result,"journalctl --no-pager --user --unit='sshd.service' --unit='nginx.service' --boot=-1 --priority=warning --since='today'\\''; echo injected; #' --lines=100 --output=json --follow");
    assert.doesNotMatch(journalQuery({boot:'all'}),/--boot/);
    for(const changes of [{unit:'--help'},{unit:'a.service;id'},{boot:'1'},{priority:'x'},{lines:0},{format:'x'},{since:'x\ny'}])assert.throws(()=>journalQuery(changes));
});
test('spring easing has real underdamped overshoot, smooth start and settled endpoint',()=>{
    const values=springSamples();assert.equal(values.length,47);assert.equal(values[0],0);assert.equal(values.at(-1),1);assert.ok(values[1]<.04);assert.ok(Math.max(...values)>1.025&&Math.max(...values)<1.08);assert.ok(Math.abs(values.at(-2)-1)<.002);assert.match(springEasing(),/^linear\(0, /);
});
