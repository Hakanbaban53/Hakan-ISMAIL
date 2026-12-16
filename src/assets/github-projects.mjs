// Refresh the curated project cards, not their descriptions, links or ordering.
// GitHub unavailability never prevents the static portfolio from rendering.
const OWNERS = { hakanbaban53: 'users/Hakanbaban53', 'zarestia-dev': 'orgs/Zarestia-Dev' };
const validName = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,100}$/.test(value) && value !== '.' && value !== '..';
export function publicProject(repo, owner) {
    if (!repo || typeof repo.owner?.login !== 'string' || repo.owner.login.toLowerCase() !== owner ||
        repo.private !== false || repo.visibility !== 'public' || !validName(repo.name) ||
        typeof repo.archived !== 'boolean' || typeof repo.full_name !== 'string' ||
        repo.full_name.toLowerCase() !== owner + '/' + repo.name.toLowerCase()) return null;
    return {id:repo.full_name.toLowerCase(), archived:repo.archived,
        language:typeof repo.language === 'string' ? repo.language.slice(0,80) : ''};
}
export async function loadMetadata(owner, wanted, fetcher = fetch) {
    if (!Object.hasOwn(OWNERS,owner)) return new Map();
    const found = new Map();
    const signal = AbortSignal.timeout(10000);
    for (let page=1; page<=20 && found.size<wanted.size; page++) {
        const url = '/api/github/' + OWNERS[owner] + '/repos?per_page=100&page=' + page;
        const response = await fetcher(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
        if (!response.ok || !/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) throw Error('GitHub metadata unavailable');
        const repos = await response.json();
        if (!Array.isArray(repos) || repos.length>100) throw Error('Unexpected repository list');
        for (const repo of repos) {
            const project = publicProject(repo,owner);
            if (project && wanted.has(project.id)) found.set(project.id,project);
        }
        if (repos.length<100) break;
    }
    return found;
}
export async function refreshProjects(root = document, fetcher = fetch) {
    const cards = [...root.querySelectorAll('[data-project][data-repo]')];
    if (!cards.length) return;
    const ids = cards.map(card=>card.dataset.repo.toLowerCase());
    const owners = new Map();
    for (const id of ids) {
        const owner = id.split('/')[0];
        if (!owners.has(owner)) owners.set(owner,new Set());
        owners.get(owner).add(id);
    }
    const responses = await Promise.allSettled([...owners].map(([owner,wanted])=>loadMetadata(owner,wanted,fetcher)));
    const metadata = new Map(responses.filter(r=>r.status==='fulfilled').flatMap(r=>[...r.value]));
    let updated = 0;
    for (const card of cards) {
        const repo = metadata.get(card.dataset.repo.toLowerCase());
        if (!repo) continue;
        card.dataset.archived=String(repo.archived);
        card.querySelector('[data-project-language]').textContent=repo.language ? ' · '+repo.language : '';
        card.querySelector('.archive-tag').hidden=!repo.archived;
        const group = repo.archived ? 'archive' : card.dataset.featured==='true' ? 'featured' : 'other';
        const destination = root.querySelector(`[data-group="${group}"] .boxed-list`);
        if (destination && card.parentElement!==destination) destination.append(card);
        updated++;
    }
    if (updated===cards.length) {
        const snapshot=root.querySelector('#project-snapshot'), live=root.querySelector('#project-live');
        if (snapshot && live) {snapshot.hidden=true;live.hidden=false;}
    }
    if (updated) root.dispatchEvent(new Event('site:projects'));
}
