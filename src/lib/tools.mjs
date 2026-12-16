import { number, jsonTokens, duplicateJsonKeys, assertJsonDepth } from './validation.mjs';
import { hexChannels, channelsHex, srgbToLinear, perceptualToHex, colorToOklab } from './color.mjs';
export { perceptualColor, colorToOklab, perceptualToHex } from './color.mjs';
export * from './network.mjs';
export * from './time.mjs';
export * from './crypto.mjs';

// Browser/Node-compatible functions; no network requests or external dependencies.
export function jsonFormat(text, compact = false, indent = 2, sort = false) {
    if (String(text).length > 1_000_000) throw Error('JSON exceeds one million characters.');
    if (![2, 4, '\t'].includes(indent)) throw Error('Invalid indentation.');
    assertJsonDepth(String(text));
    const parsed = JSON.parse(text);
    const ordered = sort ? function (_, v) {
        return v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
    } : null;
    const serialized = JSON.stringify(parsed, ordered);
    return compact ? serialized : jsonLossless(serialized, false, indent);
}
export function jsonPointer(text, pointer) {
    const source=String(text);
    if(source.length>1_000_000)throw Error('JSON exceeds one million characters.');
    if(pointer==='')return jsonLossless(source);
    if(!pointer.startsWith('/')||/~(?![01])/.test(pointer))throw Error('Invalid RFC 6901 JSON Pointer.');
    JSON.parse(source); // Syntax validation only; numeric values are never read from this object.
    const tokens=jsonTokens(source), ends=new Uint32Array(tokens.length), stack=[];
    for(let i=0;i<tokens.length;i++) {
        const token=tokens[i];
        if(token==='{'||token==='[') {
            stack.push(i);
            if(stack.length>128)throw Error('Maximum pretty-print depth is 128.');
        } else if(token==='}'||token===']') ends[stack.pop()]=i+1;
    }
    const endOf=i=>ends[i]||i+1;
    let start=0;
    for(const part of pointer.slice(1).split('/')) {
        const key=part.replace(/~1/g,'/').replace(/~0/g,'~');
        let selected=-1;
        if(tokens[start]==='{') {
            for(let i=start+1;i<endOf(start)-1;) {
                const member=JSON.parse(tokens[i]), value=i+2;
                if(member===key) {
                    if(selected!==-1)throw Error('Pointer refers to a duplicate object member.');
                    selected=value;
                }
                i=endOf(value)+1;
            }
        } else if(tokens[start]==='['&&/^(0|[1-9][0-9]*)$/.test(key)) {
            let index=0;
            for(let i=start+1;i<endOf(start)-1;i=endOf(i)+1) {
                if(String(index++)===key){selected=i;break;}
            }
        }
        if(selected<0)throw Error('Pointer does not resolve.');
        start=selected;
    }
    return jsonLossless(tokens.slice(start,endOf(start)).join(''));
}
export function chmodFromBits(bits, special = [false, false, false]) {
    if (!Array.isArray(bits) || bits.length !== 9 || !Array.isArray(special) || special.length !== 3)
        throw Error('Nine permissions and three special bits are required.');
    const nums = [0, 1, 2].map(i => bits.slice(i * 3, i * 3 + 3).reduce((a, b, j) => a + (b ? 2 ** (2 - j) : 0), 0));
    const flags = special.reduce((n, b, i) => n + (b ? 4 >> i : 0), 0);
    const symbols = bits.map((b, i) => b ? 'rwx'[i % 3] : '-');
    special.forEach((b, i) => { if (b) symbols[i * 3 + 2] = bits[i * 3 + 2] ? (i === 2 ? 't' : 's') : (i === 2 ? 'T' : 'S'); });
    const explicit = nums.map((n, i) => `${'ugo'[i]}=${'rwx'.split('').filter((_, j) => n & (4 >> j)).join('')}${special[i] ? (i === 2 ? 't' : 's') : ''}`).join(',');
    return { octal: (flags ? String(flags) : '') + nums.join(''), symbolic: symbols.join(''), explicit };
}
export function bitsFromChmod(mode) {
    if (!/^[0-7]{3,4}$/.test(String(mode))) throw Error('Use three or four octal digits (000–7777).');
    return [...String(mode).slice(-3)].flatMap(n => [4, 2, 1].map(bit => Boolean(Number(n) & bit)));
}
export function specialFromChmod(mode) {
    bitsFromChmod(mode);
    const n = String(mode).length === 4 ? Number(String(mode)[0]) : 0;
    return [4, 2, 1].map(bit => Boolean(n & bit));
}
function bytesToBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(binary);
}
function base64ToBytes(text) {
    const clean = String(text).replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) throw Error('Invalid Base64 input.');
    return Uint8Array.from(atob(clean), c => c.charCodeAt(0));
}
function hexToBytes(text) {
    const clean = text.replace(/\s/g,'');
    if (!/^(?:[0-9a-f]{2})*$/i.test(clean)) throw Error('Enter complete hexadecimal bytes.');
    return Uint8Array.from(clean.match(/../g)||[],x=>parseInt(x,16));
}
const bytesToHex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(' ');
export function base64Encode(text) { return bytesToBase64(new TextEncoder().encode(text)); }
export function base64Decode(text) { return new TextDecoder('utf-8',{fatal:true}).decode(base64ToBytes(text)); }
export function convertBase(raw, from = 10, width = 0) {
    const radix = Number(from), input = String(raw).trim();
    if (![2, 8, 10, 16].includes(radix))
        throw Error('Unsupported base.');
    const pattern = { 2: /^-?[01]+$/, 8: /^-?[0-7]+$/, 10: /^-?\d+$/, 16: /^-?[0-9a-f]+$/i }[radix];
    if (input.length > 256 || !pattern.test(input))
        throw Error('Enter up to 256 valid digits without a prefix.');
    const sign = input.startsWith('-') ? -1n : 1n, digits = input.replace(/^-/, '');
    const n = sign * BigInt(({ 2: '0b', 8: '0o', 10: '', 16: '0x' })[radix] + digits);
    const result = [2, 8, 10, 16].map(b => `${({ 2: 'Binary', 8: 'Octal', 10: 'Decimal', 16: 'Hexadecimal' })[b]}: ${n.toString(b)}`).join('\n');
    width = Number(width);
    if (!width) return result;
    if (![8,16,32,64].includes(width)) throw Error('Choose a supported bit width.');
    const size = 1n << BigInt(width);
    if (n < -size/2n || n >= size/2n) throw Error('Number is outside the selected signed range.');
    const patternBits = BigInt.asUintN(width,n);
    return `${result}\nTwo’s complement (${width} bits): ${patternBits.toString(2).padStart(width,'0')}\nUnsigned representation: ${patternBits}\nHex bit pattern: 0x${patternBits.toString(16).padStart(width/4,'0')}`;
}
const units = { B: 1, bit: 1/8, kB: 1000, MB: 1e6, GB: 1e9, TB: 1e12, PB: 1e15, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4, PiB: 1024 ** 5 };
export function byteConversions(raw, unit = 'B') {
    if (!String(raw).trim() || !Number.isFinite(Number(raw)) || Number(raw) < 0 || !Object.hasOwn(units, unit))
        throw Error('Enter a finite non-negative number and a valid unit.');
    const bytes = Number(raw) * units[unit];
    if (!Number.isFinite(bytes))
        throw Error('Value is too large.');
    return Object.entries(units).map(([u,f])=>[u,Number((bytes/f).toPrecision(12))]);
}
export function convertBytes(raw, unit = 'B') {
    return byteConversions(raw,unit).map(([u,n])=>`${u}: ${n}`).join('\n');
}
const speeds = { Mbps: 1e6, Gbps: 1e9, 'MB/s': 8e6, 'MiB/s': 8 * 1024 ** 2 };
export function transferTime(size, sizeUnit, rate, rateUnit, efficiency = 100, streams = 1) {
    if (!Object.hasOwn(units, sizeUnit) || !Object.hasOwn(speeds, rateUnit) || !String(size).trim() || !String(rate).trim())
        throw Error('Choose valid units and enter both values.');
    const bytes = Number(size) * units[sizeUnit], bits = Number(rate) * speeds[rateUnit];
    if (!Number.isFinite(bytes) || bytes < 0 || !Number.isFinite(bits) || bits <= 0)
        throw Error('Size must be non-negative and speed positive.');
    if (!String(efficiency).trim() || !Number.isFinite(Number(efficiency)) || Number(efficiency) <= 0 || Number(efficiency) > 100) throw Error('Efficiency must be above 0 and at most 100%.');
    streams = number(streams, 1, 128);
    const effective = bits * Number(efficiency) / 100;
    const sec = bytes / (effective / 8);
    if (!Number.isFinite(sec) || sec > Number.MAX_SAFE_INTEGER)
        throw Error('Duration is too large.');
    const t = Math.ceil(sec);
    return `${Math.floor(t / 86400)}d ${Math.floor(t % 86400 / 3600)}h ${Math.floor(t % 3600 / 60)}m ${t % 60}s\nSeconds (estimate): ${Number(sec.toPrecision(12))}\nRate: ${Number((bits / 8 / 1e6).toPrecision(12))} MB/s\nEffective rate: ${Number((effective / 8 / 1e6).toPrecision(12))} MB/s\nPer stream (equal share): ${Number((effective / 8 / 1e6 / streams).toPrecision(12))} MB/s`;
}
const URL_LIMIT = 100000;
const URL_SIZE_ERROR = 'URL or parameter list is too large.';
export function parseHttpUrl(raw, {allowCredentials = true, invalidMessage = 'Enter a complete HTTP or HTTPS URL.'} = {}) {
    const text = String(raw);
    if (text.length > URL_LIMIT) throw Error(URL_SIZE_ERROR);
    let url;
    try { url = new URL(text.trim()); }
    catch { throw Error(invalidMessage); }
    const supported = url.protocol === 'http:' || url.protocol === 'https:';
    if (!allowCredentials && (!supported || url.username || url.password))
        throw Error('Use HTTP(S) without embedded credentials.');
    if (!supported) throw Error('Only HTTP and HTTPS URLs are supported.');
    return url;
}
export function inspectUrl(raw) {
    const u = parseHttpUrl(raw);
    const params = [...u.searchParams];
    return [`Protocol: ${u.protocol}`, `Host: ${u.hostname}`, `Port: ${u.port || (u.protocol === 'https:' ? '443' : '80')}`, `Path: ${u.pathname}`, `Fragment: ${u.hash.slice(1) || '(none)'}`, `Credentials present: ${u.username || u.password ? 'yes (hidden)' : 'no'}`, 'Query parameters:', ...(params.length ? params.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`) : ['  (none)'])].join('\n');
}
export function textStats(raw) {
    const t = String(raw);
    if (t.length > 1_000_000) throw Error('Text exceeds one million characters.');
    let graphemes = 'Unavailable';
    if (typeof Intl.Segmenter === 'function') { graphemes=0; for(const _ of new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(t)) graphemes++; }
    return `Characters (Unicode code points): ${[...t].length}\nGrapheme clusters: ${graphemes}\nUTF-8 bytes: ${new TextEncoder().encode(t).length}\nWords (whitespace-separated): ${t.trim() ? t.trim().split(/\s+/u).length : 0}\nLines: ${t ? t.split(/\r\n|\r|\n/).length : 0}`;
}
function rgbToHsl(rgb) {
    const [a, c, d] = rgb.map(v => v / 255), max = Math.max(a, c, d), min = Math.min(a, c, d), delta = max - min, l = (max + min) / 2;
    let hue = 0, s = 0;
    if (delta) {
        s = delta / (1 - Math.abs(2 * l - 1));
        hue = 60 * (max === a ? (c - d) / delta : max === c ? (d - a) / delta + 2 : (a - c) / delta + 4);
        hue = (hue + 360) % 360;
    }
    return [hue,s*100,l*100];
}
export function colorConvert(raw) {
    const [r,g,b]=hexChannels(raw), h=channelsHex([r,g,b]).slice(1);
    const [hue,s,l]=rgbToHsl([r,g,b]);
    return `HEX: #${h.toUpperCase()}\nRGB: rgb(${r}, ${g}, ${b})\nHSL: hsl(${Math.round(hue) % 360}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}
const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32HexAlphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUV';
function encodeBase32(text, alphabet) {
    let acc = 0, bits = 0, out = '';
    for (const byte of new TextEncoder().encode(text)) {
        acc = (acc << 8) | byte;
        bits += 8;
        while (bits >= 5) { bits -= 5; out += alphabet[(acc >>> bits) & 31]; }
    }
    if (bits) out += alphabet[(acc << (5 - bits)) & 31];
    return out.padEnd(Math.ceil(out.length / 8) * 8, '=');
}
function decodeBase32(text, alphabet) {
    const data = text.replace(/=+$/, '');
    const padding = {0:0,2:6,4:4,5:3,7:1}[data.length % 8];
    if (padding === undefined || text.length - data.length !== padding) throw Error('Invalid Base32 length or padding.');
    const out = new Uint8Array(Math.floor(data.length * 5 / 8));
    let acc = 0, bits = 0, index = 0;
    for (const c of data) {
        const n = alphabet.indexOf(c);
        if (n < 0) throw Error('Invalid Base32 character. Use uppercase RFC 4648 notation.');
        acc = (acc << 5) | n; bits += 5;
        if (bits >= 8) { bits -= 8; out[index++] = (acc >>> bits) & 255; }
    }
    if (bits && (acc & ((1 << bits) - 1))) throw Error('Non-zero Base32 padding bits.');
    return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(out);
}
function unescapeEntities(text) {
    const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
    return text.replace(/&(amp|lt|gt|quot|apos|#[0-9]+|#[xX][0-9a-fA-F]+);/g, (match, entity) => {
        if (Object.hasOwn(entities, entity)) return entities[entity];
        const code = /^#[xX]/.test(entity) ? Number.parseInt(entity.slice(2),16) : Number(entity.slice(1));
        return Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : match;
    });
}
export function sourceLiteral(raw, language) {
    const text=String(raw);
    if(text.length>1_000_000)throw Error('Text exceeds one million characters.');
    if(!['javascript','python','rust','go'].includes(language))throw Error('Choose a supported source language.');
    let output='"';
    for(const char of text) {
        const point=char.codePointAt(0);
        if(point>=0xD800&&point<=0xDFFF&&(language==='rust'||language==='go'))throw Error('Invalid Unicode scalar value for this language.');
        if(char==='"'||char==='\\')output+='\\'+char;
        else if(char==='\n')output+='\\n';
        else if(char==='\r')output+='\\r';
        else if(char==='\t')output+='\\t';
        else if(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(char)) {
            const hex=point.toString(16);
            if(language==='rust')output+=`\\u{${hex}}`;
            else if(point<=0xffff)output+=`\\u${hex.padStart(4,'0')}`;
            else if(language==='javascript')output+=`\\u{${hex}}`;
            else output+=`\\U${hex.padStart(8,'0')}`;
        } else output+=char;
        if(output.length>4_000_000)throw Error('Result is too large.');
    }
    return output+'"';
}
export function encodeText(raw, operation) {
    const s = String(raw);
    if (s.length > 1_000_000) throw Error('Text exceeds one million characters.');
    switch (operation) {
        case 'literal_javascript':case 'literal_python':case 'literal_rust':case 'literal_go': return sourceLiteral(s,operation.slice(8));
        case 'base32_encode': return encodeBase32(s, base32Alphabet);
        case 'base32_decode': return decodeBase32(s, base32Alphabet);
        case 'base32hex_encode': return encodeBase32(s, base32HexAlphabet);
        case 'base32hex_decode': return decodeBase32(s, base32HexAlphabet);
        case 'htmld': return unescapeEntities(s);
        case 'nfc': case 'nfd': case 'nfkc': case 'nfkd': return s.normalize(operation.toUpperCase());
        case 'b64e': return base64Encode(s);
        case 'b64d': return base64Decode(s);
        case 'b64ue': return base64Encode(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
        case 'b64ud':
            if (!/^[A-Za-z0-9_-]*={0,2}$/.test(s)) throw Error('Invalid Base64URL input.');
            return base64Decode(s.replace(/-/g,'+').replace(/_/g,'/'));
        case 'urle': return encodeURIComponent(s);
        case 'urld': return decodeURIComponent(s);
        case 'forme': return new URLSearchParams({v:s}).toString().slice(2);
        case 'formd': return decodeURIComponent(s.replace(/\+/g,' '));
        case 'b64hex': return bytesToHex(base64ToBytes(s));
        case 'hexb64': return bytesToBase64(hexToBytes(s));
        case 'hexe': return bytesToHex(new TextEncoder().encode(s));
        case 'hexd': return new TextDecoder('utf-8',{fatal:true}).decode(hexToBytes(s));
        case 'htmle': return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        default: throw Error('Unknown encoding.');
    }
}
export function colorInput(raw, model = 'hex') {
    if (model === 'hex') return raw;
    if (model === 'oklab'||model === 'oklch')return perceptualToHex(raw,model);
    const parts = String(raw).trim().split(/\s*,\s*/);
    if (parts.length !== 3 || parts.some(v => !v.trim() || !Number.isFinite(Number(v)))) throw Error('Enter three comma-separated numbers.');
    let [a,b,c] = parts.map(Number);
    if (model === 'rgb') {
        if ([a,b,c].some(v=>v<0||v>255||!Number.isInteger(v))) throw Error('RGB channels must be integers from 0 to 255.');
        return '#' + [a,b,c].map(v=>v.toString(16).padStart(2,'0')).join('');
    }
    if (model !== 'hsl' || a < 0 || a > 360 || b < 0 || b > 100 || c < 0 || c > 100) throw Error('HSL: hue 0–360, saturation and lightness 0–100.');
    const l = c/100, s = b/100, amplitude = s*Math.min(l,1-l);
    const channel = n => { const k=(n+a/30)%12; return Math.round(255*(l-amplitude*Math.max(-1,Math.min(k-3,9-k,1)))); };
    return colorInput([channel(0),channel(8),channel(4)].join(','),'rgb');
}
// Convert a valid displayed color, never replace it with an unrelated sample.
export function colorModelValue(raw, from, to) {
    const rgb=hexChannels(colorInput(raw,from)), hex=channelsHex(rgb);
    if(to==='hex') return hex;
    if(to==='rgb') return rgb.join(', ');
    if(to==='hsl') return rgbToHsl(rgb).map(n=>Number(n.toFixed(6))).join(', ');
    const [L,a,b]=colorToOklab(hex), C=Math.hypot(a,b);
    const hue=C<0.000004?0:(Math.atan2(b,a)*180/Math.PI+360)%360;
    if(to==='oklab'||to==='oklch') return (to==='oklab'?[L,a,b]:[L,C,hue]).map(n=>Number(n.toFixed(8))).join(', ');
    throw Error('Unknown color format.');
}
export function contrastRatio(first, second) {
    function luminance(v) {
        return hexChannels(v).map(c=>srgbToLinear(c/255)).reduce((sum,c,i)=>sum+c*[0.2126,0.7152,0.0722][i],0);
    }
    const a=luminance(first), b=luminance(second), ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    return `Contrast: ${ratio.toFixed(2)}:1\nAA normal text: ${ratio>=4.5?'Pass':'Fail'}\nAA large text: ${ratio>=3?'Pass':'Fail'}\nAAA normal text: ${ratio>=7?'Pass':'Fail'}\nAAA large text: ${ratio>=4.5?'Pass':'Fail'}`;
}
export function parseCsv(raw, delimiter = ',') {
    if (![',',';','\t'].includes(delimiter)) throw Error('Invalid delimiter.');
    const s=String(raw).replace(/^\uFEFF/,'');
    if(s.length>1000000) throw Error('CSV exceeds the 1 million character limit.');
    const rows=[]; let row=[], field='', quoted=false, closed=false, cells=0;
    const push=()=>{if(++cells>400000)throw Error('CSV exceeds 400,000 input cells.');row.push(field);field='';closed=false;};
    const finish=()=>{push();rows.push(row);row=[];};
    for(let i=0;i<s.length;i++) {
        const c=s[i];
        if(quoted) { if(c==='"') { if(s[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;} } else field+=c; continue; }
        if(c===delimiter){push();continue;}
        if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;finish();continue;}
        if(closed) throw Error('Unexpected character after closing quote.');
        if(c==='"'){if(field)throw Error('Unexpected quote in unquoted field.');quoted=true;}else field+=c;
    }
    if(quoted)throw Error('Unclosed quoted CSV field.');
    if(row.length||field||closed)finish();
    const headers=rows.shift();
    if(!headers?.length||headers.some(h=>!h.trim())||new Set(headers).size!==headers.length) throw Error('CSV needs unique, non-empty column headers.');
    if(rows.some(r=>r.length!==headers.length))throw Error('Every row must match the header column count.');
    return {headers,rows};
}
export function csvToJson(raw, delimiter = ',') {
    const {headers,rows}=parseCsv(raw,delimiter);
    if(rows.length*headers.length>200000) throw Error('CSV exceeds 200,000 output cells.');
    let size=2; const records=[];
    for(const row of rows) {
        const record=JSON.stringify(Object.fromEntries(headers.map((h,i)=>[h,row[i]])),null,2).split('\n').map(line=>'  '+line).join('\n');
        size+=record.length+3; if(size>4000000) throw Error('JSON output exceeds four million characters.');
        records.push(record);
    }
    return records.length?'[\n'+records.join(',\n')+'\n]':'[]';
}
export function jsonToCsv(raw, delimiter=',', neutralizeFormulas=false) {
    if (![',',';','\t'].includes(delimiter)) throw Error('Invalid delimiter.');
    if(String(raw).length>1000000)throw Error('JSON exceeds the 1 million character limit.');
    assertJsonDepth(String(raw));
    const rows=JSON.parse(raw);
    if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('Enter a non-empty array of JSON objects.');
    const headers=[...new Set(rows.flatMap(Object.keys))];
    if(!headers.length||headers.some(h=>!h.trim()))throw Error('Objects need non-empty keys.');
    const quote=v=>{
        let cell=String(v??'');
        // Text prefix, including headers. Not a guarantee across spreadsheet apps.
        if(neutralizeFormulas && /^(?:[\p{Cc}\p{Cf}]|[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠])/u.test(cell))cell="'"+cell;
        return '"'+cell.replaceAll('"','""')+'"';
    };
    if(rows.length*headers.length>200000) throw Error('CSV exceeds 200,000 output cells.');
    const output=[headers.map(quote).join(delimiter)]; let size=output[0].length;
    for(const row of rows) {
        const line=headers.map(h=>{const v=Object.hasOwn(row,h)?row[h]:null;return quote(v!==null&&typeof v==='object'?JSON.stringify(v):v);}).join(delimiter);
        size+=line.length+2; if(size>4000000) throw Error('CSV output exceeds four million characters.');
        output.push(line);
    }
    return output.join('\r\n');
}
export function textTransform(raw, operation) {
    const s=String(raw);
    if (s.length > 1_000_000) throw Error('Text exceeds one million characters.');
    switch(operation){
        case 'upper':return s.toUpperCase();
        case 'lower':return s.toLowerCase();
        case 'trim':return s.split(/\r\n|\r|\n/).map(x=>x.trim()).join('\n');
        case 'unique':return [...new Set(s.split(/\r\n|\r|\n/))].join('\n');
        case 'sort':return s.split(/\r\n|\r|\n/).sort().join('\n');
        case 'reverse':return [...s].reverse().join('');
        case 'reverse_graphemes':
            if (typeof Intl.Segmenter !== 'function') throw Error('Grapheme segmentation is not available in this browser.');
            return [...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)].map(x=>x.segment).reverse().join('');
        case 'lf': return s.replace(/\r\n|\r|\n/g,'\n');
        case 'crlf': return s.replace(/\r\n|\r|\n/g,'\r\n');
        case 'strip_bom': return s.replace(/^\uFEFF/,'');
        case 'trim_end': return s.split(/\r\n|\r|\n/).map(x=>x.trimEnd()).join('\n');
        case 'sort_descending': return s.split(/\r\n|\r|\n/).sort().reverse().join('\n');
        case 'nfc': case 'nfd': case 'nfkc': case 'nfkd': return s.normalize(operation.toUpperCase());
        default:throw Error('Unknown text operation.');
    }
}
export const textLocales=['en','tr','de','fr','es','az','lt','el','ja','zh','ko','ar'];
function requireTextLocale(locale) {
    if(!textLocales.includes(locale)||!Intl.Collator.supportedLocalesOf(locale).length)throw Error('Use a supported text language.');
}
export function localeText(raw,operation,locale,{numeric=false}={}) {
    requireTextLocale(locale);
    const text=String(raw);
    if(text.length>1_000_000)throw Error('Text exceeds one million characters.');
    if(operation==='upper')return text.toLocaleUpperCase(locale);
    if(operation==='lower')return text.toLocaleLowerCase(locale);
    if(operation==='sort')return text.split(/\r\n|\r|\n/).sort(new Intl.Collator(locale,{sensitivity:'variant',numeric}).compare).join('\n');
    throw Error('Unknown text operation.');
}
export function localeWordCount(raw,locale) {
    requireTextLocale(locale);
    const text=String(raw);
    if(text.length>1_000_000)throw Error('Text exceeds one million characters.');
    if(typeof Intl.Segmenter!=='function'||!Intl.Segmenter.supportedLocalesOf(locale).length)throw Error('Word segmentation is not available in this browser.');
    let count=0;
    for(const part of new Intl.Segmenter(locale,{granularity:'word'}).segment(text))if(part.isWordLike)count++;
    return count;
}
export function appendUrlParams(raw, parameters) {
    if (String(raw).length + String(parameters).length > URL_LIMIT) throw Error(URL_SIZE_ERROR);
    const url = parseHttpUrl(raw, {allowCredentials:false});
    for(const line of parameters.split(/\r\n|\n|\r/)) {
        if(!line.trim())continue;
        const split=line.indexOf('=');
        if(split<1||!line.slice(0,split).trim())throw Error('Use one key=value pair per line.');
        url.searchParams.append(line.slice(0,split).trim(),line.slice(split+1));
    }
    if (url.href.length > URL_LIMIT) throw Error(URL_SIZE_ERROR);
    return url.href;
}
export function parseHeaders(raw, hideSensitive=true) {
    const text=String(raw);
    if(text.length>100000)throw Error('Header input exceeds 100,000 characters.');
    const lines=text.trim().split(/\r\n|\r|\n/);
    if(!lines[0])throw Error('Paste HTTP headers.');
    let start='';
    if(/^HTTP\/\d(?:\.\d)? [1-5]\d\d(?: .*)?$/.test(lines[0])||/^[A-Z]+ \S+ HTTP\/\d(?:\.\d)?$/.test(lines[0])) start=lines.shift();
    const fields=new Map(), sensitive=/^(authorization|proxy-authorization|authentication-info|proxy-authentication-info|cookie|set-cookie|set-cookie2|x-api-key|api-key|x-auth-token|x-access-token|x-amz-security-token|x-client-secret|x-csrf-token|x-xsrf-token|x-session-token|x-github-token|x-goog-api-key|x-authentication-token)$/i;
    for(const line of lines) {
        if(!line.trim())throw Error('Paste only one header block, without a message body.');
        const match=/^([!#$%&'*+.^_`|~0-9A-Za-z-]+):[ \t]*(.*)$/.exec(line);
        if(!match||/[\x00-\x08\x0b-\x1f\x7f]/.test(match[2]))throw Error('Invalid header line.');
        const key=match[1].toLowerCase(), value=hideSensitive&&sensitive.test(key)?'[redacted]':match[2].trim();
        if(!fields.has(key))fields.set(key,[]);
        fields.get(key).push(value);
    }
    if(!fields.size&&!start)throw Error('No headers found.');
    // Do not display request-target secrets when redaction is enabled.
    if(hideSensitive&&start&&!start.startsWith('HTTP/'))start=start.replace(/^(\S+) \S+ (HTTP\/\S+)$/,'$1 [target hidden] $2');
    return {start,fields};
}
export function inspectHeaders(raw, hideSensitive=true) {
    const {start,fields}=parseHeaders(raw,hideSensitive);
    return [start,`Fields: ${[...fields.values()].reduce((sum,v)=>sum+v.length,0)} (${fields.size} unique)`,...Array.from(fields,([k,vs])=>vs.map(v=>`${k}: ${v}`).join('\n'))].filter(Boolean).join('\n');
}
// The caller runs this function in a time-limited worker, never on the UI thread.
function* matchRecords(pattern,flags,text) {
    const regex=compileRegex(pattern,flags,text);
    let count=0, match;
    while(count<100&&(match=regex.exec(text))!==null) {
        count++;
        const captureSize=match.reduce((sum,x)=>sum+(x?.length||0),0)+Object.values(match.groups||{}).reduce((sum,x)=>sum+(x?.length||0),0);
        if(captureSize>200000)throw Error('Regex match output exceeds 200,000 characters.');
        yield match;
        if(!regex.global&&!regex.sticky)break;
        if(match[0]==='') {
            const i=regex.lastIndex;
            regex.lastIndex+=regex.unicode&&text.codePointAt(i)>0xffff?2:1;
        }
    }
}
export function regexMatches(pattern, flags, text, ranges = null) {
    const matches=[];
    let outputSize=0;
    for(const m of matchRecords(pattern,flags,text)) {
        ranges?.push([m.index,m.index+m[0].length]);
        matches.push(`${m.index}–${m.index+m[0].length}: ${JSON.stringify(m[0])}${m.length>1?'\n  Groups: '+JSON.stringify(m.slice(1)):''}${m.groups?'\n  Named groups: '+JSON.stringify(m.groups):''}`);
        outputSize+=matches.at(-1).length;
        if(outputSize>200000)throw Error('Regex match output exceeds 200,000 characters.');
    }
    return `${matches.length===100?'First 100 matches (limit reached)':`${matches.length} match${matches.length===1?'':'es'}`}\n${matches.join('\n')}`;
}
export function regexMatchesJson(pattern,flags,text) {
    const matches=[];
    let size=0;
    for(const m of matchRecords(pattern,flags,text)) {
        const record={start:m.index,end:m.index+m[0].length,text:m[0],groups:m.slice(1).map(x=>x??null),namedGroups:Object.fromEntries(Object.entries(m.groups||{}).map(([name,value])=>[name,value??null]))};
        size+=JSON.stringify(record).length;
        if(size>200000)throw Error('Structured regex output exceeds 200,000 characters.');
        matches.push(record);
    }
    const result=JSON.stringify({offsetUnit:'UTF-16',limit:100,limitReached:matches.length===100,matches},null,2);
    if(result.length>200000)throw Error('Structured regex output exceeds 200,000 characters.');
    return result;
}

// Preserve numeric lexemes, member order, duplicate keys and string escape spelling.
// JSON.parse validates syntax only; its rounded/coalesced object is not used.
export function jsonLossless(raw, compact = false, indent = 2) {
    const source = String(raw);
    if (source.length > 1000000) throw Error('JSON exceeds 1 million characters.');
    if (![2,4,'\t'].includes(indent)) throw Error('Invalid indentation.');
    JSON.parse(source);
    const tokens = jsonTokens(source);
    if (compact) return tokens.join('');
    const unit = indent === '\t' ? indent : ' '.repeat(indent);
    let depth = 0, length = 0;
    const parts = [];
    const emit = part => {
        length += part.length;
        if (length > 4000000) throw Error('Formatted JSON exceeds 4 million characters.');
        parts.push(part);
    };
    const newline = () => emit('\n' + unit.repeat(depth));
    for (let i=0; i<tokens.length; i++) {
        const t = tokens[i], previous = tokens[i-1], next = tokens[i+1];
        if (t === '{' || t === '[') {
            emit(t); depth++;
            if (depth > 128) throw Error('Maximum pretty-print depth is 128.');
            if (next !== '}' && next !== ']') newline();
        } else if (t === '}' || t === ']') {
            depth--;
            if (previous !== '{' && previous !== '[') newline();
            emit(t);
        } else if (t === ',') { emit(t); newline(); }
        else if (t === ':') emit(': ');
        else emit(t);
    }
    return parts.join('');
}

export function convertRadix(raw, from, to) {
    const source = number(from,2,36), target = number(to,2,36), input = String(raw).trim().toLowerCase();
    if (!/^-?[0-9a-z]{1,256}$/.test(input)) throw Error('Enter up to 256 digits without a prefix.');
    const negative = input.startsWith('-');
    let result = 0n;
    for (const digit of input.replace(/^-/,'').split('')) {
        const d = '0123456789abcdefghijklmnopqrstuvwxyz'.indexOf(digit);
        if (d >= source) throw Error(`Digit ${digit} is not valid in base ${source}.`);
        result = result * BigInt(source) + BigInt(d);
    }
    return (negative ? -result : result).toString(target);
}

// Decimal values are represented as fractions, never IEEE-754 floats.
const exactUnits = Object.fromEntries(Object.entries(units).map(([unit,factor])=>[unit, unit==='bit'?1n:BigInt(factor)*8n]));
function exactDecimal(raw) {
    const input = String(raw).trim();
    if (!/^\d+(?:\.\d+)?$/.test(input) || input.length > 100) throw Error('Enter a non-negative decimal of up to 100 characters, without an exponent.');
    const [whole,fraction=''] = input.split('.');
    return [BigInt(whole+fraction),10n**BigInt(fraction.length)];
}
function decimalRatio(n,d) {
    let result = String(n/d), remainder = n%d;
    if (remainder) {
        result+='.';
        while (remainder) { remainder*=10n; result+=String(remainder/d); remainder%=d; }
    }
    return result;
}
export function exactBytes(raw, unit) {
    if (!Object.hasOwn(exactUnits,unit)) throw Error('Choose a valid storage unit.');
    const [n,d] = exactDecimal(raw), bits = n*exactUnits[unit];
    return Object.entries(exactUnits).map(([u,factor])=>`${u}: ${decimalRatio(bits,d*factor)}`).join('\n');
}

export function transferPlan(size, sizeUnit, rate, rateUnit, efficiency, seconds, mode) {
    const parse = (raw,label,zero=false) => {
        const n=Number(raw);
        if (!String(raw).trim() || !Number.isFinite(n) || (zero?n<0:n<=0)) throw Error(`Enter a valid ${label}.`);
        return n;
    };
    if (!Object.hasOwn(units,sizeUnit)||!Object.hasOwn(speeds,rateUnit)) throw Error('Choose valid units.');
    const duration = parse(seconds,'time budget'), eff = parse(efficiency,'efficiency')/100;
    if (eff>1) throw Error('Efficiency cannot exceed 100%.');
    let result;
    if(mode==='required-rate') result=parse(size,'file size',true)*units[sizeUnit]*8/duration/eff/speeds[rateUnit];
    else if(mode==='max-size') result=parse(rate,'connection speed')*speeds[rateUnit]*eff*duration/8/units[sizeUnit];
    else throw Error('Unknown planning mode.');
    if(!Number.isFinite(result))throw Error('Result is too large.');
    return `${mode==='required-rate'?'Required nominal speed':'Estimated transferable size'}: ${Number(result.toPrecision(12))} ${mode==='required-rate'?rateUnit:sizeUnit}\nTime budget: ${duration} s\nEfficiency: ${Number((eff*100).toPrecision(12))}%\nEstimate; excludes setup and retry delays.`;
}

export function cleanUrl(raw, { remove = [], sort = false, fragment = false } = {}) {
    const url = parseHttpUrl(raw);
    if (url.href.length > URL_LIMIT || !Array.isArray(remove) || remove.length > 1024) throw Error(URL_SIZE_ERROR);
    url.username=''; url.password='';
    for (const key of remove) url.searchParams.delete(key);
    if (sort) url.searchParams.sort();
    if (fragment) url.hash='';
    return url.href;
}

// These operations MUST run in the same time-limited worker as regexMatches.
// Replacements are literal by design, not JS $-substitution expressions.
export function regexTransform(pattern, flags, text, operation, replacement = '') {
    const regex = compileRegex(pattern,flags,text);
    if(operation==='replace') {
        replacement=String(replacement);
        if(replacement.length>500)throw Error('Replacement is limited to 500 characters.');
        let budget=text.length, matches=0;
        return text.replace(regex,()=>{
            budget+=replacement.length; matches++;
            if(budget>200000||matches>10000)throw Error('Replacement output or match limit exceeded.');
            return replacement;
        });
    }
    if(operation==='split') {
        const result=text.split(regex,1001);
        if(result.length>1000)throw Error('Split is limited to 1000 items.');
        if(result.reduce((sum,item)=>sum+(item?.length||0),0)>200000)throw Error('Split output exceeds 200,000 characters.');
        const output=JSON.stringify(result,null,2);
        if(output.length>200000)throw Error('Split output exceeds 200,000 characters.');
        return output;
    }
    throw Error('Unknown regex operation.');
}

// ls-style permissions including optional file type and setuid/setgid/sticky bits.
export function parseSymbolicPermissions(raw) {
    let mode=String(raw).trim();
    if(mode.length===10 && /^[-dlcbps]/.test(mode))mode=mode.slice(1);
    if(!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(mode))throw Error('Enter nine ls-style permission characters, optionally with a file type.');
    const bits=[...mode].map((c,i)=>i%3===2?'xst'.includes(c):c!=='-');
    const special=[/[sS]/.test(mode[2]),/[sS]/.test(mode[5]),/[tT]/.test(mode[8])];
    return chmodFromBits(bits,special);
}
export function applyUmask(requested, mask) {
    if(!/^[0-7]{3}$/.test(String(requested))||!/^[0-7]{3,4}$/.test(String(mask))||parseInt(mask,8)>0o777)throw Error('Use three octal permission digits and an umask from 000 to 0777.');
    const octal=(parseInt(requested,8)&~parseInt(mask,8)).toString(8).padStart(3,'0');
    return chmodFromBits(bitsFromChmod(octal));
}
export function unicodeInspect(raw) {
    const text=String(raw);
    if(text.length>1000000)throw Error('Text exceeds one million characters.');
    const rows=[];let offset=0;
    for(const char of text){
        if(rows.length===256)break;
        const code=char.codePointAt(0), label='U+'+code.toString(16).toUpperCase().padStart(4,'0');
        const visible=/[\p{C}\p{Z}\p{M}]/u.test(char)?'(non-printing, mark or separator)':JSON.stringify(char);
        rows.push(`${offset}: ${label}  ${visible}`);offset+=char.length;
    }
    return ['UTF-16 offset: code point',...rows,...(offset<text.length?['First 256 code points only.']:[])].join('\n');
}

// Explicit who/operator/mode subset of symbolic chmod. No implicit umask or recursion.
export function symbolicChmod(initial, expression, directory=false) {
    if (!/^[0-7]{3,4}$/.test(String(initial))) throw Error('Enter a valid octal starting mode.');
    const clauses = String(expression).trim().split(',');
    if (!clauses.length || clauses.length>64) throw Error('Use up to 64 symbolic clauses.');
    let mode = parseInt(initial,8);
    for (const clause of clauses) {
        const match = /^([ugoa]+)([+=-])([rwxXstugo]*)$/.exec(clause);
        if (!match) throw Error('Use explicit classes, e.g. u+x,g-w,o= or a+rX.');
        const [,who,op,permissions] = match;
        if (/[ugo]/.test(permissions) && !/^[ugo]$/.test(permissions)) throw Error('Permission copying uses a single source class.');
        const before=mode;
        for (const [index,group] of [...'ugo'].entries()) {
            if (!who.includes('a') && !who.includes(group)) continue;
            const shift=6-index*3, special=0o4000>>index;
            let bits=0, flag=0;
            if (/^[ugo]$/.test(permissions)) bits=(before>>(6-'ugo'.indexOf(permissions)*3))&7;
            else for (const char of permissions) {
                if (char==='r') bits|=4;
                if (char==='w') bits|=2;
                if (char==='x'||(char==='X'&&(directory||(before&0o111)))) bits|=1;
                if ((char==='s'&&index<2)||(char==='t'&&index===2)) flag=special;
            }
            const mask=(7<<shift)|special, value=(bits<<shift)|flag;
            if (op==='=') mode=(mode&~mask)|value;
            else if(op==='+') mode|=value;
            else mode&=~value;
        }
    }
    const octal=mode.toString(8).padStart(3,'0');
    return chmodFromBits(bitsFromChmod(octal),specialFromChmod(octal));
}

export function blockAlignment(raw, unit, blockSize) {
    if (!Object.hasOwn(exactUnits,unit)) throw Error('Choose a valid storage unit.');
    const [n,d]=exactDecimal(raw), bits=n*exactUnits[unit];
    const bytes=(bits+8n*d-1n)/(8n*d);
    const block=BigInt(number(blockSize,1,1073741824));
    const blocks=(bytes+block-1n)/block;
    return `Required whole bytes: ${bytes}\nBlock size: ${block} B\nBlocks: ${blocks}\nAllocated bytes: ${blocks*block}\nPadding bytes: ${blocks*block-bytes}`;
}

// Window-limited throughput is a theoretical bound, not a TCP benchmark.
export function transferWindow(rate, rateUnit, rttMs, windowKiB, streams, efficiency) {
    if (!Object.hasOwn(speeds,rateUnit)) throw Error('Choose a valid speed unit.');
    const [r,rtt,window,eff]=[rate,rttMs,windowKiB,efficiency].map(x=>String(x).trim()?Number(x):NaN);
    const count=number(streams,1,128);
    if (![r,rtt,window,eff].every(n=>Number.isFinite(n)&&n>0)||eff>100) throw Error('Enter positive finite values; efficiency must not exceed 100%.');
    const bits=r*speeds[rateUnit], seconds=rtt/1000, bdp=bits*seconds/8;
    const per=window*1024/seconds, capped=Math.min(bits/8,per*count)*eff/100;
    if (![bdp,per,capped].every(Number.isFinite)) throw Error('Values exceed the supported range.');
    const f=n=>Number(n.toPrecision(10));
    return `Bandwidth-delay product: ${f(bdp)} B (${f(bdp/1024)} KiB)\nWindow-limited rate per stream: ${f(per*8/1e6)} Mbps\nEstimated aggregate effective upper bound: ${f(capped*8/1e6)} Mbps\n${count} stream(s); shared link, equal windows.\nExcludes congestion control, slow start, packet loss and retransmissions.`;
}

export function integerBits(raw, radix, width) {
    const bits=number(width,8,64);
    if (![8,16,32,64].includes(bits)) throw Error('Choose a width of 8, 16, 32 or 64 bits.');
    const n=BigInt(convertRadix(raw,radix,10)), limit=1n<<BigInt(bits);
    if (n<-(limit/2n)||n>=limit) throw Error('Value does not fit this width.');
    const u=BigInt.asUintN(bits,n), signed=BigInt.asIntN(bits,n);
    const binary=u.toString(2).padStart(bits,'0'), hex=u.toString(16).padStart(bits/4,'0').toUpperCase();
    const bytes=hex.match(/../g);
    return `Unsigned: ${u}\nSigned: ${signed}\nBinary: ${binary}\nBig endian: ${bytes.join(' ')}\nLittle endian: ${[...bytes].reverse().join(' ')}\nSet bits: ${[...binary].filter(x=>x==='1').length}\nNOT (width limited): 0x${(limit-1n-u).toString(16).padStart(bits/4,'0').toUpperCase()}`;
}

export function textFrequency(raw) {
    const text=String(raw);
    if (text.length>1000000) throw Error('Text exceeds one million characters.');
    const counts=new Map();
    for (const char of text) counts.set(char,(counts.get(char)||0)+1);
    return `Distinct code points: ${counts.size}\nMost frequent (up to 100):\n`+[...counts].sort((a,b)=>b[1]-a[1]||a[0].codePointAt(0)-b[0].codePointAt(0)).slice(0,100).map(([char,count])=>`${JSON.stringify(char)}  U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')}  ${count}`).join('\n');
}

export function compareUrls(first,second) {
    if ([first,second].some(raw=>String(raw).length > URL_LIMIT)) throw Error(URL_SIZE_ERROR);
    const parse = raw => parseHttpUrl(raw, {invalidMessage:'Enter complete HTTP(S) URLs.'});
    const a=parse(first),b=parse(second);
    return [`Same origin: ${a.origin===b.origin?'yes':'no'}`,`Same path: ${a.pathname===b.pathname?'yes':'no'}`,`Same encoded query: ${a.search===b.search?'yes':'no'}`,`Same fragment: ${a.hash===b.hash?'yes':'no'}`,`Credentials present: ${a.username||a.password||b.username||b.password?'yes (hidden)':'no'}`,`Origins: ${a.origin} | ${b.origin}`].join('\n');
}

export function detectCsvDelimiter(raw) {
    // Validate the complete table for each supported delimiter; no heuristic guessing.
    const candidates=[];
    for (const delimiter of [',',';','\t']) {
        try {
            const {headers,rows}=parseCsv(raw,delimiter);
            if (rows.length && headers.length>1) candidates.push(delimiter);
        } catch { /* Not a rectangular table with this delimiter. */ }
    }
    if (candidates.length!==1) throw Error('Delimiter is ambiguous or no multi-column table was found. Choose it manually.');
    return candidates[0];
}

export function colorComposite(foreground,background,opacity) {
    const rgb=hexChannels;
    const alpha=String(opacity).trim()?Number(opacity):NaN;
    if (!Number.isFinite(alpha)||alpha<0||alpha>100) throw Error('Opacity must be between 0 and 100%.');
    const a=rgb(foreground),b=rgb(background);
    const color=channelsHex(a.map((n,i)=>Math.round(n*alpha/100+b[i]*(1-alpha/100))));
    return `Composite over opaque background (sRGB):\n${colorConvert(color)}\n\n${contrastRatio(color,background)}`;
}

export function jsonDiagnostics(raw) {
    const source=String(raw);
    if(source.length>1000000) throw Error('JSON exceeds one million characters.');
    assertJsonDepth(source);
    JSON.parse(source);
    const tokens=jsonTokens(source), duplicates=duplicateJsonKeys(tokens);
    let depth=0, maximum=0, risky=0;
    for(const token of tokens) {
        if(token==='{'||token==='[') maximum=Math.max(maximum,++depth);
        else if(token==='}'||token===']') depth--;
        else if(/^-?\d/.test(token)) {
            const number=Number(token);
            if(!Number.isFinite(number)|| (Number.isInteger(number)&&!Number.isSafeInteger(number))) risky++;
        }
    }
    return {duplicates,risky,maximum,characters:source.length};
}
export function safeJsonFormat(raw, compact=false, indent=2, sort=false) {
    if(!sort) return jsonLossless(raw,compact,indent);
    const {duplicates,risky,maximum}=jsonDiagnostics(raw);
    if(maximum>128)throw Error('Sorting is limited to 128 nested levels.');
    if(duplicates.length||risky) throw Error('Sorting would discard duplicate keys or risk numeric precision loss. Uncheck sorting to preserve the source.');
    // Serialize the sorted object compactly before bounded indentation.
    const sorted=jsonFormat(raw,true,indent,true);
    if(sorted.length>1000000)throw Error('Sorted JSON exceeds one million characters.');
    return compact?sorted:jsonLossless(sorted,false,indent);
}
export function inspectJson(raw) {
    const d=jsonDiagnostics(raw);
    return `Valid JSON.\nCharacters: ${d.characters}\nMaximum nesting: ${d.maximum}\nUnsafe integer or non-finite number lexemes: ${d.risky}\nDuplicate object keys (up to 100): ${d.duplicates.length?d.duplicates.map(x=>JSON.stringify(x)).join(', '):'None found'}\nDecimal fractions may also be rounded by ordinary JavaScript parsing. Lossless formatting preserves all numeric spellings.`;
}

export function analyzeHeaders(raw) {
    const {start,fields}=parseHeaders(raw,true);
    const notes=[];
    const get=key=>fields.get(key)||[];
    if(!start.startsWith('HTTP/'))notes.push('Request or header-only input: response caching and browser policy cannot be established from this block.');
    const directives=[];
    let segment='',quoted=false,escaped=false;
    for(const c of get('cache-control').join(',')) {
        if(c===','&&!quoted){directives.push(segment.trim().toLowerCase());segment='';continue;}
        segment+=c;
        if(escaped){escaped=false;continue;}
        if(quoted&&c==='\\')escaped=true;
        else if(c==='"')quoted=!quoted;
    }
    directives.push(segment.trim().toLowerCase());
    const has=name=>directives.some(x=>x===name||x.startsWith(name+'='));
    if(has('no-store'))notes.push('Cache-Control no-store: do not store this message (not a privacy guarantee).');
    if(has('private'))notes.push('Cache-Control private: unqualified private forbids shared-cache storage; qualified form names fields.');
    if(has('no-cache'))notes.push('Cache-Control no-cache: reuse requires validation for unqualified response directive.');
    if(has('public'))notes.push('Cache-Control public: explicitly permits shared caching subject to other rules.');
    if(has('public')&&(has('private')||has('no-store')))notes.push('Review conflicting cache directives.');
    if(has('max-age')||has('s-maxage'))notes.push('Explicit freshness directive present. Actual age and cacheability also depend on request, status and cache history.');
    const lengths=get('content-length').flatMap(v=>v.split(',').map(x=>x.trim()));
    if(lengths.some(x=>!/^\d+$/.test(x))||new Set(lengths).size>1)notes.push('Review invalid or conflicting Content-Length values.');
    if(lengths.length&&fields.has('transfer-encoding'))notes.push('Both Transfer-Encoding and Content-Length are present; review HTTP/1.x message framing.');
    if(fields.has('set-cookie')&&has('public'))notes.push('Set-Cookie with public caching: confirm that personalized responses cannot be shared.');
    if(get('access-control-allow-origin').includes('*')&&get('access-control-allow-credentials').some(x=>x.toLowerCase()==='true'))notes.push('Wildcard CORS origin with credentials is not accepted for credentialed browser reads.');
    if(start.startsWith('HTTP/'))for(const [header,label] of [['content-security-policy','CSP'],['strict-transport-security','HSTS'],['x-content-type-options','MIME sniffing policy'],['referrer-policy','Referrer policy']])notes.push(`${label}: ${fields.has(header)?'present (not validated)':'not present in this block'}`);
    return 'Header observations (not a vulnerability scan):\n'+(notes.length?notes.map(x=>'- '+x).join('\n'):'No targeted observations.');
}

function compileRegex(pattern,flags,text) {
    if(!pattern||pattern.length>500||text.length>50000)throw Error('Pattern must contain 1–500 characters; text is limited to 50,000 characters.');
    if(!/^[gimsuy]*$/.test(flags)||new Set(flags).size!==flags.length)throw Error('Choose unique flags from g, i, m, s, u, y.');
    return new RegExp(pattern,flags);
}
export function regexTestLines(pattern,flags,text) {
    const regex=compileRegex(pattern,flags,text);
    const lines=text.split(/\r\n|\r|\n/);
    if(lines.length>500)throw Error('Test at most 500 lines.');
    let count=0;
    const results=lines.map((line,i)=>{regex.lastIndex=0;const match=regex.test(line);if(match)count++;return `${i+1}: ${match?'MATCH':'NO MATCH'}  ${JSON.stringify(line)}`;});
    const output=`${count}/${lines.length} lines match\n${results.join('\n')}`;
    if(output.length>200000)throw Error('Regex test output exceeds 200,000 characters.');
    return output;
}
