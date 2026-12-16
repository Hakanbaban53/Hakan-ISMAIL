import { subnet, ipv4ToInt, intToIPv4, parseIPv6Cidr, canonicalIPv6, networkRangeToCidrs } from './network.mjs';

function integer(raw, min, max, label) {
    const value = String(raw).trim();
    if (!/^\d{1,10}$/.test(value) || Number(value) < min || Number(value) > max) throw Error(`${label}: enter an integer from ${min} to ${max}.`);
    return Number(value);
}
function boundedText(raw, max, label) {
    const value = String(raw);
    if (value.length > max) throw Error(`${label} exceeds ${max} characters.`);
    return value;
}

// Largest-first allocation of power-of-two blocks, aligned inside a single CIDR.
export function vlsmAllocation(parent, requests, { pointToPoint = false } = {}) {
    const { network, total } = subnet(parent);
    const start = BigInt(ipv4ToInt(network.split('/')[0]));
    const end = start + BigInt(total);
    const lines = boundedText(requests, 16000, 'Requests').trim().split(/\r?\n/).filter(x => x.trim());
    if (!lines.length || lines.length > 128) throw Error('Enter 1–128 requests, one name: hosts per line.');
    const seen = new Set();
    const wanted = lines.map((line, index) => {
        const match = /^\s*([\w .-]{1,48}):\s*(\d{1,10})\s*$/.exec(line);
        if (!match) throw Error(`Line ${index + 1}: use name: hosts.`);
        const name = match[1].trim();
        if (!name || seen.has(name.toLowerCase())) throw Error('Subnet names must be nonempty and unique.');
        seen.add(name.toLowerCase());
        const hosts = BigInt(integer(match[2], 1, 4294967294, 'Host count'));
        const need = pointToPoint && hosts === 2n ? 2n : hosts + 2n;
        let size = 1n, bits = 0;
        while (size < need) { size *= 2n; bits++; }
        return { name, hosts, size, prefix: 32 - bits, index };
    }).sort((a,b) => a.size > b.size ? -1 : a.size < b.size ? 1 : a.index - b.index);
    let cursor = start;
    const records = [];
    for (const request of wanted) {
        const {name, hosts, size, prefix} = request;
        // Sorted sizes divide every previous size and the parent alignment.
        if (cursor % size || cursor + size > end) throw Error(`Not enough address space for ${name}. Choose a larger parent network.`);
        const first = intToIPv4(Number(cursor));
        const allocated = subnet(`${first}/${prefix}`);
        records.push({name, requested:Number(hosts), ...allocated});
        cursor += size;
    }
    const remaining = end - cursor;
    const free = remaining ? networkRangeToCidrs(intToIPv4(Number(cursor)), intToIPv4(Number(end-1n))) : 'None';
    return {parent:network,allocated:Number(cursor-start),unallocated:Number(remaining),subnets:records,free:remaining?free.split('\n'):[]};
}
export function formatVlsmPlan(plan,format='text') {
    if(format==='json')return JSON.stringify(plan,null,2);
    if(format!=='text')throw Error('Choose text or JSON output.');
    const rows=plan.subnets.map(r=>`${r.name}: ${r.network}\n  Requested: ${r.requested} · Usable: ${r.usable}\n  Hosts: ${r.first} – ${r.last}\n  Broadcast: ${r.broadcast}`);
    return `Parent: ${plan.parent}\nAllocated addresses: ${plan.allocated} / ${plan.allocated+plan.unallocated}\nUnallocated addresses: ${plan.unallocated}\n\n${rows.join('\n\n')}\n\nUnallocated CIDRs:\n${plan.free.join('\n')||'None'}`;
}
export function vlsmPlan(parent,requests,{pointToPoint=false,format='text'}={}) {
    return formatVlsmPlan(vlsmAllocation(parent,requests,{pointToPoint}),format);
}

function portMask(raw) {
    const value = boundedText(raw, 12000, 'Port list').trim();
    const changes = new Int32Array(65537);
    const parts = value ? value.split(/[\s,]+/) : [];
    if (parts.length > 2048) throw Error('Use at most 2048 port ranges per list.');
    for (const part of parts) {
        const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
        if (!match) throw Error('Use ports or ascending ranges separated by commas or whitespace.');
        const low = integer(match[1],1,65535,'Port'), high = integer(match[2] ?? match[1],low,65535,'Range end');
        changes[low]++; changes[high+1]--;
    }
    const mask = new Uint8Array(65536);
    for(let i=1, active=0;i<=65535;i++){active+=changes[i]; mask[i]=active>0?1:0;}
    return mask;
}
function portIntervals(a,b, predicate) {
    const parts=[]; let start=0,count=0;
    for(let i=1;i<=65536;i++) {
        const selected=i<=65535 && predicate(a[i],b[i]);
        if(selected){if(!start)start=i;count++;}
        else if(start){parts.push(start===i-1?String(start):`${start}-${i-1}`);start=0;}
    }
    return {count,parts};
}
function portRanges(a,b,predicate) {
    const {count,parts}=portIntervals(a,b,predicate);
    return `${count} port${count===1?'':'s'}: ${parts.join(', ')||'none'}`;
}
export function portSet(raw,protocol='TCP') {
    if(!['TCP','UDP','SCTP'].includes(protocol)) throw Error('Choose a supported protocol label.');
    const mask=portMask(raw), {parts}=portIntervals(mask,mask,x=>x);
    if(!parts.length) throw Error('Enter at least one port.');
    return `${protocol.toLowerCase()} dport { ${parts.join(', ')} }`;
}
export function comparePorts(first, second, protocol = 'TCP') {
    if (!['TCP','UDP','SCTP'].includes(protocol)) throw Error('Choose a supported protocol label.');
    const a=portMask(first),b=portMask(second);
    return `${protocol} port plan (no rules applied)\n\nA: ${portRanges(a,b,x=>x)}\nB: ${portRanges(a,b,(_,y)=>y)}\nUnion: ${portRanges(a,b,(x,y)=>x||y)}\nIntersection: ${portRanges(a,b,(x,y)=>x&&y)}\nA only: ${portRanges(a,b,(x,y)=>x&&!y)}\nB only: ${portRanges(a,b,(x,y)=>y&&!x)}`;
}

function dnsName(raw, label = 'DNS name') {
    const value = boundedText(raw,254,label).trim().replace(/\.$/,'').toLowerCase();
    if (!value || value.length > 253 || !value.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) throw Error(`${label}: use an ASCII DNS name (Punycode for internationalized names).`);
    return value+'.';
}
function dnsTarget(raw, label = 'Target') {
    // Address literals belong in A/AAAA records, not hostname-valued RDATA.
    if (/^\d+(?:\.\d+){3}\.?$/.test(raw.trim())) throw Error('Use a DNS hostname, not an IP address.');
    return dnsName(raw, label);
}
export function reverseDns(raw) {
    const ip=boundedText(raw,128,'IP address').trim();
    if(ip.includes(':')) {
        if(ip.includes('/'))throw Error('Use an address without a prefix.');
        const {n}=parseIPv6Cidr(ip+'/128');
        return [...n.toString(16).padStart(32,'0')].reverse().join('.')+'.ip6.arpa.';
    }
    return intToIPv4(ipv4ToInt(ip)).split('.').reverse().join('.')+'.in-addr.arpa.';
}
export function dnsRecord(type, owner, data, ttl, priority = '10', {weight=0,port=443}={}) {
    const seconds=integer(ttl,0,2147483647,'TTL');
    const raw=boundedText(data,1024,'Record value').trim();
    const extendedOwner=()=>{
        const name=boundedText(owner,254,'Owner').trim().replace(/\.$/,'').toLowerCase();
        const labels=name.split('.');
        if(name.length>253||!labels.every(x=>x.length<=63&&/^_?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(x))) throw Error('Owner must use ASCII DNS labels; underscore prefixes are allowed.');
        if(type==='SRV'&&(labels.length<3||!labels[0].startsWith('_')||!['_tcp','_udp','_sctp'].includes(labels[1])))throw Error('SRV owner must be _service._protocol.name.');
        return name+'.';
    };
    const name=type==='PTR'?reverseDns(owner):['TXT','SRV'].includes(type)?extendedOwner():dnsName(owner,'Owner');
    let value;
    switch(type) {
        case 'A':value=intToIPv4(ipv4ToInt(raw));break;
        case 'AAAA':if(raw.includes('/'))throw Error('Use an IPv6 address without a prefix.');value=canonicalIPv6(parseIPv6Cidr(raw+'/128').n);break;
        case 'CNAME':case 'NS':case 'PTR':value=dnsTarget(raw,'Target');break;
        case 'MX':value=`${integer(priority,0,65535,'MX preference')} ${dnsTarget(raw,'Mail exchanger')}`;break;
        case 'TXT': {
            const bytes=new TextEncoder().encode(String(data));
            if(bytes.length>255)throw Error('This TXT builder supports one character-string of at most 255 UTF-8 bytes.');
            value='"'+[...bytes].map(b=>b>=32&&b<=126&&b!==34&&b!==92?String.fromCharCode(b):'\\'+String(b).padStart(3,'0')).join('')+'"';
            break;
        }
        case 'SRV':value=`${integer(priority,0,65535,'Priority')} ${integer(weight,0,65535,'Weight')} ${integer(port,0,65535,'Port')} ${raw==='.'?'.':dnsTarget(raw,'Target')}`;break;
        default:throw Error('Choose a supported record type.');
    }
    return `${name} ${seconds} IN ${type} ${value}`;
}

const driveUnits={GB:1000000000n,TB:1000000000000n,GiB:1073741824n,TiB:1099511627776n};
function displayBytes(bytes) {
    const decimal = divisor => {const n=bytes*1000n/divisor;return `${n/1000n}.${String(n%1000n).padStart(3,'0')}`;};
    return `${bytes} B (~${decimal(1000000000000n)} TB / ${decimal(1099511627776n)} TiB)`;
}
export function raidPlan(level, drives, unit, {spares=0,reserve=0}={}) {
    if(!Object.hasOwn(driveUnits,unit))throw Error('Choose a drive size unit.');
    const sizes=boundedText(drives,4000,'Drive list').trim().split(/[\s,]+/);
    if(sizes.length<2||sizes.length>64||sizes.some(s=>!/^\d{1,24}(?:\.\d{1,9})?$/.test(s)))throw Error('Enter 2–64 positive drive capacities (up to 9 decimal places).');
    const bytes=sizes.map(size=>{const [whole,fraction='']=size.split('.');const n=BigInt(whole+fraction)*driveUnits[unit],d=10n**BigInt(fraction.length);if(n%d||n/d===0n)throw Error('Each drive must be a positive whole-byte capacity.');return n/d;});
    const spareCount=integer(spares,0,bytes.length-2,'Hot spares'), reserved=integer(reserve,0,99,'Capacity reservation');
    const spareBytes=spareCount?bytes.splice(bytes.length-spareCount).reduce((a,b)=>a+b,0n):0n;
    const count=bytes.length, smallest=bytes.reduce((a,b)=>a<b?a:b),raw=bytes.reduce((a,b)=>a+b,0n);
    let dataDisks, tolerance;
    switch(level){
        case '0':dataDisks=count;tolerance='None';break;
        case '1':dataDisks=1;tolerance=`Up to ${count-1} drive failures (full mirror)`;break;
        case '5':if(count<3)throw Error('RAID 5 needs at least 3 drives.');dataDisks=count-1;tolerance='1 drive';break;
        case '6':if(count<4)throw Error('RAID 6 needs at least 4 drives.');dataDisks=count-2;tolerance='2 drives';break;
        case '10':if(count<4||count%2)throw Error('This RAID 10 model needs an even count of at least 4 drives.');dataDisks=count/2;tolerance='1 guaranteed; more only if each mirror retains a drive';break;
        default:throw Error('Choose a valid RAID level.');
    }
    const usable=smallest*BigInt(dataDisks),aligned=smallest*BigInt(count),percent=usable*10000n/raw;
    const reservation=usable*BigInt(reserved)/100n;
    return {level,count,raw,smallest,usable,aligned,percent,reservation,reserved,spareCount,spareBytes,tolerance};
}
export function raidCapacity(level, drives, unit, options = {}) {
    return formatRaidPlan(raidPlan(level, drives, unit, options));
}
export function formatRaidPlan(plan) {
    const {level,count,raw,smallest,usable,aligned,percent,reservation,reserved,spareCount,spareBytes,tolerance}=plan;
    return `RAID ${level} · ${count} active drives\nRaw ${spareCount?'active ':''}capacity: ${displayBytes(raw)}\nSmallest drive: ${displayBytes(smallest)}\nEstimated usable: ${displayBytes(usable)}\nMirror/parity overhead: ${displayBytes(aligned-usable)}\nUnequal-size unused capacity: ${displayBytes(raw-aligned)}\nUtilization: ${percent/100n}.${String(percent%100n).padStart(2,'0')}%\nFailure tolerance: ${tolerance}${spareCount?`\nHot spares (excluded from active capacity): ${spareCount} / ${displayBytes(spareBytes)}\nTotal installed: ${displayBytes(raw+spareBytes)}`:''}${reserved?`\nReserved capacity (${reserved}%): ${displayBytes(reservation)}\nCapacity after reservation: ${displayBytes(usable-reservation)}`:''}\n\nTheoretical equal-stripe model; excludes metadata, filesystem overhead, spare drives and implementation-specific layouts. RAID is not a backup.`;
}

const cleanLine=(raw,label,max=160)=>{const value=boundedText(raw,max,label).trim();if(/[\x00-\x1f\x7f]/.test(value))throw Error(`${label} must be a single line without control characters.`);return value;};
function absolutePath(raw,label) {
    const path=cleanLine(raw,label,512);
    if(!/^\/[a-zA-Z0-9_.\/-]+$/.test(path)||path.split('/').some(p=>p==='..'||p==='.')||path.endsWith('/'))throw Error(`${label}: use an absolute path without spaces, specifiers or dot segments.`);
    return path;
}
const systemdLiteral = value => '"'+value.replaceAll('\\','\\\\').replaceAll('"','\\"').replaceAll('%','%%').replaceAll('$',()=> '$$')+'"';
export function serviceUnit({description, executable, args='', user, directory='', restart='on-failure', delay='5', harden=true, type='exec', online=false, remain=false, writable=''}) {
    const desc=cleanLine(description,'Description');
    if(!desc||desc.endsWith('\\'))throw Error('Enter a service description without a trailing backslash.');
    const path=absolutePath(executable,'Executable');
    const username=cleanLine(user,'Service user',32);
    if(!/^[a-z_][a-z0-9_-]{0,31}$/.test(username)||['root','nobody','nfsnobody'].includes(username))throw Error('Choose an existing non-root service account name.');
    if(!['no','on-failure','always'].includes(restart))throw Error('Choose a supported restart policy.');
    const seconds=integer(delay,0,3600,'Restart delay');
    if(!['exec','simple','oneshot'].includes(type))throw Error('Choose a supported service type.');
    if(type==='oneshot'&&restart==='always')throw Error('Type=oneshot does not allow Restart=always.');
    if(remain&&type!=='oneshot')throw Error('RemainAfterExit is supported here only for oneshot services.');
    const values=boundedText(args,16000,'Arguments').split(/\r?\n/).filter(x=>x!=='');
    if(values.length>128||values.some(x=>/[\x00-\x1f\x7f]/.test(x)))throw Error('Use at most 128 arguments, one literal argument per line, without control characters.');
    const output=['[Unit]',`Description=${desc.replaceAll('%','%%')}`,...(online?['Wants=network-online.target','After=network-online.target']:['After=network.target']),'','[Service]',`Type=${type}`,`User=${username}`,`ExecStart=${path}${values.map(x=>' '+systemdLiteral(x)).join('')}`];
    if(directory.trim())output.push(`WorkingDirectory=${absolutePath(directory,'Working directory')}`);
    output.push(`Restart=${restart}`,`RestartSec=${seconds}s`);
    if(remain)output.push('RemainAfterExit=yes');
    if(harden)output.push('NoNewPrivileges=yes','PrivateTmp=yes','ProtectSystem=strict','ProtectHome=yes');
    const paths=boundedText(writable,4096,'Writable paths').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(paths.length>32)throw Error('Use at most 32 writable paths.');
    if(paths.length)output.push('ReadWritePaths='+paths.map(x=>absolutePath(x,'Writable path')).join(' '));
    return output.concat('','[Install]','WantedBy=multi-user.target','').join('\n');
}

const shellQuote = value => "'"+String(value).replaceAll("'", "'\\''")+"'";
export function journalQuery({unit='',priority='',boot='0',since='',until='',lines='100',format='short-iso',follow=false,user=false,identifier='',pid='',reverse=false}) {
    if(reverse&&follow)throw Error('Reverse order cannot be combined with follow mode.');
    const args=['journalctl','--no-pager'];
    if(user)args.push('--user');
    const units=boundedText(unit,2048,'Unit names').trim().split(/\s+/).filter(Boolean);
    if(units.length>32||units.some(v=>!/^[a-zA-Z0-9_][a-zA-Z0-9_.@:\\-]{0,127}\.(?:service|timer|socket|mount|target|scope|slice|path|device)$/.test(v)||v.includes('\\')))throw Error('Enter up to 32 complete unit names, e.g. sshd.service.');
    for(const name of units)args.push(`--unit=${shellQuote(name)}`);
    if(boot!=='all'){
        if(!/^(?:0|-[1-9]\d{0,3})$/.test(String(boot)))throw Error('Boot index must be 0, a negative index, or all.');
        args.push(`--boot=${boot}`);
    }
    if(priority!=='') {if(!['emerg','alert','crit','err','warning','notice','info','debug'].includes(priority))throw Error('Choose a valid priority.');args.push(`--priority=${priority}`);}
    for(const [key,input] of [['since',since],['until',until]]){const value=cleanLine(input,key,128);if(value)args.push(`--${key}=${shellQuote(value)}`);}
    args.push(`--lines=${integer(lines,1,100000,'Line count')}`);
    if(!['short-iso','short-precise','short-monotonic','json','json-pretty','cat'].includes(format))throw Error('Choose a valid journal output format.');
    args.push(`--output=${format}`);if(follow)args.push('--follow');
    if(reverse)args.push('--reverse');
    const tag=cleanLine(identifier,'Syslog identifier',128);
    if(tag)args.push(`--identifier=${shellQuote(tag)}`);
    if(String(pid).trim())args.push(`_PID=${integer(pid,1,2147483647,'Process ID')}`);
    return args.join(' ');
}
