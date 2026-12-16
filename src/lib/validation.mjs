export function number(s, min, max) {
    if (!/^\d+$/.test(String(s)))
        throw new Error(`Expected a number from ${min} to ${max}.`);
    const n = Number(s);
    if (!Number.isInteger(n) || n < min || n > max)
        throw new Error(`Value ${s} must be between ${min} and ${max}.`);
    return n;
}

// JSON syntax is checked by JSON.parse before using this scanner.
export const jsonTokens = source => source.match(/"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:]/g) || [];

export function duplicateJsonKeys(tokens) {
    const stack=[], duplicates=[];
    for (let i=0;i<tokens.length;i++) {
        const token=tokens[i];
        if(token==='{') stack.push(new Set());
        else if(token==='[') stack.push(null);
        else if(token==='}'||token===']') stack.pop();
        else if(tokens[i+1]===':' && stack.at(-1)) {
            const key=JSON.parse(token), seen=stack.at(-1);
            if(seen.has(key)) { if(duplicates.length<100) duplicates.push(key); }
            seen.add(key);
        }
    }
    return duplicates;
}

// Bound nesting before allocating token stacks or recursively serializing data.
export function assertJsonDepth(source, limit = 128) {
    let depth=0, quoted=false, escaped=false;
    for (const char of source) {
        if (quoted) {
            if (escaped) escaped=false;
            else if (char==='\\') escaped=true;
            else if (char==='"') quoted=false;
        } else if (char==='"') quoted=true;
        else if (char==='{' || char==='[') {
            if (++depth>limit) throw Error('Maximum JSON nesting depth is 128.');
        } else if (char==='}' || char===']') depth--;
    }
}
