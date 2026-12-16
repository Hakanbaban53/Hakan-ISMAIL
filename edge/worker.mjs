// Hakanismail Edge Gateway: public, read-only static and GitHub resources.
// REST uses an optional unprivileged fine-grained PAT. Projects uses a fixed public read query.
const GITHUB_API = 'https://api.github.com';
const ORIGINS = [
    ['/zarestia/rcman', 'https://rcman-files.hakanismail.info'],
    ['/zarestia/rclone-manager', 'https://rcm-files.hakanismail.info'],
    ['/zarestia', 'https://zarestia-files.hakanismail.info'],
    ['', 'https://portfolio-files.hakanismail.info'],
];
const API = '/api/github';
const OWNERS = new Set(['hakanbaban53', 'zarestia-dev']);
const CORS_ORIGINS = new Set([
    'https://hakanismail.info', 'https://www.hakanismail.info',
    'https://zarestia.hakanismail.info',
]);
const DEV_ORIGINS = new Set(['http://localhost:4200', 'http://localhost:3000']);
const READ_METHODS = ['GET', 'HEAD'];
const GRAPHQL_METHODS = ['POST'];
const READ_HEADERS = ['Accept', 'Content-Type', 'If-None-Match', 'If-Modified-Since', 'Range'];
const GRAPHQL_HEADERS = ['Accept', 'Content-Type'];
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const JSON_LIMIT = 2 * 1024 * 1024;
const PORTFOLIO_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://imgproxy.flathub.org https://raw.githubusercontent.com; font-src 'self'; worker-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox";
const onPath = (path, prefix) => path === prefix || path.startsWith(prefix + '/');

function corsOrigin(request, env) {
    const origin = request.headers.get('Origin');
    return CORS_ORIGINS.has(origin) || (env.ALLOW_LOCAL_CORS === 'true' && DEV_ORIGINS.has(origin)) ? origin : null;
}
function addVary(headers, ...names) {
    const values = (headers.get('Vary') || '').split(',').map(v => v.trim()).filter(Boolean);
    if (values.includes('*')) return;
    for (const name of names) if (!values.some(v => v.toLowerCase() === name.toLowerCase())) values.push(name);
    headers.set('Vary', values.join(', '));
}
function applyCors(headers, request, env) {
    for (const name of [...headers.keys()]) if (name.startsWith('access-control-')) headers.delete(name);
    const origin = corsOrigin(request, env);
    addVary(headers, 'Origin');
    if (origin) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Expose-Headers', 'Link, ETag, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After');
    }
}
function secureHeaders(headers, request, portfolio = false) {
    headers.set('X-Content-Type-Options', 'nosniff');
    if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (new URL(request.url).protocol === 'https:' && !headers.has('Strict-Transport-Security')) headers.set('Strict-Transport-Security', 'max-age=31536000');
    if (portfolio) {
        const url = new URL(request.url);
        const live = ['/', '/index.html', '/projects', '/projects/', '/projects/index.html'].includes(url.pathname);
        const policy = live ? PORTFOLIO_CSP.replace("connect-src 'none'", `connect-src ${url.origin}/api/github/`) : PORTFOLIO_CSP;
        if (!(headers.get('Content-Security-Policy') || '').includes(policy)) headers.append('Content-Security-Policy', policy);
        if (!headers.has('Permissions-Policy')) headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
        headers.set('X-Frame-Options', 'DENY');
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    }
}
function reply(request, env, status, error, extra = {}) {
    const headers = new Headers({'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store',
        'Content-Security-Policy':API_CSP, 'X-Frame-Options':'DENY', ...extra});
    secureHeaders(headers, request);
    applyCors(headers, request, env);
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({error}), {status,headers});
}
function methodError(request, env, methods = READ_METHODS) {
    return reply(request, env, 405, 'Method not allowed', {Allow:[...methods, 'OPTIONS'].join(', ')});
}
function preflight(request, env, methods = READ_METHODS, allowedHeaders = READ_HEADERS) {
    const method = request.headers.get('Access-Control-Request-Method');
    const requested = (request.headers.get('Access-Control-Request-Headers') || '').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);
    if (!corsOrigin(request, env) || !methods.includes(method) || requested.some(v=>!allowedHeaders.some(header=>header.toLowerCase() === v))) {
        return reply(request, env, 403, 'CORS request denied');
    }
    const headers = new Headers({'Cache-Control':'no-store'});
    applyCors(headers, request, env);
    addVary(headers,'Access-Control-Request-Method','Access-Control-Request-Headers');
    headers.set('Access-Control-Allow-Methods',[...methods,'OPTIONS'].join(', '));
    headers.set('Access-Control-Allow-Headers',allowedHeaders.join(', '));
    headers.set('Access-Control-Max-Age','600');
    secureHeaders(headers, request);
    return new Response(null,{status:204,headers});
}

// Explicit public API contract for portfolio and Zarestia project websites.
// Do not expand this to arbitrary authenticated GitHub routes.
const validRepoName = name => typeof name === 'string' && /^[A-Za-z0-9_.-]{1,100}$/.test(name) && name !== '.' && name !== '..';
function validRepoSuffix(parts) {
    const suffix = parts.join('/');
    return ['','releases','releases/latest','tags','contributors','languages','commits','issues','pulls','readme'].includes(suffix) ||
        /^releases\/(?:[1-9]\d{0,15}|tags\/[A-Za-z0-9_.+~-]{1,100})$/.test(suffix) ||
        /^(?:issues|pulls)\/[1-9]\d{0,9}$/.test(suffix);
}
function githubTarget(url) {
    const path = url.pathname.slice(API.length);
    if (path.length > 256 || url.search.length > 512) return null;
    const parts = path.split('/').slice(1);
    if (parts.some(part => !part)) return null;
    const [kind, owner, repo, ...tail] = parts;
    if (kind === 'repositories') {
        if (!/^[1-9]\d{0,15}$/.test(owner || '') || !Number.isSafeInteger(Number(owner)) ||
            !validRepoSuffix(parts.slice(2))) return null;
    } else {
        if (!OWNERS.has(owner?.toLowerCase())) return null;
        if (kind === 'users' || kind === 'orgs') {
            if (parts.length !== 2 && !(parts.length === 3 && repo === 'repos')) return null;
        } else if (kind === 'repos') {
            if (!validRepoName(repo) || !validRepoSuffix(tail)) return null;
        } else return null;
    }
    const rules = {
        page: /^(?:[1-9]|[1-9]\d|100)$/, per_page: /^(?:[1-9]|[1-9]\d|100)$/,
        sort: /^(?:created|updated|pushed|full_name|comments|popularity|long-running)$/,
        direction: /^(?:asc|desc)$/, type: /^(?:all|owner|member|public|forks|sources)$/,
        state: /^(?:open|closed|all)$/, anon: /^(?:0|1|true|false)$/,
    };
    const seen = new Set();
    for (const [key,value] of url.searchParams) {
        if (!Object.hasOwn(rules,key) || seen.has(key) || !rules[key].test(value)) return null;
        seen.add(key);
    }
    const target = new URL(GITHUB_API);
    target.pathname = path;
    const query = new URLSearchParams(url.searchParams);
    query.sort();
    target.search = query.toString();
    return target;
}
class BodyLimitError extends Error {}
async function readLimited(response, limit = JSON_LIMIT) {
    if (Number(response.headers.get('Content-Length')) > limit) {
        await response.body?.cancel();
        throw new BodyLimitError('Body too large');
    }
    if (!response.body) return '';
    const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
    let size = 0, result = '';
    try {
        for (;;) {
            const {done,value} = await reader.read();
            if (done) return result + decoder.decode();
            size += value.byteLength;
            if (size > limit) throw new BodyLimitError('Body too large');
            result += decoder.decode(value,{stream:true});
        }
    } catch(error) { await reader.cancel().catch(()=>{}); throw error; }
    finally { reader.releaseLock(); }
}
function publicCacheTtl(response) {
    const directives = (response.headers.get('Cache-Control') || '').split(',').map(v=>v.trim().toLowerCase());
    if (response.status !== 200 || response.headers.has('Set-Cookie') || !directives.includes('public') ||
        directives.some(v=>/^(?:private|no-store|no-cache)(?:=|$)/.test(v)) ||
        (response.headers.get('Vary') || '').split(',').some(v=>!['','accept','accept-encoding'].includes(v.trim().toLowerCase()))) return 0;
    const age = directives.find(v=>/^s-maxage=/.test(v)) || directives.find(v=>/^max-age=/.test(v));
    const match = /^\w+(?:-\w+)*=(\d+)$/.exec(age || '');
    const elapsed = Number(response.headers.get('Age') || 0);
    return match && Number.isFinite(elapsed) && elapsed >= 0 ? Math.max(0,Math.min(900,Number(match[1])-elapsed)) : 0;
}
function apiResponse(cached, request, env) {
    const headers = new Headers(cached.headers);
    secureHeaders(headers, request);
    applyCors(headers, request, env);
    return new Response(request.method === 'HEAD' ? null : cached.body, {status:cached.status, headers});
}
function isPublicRepo(repo) {
    return repo?.private === false && repo.visibility === 'public';
}
async function rateLimited(request, env) {
    if (!env.GITHUB_RATE_LIMIT) return false;
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    return !(await env.GITHUB_RATE_LIMIT.limit({key:ip})).success;
}
const rateLimitError = (request, env) => reply(request,env,429,'Too many requests',{'Retry-After':'60'});
async function githubProxy(request, url, env, ctx) {
    const target = githubTarget(url);
    if (!target) return reply(request,env,404,'GitHub route or query is not allowed');
    if (request.method === 'OPTIONS') return preflight(request,env);
    if (!READ_METHODS.includes(request.method)) return methodError(request,env);
    // This is a public proxy, not an OAuth or private-repository gateway.
    if (request.headers.has('Authorization')) return reply(request,env,400,'Authorization is not supported by this public proxy');
    if (await rateLimited(request,env)) return rateLimitError(request,env);
    // Only the existing fine-grained PAT may authenticate repository metadata calls.
    // Configure it with no repository access and no repository or organization permissions.
    const parts = target.pathname.split('/').slice(1);
    const numericRoute = parts[0] === 'repositories';
    const repositoryRoute = parts[0] === 'repos' || numericRoute;
    const repositoryList = !repositoryRoute && parts.length === 3 && parts[2] === 'repos';
    const token = (repositoryRoute || repositoryList) &&
        typeof env.GITHUB_TOKEN === 'string' && /^github_pat_[A-Za-z0-9_]+$/.test(env.GITHUB_TOKEN)
        ? env.GITHUB_TOKEN : null;
    const keyUrl = new URL((numericRoute ? (token ? '/__edge-cache-v5/auth' : '/__edge-cache-v5/public') : token ? '/__edge-cache-v4' : '/__edge-cache-v3') + '/github' + target.pathname, url.origin);
    keyUrl.search = target.search;
    const key = new Request(keyUrl, {method:'GET'});
    let cache;
    try {
        cache = globalThis.caches?.default;
        const hit = await cache?.match(key);
        if (hit) return apiResponse(hit,request,env);
    } catch { cache = undefined; }
    const githubHeaders = {
        'User-Agent':'Hakanismail-Edge-Gateway/3.5',
        'Accept':'application/vnd.github+json',
        'X-GitHub-Api-Version':'2022-11-28',
    };
    if (token) githubHeaders.Authorization = `Bearer ${token}`;
    const fetchGitHub = address => fetch(address, {
        method:'GET', redirect:'manual', cache:'no-store', signal:AbortSignal.timeout(15000),
        headers:githubHeaders,
    });
    let upstream, resourceParts = parts;
    if (numericRoute || (token && repositoryRoute && parts.length > 3)) {
        const root = parts.slice(0,numericRoute ? 2 : 3);
        const parent = new URL('/' + root.join('/'), GITHUB_API);
        const metadata = await fetchGitHub(parent);
        if (!metadata.ok || !/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(metadata.headers.get('Content-Type') || '')) {
            await metadata.body?.cancel();
            const status = [403,404,429].includes(metadata.status) ? metadata.status : 502;
            return reply(request,env,status,'Could not verify public GitHub repository');
        }
        const metadataBody = await readLimited(metadata);
        const repo = JSON.parse(metadataBody);
        const owner = repo?.owner?.login;
        if (!isPublicRepo(repo) || (numericRoute && (typeof owner !== 'string' || !OWNERS.has(owner.toLowerCase()) ||
            !validRepoName(repo.name) || String(repo.id) !== parts[1]))) {
            return reply(request,env,404,'Not found');
        }
        if (numericRoute) {
            resourceParts = ['repos',owner,repo.name,...parts.slice(2)];
            if (parts.length === 2) upstream = new Response(metadataBody,{status:metadata.status,headers:metadata.headers});
            else target.pathname = '/' + resourceParts.join('/');
        }
    }
    upstream ||= await fetchGitHub(target);
    if (REDIRECTS.has(upstream.status)) {
        await upstream.body?.cancel();
        return reply(request,env,502,'Unexpected GitHub redirect');
    }
    const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':API_CSP,'X-Frame-Options':'DENY'});
    for (const name of ['Link','ETag','X-RateLimit-Limit','X-RateLimit-Remaining','X-RateLimit-Reset','Retry-After']) {
        const value=upstream.headers.get(name);
        if (value) headers.set(name,value);
    }
    if (!/^application\/(?:[\w.+-]+\+)?json(?:\s*;|$)/i.test(upstream.headers.get('Content-Type') || '')) {
        await upstream.body?.cancel();
        return reply(request,env,502,'Unexpected GitHub response format');
    }
    let body = await readLimited(upstream);
    const data = JSON.parse(body); // Never serve an active document on the gateway origin.
    if (repositoryList && upstream.ok) {
        if (!Array.isArray(data)) return reply(request,env,502,'Unexpected repository list');
        body = JSON.stringify(data.filter(repo => isPublicRepo(repo) &&
            typeof repo.owner?.login === 'string' && repo.owner.login.toLowerCase() === parts[1].toLowerCase()));
    }
    if ((token || numericRoute) && upstream.ok) {
        if (repositoryRoute && resourceParts.length === 3 && !isPublicRepo(data)) {
            return reply(request,env,404,'Not found');
        }
        if (repositoryRoute && resourceParts[3] === 'releases') {
            if (Array.isArray(data)) body = JSON.stringify(data.filter(release => release?.draft === false));
            else if (data?.draft !== false) return reply(request,env,404,'Not found');
        }
    }
    const ttl = publicCacheTtl(upstream);
    if (ttl) headers.set('Cache-Control',`public, max-age=${Math.min(300,ttl)}, s-maxage=${ttl}`);
    const response = new Response(body,{status:upstream.status,headers});
    if (ttl && cache && ctx?.waitUntil) {
        ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}));
    }
    return apiResponse(response,request,env);
}

// RClone Manager's published roadmap uses one GraphQL read operation over POST.
// Match the deployed client contract; the upstream query is always server-owned.
const ROADMAP_PROJECT_ID = 'PVT_kwDODgQiJ84BF7-O';
const ROADMAP_OWNER = 'zarestia-dev';
const ROADMAP_QUERY = `query($id: ID!, $after: String) {
    node(id: $id) {
        ... on ProjectV2 {
            items(first: 100, after: $after) {
                pageInfo { hasNextPage endCursor }
                nodes {
                    showOnWeb: fieldValueByName(name: "Show on Web") {
                        ... on ProjectV2ItemFieldSingleSelectValue { name }
                    }
                    status: fieldValueByName(name: "Status") {
                        ... on ProjectV2ItemFieldSingleSelectValue { name }
                    }
                    priority: fieldValueByName(name: "Priority") {
                        ... on ProjectV2ItemFieldSingleSelectValue { name }
                    }
                    category: fieldValueByName(name: "Category") {
                        ... on ProjectV2ItemFieldSingleSelectValue { name }
                    }
                    timeline: fieldValueByName(name: "Timeline") {
                        ... on ProjectV2ItemFieldSingleSelectValue { name }
                    }
                    description: fieldValueByName(name: "Description") {
                        ... on ProjectV2ItemFieldTextValue { text }
                    }
                    content {
                        ... on Issue { title body url }
                        ... on PullRequest { title body url }
                        ... on DraftIssue { title body }
                    }
                }
            }
        }
    }
}`;
const compactQuery = query => query.replace(/\s+/g,'');
const ROADMAP_SIGNATURE = compactQuery(ROADMAP_QUERY);
const ROADMAP_UPSTREAM_QUERY = ROADMAP_QUERY
    .replace('... on ProjectV2 {', '... on ProjectV2 { id public number owner { ... on Organization { login } }')
    .replace('content {', 'content { __typename')
    .replaceAll('title body url }', 'title body url repository { isPrivate visibility nameWithOwner } }');
const validCursor = cursor => typeof cursor === 'string' && /^[A-Za-z0-9_+/=-]{1,512}$/.test(cursor);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function roadmapVariables(payload) {
    if (!isObject(payload) || Object.keys(payload).length !== 2 ||
        typeof payload.query !== 'string' || compactQuery(payload.query) !== ROADMAP_SIGNATURE ||
        !isObject(payload.variables)) return null;
    const vars = payload.variables;
    if (Object.keys(vars).some(key=>key !== 'id' && key !== 'after') ||
        vars.id !== ROADMAP_PROJECT_ID ||
        (vars.after != null && !validCursor(vars.after))) return null;
    return {id:ROADMAP_PROJECT_ID, after:vars.after ?? null};
}
function projectFields(item) {
    if (item?.showOnWeb?.name !== 'Yes' || typeof item.content?.title !== 'string') return null;
    const content = item.content;
    const result = {title:content.title, body:typeof content.body === 'string' ? content.body : ''};
    if (content.__typename === 'Issue' || content.__typename === 'PullRequest') {
        const repo = content.repository;
        if (repo?.isPrivate !== false || repo.visibility !== 'PUBLIC' || typeof repo.nameWithOwner !== 'string' ||
            !OWNERS.has(repo.nameWithOwner.split('/')[0].toLowerCase())) return null;
        const [owner,name,...rest] = repo.nameWithOwner.split('/');
        if (!validRepoName(name) || rest.length) return null;
        const kind = content.__typename === 'Issue' ? 'issues' : 'pull';
        let link;
        try { link = new URL(content.url); } catch { return null; }
        const path = link.pathname.split('/');
        if (link.origin !== 'https://github.com' || link.username || link.password ||
            path.length !== 5 || path[1].toLowerCase() !== owner.toLowerCase() ||
            path[2].toLowerCase() !== name.toLowerCase() || path[3] !== kind ||
            !/^[1-9]\d*$/.test(path[4])) return null;
        result.url = link.origin + link.pathname;
    } else if (content.__typename !== 'DraftIssue') return null;
    const fields = {content:result};
    for (const key of ['showOnWeb','status','priority','category','timeline']) {
        fields[key] = typeof item[key]?.name === 'string' ? {name:item[key].name} : null;
    }
    fields.description = typeof item.description?.text === 'string' ? {text:item.description.text} : null;
    return fields;
}
async function graphqlProxy(request, url, env, ctx) {
    if (url.search) return reply(request,env,404,'GraphQL URL parameters are not allowed');
    if (request.method === 'OPTIONS') return preflight(request,env,GRAPHQL_METHODS,GRAPHQL_HEADERS);
    if (!GRAPHQL_METHODS.includes(request.method)) return methodError(request,env,GRAPHQL_METHODS);
    if (!corsOrigin(request,env)) return reply(request,env,403,'CORS request denied');
    if (request.headers.has('Authorization')) return reply(request,env,400,'Client authorization is not supported');
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
        return reply(request,env,415,'Expected application/json');
    }
    let variables;
    try { variables = roadmapVariables(JSON.parse(await readLimited(request,8192))); }
    catch(error) {
        return reply(request,env,error instanceof BodyLimitError ? 413 : 400,
            error instanceof BodyLimitError ? 'GraphQL request too large' : 'Invalid JSON');
    }
    if (!variables) return reply(request,env,403,'GraphQL operation is not allowed');
    if (await rateLimited(request,env)) return rateLimitError(request,env);
    const token = env.GITHUB_PROJECTS_TOKEN || env.GITHUB_TOKEN;
    if (typeof token !== 'string' || !/^github_pat_[A-Za-z0-9_]+$/.test(token)) {
        return reply(request,env,503,'GitHub Projects token is not configured');
    }
    // Cache only the filtered public response, never raw authenticated GraphQL.
    const page = variables.after === null ? 'first' : 'page/' + encodeURIComponent(variables.after);
    const key = new Request(new URL('/__edge-cache-v6/roadmap/' + page,url.origin));
    let cache;
    try {
        cache = globalThis.caches?.default;
        const hit = await cache?.match(key);
        if (hit) return apiResponse(hit,request,env);
    } catch { cache = undefined; }
    const upstream = await fetch(GITHUB_API + '/graphql',{
        method:'POST', redirect:'manual', cache:'no-store', signal:AbortSignal.timeout(15000),
        headers:{
            'User-Agent':'Hakanismail-Edge-Gateway/3.5',
            'Accept':'application/json',
            'Content-Type':'application/json',
            'Authorization':'Bearer ' + token,
        },
        body:JSON.stringify({query:ROADMAP_UPSTREAM_QUERY,variables}),
    });
    if (!upstream.ok || !/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('Content-Type') || '')) {
        await upstream.body?.cancel();
        return reply(request,env,upstream.status === 429 ? 429 : 502,'GitHub Projects access unavailable');
    }
    const data = JSON.parse(await readLimited(upstream));
    if (data.errors?.length) return reply(request,env,502,'GitHub Projects access unavailable');
    const project = data.data?.node;
    if (project?.id !== ROADMAP_PROJECT_ID || project.public !== true ||
        project.number !== 2 || project.owner?.login?.toLowerCase() !== ROADMAP_OWNER) {
        return reply(request,env,404,'Public roadmap not available');
    }
    const items = project.items, info = items?.pageInfo;
    if (!Array.isArray(items?.nodes) || items.nodes.length > 100 ||
        typeof info?.hasNextPage !== 'boolean' || (info.hasNextPage &&
        (!validCursor(info.endCursor) || info.endCursor === variables.after))) {
        return reply(request,env,502,'Unexpected GitHub Projects response');
    }
    const body = JSON.stringify({data:{node:{items:{
        pageInfo:{hasNextPage:info.hasNextPage,endCursor:validCursor(info.endCursor) ? info.endCursor : null},
        nodes:items.nodes.map(projectFields).filter(Boolean),
    }}}});
    const response = new Response(body,{headers:{
        'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'public, max-age=60',
        'Content-Security-Policy':API_CSP, 'X-Frame-Options':'DENY',
    }});
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}));
    return apiResponse(response,request,env);
}

function staticTarget(url, origin, prefix) {
    const target = new URL(origin);
    target.pathname = url.pathname.slice(prefix.length) || '/';
    target.search = url.search;
    return target;
}
async function staticProxy(request, url, env, origin, prefix) {
    if (request.method === 'OPTIONS') return preflight(request,env);
    if (!READ_METHODS.includes(request.method)) return methodError(request,env);
    if (prefix && url.pathname === prefix) return new Response(null,{status:308,headers:{Location:prefix+'/'+url.search,'Cache-Control':'no-store'}});
    const target = staticTarget(url,origin,prefix);
    const inbound = new Headers();
    for (const name of ['Accept','Range','If-Range','If-None-Match','If-Modified-Since']) {
        const value=request.headers.get(name);
        if (value) inbound.set(name,value);
    }
    const upstream = await fetch(target,{method:request.method,headers:inbound,redirect:'manual',signal:AbortSignal.timeout(20000)});
    const headers = new Headers(upstream.headers);
    // Never set cookies for the public gateway domain via a static backend.
    const hadCookie = headers.has('Set-Cookie') || headers.has('Set-Cookie2');
    for(const name of ['Set-Cookie','Set-Cookie2','Refresh','Clear-Site-Data','Service-Worker-Allowed']) headers.delete(name);
    if (REDIRECTS.has(upstream.status)) {
        await upstream.body?.cancel();
        let destination;
        try { destination = new URL(headers.get('Location') || '', target); }
        catch { return reply(request,env,502,'Invalid upstream redirect'); }
        if (!headers.has('Location') || destination.origin !== target.origin || destination.username || destination.password ||
            destination.pathname.startsWith('//') || ambiguousPath(destination.pathname)) {
            return reply(request,env,502,'Unexpected upstream redirect');
        }
        // Keep subpath redirects on their original public route, not the origin host.
        headers.set('Location', prefix + destination.pathname + destination.search + destination.hash);
        headers.delete('Content-Length');
        headers.delete('Content-Encoding');
    } else headers.delete('Location');
    if (hadCookie || request.headers.has('Authorization') || ![200,206,304].includes(upstream.status) ||
        (headers.get('Vary') || '').split(',').some(v=>!['','accept-encoding'].includes(v.trim().toLowerCase()))) headers.set('Cache-Control','no-store');
    else if (!headers.has('Cache-Control')) headers.set('Cache-Control','no-cache');
    // Respect origin cache restrictions. Only the Pages build marks fingerprinted assets immutable.
    secureHeaders(headers,request,prefix === '');
    if (/^image\/svg\+xml(?:;|$)/i.test(headers.get('Content-Type') || '')) headers.append('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    applyCors(headers,request,env);
    const body = request.method === 'HEAD' || REDIRECTS.has(upstream.status) || [204,205,304].includes(upstream.status) ? null : upstream.body;
    return new Response(body, {status:upstream.status,headers});
}
function ambiguousPath(path) {
    return path.startsWith('//') || /[\\\x00-\x20]|%(?:2f|5c|25|00|0a|0d)/i.test(path);
}

export default {
    async fetch(request, env = {}, ctx) {
        try {
            const url = new URL(request.url), path = url.pathname;
            if (url.protocol !== 'https:') {
                url.protocol = 'https:';
                return new Response(null,{status:308,headers:{Location:url.href,'Cache-Control':'no-store'}});
            }
            if (path.length > 2048 || url.search.length > 4096 || ambiguousPath(path)) return reply(request,env,400,'Invalid request URL');
            if (['/__edge-cache-v3','/__edge-cache-v4','/__edge-cache-v5','/__edge-cache-v6'].some(prefix=>onPath(path,prefix))) return reply(request,env,404,'Not found');
            // The supplied OAuth function was missing. Fail closed until an actual
            // OAuth client, state/PKCE validation and a session design are reviewed.
            if (path === '/api/auth/github') return reply(request,env,503,'GitHub OAuth is disabled');
            if (path === API + '/graphql') return await graphqlProxy(request,url,env,ctx);
            if (onPath(path,API)) return await githubProxy(request,url,env,ctx);
            if (path.startsWith('/api/') || path === '/api') return reply(request,env,404,'Unknown API route');
            const [prefix,origin] = ORIGINS.find(([prefix])=>!prefix||onPath(path,prefix));
            return await staticProxy(request,url,env,origin,prefix);
        } catch {
            // Deliberately do not expose upstream errors, URLs, headers or secrets.
            console.error('Edge gateway request failed');
            return reply(request,env,502,'Upstream request failed');
        }
    },
};
