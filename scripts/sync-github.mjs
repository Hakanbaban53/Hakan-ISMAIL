// Explicit build-time update. A failed request never replaces the checked-in snapshot.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const file = fileURLToPath(new URL('../data/projects.json', import.meta.url));
const saved = JSON.parse(await readFile(file, 'utf8'));
const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hakan-ismail-site' };
if (process.env.GITHUB_TOKEN)
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
async function github(path) { const response = await fetch(`https://api.github.com${path}`, { headers, redirect:'error', signal: AbortSignal.timeout(20000) }); if (!response.ok)
    throw Error(`GitHub returned HTTP ${response.status} for ${path}`); return response.json(); }
async function allPersonal() { const result = []; for (let page = 1; page <= 20; page++) {
    const items = await github(`/users/Hakanbaban53/repos?type=owner&per_page=100&page=${page}&sort=updated`);
    if (!Array.isArray(items))
        throw Error('Unexpected repository response.');
    result.push(...items);
    if (items.length < 100)
        return result;
} throw Error('Pagination safety limit reached.'); }
try {
    const selectedOrg = saved.projects.filter(p => p.id.startsWith('Zarestia-Dev/'));
    const [personal, ...org] = await Promise.all([allPersonal(), ...selectedOrg.map(p => github(`/repos/${p.id}`))]);
    const old = new Map(saved.projects.map(p => [p.id.toLowerCase(), p]));
    const repos = [...org, ...personal.filter(r => !r.fork && !['hakanbaban53', 'hakan-ismail'].includes(r.name.toLowerCase()))].filter(r => r.private === false && (!r.visibility || r.visibility === 'public'));
    const projects = repos.map(r => { const known = old.get(r.full_name.toLowerCase()); return { id: r.full_name, name: known?.name || r.name, ...(known?.descriptionKey ? {descriptionKey: known.descriptionKey} : {description: known?.description || r.description || 'View the source repository for details.'}), owner: r.owner.login.toLowerCase() === 'zarestia-dev' ? 'Zarestia' : 'Personal', language: r.language || known?.language || '', stack: known?.stack || [], kind: known?.kind || 'code', featured: known?.featured || false, archived: Boolean(r.archived), url: r.html_url, site: known?.site || (/^https:\/\//.test(r.homepage || '') ? r.homepage : undefined), updated: r.pushed_at }; });
    projects.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(a.archived) - Number(b.archived) || a.owner.localeCompare(b.owner) || String(b.updated).localeCompare(String(a.updated)) || a.name.localeCompare(b.name));
    const output = { snapshot: new Date().toISOString(), source: 'GitHub REST API; personal original public repositories and curated Zarestia team projects.', projects };
    await writeFile(`${file}.tmp`, JSON.stringify(output, null, 2) + '\n');
    await rename(`${file}.tmp`, file);
    console.log(`Synced ${projects.length} public projects (${projects.filter(p => p.archived).length} archived).`);
}
catch (e) {
    console.error(`GitHub sync failed; previous snapshot was preserved: ${e.message}`);
    process.exitCode = 1;
}
