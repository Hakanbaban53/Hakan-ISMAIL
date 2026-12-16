import test from 'node:test';
import assert from 'node:assert/strict';
import {publicProject,loadMetadata} from '../src/assets/github-projects.mjs';
const owner='hakanbaban53';
const repo=(name,overrides={})=>({name,full_name:owner+'/'+name,owner:{login:owner},private:false,visibility:'public',archived:false,language:'Rust',...overrides});
const json=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
test('live metadata accepts only the expected public owner, identity and archive status',()=>{
    assert.deepEqual(publicProject(repo('test'),owner),{id:owner+'/test',archived:false,language:'Rust'});
    for(const patch of [{private:true},{visibility:'internal'},{owner:{login:'other'}},{full_name:'other/test'},{name:'../test'},{archived:'false'}])assert.equal(publicProject(repo('test',patch),owner),null);
});
test('metadata refresh only uses fixed same-origin API paths, omits cookies and caps pagination',async()=>{
    const calls=[];
    const metadata=await loadMetadata(owner,new Set([owner+'/wanted']),async(url,opts)=>{
        calls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
        return json(calls.length===1?Array.from({length:100},(_,n)=>repo('project'+n)):[repo('wanted'),repo('unselected')]);
    });
    assert.deepEqual(calls,['/api/github/users/Hakanbaban53/repos?per_page=100&page=1','/api/github/users/Hakanbaban53/repos?per_page=100&page=2']);
    assert.deepEqual([...metadata.keys()],[owner+'/wanted']);
});
test('invalid response or upstream error cannot overwrite the static snapshot',async()=>{
    for(const r of [new Response('not json',{status:502}),new Response('<html>'),json({message:'bad'}),json(Array.from({length:101},()=>repo('x')))]){
        await assert.rejects(loadMetadata(owner,new Set([owner+'/x']),async()=>r));
    }
    assert.equal((await loadMetadata('other',new Set(['other/x']),async()=>assert.fail('untrusted owner'))).size,0);
});

test('DOM refresh updates archive group and safe text while preserving snapshot and tool isolation',async()=>{
    const {refreshProjects}=await import('../src/assets/github-projects.mjs');
    const cards=[], archive={append(card){card.parentElement=this;}}, other={append(card){card.parentElement=this;}};
    function card(id,archived,language) {
        const nodes={'[data-project-language]':{textContent:language},'.archive-tag':{hidden:!archived}};
        const result={dataset:{repo:id,featured:'false',archived:String(archived)},parentElement:other,querySelector:s=>nodes[s]};
        cards.push(result);return result;
    }
    const first=card(owner+'/test',false,'Old'), second=card('Zarestia-Dev/rcman',false,'Rust');
    const snapshot={hidden:false},live={hidden:true}, events=[];
    const root={
        querySelectorAll:()=>cards,
        querySelector:s=>({'[data-group="archive"] .boxed-list':archive,'#project-snapshot':snapshot,'#project-live':live}[s]),
        dispatchEvent:e=>events.push(e.type),
    };
    await refreshProjects(root,async url=>{
        if(url.includes('/orgs/'))throw Error('network unavailable');
        return json([repo('test',{archived:true,language:'<script>alert(1)</script>'})]);
    });
    assert.equal(first.dataset.archived,'true');assert.equal(first.parentElement,archive);
    assert.equal(first.querySelector('[data-project-language]').textContent,' · <script>alert(1)</script>');
    assert.equal(first.querySelector('.archive-tag').hidden,false);
    assert.equal(second.dataset.archived,'false');assert.equal(second.querySelector('[data-project-language]').textContent,'Rust');
    assert.equal(snapshot.hidden,false);assert.equal(live.hidden,true);assert.deepEqual(events,['site:projects']);
    await refreshProjects(root,async url=>json(url.includes('/orgs/')?
        [repo('rcman',{full_name:'Zarestia-Dev/rcman',owner:{login:'Zarestia-Dev'}})]:[repo('test')]));
    assert.equal(snapshot.hidden,true);assert.equal(live.hidden,false);
    await refreshProjects({querySelectorAll:()=>[]},()=>assert.fail('tools must not request data'));
});
