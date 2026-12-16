import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const sources = JSON.parse(await readFile(join(root, 'data/logo-sources.json'), 'utf8'));
const { projects } = JSON.parse(await readFile(join(root, 'data/projects.json'), 'utf8'));
const dir = join(root, 'src/assets/projects');
export function siteIconCandidates(html, page) {
    const base = new URL(page), candidates = [];
    for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
        const attrs = Object.fromEntries([...tag.matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map(m=>[m[1].toLowerCase(),m[2]??m[3]??m[4]]));
        if (!attrs.href || !/(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(attrs.rel || '')) continue;
        let candidate;
        try { candidate = new URL(attrs.href,base); } catch { continue; }
        if (candidate.origin !== base.origin || !candidate.pathname.startsWith(base.pathname) || !/\.(png|ico|svg)$/i.test(candidate.pathname)) continue;
        const size = Number((attrs.sizes||'').match(/^(\d+)x\d+$/)?.[1]||0);
        candidates.push({url:candidate.href,rank:candidate.pathname.endsWith('.svg')?4096:size});
    }
    return [...new Set(candidates.sort((a,b)=>b.rank-a.rank).map(c=>c.url))];
}
export function validImage(bytes, ext) {
    if (bytes.length < 6 || bytes.length > 1000000)
        return false;
    if (ext === '.svg') {
        // Conservative screening, not an XML sanitizer. SVG responses are also sandboxed.
        const svg=bytes.toString('utf8').trim().replace(/^<\?xml[^?]*\?>\s*/,'');
        return /^<svg[\s>]/i.test(svg) && /<\/svg>\s*$/i.test(svg) &&
            !/<!DOCTYPE|<!ENTITY|<\?|<(?:[\w.-]+:)?(?:script|foreignObject|animate|animateMotion|animateTransform|set|a)\b|\s(?:[\w.-]+:)?on[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*(?!#)[^"']+|@import/i.test(svg);
    }
    if (ext === '.ico') {
        const count = bytes.readUInt16LE(4);
        return bytes.readUInt32LE(0) === 0x00010000 && count > 0 && 6 + count * 16 <= bytes.length && Array.from({ length: count }, (_, i) => {
            const offset = 6 + i * 16;
            const size = bytes.readUInt32LE(offset + 8);
            const start = bytes.readUInt32LE(offset + 12);
            return size > 0 && start >= 6 + count * 16 && start + size <= bytes.length;
        }).every(Boolean);
    }
    return ext === '.png' && bytes.length >= 33 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && bytes.subarray(12, 16).toString() === 'IHDR' && [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every(n => n > 0 && n <= 2048);
}
async function download(repo, source) {
    let ext, bytes, metadata;
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'hakan-ismail-site' };
    if (source.site) {
        const page = await fetch(source.site, {signal:AbortSignal.timeout(15000),redirect:'error'});
        if (!page.ok) throw Error(`Official website HTTP ${page.status}`);
        const candidates=siteIconCandidates(await page.text(),source.site);
        for (const candidate of candidates) {
            try {
                const response=await fetch(candidate,{signal:AbortSignal.timeout(15000),redirect:'error'});
                if(!response.ok)continue;
                const image=Buffer.from(await response.arrayBuffer()), extension=extname(new URL(candidate).pathname).toLowerCase();
                if(!validImage(image,extension))continue;
                bytes=image;ext=extension;metadata={site:source.site,declaredIcon:candidate};break;
            } catch { /* Try the next declared icon. */ }
        }
        if(!bytes)throw Error('No downloadable, supported icon declared by the official page.');
    } else if (source.path) {
        ext=extname(source.path).toLowerCase();
        if(!['.ico','.png','.svg'].includes(ext))throw Error('Expected PNG, ICO or SVG artwork.');
        const path = source.path.split('/').map(encodeURIComponent).join('/');
        const response = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(source.ref)}`, { headers, redirect:'error', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw Error(`GitHub HTTP ${response.status}`);
        const file = await response.json();
        if (file.type !== 'file' || file.encoding !== 'base64' || file.size > 1000000) throw Error('Expected a small image file.');
        bytes = Buffer.from(file.content, 'base64');
        if (bytes.length !== file.size) throw Error('Incomplete image.');
        metadata = { repo, ref: source.ref, path: source.path, sha: file.sha };
    } else {
        ext=extname(new URL(source.png).pathname).toLowerCase();
        const response = await fetch(source.png, { redirect:'error', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw Error(`HTTP ${response.status}`);
        bytes = Buffer.from(await response.arrayBuffer());
        metadata = source;
    }
    if (!validImage(bytes, ext))
        throw Error('Invalid image header or size.');
    const name = repo.toLowerCase().replace('/', '-') + ext;
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name + '.tmp'), bytes);
    await rename(join(dir, name + '.tmp'), join(dir, name));
    await writeFile(join(dir, name + '.source.json'), JSON.stringify(metadata, null, 2) + '\n');
    console.log(`Saved ${name}.`);
}
// No arguments sync only reviewed sources; arbitrary paths require explicit selection.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [repo, ref, path, ...extra] = process.argv.slice(2);
    let jobs = Object.entries(sources);
    if (repo) {
        if (!projects.some(p => p.id === repo) || extra.length || (ref && !path) || (path && (!ref || path.split('/').some(s => !s || s === '.' || s === '..'))) || (!ref && !sources[repo])) {
            console.error('Usage: npm run sync:logo -- [OWNER/REPO [REF path/to/icon.png|ico|svg]]');
            process.exit(1);
        }
        jobs = [[repo, ref ? { ref, path } : sources[repo]]];
    }
    for (const [id, source] of jobs) {
        try {
            await download(id, source);
        }
        catch (error) {
            console.error(`${id}: logo not changed (${error.message}).`);
            process.exitCode = 1;
        }
    }
}
