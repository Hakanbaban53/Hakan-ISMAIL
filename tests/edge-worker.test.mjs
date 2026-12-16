import test from 'node:test';
import assert from 'node:assert/strict';
import gateway from '../edge/worker.mjs';

const host='https://hakanismail.info';
const api='/api/github/repos/Hakanbaban53/Hakan-ISMAIL';
const trusted='https://www.hakanismail.info';
const json=(body={ok:true},headers={},status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
function fixture(t, respond=()=>json(),env={}) {
    const originalFetch=globalThis.fetch, originalCaches=globalThis.caches;
    const calls=[], entries=new Map(), pending=[];
    globalThis.fetch=async (url, options)=>{calls.push({url:String(url), options});return respond(url,options);};
    globalThis.caches={default:{match:async key=>entries.get(key.url)?.clone(),put:async (key,value)=>{entries.set(key.url,value.clone());}}};
    t.after(()=>{globalThis.fetch=originalFetch;if(originalCaches===undefined)delete globalThis.caches;else globalThis.caches=originalCaches;});
    const request=async (path,options={},override={})=>{
        const response=await gateway.fetch(new Request(path.startsWith('http')?path:host+path,options),
            {GITHUB_TOKEN:'must-not-be-forwarded',...env,...override},{waitUntil:p=>pending.push(p)});
        await Promise.all(pending.splice(0));
        return response;
    };
    return {request,calls,entries};
}
test('gateway rejects prefix confusion, encoded separators, unrestricted API paths and arbitrary queries',async t=>{
    const {request,calls}=fixture(t);
    for (const path of ['/api/github.evil.example/repos/Hakanbaban53/x','/api/github@evil.example/user',
        '/api/github/user','/api/github/user/repos','/api/github/repos/other/private','/api/github/repos/Hakanbaban53/x/contents',
        api+'/','/api/github//repos/Hakanbaban53/x',api+'%2fissues',api+'%252fissues',
        api+'?access_token=secret',api+'?per_page=1000',api+'?page=1&page=2',api+'?unknown=1',
        '/__edge-cache-v3/github/repos/Hakanbaban53/x']) {
        assert.ok([400,404].includes((await request(path)).status),path);
    }
    assert.equal(calls.length,0);
});
test('only read methods; OAuth fails closed and client Authorization is rejected',async t=>{
    const {request,calls}=fixture(t);
    for(const method of ['POST','PUT','PATCH','DELETE']) {
        const r=await request(api,{method,body:'{}'});assert.equal(r.status,405);assert.match(r.headers.get('Allow'),/GET/);
        assert.equal((await request('/zarestia/rcman/file',{method,body:'{}'})).status,405);
    }
    assert.equal((await request('/api/auth/github',{method:'POST',body:'{}'})).status,503);
    assert.equal((await request(api,{headers:{Authorization:'Bearer client'}})).status,400);
    assert.equal(calls.length,0);
});
test('fixed public upstream; no env token, client cookies, auth or uncontrolled headers',async t=>{
    const {request,calls}=fixture(t,()=>json({name:'public'}));
    const r=await request(api+'/releases?per_page=10&page=2',{headers:{Cookie:'secret=x','X-Evil':'x',Origin:trusted}});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{name:'public'});
    assert.equal(calls[0].url,'https://api.github.com/repos/Hakanbaban53/Hakan-ISMAIL/releases?page=2&per_page=10');
    const h=new Headers(calls[0].options.headers);assert.equal(h.get('Authorization'),null);assert.equal(h.get('Cookie'),null);
    assert.equal(h.get('X-Evil'),null);assert.equal(h.get('Origin'),null);assert.equal(calls[0].options.redirect,'manual');
    assert.equal(calls[0].options.cache,'no-store');assert.equal(r.headers.get('Access-Control-Allow-Origin'),trusted);
    assert.match(r.headers.get('Content-Security-Policy'),/sandbox/);
});
test('CORS preflight is explicit, localhost opt-in; unknown origins get no ACAO',async t=>{
    const {request,calls}=fixture(t);
    const options=(origin,method='GET',headers='Accept')=>({method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':headers}});
    const allowed=await request(api,options(trusted));assert.equal(allowed.status,204);assert.equal(allowed.headers.get('Access-Control-Allow-Origin'),trusted);
    assert.match(allowed.headers.get('Vary'),/Access-Control-Request-Headers/);
    assert.equal(allowed.headers.get('Access-Control-Allow-Credentials'),null);
    for(const [origin,method,headers] of [['https://evil.example','GET','Accept'],[trusted,'POST','Accept'],[trusted,'GET','Authorization'],['http://localhost:4200','GET','Accept']])
        assert.equal((await request(api,options(origin,method,headers))).status,403);
    assert.equal((await request(api,options('http://localhost:4200'),{ALLOW_LOCAL_CORS:'true'})).status,204);
    assert.equal(calls.length,0);
    const denied=await request(api,{headers:{Origin:'https://evil.example'}});
    assert.equal(denied.headers.get('Access-Control-Allow-Origin'),null);
});
test('explicit public cache honors upstream freshness; CORS is applied per request',async t=>{
    const {request,calls,entries}=fixture(t,()=>json({public:true},{'Cache-Control':'public, max-age=60, s-maxage=120','Age':'20','Vary':'Accept-Encoding'}));
    const a=await request(api+'?per_page=1&page=1',{headers:{Origin:trusted}});
    assert.equal(a.headers.get('Cache-Control'),'public, max-age=100, s-maxage=100');
    assert.equal(entries.size,1); assert.ok([...entries.keys()][0].includes('/__edge-cache-v3/'));
    const hit=await request(api+'?page=1&per_page=1',{headers:{Origin:host}});
    assert.equal(calls.length,1);assert.equal(hit.headers.get('Access-Control-Allow-Origin'),host);
    assert.deepEqual(await hit.json(),{public:true});
    const head=await request(api+'?page=1&per_page=1',{method:'HEAD'});
    assert.equal(await head.text(),'');assert.equal(calls.length,1);
});
test('private, unspecified, stale, varied, cookie-bearing and error responses are not shared',async t=>{
    let headers={},status=200;
    const {request,calls,entries}=fixture(t,()=>json({ok:true},headers,status));
    for (const item of [{},{'Cache-Control':'private, max-age=60'},{'Cache-Control':'public, no-store, max-age=60'},
        {'Cache-Control':'public, no-cache, max-age=60'},{'Cache-Control':'public, max-age=0'},
        {'Cache-Control':'public, max-age=60','Vary':'Origin'},{'Cache-Control':'public, max-age=60','Set-Cookie':'secret=1'}]) {
        headers=item;const r=await request(api);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(entries.size,0);
    }
    status=403;headers={'Cache-Control':'public, max-age=60'};assert.equal((await request(api)).status,403);assert.equal(entries.size,0);
    assert.equal(calls.length,8);
});
test('GitHub redirects, HTML, invalid JSON and oversized bodies fail closed',async t=>{
    let result;
    const {request,calls}=fixture(t,()=>result);
    for (const r of [new Response(null,{status:302,headers:{Location:'https://evil.example/'}}),
        new Response('<html>',{headers:{'Content-Type':'text/html'}}),
        new Response('invalid',{headers:{'Content-Type':'application/json'}}),
        new Response('x',{headers:{'Content-Type':'application/json','Content-Length':String(3*1024*1024)}}),
        new Response('x'.repeat(2*1024*1024+1),{headers:{'Content-Type':'application/json'}})]) {
        result=r;const response=await request(api);assert.equal(response.status,502);assert.doesNotMatch(await response.text(),/evil\.example|Unexpected token|must-not-be-forwarded/);
    }
    assert.equal(calls.length,5);
});
test('rate-limit binding rejects before outbound request',async t=>{
    const keys=[];const {request,calls}=fixture(t,()=>json(),{GITHUB_RATE_LIMIT:{limit:async ({key})=>{keys.push(key);return {success:false};}}});
    const r=await request(api,{headers:{'CF-Connecting-IP':'192.0.2.1'}});
    assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');assert.deepEqual(keys,['192.0.2.1']);assert.equal(calls.length,0);
});
test('static routes preserve origin mapping and remove client credentials and unsafe response headers',async t=>{
    const {request,calls}=fixture(t,()=>new Response('ok',{headers:{'Content-Type':'text/html','Set-Cookie':'session=1','Clear-Site-Data':'"*"',Refresh:'0;url=https://evil.example','Service-Worker-Allowed':'/','Cache-Control':'public,max-age=60','Vary':'Accept-Encoding'}}));
    for(const [path,url] of [['/zarestia/rcman/main.js','https://rcman-files.hakanismail.info/main.js'],
        ['/zarestia/rclone-manager/main.js','https://rcm-files.hakanismail.info/main.js'],
        ['/zarestia/main.js','https://zarestia-files.hakanismail.info/main.js'],['/tools/json/','https://portfolio-files.hakanismail.info/tools/json/']]) {
        const r=await request(path,{headers:{Cookie:'session=secret',Authorization:'Bearer secret','Range':'bytes=0-200',Origin:trusted}});
        const call=calls.at(-1);assert.equal(call.url,url);assert.equal(call.options.headers.get('Authorization'),null);
        assert.equal(call.options.headers.get('Cookie'),null);assert.equal(call.options.headers.get('Range'),'bytes=0-200');
        assert.equal(r.headers.get('Set-Cookie'),null);assert.equal(r.headers.get('Service-Worker-Allowed'),null);assert.equal(r.headers.get('Refresh'),null);assert.equal(r.headers.get('Clear-Site-Data'),null);
        assert.equal(r.headers.get('Cache-Control'),'no-store');assert.match(r.headers.get('Vary'),/Accept-Encoding, Origin/i);
        assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');
        if(path.startsWith('/tools'))assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'none'/);
    }
});
test('prefix root and upstream same-origin redirects retain public route; external redirect denied',async t=>{
    let dest='/index.html?x=1';const {request,calls}=fixture(t,()=>new Response(null,{status:302,headers:{Location:dest}}));
    const root=await request('/zarestia/rcman?x=1');assert.equal(root.status,308);assert.equal(root.headers.get('Location'),'/zarestia/rcman/?x=1');assert.equal(calls.length,0);
    const r=await request('/zarestia/rcman/a');assert.equal(r.status,302);assert.equal(r.headers.get('Location'),'/zarestia/rcman/index.html?x=1');
    dest='https://evil.example/';assert.equal((await request('/zarestia/rcman/a')).status,502);assert.equal(calls.length,2);
    const https=await request('http://hakanismail.info/tools/');assert.equal(https.status,308);assert.equal(https.headers.get('Location'),host+'/tools/');
});
test('static responses preserve no-store and do not trust a weak CSP or active SVG',async t=>{
    let type='text/html';const {request}=fixture(t,()=>new Response('ok',{headers:{'Content-Type':type,'Content-Security-Policy':"default-src *",'Cache-Control':'private, no-store'}}));
    const r=await request('/tools/');assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self'/);assert.equal(r.headers.get('Cache-Control'),'private, no-store');
    type='image/svg+xml';const svg=await request('/assets/logo.svg');assert.match(svg.headers.get('Content-Security-Policy'),/sandbox/);
});
test('upstream failure does not expose errors or credentials',async t=>{
    const {request}=fixture(t,()=>{throw Error('mock-secret');});
    const response=await request(api);assert.equal(response.status,502);assert.doesNotMatch(await response.text(),/mock-secret/);
});

const pat='github_pat_mock_public_only';
const publicRepo=(id, owner, name)=>({id,owner:{login:owner},name,private:false,visibility:'public'});
test('fine-grained PAT authenticates allowed named routes and checks visibility before subresources',async t=>{
    const {request,calls}=fixture(t,u=>String(u).endsWith('/releases')?json([{id:1,draft:false},{id:2,draft:true}]):json(publicRepo(10,'Hakanbaban53','Hakan-ISMAIL')),{GITHUB_TOKEN:pat});
    const r=await request(api+'/releases');
    assert.equal(r.status,200);assert.deepEqual(await r.json(),[{id:1,draft:false}]);
    assert.equal(calls.length,2);
    for(const c of calls) assert.equal(new Headers(c.options.headers).get('Authorization'),'Bearer '+pat);
});
test('numeric repository aliases dynamically resolve any allowed public repo including renamed projects',async t=>{
    const cache={'Cache-Control':'public, max-age=60'};
    // Fixture IDs are intentionally fictional; no production ID table.
    const repos=new Map([[123,publicRepo(123,'Zarestia-Dev','rclone-manager')],[456,publicRepo(456,'Zarestia-Dev','rcman')],[789,publicRepo(789,'Hakanbaban53','Hakan-ISMAIL')]]);
    const {request,calls}=fixture(t,u=>{
        const match=/\/repositories\/(\d+)$/.exec(String(u));
        return match?json(repos.get(Number(match[1])),cache):json([{id:1,draft:false},{id:2,draft:true}],cache);
    },{GITHUB_TOKEN:pat});
    for(const [id,repo] of repos){
        const path='/api/github/repositories/'+id+'/releases?per_page=10';
        const start=calls.length, r=await request(path);
        assert.equal(r.status,200);assert.deepEqual(await r.json(),[{id:1,draft:false}]);
        assert.equal(calls[start].url,'https://api.github.com/repositories/'+id);
        assert.equal(calls[start+1].url,'https://api.github.com/repos/'+repo.owner.login+'/'+repo.name+'/releases?per_page=10');
        assert.equal((await request(path,{method:'HEAD'})).status,200);assert.equal(calls.length,start+2);
        const meta=await request('/api/github/repositories/'+id);
        assert.equal((await meta.json()).id,id);
        assert.equal(calls.length,start+3);
    }
});
test('numeric routes reject invalid IDs, queries, methods and forbidden subpaths before fetch',async t=>{
    const {request,calls}=fixture(t);
    for(const id of ['0','001','-1','9007199254740992','abc','1/contents','1/releases?unknown=1','1/releases?per_page=1000','1/releases/../contents']) {
        assert.equal((await request('/api/github/repositories/'+id)).status,404,id);
    }
    assert.equal((await request('/api/github/repositories/1/releases',{method:'POST'})).status,405);
    assert.equal((await request('/__edge-cache-v5/auth/github/repositories/1')).status,404);
    assert.equal(calls.length,0);
});
test('numeric lookup blocks other owners, private visibility, invalid names, mismatched ID and drafts',async t=>{
    let metadata;
    const {request,calls}=fixture(t,u=>String(u).endsWith('/releases/latest')?json({draft:true}):json(metadata));
    const base=publicRepo(42,'Zarestia-Dev','rcman');
    for (const bad of [{...base,owner:{login:'other'}},{...base,private:true},{...base,visibility:'internal'},{...base,name:'bad/name'},{...base,id:43}]) {
        metadata=bad;const start=calls.length;
        assert.equal((await request('/api/github/repositories/42/releases/latest')).status,404);
        assert.equal(calls.length,start+1);
    }
    metadata=base;
    assert.equal((await request('/api/github/repositories/42/releases/latest')).status,404);
    assert.equal(new Headers(calls.at(-1).options.headers).get('Authorization'),null);
});
test('public repository lists work with token and exclude non-public repos',async t=>{
    const good=publicRepo(1,'Zarestia-Dev','rcman');
    const {request,calls}=fixture(t,()=>json([good,{...good,private:true},{...good,visibility:'internal'},{...good,owner:{login:'other'}}]),{GITHUB_TOKEN:pat});
    const r=await request('/api/github/orgs/Zarestia-Dev/repos?per_page=100&page=1');
    assert.equal(r.status,200);assert.deepEqual(await r.json(),[good]);
    assert.equal(new Headers(calls[0].options.headers).get('Authorization'),'Bearer '+pat);
});
test('only home and project pages allow connections to the gateway API',async t=>{
    const {request}=fixture(t,()=>new Response('ok',{headers:{'Content-Type':'text/html'}}));
    for(const path of ['/','/index.html','/projects','/projects/','/projects/index.html']){
        assert.match((await request(path)).headers.get('Content-Security-Policy'),/connect-src https:\/\/hakanismail\.info\/api\/github\//);
    }
    for(const path of ['/tools','/tools/','/tools/json/','/404.html']){
        assert.match((await request(path)).headers.get('Content-Security-Policy'),/connect-src 'none'/);
    }
});

// Exact query used by the live rclone-manager website's roadmap.service.ts.
const roadmapQuery = `
  query($id: ID!, $after: String) {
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
  }
`;
const roadmap='/api/github/graphql';
const boardId='PVT_kwDODgQiJ84BF7-O';
const projectsPat='github_pat_mock_projects_read';
const payload={query:roadmapQuery,variables:{id:boardId,after:null}};
const post=(body=payload,headers={},origin=host)=>({
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},
    body:typeof body==='string'?body:JSON.stringify(body),
});
const publicIssue = {
    showOnWeb:{name:'Yes'},status:{name:'In progress'},description:{text:'Public description'},
    content:{__typename:'Issue',title:'Public issue',body:'Public issue body',
        url:'https://github.com/Zarestia-Dev/rclone-manager/issues/1',
        repository:{isPrivate:false,visibility:'PUBLIC',nameWithOwner:'Zarestia-Dev/rclone-manager'}},
};
const board=(items=[publicIssue],override={},pageInfo={hasNextPage:false,endCursor:null})=>({
    data:{node:{id:boardId,public:true,number:2,owner:{login:'Zarestia-Dev'},items:{nodes:items,pageInfo},...override}}
});
test('only roadmap permits POST preflight; valid live origin gets 204 without upstream calls',async t=>{
    const {request,calls}=fixture(t);
    const options=(origin,method='POST',headers='content-type')=>({
        method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':headers}
    });
    for (const origin of [host,trusted,'https://zarestia.hakanismail.info']) {
        const r=await request('https://github-proxy.hakanismail53.workers.dev'+roadmap,options(origin));
        assert.equal(r.status,204);
        assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
        assert.equal(r.headers.get('Access-Control-Allow-Methods'),'POST, OPTIONS');
    }
    for(const opts of [options('https://evil.example'),options(host,'GET'),options(host,'POST','authorization')])
        assert.equal((await request(roadmap,opts)).status,403);
    assert.equal((await request(api,options(host))).status,403);
    assert.equal((await request(roadmap)).status,405);
    assert.equal(calls.length,0);
});
test('authenticated roadmap only allows original fixed query and filters hidden or private content',async t=>{
    const draft={showOnWeb:{name:'Yes'},content:{__typename:'DraftIssue',title:'Public draft',body:'Draft body'}};
    const issue=(changes)=>({...publicIssue,content:{...publicIssue.content,...changes}});
    const {request,calls,entries}=fixture(t,()=>json(board([
        publicIssue,draft,
        {...publicIssue,showOnWeb:{name:'No'}},
        issue({repository:{isPrivate:true,visibility:'PRIVATE',nameWithOwner:'Zarestia-Dev/private'}}),
        issue({repository:{isPrivate:false,visibility:'INTERNAL',nameWithOwner:'Zarestia-Dev/internal'}}),
        issue({repository:{isPrivate:false,visibility:'PUBLIC',nameWithOwner:'other/project'}}),
        issue({url:'https://evil.example/Zarestia-Dev/rclone-manager/issues/1'}),
        issue({__typename:'RedactedProjectV2Item'}),
        null,
    ])),{GITHUB_TOKEN:pat,GITHUB_PROJECTS_TOKEN:projectsPat});
    const r=await request(roadmap,post(payload,{Cookie:'session=should-not-leak'}));
    assert.equal(r.status,200);assert.equal(calls.length,1);
    const c=calls[0], h=new Headers(c.options.headers), upstream=JSON.parse(c.options.body);
    assert.equal(c.url,'https://api.github.com/graphql');assert.equal(c.options.method,'POST');
    assert.equal(c.options.redirect,'manual');assert.equal(c.options.cache,'no-store');
    assert.equal(h.get('Authorization'),'Bearer '+projectsPat);assert.equal(h.get('Cookie'),null);
    assert.deepEqual(upstream.variables,payload.variables);
    assert.match(upstream.query,/id public number owner/);
    assert.match(upstream.query,/repository \{ isPrivate visibility nameWithOwner \}/);
    assert.notEqual(upstream.query,payload.query);
    const result=await r.json();
    assert.equal(result.data.node.items.nodes.length,2);
    assert.deepEqual(result.data.node.items.nodes[0].content,{title:'Public issue',body:'Public issue body',url:publicIssue.content.url});
    assert.equal(result.data.node.items.nodes[1].content.title,'Public draft');
    assert.equal(result.data.node.items.nodes[0].description.text,'Public description');
    assert.doesNotMatch(JSON.stringify(result),/nameWithOwner|__typename|isPrivate|PVT_/);
    assert.equal(entries.size,1);
    const hit=await request(roadmap,post(payload,{},trusted));
    assert.equal(hit.headers.get('Access-Control-Allow-Origin'),trusted);
    assert.deepEqual(await hit.json(),result);assert.equal(calls.length,1);
    assert.equal((await request('/__edge-cache-v6/roadmap/first')).status,404);
});
test('roadmap rejects arbitrary queries, mutations, IDs, credentials and oversized body before GitHub',async t=>{
    const {request,calls}=fixture(t,()=>json(board()),{GITHUB_TOKEN:pat});
    const forbidden=[
        {...payload,query:'query { viewer { login } }'},
        {...payload,query:'mutation { deleteProjectV2(input:{projectId:"x"}) { clientMutationId } }'},
        {...payload,query:roadmapQuery+' query Extra { viewer { login } }'},
        {...payload,variables:{id:'other',after:null}},
        {...payload,variables:{id:boardId,after:'x'.repeat(513)}},
        {...payload,variables:{id:boardId,after:'?'}},
        {...payload,variables:{id:boardId,token:'abc'}},
        {...payload,operationName:'anything'},
        [payload],
    ];
    for(const body of forbidden) assert.equal((await request(roadmap,post(body))).status,403);
    assert.equal((await request(roadmap,post('broken'))).status,400);
    assert.equal((await request(roadmap,post('x'.repeat(8193)))).status,413);
    assert.equal((await request(roadmap,post(payload,{'Content-Type':'text/plain'}))).status,415);
    assert.equal((await request(roadmap,post(payload,{Authorization:'Bearer user'}))).status,400);
    assert.equal((await request(roadmap,post(payload,{},'https://evil.example'))).status,403);
    assert.equal((await request(roadmap+'?id=other',post())).status,404);
    assert.equal((await request(roadmap,post(),{GITHUB_TOKEN:'ghp_classic'})).status,503);
    assert.equal((await request(roadmap,post(),{GITHUB_RATE_LIMIT:{limit:async()=>({success:false})}})).status,429);
    assert.equal(calls.length,0);
});
test('roadmap pagination uses existing fine-grained token and caches only valid public pages',async t=>{
    let response=board([publicIssue],{},{hasNextPage:true,endCursor:'Y3Vyc29yOjE='});
    const {request,calls,entries}=fixture(t,()=>json(response),{GITHUB_TOKEN:pat});
    const first=await request(roadmap,post());assert.equal(first.status,200);
    const cursor=(await first.json()).data.node.items.pageInfo.endCursor;
    response=board();
    const next=await request(roadmap,post({...payload,variables:{id:boardId,after:cursor}}));
    assert.equal(next.status,200);assert.equal(calls.length,2);assert.equal(entries.size,2);
    assert.equal(new Headers(calls[1].options.headers).get('Authorization'),'Bearer '+pat);
    assert.equal(JSON.parse(calls[1].options.body).variables.after,cursor);
});
test('roadmap rejects private, wrong project, error, wrong owner or invalid cursor responses without caching',async t=>{
    let response;
    const {request,entries}=fixture(t,()=>json(response),{GITHUB_TOKEN:pat});
    for(const override of [{public:false},{id:'other'},{number:3},{owner:{login:'other'}}]) {
        response=board([publicIssue],override);
        const r=await request(roadmap,post());assert.equal(r.status,404);assert.equal(entries.size,0);
    }
    response={errors:[{message:'internal-secret'}],data:board().data};
    const bad=await request(roadmap,post());assert.equal(bad.status,502);assert.doesNotMatch(await bad.text(),/internal-secret/);
    response=board([publicIssue],{},{hasNextPage:true,endCursor:'invalid cursor'});
    assert.equal((await request(roadmap,post())).status,502);assert.equal(entries.size,0);
});
