import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../src/assets/regex-worker.js',import.meta.url),'utf8');
const url='data:text/javascript;base64,'+Buffer.from(source.replace('./lib/tools.mjs',new URL('../src/lib/tools.mjs',import.meta.url).href)).toString('base64');
function makeWorker() {
    return new Worker(`const {parentPort}=require('node:worker_threads'); globalThis.self={postMessage:data=>parentPort.postMessage(data)}; import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));`,{eval:true});
}
function message(worker,data) {
    return new Promise((resolve,reject)=>{
        worker.once('message',resolve);worker.once('error',reject);worker.postMessage(data);
    });
}
test('regex worker module handles success and syntax errors',async()=>{
    const worker=makeWorker();
    try {
        const result=await message(worker,{pattern:'a',flags:'g',text:'aba'});
        assert.match(result.result,/2 matches/);
        const error=await message(worker,{pattern:'(',flags:'g',text:'a'});
        assert.equal(typeof error.error,'string');
    } finally {await worker.terminate();}
});
test('runaway regex can be cancelled independently of main thread',async()=>{
    const worker=makeWorker();
    try {
        await message(worker,{pattern:'a',flags:'g',text:'a'});
        worker.postMessage({pattern:'^(a+)+$',flags:'',text:'a'.repeat(30000)+'!'});
        await new Promise(resolve=>setTimeout(resolve,80));
    } finally {await worker.terminate();}
});
test('advanced regex operations use the worker message protocol',async()=>{
    const worker=makeWorker();
    try {
        const replace=await message(worker,{operation:'replace',pattern:'a',flags:'g',text:'aba',replacement:'$&'});
        assert.equal(replace.result,'$&b$&');
        const split=await message(worker,{operation:'split',pattern:',',flags:'',text:'a,b'});
        assert.deepEqual(JSON.parse(split.result),['a','b']);
        const lines=await message(worker,{operation:'test-lines',pattern:'^a',flags:'g',text:'a\na\nb'});
        assert.match(lines.result,/2\/3 lines match/);
        const bad=await message(worker,{operation:'unknown',pattern:'a',flags:'g',text:'a'});
        assert.equal(typeof bad.error,'string');
    } finally {await worker.terminate();}
});
test('structured regex worker returns named captures and UTF-16 offsets',async()=>{
    const worker=makeWorker();
    try {
        const response=await message(worker,{operation:'match-json',pattern:'(?<letter>a)',flags:'g',text:'🐧a'});
        const result=JSON.parse(response.result);
        assert.equal(result.offsetUnit,'UTF-16');
        assert.deepEqual(result.matches,[{start:2,end:3,text:'a',groups:['a'],namedGroups:{letter:'a'}}]);
    } finally {await worker.terminate();}
});
