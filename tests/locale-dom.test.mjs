import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// A minimal DOM contract test, independent of Chromium availability. The
// complete navigation/layout test is still performed by tests/browser_test.py.
test('language switches affect registered text/attributes, never literal data; workspace registrations are released', async () => {
    const text = data => ({nodeType:3, data, isConnected:true});
    const annotation = (key, node) => ({data:'i18n:'+key, nextSibling:node});
    const attribute = (attrs,value) => ({
        isConnected:true, value, attrs,
        getAttribute(name){return this.attrs[name]??null;},
        setAttribute(name,value){this.attrs[name]=value;},
    });
    const scope = (comments,elements) => ({
        comments,
        querySelectorAll(selector) {
            const name=selector.slice(1,-1);
            return elements.filter(el=>el.getAttribute(name)!==null);
        },
    });
    const label=text('Today'), literal=text('Copy'), updated=text('Copy');
    const input=attribute({placeholder:'Search tools…','data-i18n-placeholder':'\uE000search.tools\uE001…'},'Copy');
    const root=Object.assign(scope([annotation('labels.today',label),annotation('common.copy',updated)],[input]),{
        lang:'en',dataset:{i18nPageTitle:'\uE000pages.tools.title\uE001'},
    });
    const widget = value => ({value,checked:false,hidden:true,handlers:{},
        addEventListener(event,fn){this.handlers[event]=fn;}});
    const choices=['auto','en','tr','de'].map(widget);
    const widgets = {'.language-switch':widget(''),'#language-remember':widget(''),'#language-current':widget(''),'#language-storage-error':widget('')};
    globalThis.document={
        documentElement:root,title:'Tools - Hakan İSMAİL',
        createTreeWalker(element,type){
            assert.equal(type,128);
            let i=0;return {nextNode:()=>element.comments[i++]??null};
        },
        querySelector:selector=>widgets[selector],
        querySelectorAll:()=>choices,
        dispatchEvent:()=>{},
    };
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['tr-TR']}});
    globalThis.NodeFilter={SHOW_COMMENT:128};globalThis.Node={TEXT_NODE:3};
    globalThis.addEventListener=()=>{};
    if (!globalThis.CustomEvent)globalThis.CustomEvent=class {constructor(type){this.type=type;}};
    const source=await readFile(new URL('../src/assets/locale-ui.mjs',import.meta.url),'utf8');
    const library=new URL('../src/lib/i18n.mjs',import.meta.url).href;
    const module=await import('data:text/javascript;base64,'+Buffer.from(source.replace('./lib/i18n.mjs',library)).toString('base64'));
    assert.equal(root.lang,'tr');assert.equal(label.data,'Bugün');
    assert.equal(input.getAttribute('placeholder'),'Araç ara…');
    assert.equal(input.value,'Copy');assert.equal(literal.data,'Copy');
    assert.match(document.title,/Araçlar/);
    updated.data='Manually replaced';
    const workspaceLabel=text('Copy');
    const release=module.registerLocale(scope([annotation('common.copy',workspaceLabel)],[]));
    assert.equal(workspaceLabel.data,'Kopyala');
    const choose=lang=>{const choice=choices.find(item=>item.value===lang);choice.checked=true;choice.handlers.change();};
    choose('de');assert.equal(label.data,'Heute');assert.equal(workspaceLabel.data,'Kopieren');
    assert.equal(input.value,'Copy');assert.equal(updated.data,'Manually replaced');
    assert.equal(input.getAttribute('placeholder'),'Werkzeuge suchen…');
    release();choose('en');
    assert.equal(label.data,'Today');assert.equal(input.getAttribute('placeholder'),'Search tools…');
    assert.equal(workspaceLabel.data,'Kopieren'); // No further translations after release.
    assert.equal(document.title,'Tools - Hakan İSMAİL');
});
