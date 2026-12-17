import { number, jsonTokens, duplicateJsonKeys, assertJsonDepth } from './validation.mjs';

export async function hashBytes(bytes, algorithm = 'SHA-256') {
    if (!['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'].includes(algorithm)) throw Error('Unsupported algorithm.');
    if (!globalThis.crypto?.subtle) throw Error('Hashing requires HTTPS or localhost.');
    const digest = await crypto.subtle.digest(algorithm, bytes);
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

export function generatePassword(length = 24, groups = ['lower', 'upper', 'number', 'symbol'], excludeAmbiguous = false) {
    length = number(length, 8, 128);
    const sets = {
        lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        number: '0123456789', symbol: '!@#$%^&*_-+=?'
    };
    const selected = [...new Set(groups)]
        .filter(g => Object.hasOwn(sets, g))
        .map(g => excludeAmbiguous ? sets[g].replace(/[0O1Il]/g, '') : sets[g]);
    if (!selected.length) throw Error('Choose at least one character group.');
    if (!globalThis.crypto?.getRandomValues) throw Error('Secure random generation is unavailable.');
    // Rejection sampling avoids modulo bias.
    const randomIndex = n => {
        const buf = new Uint32Array(1), limit = 2 ** 32 - (2 ** 32 % n);
        do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
        return buf[0] % n;
    };
    const alphabet = selected.join('');
    const result = selected.map(set => set[randomIndex(set.length)]);
    while (result.length < length) result.push(alphabet[randomIndex(alphabet.length)]);
    for (let i = result.length - 1; i > 0; i--) {
        const j = randomIndex(i + 1);
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result.join('');
}

export function jwtParts(raw) {
    const token = String(raw).trim();
    if (token.length > 65536)
        throw Error('Token exceeds 64 KiB.');
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || parts.some(p => !/^[A-Za-z0-9_-]*$/.test(p)))
        throw Error('Expected three Base64URL segments.');
    const decode = s => { try {
        const bytes = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
        const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        assertJsonDepth(json);
        const data = JSON.parse(json);
        if (!data || typeof data !== 'object' || Array.isArray(data))
            throw Error();
        return data;
    }
    catch {
        throw Error('Invalid Base64URL JSON.');
    } };
    return {header:decode(parts[0]),payload:decode(parts[1]),signature:parts[2]};
}
export function jwtDecode(raw, now = new Date()) {
    const {header,payload}=jwtParts(raw);
    const claims = ['iat','nbf','exp'].filter(k => Object.hasOwn(payload,k)).map(k => {
        const v=payload[k];
        if (typeof v!=='number'||!Number.isFinite(v)||!Number.isFinite(new Date(v*1000).getTime())) return `${k}: Invalid NumericDate`;
        const d = new Date(v*1000);
        const note = k==='exp' ? (d<=now?' (expired)':' (not expired)') : k==='nbf' ? (d>now?' (not yet valid)':' (time reached)') : '';
        return `${k}: ${d.toISOString()}${note}`;
    });
    return `Header (unverified):\n${JSON.stringify(header, null, 2)}\n\nPayload (unverified):\n${JSON.stringify(payload, null, 2)}${claims.length?'\n\nTime claims (informational only):\n'+claims.join('\n'):''}\n\nSignature not verified.`;
}

export function compareDigest(actual, expected) {
    const text = expected.trim().toLowerCase();
    if (!text) return '';
    if (!/^[a-f0-9]+$/.test(text) || text.length !== actual.length) throw Error('Expected digest has an invalid format or length.');
    return text === actual.toLowerCase() ? 'Digest matches.' : 'Digest does not match.';
}
export async function hmacBytes(bytes,algorithm,key,encoding='utf8') {
    if(!['SHA-256','SHA-384','SHA-512'].includes(algorithm))throw Error('HMAC supports SHA-256, SHA-384 and SHA-512.');
    if(!globalThis.crypto?.subtle)throw Error('HMAC requires HTTPS or localhost.');
    key=String(key);
    if(!key.length||key.length>8192)throw Error('Enter a key of 1-8192 characters.');
    let secret;
    if(encoding==='utf8')secret=new TextEncoder().encode(key);
    else if(encoding==='hex'){
        if(!/^(?:[a-f0-9]{2})+$/i.test(key))throw Error('Enter complete hexadecimal byte pairs, without separators.');
        secret=Uint8Array.from(key.match(/../g),x=>parseInt(x,16));
    }else throw Error('Choose a key encoding.');
    try {
        const imported=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:algorithm},false,['sign']);
        const signature=await crypto.subtle.sign('HMAC',imported,bytes);
        return Array.from(new Uint8Array(signature),n=>n.toString(16).padStart(2,'0')).join('');
    } finally {secret.fill(0);}
}
export function secureToken(length,encoding) {
    const bytes=number(length,16,128);
    if(!['hex','base64url'].includes(encoding))throw Error('Choose hex or Base64URL.');
    if(!globalThis.crypto?.getRandomValues)throw Error('Secure randomness is unavailable.');
    const raw=crypto.getRandomValues(new Uint8Array(bytes));
    return encoding==='hex'?Array.from(raw,x=>x.toString(16).padStart(2,'0')).join(''):btoa(String.fromCharCode(...raw)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
// RFC 9562 random UUIDv7; no claim of monotonic order within a millisecond.
export function uuidV7(now=Date.now()) {
    if(!Number.isSafeInteger(now)||now<0||now>=2**48)throw Error('Timestamp exceeds the UUIDv7 48-bit range.');
    if(!globalThis.crypto?.getRandomValues)throw Error('Secure randomness is unavailable.');
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    let stamp=BigInt(now);
    for(let i=5;i>=0;i--){bytes[i]=Number(stamp&255n);stamp>>=8n;}
    bytes[6]=(bytes[6]&15)|0x70;bytes[8]=(bytes[8]&63)|0x80;
    const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}

function base64UrlBytes(text) {
    if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length%4===1) throw Error('Invalid Base64URL segment.');
    const base64=text.replaceAll('-','+').replaceAll('_','/');
    const binary=atob(base64+'='.repeat((4-base64.length%4)%4));
    if(btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')!==text) throw Error('Non-canonical Base64URL segment.');
    return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
function strictJwtObject(segment) {
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(base64UrlBytes(segment));
    assertJsonDepth(raw);
    const object=JSON.parse(raw);
    if(!object||typeof object!=='object'||Array.isArray(object))throw Error('JWT header and payload must be objects.');
    if(duplicateJsonKeys(jsonTokens(raw)).length)throw Error('Duplicate JSON members are not accepted for signature verification.');
    return object;
}
// HMAC only, caller-selected algorithm, local key. No key fetching or token-directed algorithm choice.
export async function verifyJwtHmac(raw,{algorithm,key,issuer='',audience='',now=new Date(),leeway=0,requireExpiry=true}={}) {
    const algorithms={HS256:'SHA-256',HS384:'SHA-384',HS512:'SHA-512'};
    if(!Object.hasOwn(algorithms,algorithm))throw Error('Choose HS256, HS384 or HS512 explicitly.');
    if(!globalThis.crypto?.subtle)throw Error('Signature verification requires HTTPS or localhost.');
    const token=String(raw).trim(), parts=token.split('.');
    if(token.length>65536||parts.length!==3||parts.some(x=>!x))throw Error('Expected a signed three-segment JWT of at most 64 KiB.');
    const header=strictJwtObject(parts[0]), payload=strictJwtObject(parts[1]);
    if(!Object.hasOwn(header,'alg')||header.alg!==algorithm||Object.hasOwn(header,'crit')||Object.hasOwn(header,'b64'))throw Error('JWT header does not match the selected HMAC algorithm, or uses unsupported critical/alternate encoding.');
    const secretText=String(key??'').trim();
    if(secretText.length>8192||! /^(?:[a-f0-9]{2})+$/i.test(secretText)||secretText.length<Number(algorithm.slice(2))/4)throw Error('Enter a hexadecimal key of at least the algorithm output size (32/48/64 bytes).');
    const signature=base64UrlBytes(parts[2]);
    const secret=Uint8Array.from(secretText.match(/../g),x=>parseInt(x,16));
    try {
        const imported=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:algorithms[algorithm]},false,['verify']);
        const valid=await crypto.subtle.verify('HMAC',imported,signature,new TextEncoder().encode(parts[0]+'.'+parts[1]));
        if(!valid)throw Error('Signature does not match.');
    } finally { secret.fill(0); }
    const tolerance=number(leeway,0,300), instant=now.getTime()/1000;
    if(!Number.isFinite(instant))throw Error('Invalid evaluation time.');
    for(const name of ['exp','nbf','iat'])if(Object.hasOwn(payload,name)&&(typeof payload[name]!=='number'||!Number.isFinite(payload[name])))throw Error(`Invalid ${name} NumericDate.`);
    if(requireExpiry&&!Object.hasOwn(payload,'exp'))throw Error('Expiration claim is required.');
    if(Object.hasOwn(payload,'exp')&&instant>=payload.exp+tolerance)throw Error('Token has expired.');
    if(Object.hasOwn(payload,'nbf')&&instant+tolerance<payload.nbf)throw Error('Token is not yet valid.');
    if(issuer&&payload.iss!==issuer)throw Error('Issuer does not match.');
    if(audience&&!(typeof payload.aud==='string'?payload.aud===audience:Array.isArray(payload.aud)&&payload.aud.every(x=>typeof x==='string')&&payload.aud.includes(audience)))throw Error('Audience does not match.');
    return `HMAC signature valid (${algorithm}).\nExpiration: ${Object.hasOwn(payload,'exp')?'checked':'absent (not required)'}\nNot-before: ${Object.hasOwn(payload,'nbf')?'checked':'absent'}\nIssuer: ${issuer?'matched':'not checked'}\nAudience: ${audience?'matched':'not checked'}\nClock tolerance: ${tolerance}s\nThis local check is not a complete authentication or authorization decision.`;
}

export function inspectUuid(raw) {
    const text=String(raw).trim().toLowerCase();
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(text))throw Error('Enter a UUID in 8-4-4-4-12 form.');
    const hex=text.replaceAll('-',''), version=parseInt(hex[12],16), variant=parseInt(hex[16],16);
    if(hex==='0'.repeat(32)) return 'Nil UUID';
    if(hex==='f'.repeat(32)) return 'Max UUID';
    const rfc=(variant&12)===8;
    const lines=[`UUID: ${text}`,`Variant: ${rfc?'RFC 9562 (10xx)':'Other / reserved'}`,`Version field: ${version}`];
    if(rfc&&version===7)lines.push(`Embedded UTC timestamp: ${new Date(Number(BigInt('0x'+hex.slice(0,12)))).toISOString()}`);
    return lines.join('\n');
}
