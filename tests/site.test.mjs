import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { tools } from '../src/pages/tools.mjs';
import { createHash } from 'node:crypto';
import { catalogs } from '../src/lib/catalogs.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)), dist = join(root, 'dist');
async function files(path) { return (await Promise.all((await readdir(path, { withFileTypes: true })).map(e => e.isDirectory() ? files(join(path, e.name)) : join(path, e.name)))).flat(); }
// This suite has one build owner to avoid concurrent writes to dist.
execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: root });
const htmlFiles = (await files(dist)).filter(p => p.endsWith('.html'));
const assetDirectory = (await readdir(join(dist,'assets')))[0];
assert.match(assetDirectory,/^[0-9a-f]{16}$/);
const assetPath = `assets/${assetDirectory}`;
test('complete route inventory, page metadata and legacy redirects', async () => { assert.equal(htmlFiles.length, tools.length + 7); assert.equal(new Set(tools.map(t => t.id)).size, tools.length); for (const t of tools) {
    const html = await readFile(join(dist, 'tools', t.id, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`data-tool="${t.id}"`));
    assert.match(html, /<meta name="description"/);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /id="output"/);
} for (const p of ['resume', 'connect', 'about'])
    assert.match(await readFile(join(dist, p, 'index.html'), 'utf8'), /url=\.\.\/#about/); });
test('all generated local links, fragments, images and scripts resolve', async () => { let count = 0; for (const p of htmlFiles) {
    const html = await readFile(p, 'utf8');
    for (const [, target] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        if (/^(https:|mailto:)/.test(target))
            continue;
        assert.ok(!/^(http:|javascript:|data:)/.test(target), target);
        const [pathname, fragment] = target.split('#');
        let dest = pathname ? (pathname.startsWith('/') ? join(dist, pathname.slice(1)) : resolve(dirname(p), pathname)) : p;
        assert.ok(dest.startsWith(dist), dest);
        if ((await stat(dest)).isDirectory())
            dest = join(dest, 'index.html');
        await stat(dest);
        if (fragment)
            assert.match(await readFile(dest, 'utf8'), new RegExp(`id="${fragment}"`));
        count++;
    }
} assert.ok(count > 100); console.log(`Validated ${count} local references.`); });
test('repository data has safe URLs and unique repository IDs', async () => { const data = JSON.parse(await readFile(join(root, 'data/projects.json'), 'utf8')); assert.equal(new Set(data.projects.map(p => p.id.toLowerCase())).size, data.projects.length); for (const p of data.projects) {
    assert.match(p.id, /^[\w.-]+\/[\w.-]+$/);
    assert.equal(new URL(p.url).protocol, 'https:');
    assert.equal(typeof p.archived, 'boolean');
    if (p.site)
        assert.equal(new URL(p.site).protocol, 'https:');
} const projects = await readFile(join(dist, 'projects/index.html'), 'utf8'); assert.equal([...projects.matchAll(/ data-project /g)].length, data.projects.length); });
test('only verified official logo may load externally; tools are fully local and modules are included', async () => { for (const p of htmlFiles) {
    const h = await readFile(p, 'utf8');
    assert.doesNotMatch(h, /<script[^>]*src="https?:/);
    for (const [, u] of h.matchAll(/<img[^>]*src="(https?:[^"]+)"/g)) {
        assert.ok(!p.includes("/tools/"));
        const sources = JSON.parse(await readFile(join(root, "data/logo-sources.json"), "utf8"));
        assert.ok(Object.values(sources).some(source => source.preview === u), u);
        assert.match(h, /referrerpolicy="no-referrer"/);
    }
    assert.doesNotMatch(h, /<link(?! rel="(?:canonical|alternate)")[^>]*href="https?:/);
    for(const [,alternate] of h.matchAll(/<link rel="alternate" hreflang="[^"]+" href="([^"]+)"/g))assert.equal(new URL(alternate).origin,'https://hakanismail.info');
    for (const [,canonical] of h.matchAll(/<link rel="canonical" href="([^"]+)"/g)) assert.equal(new URL(canonical).origin,'https://hakanismail.info');
} for (const f of ['tools.mjs'])
    assert.equal(await readFile(join(dist, assetPath, 'lib', f), 'utf8'), await readFile(join(root, 'src/lib', f), 'utf8')); });
test('GitHub sync failure preserves the previous snapshot', async () => { const path = join(root, 'data/projects.json'), before = await readFile(path, 'utf8'); const result = spawn(process.execPath, ['--import', 'data:text/javascript,globalThis.fetch%3Dasync()%3D%3E(%7Bok%3Afalse%2Cstatus%3A503%7D)', 'scripts/sync-github.mjs'], { cwd: root }); const code = await new Promise((res, rej) => { result.on('error', rej); result.on('exit', res); }); assert.equal(code, 1); assert.equal(await readFile(path, 'utf8'), before); });
test('HTTP server routes, slash redirect, MIME types and 404', async () => { const child = spawn(process.execPath, ['scripts/serve.mjs'], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }); try {
    const url = await new Promise((res, rej) => { const timeout = setTimeout(() => rej(Error('Server startup timed out')), 10000); let buffer = ''; child.stdout.on('data', d => { buffer += d; const match = buffer.match(/http:\/\/localhost:(\d+)/); if (match) {
        clearTimeout(timeout);
        res(`http://127.0.0.1:${match[1]}`);
    } }); child.on('error', rej); child.on('exit', c => rej(Error('Server exited ' + c))); });
    const home = await fetch(url + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Hakan İSMAİL/);
    const redirect = await fetch(url + '/tools', { redirect: 'manual' });
    assert.equal(redirect.status, 301);
    assert.equal(redirect.headers.get('location'), '/tools/');
    const css = await fetch(url + `/${assetPath}/styles.css`);
    assert.match(css.headers.get('content-type'), /text\/css/);
    const module = await fetch(url + `/${assetPath}/lib/tools.mjs`);
    assert.match(module.headers.get('content-type'), /text\/javascript/);
    assert.equal((await fetch(url + '/tools/cron/')).status, 200);
    const legacyLocale=await fetch(url+'/tr/tools/cron/?test=1',{redirect:'manual'});
    assert.equal(legacyLocale.status,301);assert.equal(legacyLocale.headers.get('location'),'/tools/cron/?test=1');
    assert.equal((await fetch(url+'/de/not-a-route/',{redirect:'manual'})).status,404);
    assert.equal((await fetch(url+'/tr//external.example/',{redirect:'manual'})).status,404);
    assert.equal((await fetch(url + '/missing-test')).status, 404);
}
finally {
    child.kill();
} });

test('static deployment has canonical metadata, sitemap, security headers and versioned local assets', async()=>{
    const sitemap=await readFile(join(dist,'sitemap.xml'),'utf8');
    assert.equal((sitemap.match(/<loc>/g)||[]).length,tools.length+3);
    const redirects=await readFile(join(dist,'_redirects'),'utf8');
    for(const route of ['', 'projects/', 'tools/', ...tools.map(t=>`tools/${t.id}/`)]) {
        const html=await readFile(join(dist,route,'index.html'),'utf8');
        assert.ok(html.includes(`<link rel="canonical" href="https://hakanismail.info/${route}">`));
        assert.ok(sitemap.includes(`<loc>https://hakanismail.info/${route}</loc>`));
        assert.ok(html.includes('<html lang="en"'));
        assert.doesNotMatch(html,/hreflang=/);
        assert.ok(html.includes('id="quick-access"'));
        assert.ok(html.includes('name="site-language"'));
        assert.ok(html.includes('id="language-remember"'));
        assert.ok(redirects.includes(`/tr/${route} /${route} 301`));
        assert.ok(redirects.includes(`/de/${route} /${route} 301`));
        for (const [,ref] of html.matchAll(/(?:src|href)="([^"#]*assets\/[^"#]+)"/g)) if (!ref.startsWith('https://')) assert.ok(ref.includes(`${assetPath}/`),ref);
    }
    assert.ok(!(await readdir(dist)).includes('tr'));
    assert.ok(!(await readdir(dist)).includes('de'));
    const headers=await readFile(join(dist,'_headers'),'utf8');
    assert.match(headers,/connect-src 'none'/);assert.match(headers,/worker-src 'self'/);assert.match(headers,/frame-ancestors 'none'/);
    assert.match(await readFile(join(dist,'robots.txt'),'utf8'),/Sitemap: https:\/\/hakanismail.info\/sitemap.xml/);
    assert.match(await readFile(join(dist,'404.html'),'utf8'),/name="robots" content="noindex"/);
    assert.equal((await files(dist)).filter(f=>/\.(?:wasm|rs|toml|log|md)$/.test(f)).length,0);
});

test('all emitted executable JavaScript parses and spring/notification resources are local',async()=>{
    const assets=join(dist,assetPath);
    for(const file of (await files(assets)).filter(p=>/\.(js|mjs)$/.test(p)))execFileSync(process.execPath,['--check',file]);
    const html=await readFile(join(dist,'tools/vlsm/index.html'),'utf8');
    assert.doesNotMatch(html,/navigation\.js/);
    assert.match(html,/site\.js"><\/script>/);
    const catalog=await readFile(join(dist,'tools/index.html'),'utf8');
    assert.equal((catalog.match(/<template data-workspace-tool=/g)||[]).length,tools.length);
    assert.match(catalog,/id="tool-workspace"[^>]*hidden/);
    assert.doesNotMatch(await readFile(join(assets,'styles.css'),'utf8'),/@view-transition|@font-face|main\s*\{\s*animation/);
    assert.ok(html.indexOf('styles.css')<html.indexOf('theme.js'));
    assert.match(html,/id="toast-layer"/);
    assert.match(html,/data-download="output"/);
    assert.match(await readFile(join(assets,'styles.css'),'utf8'),/--spring-ease: linear\(0,/);
    assert.equal(await readFile(join(assets,'lib/admin-tools.mjs'),'utf8'),await readFile(join(root,'src/lib/admin-tools.mjs'),'utf8'));
});

test('all tool dropdowns share an inset decorative chevron and native select', async () => {
    for (const name of ['tools/index.html', ...tools.map(t => `tools/${t.id}/index.html`)]) {
        const html = await readFile(join(dist, name), 'utf8');
        const selects = [...html.matchAll(/<select\b[^>]*>/g)].filter(m => !m[0].includes('id="theme-mode"'));
        const pickers = [...html.matchAll(/<span class="select-picker"><select\b[^>]*>[\s\S]*?<\/select><svg\b[^>]*aria-hidden="true"[^>]*focusable="false"[^>]*>[\s\S]*?<\/svg><\/span>/g)];
        assert.equal(pickers.length, selects.length, name);
    }
});

test('published immutable path matches exactly the emitted asset bytes, including compiled catalogs', async () => {
    const directory = join(dist,assetPath);
    const names = (await files(directory)).map(path=>relative(directory,path)).sort();
    const hash = createHash('sha256');
    for (const name of names) {
        const bytes = await readFile(join(directory,name));
        hash.update(name+'\0'+bytes.length+'\0').update(bytes);
    }
    assert.equal(hash.digest('hex').slice(0,16),assetDirectory);
    assert.ok(names.includes('lib/catalogs.mjs'));
    assert.ok(!names.includes('lib/messages.mjs') && !names.includes('lib/translations.mjs'));
    assert.deepEqual((await import(new URL('../dist/'+assetPath+'/lib/catalogs.mjs',import.meta.url))).catalogs,catalogs);
    for (const file of htmlFiles) {
        const html = await readFile(file,'utf8');
        for (const [,textKey,attributeKey] of html.matchAll(/<!--i18n:([a-z0-9.-]+)-->|\uE000([a-z0-9.-]+)\uE001/g)) {
            const key=textKey||attributeKey;
            assert.ok(Object.hasOwn(catalogs.en,key),file+' '+key);
        }
        assert.equal([...html.matchAll(/<!--i18n:/g)].length,[...html.matchAll(/<!--\/i18n-->/g)].length);
    }
});

test('published tools explicitly deny network connections; project refresh module is local',async()=>{
    const headers=await readFile(join(dist,'_headers'),'utf8');
    assert.match(headers,/^\/tools\n  Content-Security-Policy: connect-src 'none'$/m);
    assert.match(headers,/^\/tools\/\*\n  Content-Security-Policy: connect-src 'none'$/m);
    assert.equal(await readFile(join(dist,assetPath,'github-projects.mjs'),'utf8'),await readFile(join(root,'src/assets/github-projects.mjs'),'utf8'));
    const project=await readFile(join(dist,'projects/index.html'),'utf8');
    assert.match(project,/id="project-live" hidden/);
    assert.match(project,/data-repo="Zarestia-Dev\/rcman"/);
});
