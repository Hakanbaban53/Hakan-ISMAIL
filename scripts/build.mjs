import { readFile, writeFile, mkdir, rm, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { icon } from '../src/lib/icons.mjs';
import { tools, toolMarkup } from '../src/pages/tools.mjs';
import { springEasing } from '../src/lib/spring.mjs';
import { languages, countLabel } from '../src/lib/i18n.mjs';
import { compileCatalogs } from './catalogs.mjs';
import { escapeHtml as esc, escapeData, l, plain, renderMarkup } from '../src/pages/localization.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(root, 'dist');
const siteOrigin = 'https://hakanismail.info';
// Every asset in one content-addressed directory. Relative imports and worker URLs
// stay in the same version even behind the existing immutable-cache gateway.
const assets = new Map();
async function collectAssets(dir, prefix = '') {
    for (const entry of await readdir(dir,{withFileTypes:true})) {
        const relative = prefix + entry.name, path = join(dir,entry.name);
        if (entry.isDirectory()) await collectAssets(path, relative + '/');
        else if (entry.isFile()) assets.set(relative, await readFile(path));
    }
}
await collectAssets(join(root,'src/assets'));
const runtimeModules = ['tools.mjs','admin-tools.mjs','network.mjs','time.mjs','crypto.mjs','validation.mjs','i18n.mjs','color.mjs'];
for (const name of runtimeModules) assets.set('lib/'+name, await readFile(join(root,'src/lib',name)));
assets.set('lib/catalogs.mjs', Buffer.from(await compileCatalogs()));
assets.set('styles.css', Buffer.concat([assets.get('styles.css'), Buffer.from(`\n@supports (animation-timing-function: linear(0, 1)) { :root { --spring-ease: ${springEasing()}; } }\n`)]));
const hash = createHash('sha256');
for (const name of [...assets.keys()].sort()) {
    const bytes = assets.get(name);
    hash.update(name+'\0'+bytes.length+'\0').update(bytes);
}
const assetBase = 'assets/'+hash.digest('hex').slice(0,16);

const data = JSON.parse(await readFile(join(root, 'data/projects.json'), 'utf8'));
const logo = (await readFile(join(root, 'src/assets/hakan-logo.svg'), 'utf8')).replace('<svg ', '<svg class="personal-logo" aria-hidden="true" focusable="false" ');
function url(s) { try {
    const u = new URL(s);
    if (u.protocol === 'https:' && !u.username && !u.password)
        return esc(u.href);
}
catch { } return '#'; }
const external = (href, label, cls = 'btn') => `<a class="${cls}" href="${url(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('external')}</a>`;
const link = (href, label, cls = 'btn') => `<a class="${cls}" href="${href}">${esc(label)} ${icon('chevron')}</a>`;
const github = 'https://github.com/Hakanbaban53', linkedin = 'https://www.linkedin.com/in/hakan-ismail-b632181a6/', dev = 'https://dev.to/hakanbaban53', mail = 'mailto:hakanismail53@gmail.com';
const projectSlug = p => p.id.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
const sources = JSON.parse(await readFile(join(root, 'data/logo-sources.json'), 'utf8'));
const projectLogos = new Map();
for (const p of data.projects) {
    for (const ext of ['svg', 'png', 'ico']) {
        const filename = `projects/${projectSlug(p)}.${ext}`;
        if (assets.has(filename)) {
            projectLogos.set(p.id, filename);
            break;
        }
    }
}
const toolIcon = t => `<span class="tool-icon" aria-hidden="true">${icon(t.icon)}</span>`;
const toolKeywords = {
    cron:'crontab schedule UTC timezone', cidr:'subnet CIDR range aggregate split wildcard membership IPv4',
    chmod:'octal symbolic mode permissions setuid setgid sticky umask ls', timestamp:'epoch Unix ISO 8601 UTC time zone timezone DST IANA',
    json:'JSON Pointer lossless format exact integer duplicate keys minify', encode:'Base64 Base32 Base64URL URL percent hex Unicode HTML',
    hash:'SHA checksum digest file integrity HMAC message authentication', random:'password UUID v7 random token Base64URL', bytes:'SI IEC exact BigInt storage bits bytes',
    transfer:'bandwidth throughput capacity planning required speed maximum size upload download', base:'radix arbitrary base binary octal decimal hexadecimal two complement BigInt',
    url:'query parameters clean normalize tracking remove fragment', jwt:'token claims decode JOSE',
    text:'Unicode grapheme normalize lines sort text transform codepoint UTF-16', color:'RGB HSL HEX WCAG contrast',
    ipv6:'subnet CIDR range aggregate split membership reverse DNS IPv6', timer:'systemd calendar unit schedule monotonic boot interval', duration:'ISO duration nanoseconds elapsed time',
    'date-diff':'calendar business days holidays elapsed', csv:'JSON delimiter table formula prefix spreadsheet', headers:'HTTP request response cookies redaction', regex:'RegExp match lookbehind replacement split capture worker',
    vlsm:'variable length IPv4 subnet address allocation LAN routing', ports:'firewall ACL range union overlap TCP UDP SCTP', dns:'zone reverse DNS A AAAA CNAME NS MX PTR TTL', raid:'storage disk redundancy mirror stripe parity RAID capacity', service:'linux systemd unit ExecStart sandbox hardening daemon', journal:'linux journalctl logs systemd query filters boot priority'
};
const toolCard = (t, prefix = '') => `<a class="tool-card" data-tool-card data-keywords="${esc(t.name+' '+(toolKeywords[t.id]||''))}" data-tool-id="${t.id}" data-category="${esc(plain(l(t.category)))}" data-category-id="${esc(t.category)}" href="${prefix}${t.id}/">${toolIcon(t)}<div><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p></div>${icon('chevron', 'arrow')}</a>`;
function projectCard(p, prefix) { const id = p.id === 'Zarestia-Dev/rclone-manager-website' ? 'Zarestia-Dev/rclone-manager' : p.id; const img = projectLogos.get(p.id) || projectLogos.get(id); const official = sources[id]; const fallback = icon(({ app: 'cloud', library: 'package', web: 'web', terminal: 'terminal' })[p.kind] || 'code'); return `<article class="project" data-project data-repo="${escapeData(p.id)}" data-featured="${Boolean(p.featured)}" data-owner="${escapeData(p.owner.toLowerCase())}" data-archived="${Boolean(p.archived)}"><div class="project-body"><span class="project-icon ${escapeData(p.kind)}">${img ? `<img src="${prefix}${assetBase}/${img}" width="64" height="64" alt="">` : `${fallback}${official?.preview ? `<img class="official-logo" src="${url(official.preview)}" referrerpolicy="no-referrer" width="64" height="64" alt="" hidden>` : ''}`}</span><div class="project-info"><div class="project-top"><div class="project-title"><h3><a href="${url(p.url)}" target="_blank" rel="noopener noreferrer">${escapeData(p.name)}</a></h3><p>${esc(p.owner === 'Zarestia' ? l("projects.team") : l("projects.personal"))}<span data-project-language>${p.language ? ' · ' + escapeData(p.language) : ''}</span></p></div><span class="archive-tag"${p.archived ? '' : ' hidden'}>${icon('archive')} ${l("labels.archived")}</span></div><p class="project-desc">${p.descriptionKey ? l(p.descriptionKey) : p.description ? escapeData(p.description) : l("labels.view-the-repository-for-details")}</p><div class="project-links">${external(p.url, l("labels.repository"))}${p.site ? external(p.site, p.site.startsWith('https://docs.rs/') ? l("labels.api-docs") : l("labels.website")) : ''}${p.id === 'Zarestia-Dev/rclone-manager' ? external('https://github.com/Zarestia-Dev/rclone-manager/releases', l("labels.downloads"), 'btn primary') : ''}</div></div></div></article>`; }
const featured = data.projects.filter(p => p.featured && !p.archived);
const heading = (title, description) => `<div class="page-head"><h1>${title}</h1><p>${description}</p></div>`;
const grouped = (title, body, extra = '') => `<section class="group" ${extra}><h2>${title}</h2><div class="boxed-list">${body}</div></section>`;
const social = (href, name, ico) => `<a class="tool-card social-row" href="${href}"${href.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon(ico)}<div><h3>${name}</h3></div>${icon('chevron', 'arrow')}</a>`;
const home = `<section class="welcome"><div class="identity">${logo}</div><h1>Hakan İSMAİL</h1><p class="welcome-sub">${l("labels.computer-engineer-open-source-developer")}</p><p class="quote">${l("labels.if-it-works-i-ll")}</p><p class="intro">${l("pages.home.introduction")}</p><div class="actions">${link('projects/', l("labels.explore-projects"), 'btn primary')}${external(github, 'GitHub')}</div></section><div class="home-content"><section class="group"><div class="section-heading"><h2>${l("labels.featured-software")}</h2>${link('projects/', l("labels.all-projects"), 'btn flat')}</div><div class="boxed-list">${featured.map(p => projectCard(p, './')).join('') || `<p>${l("pages.home.no-featured-projects")}</p>`}</div></section><section class="group"><div class="section-heading"><h2>${l("labels.developer-tools")}</h2>${link('tools/', l("labels.all-tools"), 'btn flat')}</div><div class="boxed-list">${tools.slice(0, 3).map(t => toolCard(t, 'tools/')).join('')}</div></section><section class="group" id="about"><h2>${l("labels.about-me")}</h2><div class="boxed-list"><div class="about-row"><img class="avatar" src="./${assetBase}/profile_img.png" alt="${l("labels.portrait-of-hakan-ismail")}" width="64" height="64"><div><h3>${l("labels.software-infrastructure")}</h3><p>${l("pages.home.technology-description")}</p></div></div>${social(linkedin, l("labels.experience-education-on-linkedin"), 'linkedin')}${social(dev, l("labels.articles-on-dev-to"), 'code')}${social(mail, l("labels.get-in-touch"), 'mail')}</div></section></div>`;
const snapshot = data.snapshot ? `${l("pages.projects.snapshot")}: ${escapeData(data.snapshot.slice(0, 10))}` : l("labels.curated-snapshot-verify-current-status-on-github");
const groups = [['featured', l("labels.featured"), p => p.featured && !p.archived], ['other', l("labels.more-projects"), p => !p.featured && !p.archived], ['archive', l("labels.archived-projects"), p => p.archived]];
const search = (id, placeholder) => `<label class="search">${icon('search')}<span class="visually-hidden">${placeholder}</span><input type="search" id="${id}" placeholder="${placeholder}…"></label>`;
const projects = heading(l("navigation.projects"), l("labels.open-source-applications-libraries-and-experiments")) + `<div class="page-content"><div class="catalog-toolbar">${search('project-search', l("search.projects"))}<div class="filters" aria-label="${l("labels.filter-projects")}">${[['current', l("labels.current")], ['all', l("labels.all")], ['zarestia', 'Zarestia'], ['personal', l("labels.personal")], ['archive', l("labels.archive")]].map(([v, l], i) => `<button type="button" data-filter="${v}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div></div><div class="result-line"><span id="result-count" aria-live="polite">${countLabel(data.projects.length, 'project', 'en')}</span><span id="project-snapshot">${snapshot}</span><span id="project-live" hidden>${l("pages.projects.live")}</span></div><div id="no-projects" class="empty" hidden>${icon('search')}<h2>${l("labels.no-matching-projects")}</h2><p>${l("labels.try-a-different-search-or-filter")}</p></div>${groups.map(([id, label, filter]) => { const items = data.projects.filter(filter); return grouped(label, items.map(p => projectCard(p, '../')).join(''), `data-group="${id}"${items.length ? '' : ' hidden'}`); }).join('')}<div class="actions">${external(github + '?tab=repositories', l("labels.personal-repositories"))}${external('https://github.com/Zarestia-Dev', 'Zarestia')}</div></div>`;
const categoryFilters = [...new Set(tools.map(t => t.category))];
const toolbox = heading(l("navigation.tools"), l("pages.tools.introduction")) + `<div class="page-content"><div class="catalog-toolbar">${search('tool-search', l("search.tools"))}<button type="button" class="btn" id="favorites-filter" aria-pressed="false">${l("runtime.labels.favorites")}</button></div><div class="filters tool-category-filters" aria-label="${l("labels.filter-tools")}">${[['all',l("labels.all")],...categoryFilters.map(c=>[c,l(c)])].map(([key,label],i)=>`<button type="button" data-filter="${esc(key)}" aria-pressed="${i===0}">${esc(label)}</button>`).join('')}</div><div class="result-line"><span id="tool-count" aria-live="polite">${countLabel(tools.length, 'tool', 'en')}</span><span>${l("labels.all-processing-is-local")}</span></div><div id="no-tools" class="empty" hidden>${icon('search')}<h2>${l("runtime.labels.no-matching-tools")}</h2><p>${l("runtime.status.try-another-search-term")}</p></div>${grouped(l("runtime.labels.favorites"),'','id="pinned-tools" data-tool-group hidden')}${categoryFilters.map(c => grouped(l(c), tools.filter(t => t.category === c).map(t => toolCard(t)).join(''), 'data-tool-group')).join('')}<div class="privacy-note">${icon('shield')}<div><strong>${l("labels.private-by-design")}</strong><p>${l("pages.tools.privacy-note")}</p></div></div></div>`;
function quickAccess(prefix) {
    return `<dialog id="quick-access" class="quick-access" aria-labelledby="quick-title"><div class="quick-header"><h2 id="quick-title">${l("runtime.labels.quick-access")}</h2><button type="button" id="quick-close" class="btn" aria-label="${l("runtime.labels.close")}">×</button></div>${search('quick-search',l("search.quick"))}<div class="quick-options"><button type="button" id="quick-favorites" class="btn" aria-pressed="false">${l("runtime.labels.favorites")}</button></div><div class="quick-results" id="quick-results">${tools.map(t=>`<a class="quick-link" data-quick-tool="${t.id}" data-keywords="${esc(t.name+' '+(toolKeywords[t.id]||''))}" href="${prefix}tools/${t.id}/">${toolIcon(t)}<span>${esc(t.name)}</span><span class="quick-star" aria-hidden="true"></span></a>`).join('')}</div><p id="quick-empty" class="hint" hidden>${l("runtime.labels.no-matching-tools")}</p></dialog>`;
}
function shell({ title, description, page, path = '', body, tool = '', rootRelative = false }) {
    const depth = path ? path.split('/').filter(Boolean).length : 0, prefix = rootRelative ? '/' : depth ? '../'.repeat(depth) : './';
    const nav = [['home', l("navigation.home"), '', 'web'], ['projects', l("navigation.projects"), 'projects/', 'package'], ['tools', l("navigation.tools"), 'tools/', 'tool']].map(([id, name, href, ico]) => `<a href="${prefix}${href}"${page === id ? ' aria-current="page"' : ''}>${icon(ico)}<span>${name}</span></a>`).join('');
    const toolName = tools.find(t => t.id === tool)?.name;
    return renderMarkup(`<!doctype html><html lang="en" data-i18n-page-title="${esc(title)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${esc(plain(description))}"><meta name="theme-color" content="#fafafb" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#222226" media="(prefers-color-scheme: dark)">${rootRelative ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${siteOrigin}/${path}"><meta property="og:url" content="${siteOrigin}/${path}">`}<meta property="og:title" content="${esc(plain(title))}"><meta property="og:description" content="${esc(plain(description))}"><title>${esc(plain(title))}</title><link rel="icon" type="image/svg+xml" href="${prefix}${assetBase}/hakan-logo.svg"><link rel="stylesheet" href="${prefix}${assetBase}/styles.css"><script src="${prefix}${assetBase}/theme.js"></script><link rel="modulepreload" href="${prefix}${assetBase}/lib/i18n.mjs"><script type="module" src="${prefix}${assetBase}/site.js"></script></head><body${tool ? ` data-tool="${tool}"` : ''}><a class="skip" href="#main">${l("labels.skip-to-content")}</a><header class="header"><div class="header-inner"><div class="header-start">${tool ? `<a class="back-button" href="${prefix}tools/" aria-label="${l("navigation.back-to-tools")}">${icon('chevron')}</a>` : path === 'tools/' ? `<button type="button" id="workspace-back" class="btn back-button" aria-label="${l("navigation.back-to-tools")}" title="${l("navigation.back-to-tools")}" hidden>${icon('chevron')}</button>` : ''}<a class="brand" href="${prefix}" aria-label="${l("labels.hakan-ismail-home")}">${logo}<span>Hakan İSMAİL</span></a></div>${tool ? `<div class="header-title">${esc(toolName)}</div>` : `<nav class="nav" aria-label="${l("navigation.main")}">${nav}</nav>${path === 'tools/' ? '<div class="header-title" id="workspace-title" hidden></div>' : ''}`}<div class="header-controls"><button id="quick-open" class="quick-open" type="button" aria-label="${l("runtime.labels.quick-access")}" title="${l("runtime.labels.quick-access")}">${icon('search')}</button>${languageMenu()}<div class="theme-control">${icon('sun')}<label for="theme-mode" class="visually-hidden">${l("labels.appearance")}</label><span class="theme-picker"><select id="theme-mode"><option value="system">${l("labels.system")}</option><option value="light">${l("labels.light")}</option><option value="dark">${l("labels.dark")}</option></select>${icon('chevron')}</span></div></div></div></header><main id="main" class="wrap${tool ? ' tool-wrap' : ''}">${body}</main>${quickAccess(prefix)}<footer class="footer"><div class="wrap footer-inner"><span>© ${new Date().getUTCFullYear()} Hakan İSMAİL</span><div class="footer-links"><a href="${github}" target="_blank" rel="noopener noreferrer">GitHub</a><a href="${linkedin}" target="_blank" rel="noopener noreferrer">LinkedIn</a><a href="${dev}" target="_blank" rel="noopener noreferrer">Dev.to</a><a href="${mail}">${l("labels.email")}</a></div></div></footer>${tool ? '' : `<nav class="bottom-nav" aria-label="${l("navigation.mobile")}">${nav}</nav>`}<div id="toast-layer" class="toast-layer" role="region" aria-label="${l("labels.notifications")}"></div><div id="toast-announcement" class="visually-hidden" role="status" aria-live="polite" aria-atomic="true"></div></body></html>`);
}
await rm(dist, { recursive: true, force: true });
for (const [name,bytes] of assets) {
    const path = join(dist,assetBase,name);
    await mkdir(dirname(path), {recursive:true});
    await writeFile(path,bytes);
}
function languageMenu() {
    return `<details class="language-switch" hidden><summary aria-label="${l("labels.choose-language")}" title="${l("labels.language")}"><span id="language-current">EN</span></summary><div class="language-menu"><fieldset><legend>${l("labels.language-settings")}</legend>${[['auto',l("labels.automatic-browser-language")],...Object.entries(languages)].map(([id,label])=>`<label class="language-option"><input type="radio" name="site-language" value="${id}"${id==='auto'?' checked':''}><span${id==='auto'?'':` lang="${id}" translate="no"`}>${esc(label)}</span></label>`).join('')}</fieldset><label class="language-remember"><input type="checkbox" id="language-remember" disabled><span>${l("labels.remember-language-preference")}</span></label><p class="hint language-hint">${l("labels.without-this-option-a-manual")}</p><p class="hint language-hint" id="language-storage-error" role="status" hidden>${l("labels.language-preference-could-not-be-saved")}</p></div></details>`;
}
async function page(path, title, description, page, body, tool = '') {
    const dir=join(dist,path);
    await mkdir(dir,{recursive:true});
    await writeFile(join(dir,'index.html'),shell({title,description,page,path,body,tool}));
}
await page('', l("pages.home.title"), l("pages.home.meta-description"), 'home', home);
await page('projects/', l("pages.projects.title"), l("labels.selected-personal-and-zarestia-open-source-projects"), 'projects', projects);
function toolBody(t) {
    return `<div class="tool-head">${toolIcon(t)}<div><h1 tabindex="-1">${esc(t.name)}</h1><p>${esc(t.description)}</p></div><button type="button" class="favorite-toggle btn" data-favorite-id="${t.id}" aria-pressed="false" aria-label="${l("runtime.labels.add-favorite")}" title="${l("runtime.labels.add-favorite")}"><span aria-hidden="true">☆</span></button></div><div class="page-content"><noscript><p class="privacy-note">${l("tools.shared.javascript-required")}</p></noscript>${toolMarkup(t.id)}<p class="locale-note hint">${l("tools.shared.technical-output-note")}</p><p class="locale-note hint">${l("tools.shared.number-format-note")}</p></div>`;
}
const workspace = `<div id="tool-catalog">${toolbox}</div><section id="tool-workspace" class="workspace" hidden aria-label="${l("labels.tool-workspace")}"><div id="workspace-content" class="wrap tool-wrap"></div></section>${tools.map(t=>`<template data-workspace-tool="${t.id}">${toolBody(t)}</template>`).join('')}`;
await page('tools/', l("pages.tools.title"), l("labels.private-browser-based-utilities"), 'tools', workspace);
for (const t of tools)
    await page(`tools/${t.id}/`, l(`tools.${t.id}.page-title`), t.description, 'tools', toolBody(t), t.id);
for (const old of ['resume', 'connect', 'about']) {
    await mkdir(join(dist, old), { recursive: true });
    await writeFile(join(dist, old, 'index.html'), renderMarkup(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="0;url=../#about"><title>${l("labels.page-moved-hakan-ismail")}</title></head><body><p>${l("labels.this-page-has-moved")} <a href="../#about">${l("labels.about-and-contact")}</a>.</p></body></html>`, false));
}
await writeFile(join(dist, '404.html'), shell({ title: l("pages.not-found.title"), description: l("labels.page-not-found-2"), page: '', rootRelative: true, body: `<div class="empty not-found">${icon('search')}<h1>${l("labels.page-not-found")}</h1><p>${l("labels.this-page-may-have-moved")}</p>${link('/', l("labels.return-home"), 'btn primary')}</div>` }));
await writeFile(join(dist, '.nojekyll'), '');
const sitemap=['','projects/','tools/',...tools.map(t=>`tools/${t.id}/`)]; 
await writeFile(join(dist,'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map(p=>`  <url><loc>${siteOrigin}/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
await writeFile(join(dist,'_redirects'), ['tr','de'].flatMap(lang=>sitemap.flatMap(path=>{const from=`/${lang}/${path}`, to=`/${path}`;return [`${from} ${to} 301`, `${from.slice(0,-1)} ${to} 301`];})).join('\n')+'\n');
await writeFile(join(dist,'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteOrigin}/sitemap.xml\n`);
await writeFile(join(dist,'_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Strict-Transport-Security: max-age=31536000
  Cross-Origin-Opener-Policy: same-origin
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://imgproxy.flathub.org https://raw.githubusercontent.com; font-src 'self'; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/tools
  Content-Security-Policy: connect-src 'none'
/tools/*
  Content-Security-Policy: connect-src 'none'
${[...new Set(['hakan-logo.svg', ...projectLogos.values()].filter(name=>name.endsWith('.svg')))].map(name=>`/${assetBase}/${name}\n  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox\n`).join('')}`);

console.log(`Built ${3 + tools.length} content pages, 3 legacy redirects and a 404 page.`);
