import { number } from './validation.mjs';

export function ipv4ToInt(ip) { const parts = String(ip).split('.'); if (parts.length !== 4 || parts.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255))
    throw new Error('Enter a valid dotted IPv4 address.'); return parts.reduce((v, p) => v * 256 + Number(p), 0) >>> 0; }
export function intToIPv4(n) { return [24, 16, 8, 0].map(s => (n >>> s) & 255).join('.'); }
export function subnet(cidr) { const [ip, p, ...rest] = String(cidr).trim().split('/'); if (rest.length || p === undefined)
    throw new Error('Use CIDR notation, e.g. 192.168.1.42/24.'); const addr = ipv4ToInt(ip), prefix = number(p, 0, 32); const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0; const network = (addr & mask) >>> 0, broadcast = (network | (~mask)) >>> 0; const total = 2 ** (32 - prefix); return { network: `${intToIPv4(network)}/${prefix}`, mask: intToIPv4(mask), wildcard: intToIPv4((~mask) >>> 0), broadcast: prefix >= 31 ? 'Not applicable' : intToIPv4(broadcast), first: intToIPv4(prefix >= 31 ? network : network + 1), last: intToIPv4(prefix >= 31 ? broadcast : broadcast - 1), total, usable: prefix >= 31 ? total : total - 2 }; }
export function subnetFromMask(ip, mask) {
    const binary = ipv4ToInt(mask).toString(2).padStart(32,'0');
    if (!/^1*0*$/.test(binary)) throw Error('The mask must contain contiguous leading ones.');
    return subnet(`${ip}/${binary.indexOf('0') === -1 ? 32 : binary.indexOf('0')}`);
}
export function parseIPv6Cidr(raw) {
    const [address,prefix,...rest]=String(raw).trim().split('/');
    if (rest.length||prefix===undefined) throw Error('Use an IPv6 address with a prefix, e.g. 2001:db8::1/64.');
    const p=number(prefix,0,128);
    const sides=address.split('::');
    if(sides.length>2) throw Error('Invalid IPv6 address.');
    const left=sides[0]?sides[0].split(':'):[], right=sides.length===2&&sides[1]?sides[1].split(':'):[];
    if ([...left,...right].some(x=>!/^[a-f0-9]{1,4}$/i.test(x)) || (sides.length===1?left.length!==8:left.length+right.length>=8)) throw Error('Invalid IPv6 address (use hexadecimal groups).');
    const groups=[...left,...Array(8-left.length-right.length).fill('0'),...right];
    const n=BigInt('0x'+groups.map(x=>x.padStart(4,'0')).join(''));
    const count=1n<<BigInt(128-p), network=n/count*count;
    return {n,p,count,network};
}
const expandedIPv6 = v => v.toString(16).padStart(32,'0').match(/.{4}/g).join(':');
export function ipv6Subnet(raw) {
    const {n,p,count,network}=parseIPv6Cidr(raw);
    const expanded=expandedIPv6;
    return `Expanded address: ${expanded(n)}\nNetwork: ${expanded(network)}/${p}\nFirst address: ${expanded(network)}\nLast address: ${expanded(network+count-1n)}\nAddresses: ${count}\nHost bits: ${128-p}\nIPv6 has no broadcast address.`;
}
export function canonicalIPv6(n) {
    const groups = expandedIPv6(n).split(':').map(x=>x.replace(/^0+(?=.)/,''));
    let bestStart = -1, bestLength = 1;
    for (let i=0; i<groups.length;) {
        if (groups[i] !== '0') { i++; continue; }
        let end=i+1; while (groups[end] === '0') end++;
        if (end-i > bestLength) { bestStart=i; bestLength=end-i; }
        i=end;
    }
    if (bestStart < 0) return groups.join(':');
    return groups.slice(0,bestStart).join(':')+'::'+groups.slice(bestStart+bestLength).join(':');
}
export function ipv6Inspect(raw) {
    const {n,p,network} = parseIPv6Cidr(raw);
    const reverse = [...n.toString(16).padStart(32,'0')].reverse().join('.');
    return `${ipv6Subnet(raw)}\nCanonical address: ${canonicalIPv6(n)}\nCanonical network: ${canonicalIPv6(network)}/${p}\nReverse DNS: ${reverse}.ip6.arpa.`;
}
export function ipv6Split(raw, prefix) {
    const {p,network} = parseIPv6Cidr(raw);
    const next = number(prefix,p,128);
    if (next-p > 12) throw Error('At most 4096 subnets.');
    const step = 1n << BigInt(128-next);
    return Array.from({length:2**(next-p)},(_,i)=>`${canonicalIPv6(network+BigInt(i)*step)}/${next}`).join('\n');
}
export function ipv6Contains(raw,address) {
    return networkContains(raw, address, 6);
}
function networkRange(raw, version) {
    if (version === 6) {
        const { network, count, p } = parseIPv6Cidr(raw);
        return { first: network, last: network + count - 1n, prefix: p };
    }
    const result = subnet(raw), [ip, prefix] = result.network.split('/');
    const first = BigInt(ipv4ToInt(ip));
    return { first, last: first + BigInt(result.total) - 1n, prefix: Number(prefix) };
}
function addressInt(raw, version) {
    const address = String(raw).trim();
    return version === 6 ? parseIPv6Cidr(address + '/128').n : BigInt(ipv4ToInt(address));
}
function rangeCover(first, last, version) {
    const bits = version === 6 ? 128 : 32;
    const format = version === 6 ? canonicalIPv6 : n => intToIPv4(Number(n));
    const output = [];
    while (first <= last) {
        let size = 1n, hostBits = 0;
        while (hostBits < bits && first % (size * 2n) === 0n && first + size * 2n - 1n <= last) {
            size *= 2n;
            hostBits++;
        }
        output.push(`${format(first)}/${bits - hostBits}`);
        if (output.length > 4096) throw Error('Result exceeds 4096 prefixes.');
        first += size;
    }
    return output;
}
export function networkRangeToCidrs(start, end, version = 4) {
    if (version !== 4 && version !== 6) throw Error('Choose IPv4 or IPv6.');
    const first = addressInt(start, version), last = addressInt(end, version);
    if (first > last) throw Error('First address must not exceed last address.');
    return rangeCover(first, last, version).join('\n');
}
function mergedRanges(raw, version) {
    if (version !== 4 && version !== 6) throw Error('Choose IPv4 or IPv6.');
    const text = String(raw);
    if (text.length > 100000) throw Error('Network list exceeds 100,000 characters.');
    const lines = text.trim().split(/\s+/).filter(Boolean);
    if (!lines.length || lines.length > 1024) throw Error('Enter 1–1024 CIDR prefixes.');
    const ranges = lines.map(line => networkRange(line, version)).sort((a,b) => a.first < b.first ? -1 : a.first > b.first ? 1 : 0);
    const merged = [];
    for (const range of ranges) {
        const previous = merged.at(-1);
        if (previous && range.first <= previous.last + 1n) {
            if (range.last > previous.last) previous.last = range.last;
        } else merged.push({...range});
    }
    return merged;
}
function coverRanges(ranges, version) {
    const output = [];
    for (const {first,last} of ranges) {
        output.push(...rangeCover(first,last,version));
        if (output.length > 4096) throw Error('Result exceeds 4096 prefixes.');
    }
    return output.join('\n');
}
export function networkAggregate(raw, version = 4) {
    return coverRanges(mergedRanges(raw, version), version);
}
export function networkCompare(first, second, version = 4) {
    if (![4,6].includes(version)) throw Error('Choose IPv4 or IPv6.');
    const a = networkRange(first, version), b = networkRange(second, version);
    const low = a.first > b.first ? a.first : b.first;
    const high = a.last < b.last ? a.last : b.last;
    if (low > high) return 'Disjoint networks.\nShared addresses: 0';
    const relation = a.first === b.first && a.last === b.last ? 'Identical networks.' : a.first <= b.first && a.last >= b.last ? 'First network contains second.' : 'Second network contains first.';
    return `${relation}\nShared addresses: ${high-low+1n}\nIntersection:\n${rangeCover(low, high, version).join('\n')}`;
}
export function networkSubtract(parent, exclusions, version = 4) {
    const ranges = mergedRanges(exclusions, version);
    const {first,last} = networkRange(parent, version);
    let cursor = first;
    const free = [];
    for (const r of ranges) {
        if (r.last < cursor) continue;
        if (r.first > last) break;
        if (r.first > cursor) free.push({first:cursor,last:r.first-1n});
        cursor = r.last + 1n;
        if (cursor > last) break;
    }
    if (cursor <= last) free.push({first:cursor,last});
    return coverRanges(free,version) || 'No addresses remain.';
}
export function ipv4Split(raw, prefix) {
    const { first, prefix: old } = networkRange(raw, 4);
    const p = number(prefix,old,32), count = 2 ** (p-old), size = 1n << BigInt(32-p);
    if (count > 4096) throw Error('Split is limited to 4096 networks.');
    return Array.from({length:count},(_,i)=>`${intToIPv4(Number(first + BigInt(i)*size))}/${p}`).join('\n');
}
export function ipv4Contains(raw, address) {
    return networkContains(raw, address, 4);
}

function networkContains(raw, address, version) {
    const {first,last} = networkRange(raw,version), n = addressInt(address,version);
    return first <= n && n <= last;
}
