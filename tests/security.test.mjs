import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { jsonFormat, jsonDiagnostics, jsonToCsv, inspectUrl, cleanUrl, appendUrlParams, compareUrls, inspectHeaders, jwtDecode } from '../src/lib/tools.mjs';
import { captureDraft } from '../src/assets/workspace-drafts.mjs';
import { validImage } from '../scripts/sync-logos.mjs';
import { toolContent } from '../src/pages/tools.mjs';

test('deep valid JSON is rejected before recursive serialization or duplicate analysis',()=>{
    const nested='['.repeat(129)+'0'+']'.repeat(129);
    for(const run of [jsonFormat,jsonDiagnostics,raw=>jsonToCsv('[{"nested":'+raw+'}]')])
        assert.throws(()=>run(nested),/nesting depth/);
    assert.equal(jsonFormat(JSON.stringify({quote:'[{"a":\"}]}'.repeat(20)}),true),JSON.stringify({quote:'[{"a":\"}]}'.repeat(20)}));
    const bulky='['.repeat(100)+'['+Array(30000).fill('0').join(',')+']'+']'.repeat(100);
    assert.throws(()=>jsonFormat(bulky),/4 million/);
});
test('JWT nesting cannot cause recursive decode serialization failure',()=>{
    const header=Buffer.from('{"alg":"none"}').toString('base64url');
    const payload=Buffer.from('{"x":'+'['.repeat(129)+'0'+']'.repeat(129)+'}').toString('base64url');
    assert.throws(()=>jwtDecode(header+'.'+payload+'.'),/Invalid Base64URL JSON/);
});
test('spreadsheet formula mitigation handles leading format/control characters and preserves explicit opt-out',()=>{
    const values=['=1+1','\u200b=1+1','\u0001test','  \u200b+2','\uff1d2','plain'];
    const raw=JSON.stringify(values.map(value=>({value})));
    const safe=jsonToCsv(raw,',',true);
    for (const v of values.slice(0,-1)) assert.ok(safe.includes('"\''+v+'"'));
    assert.ok(safe.includes('"plain"'));
    assert.ok(jsonToCsv(raw,',',false).includes('"=1+1"'));
    assert.match(toolContent('csv'),/id="csv-neutralize" checked/);
});
test('long URL inputs and parameter output are bounded before expensive parsing',()=>{
    const long='https://example.org/?x='+'a'.repeat(100001);
    for (const f of [inspectUrl,cleanUrl,url=>compareUrls(url,'https://example.org'),url=>appendUrlParams(url,'key=value')])
        assert.throws(()=>f(long),/too large/);
    assert.throws(()=>appendUrlParams('https://example.org','x='+'é'.repeat(30000)),/too large/);
});
test('sensitive standard and additional token headers are hidden, no private tool draft retained',()=>{
    const raw='GET /?token=secret HTTP/1.1\nAuthorization: secret\nX-Amz-Security-Token: secret\nX-Client-Secret: secret\nX-Csrf-Token: secret\nX-Access-Token: secret\nProxy-Authentication-Info: secret';
    assert.doesNotMatch(inspectHeaders(raw,true),/: secret|token=secret/);
    assert.match(inspectHeaders(raw,false),/token=secret/);
    const trap={querySelectorAll(){throw Error('Sensitive values must not be read');}};
    for(const id of ['url','headers','hash','jwt','random'])assert.equal(captureDraft(trap,id),null);
});
test('SVG logo screening rejects active elements, namespaces, event attributes and processing instructions',()=>{
    for(const body of ['<x:script/>','<a href="#x"/>','<set attributeName="href" to="https://example.org"/>','<?xml-stylesheet href="x.css"?>','<path x:onload="alert(1)"/>','<style>@import "foo.css";</style>'])
        assert.equal(validImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'+body+'</svg>'),'.svg'),false,body);
});
test('publishing snapshot filters both personal and curated private repositories; refuses redirects',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'site-security-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    await mkdir(join(dir,'scripts'));await mkdir(join(dir,'data'));
    await copyFile(new URL('../scripts/sync-github.mjs',import.meta.url),join(dir,'scripts','sync-github.mjs'));
    await writeFile(join(dir,'data','projects.json'),JSON.stringify({projects:[{id:'Zarestia-Dev/private-test'},{id:'Zarestia-Dev/public-test'}]}));
    const mock=`globalThis.fetch=async(url,opts)=>{
        if(opts.redirect!=='error')throw Error('redirect is not disabled');
        const make=(owner,name,priv)=>({full_name:owner+'/'+name,name,owner:{login:owner},private:priv,visibility:priv?'private':'public',description:priv?'private secret':'public',html_url:'https://github.com/'+owner+'/'+name});
        const result=url.includes('/users/')?[make('Hakanbaban53','open',false),make('Hakanbaban53','closed',true)]:make('Zarestia-Dev',url.split('/').at(-1),url.includes('private-test'));
        return {ok:true,json:async()=>result};
    };`;
    const result=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(mock),join(dir,'scripts','sync-github.mjs')],{encoding:'utf8',env:{...process.env,GITHUB_TOKEN:'test-token'}});
    assert.equal(result.status,0,result.stderr);
    const snapshot=JSON.parse(await readFile(join(dir,'data','projects.json'),'utf8'));
    assert.deepEqual(snapshot.projects.map(p=>p.id).sort(),['Hakanbaban53/open','Zarestia-Dev/public-test'].sort());
    assert.doesNotMatch(JSON.stringify(snapshot),/secret|private-test|closed|test-token/);
});
