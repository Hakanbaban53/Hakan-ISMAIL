import { browserLanguage, translateKey } from './lib/i18n.mjs';
const el = (tag,text) => {const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const t = key => translateKey(key,browserLanguage());

export function clearPreview(scope) { scope.querySelector('[data-result-preview]')?.remove(); }
function preview(scope, title) {
    clearPreview(scope);
    const details=el('details');details.dataset.resultPreview='';details.className='advanced-options result-preview';details.open=true;
    const heading=el('summary',t(title));heading.dataset.previewLabel=title;details.append(heading);
    scope.querySelector('#output').before(details);
    return details;
}
function label(node,key){node.textContent=t(key);node.dataset.previewLabel=key;return node;}
export function relabelPreview(scope) {
    for(const node of scope.querySelectorAll('[data-preview-label]'))node.textContent=t(node.dataset.previewLabel);
}
export function tablePreview(scope,title,headers,rows,{localizeHeaders=false}={}) {
    const details=preview(scope,title), scroll=el('div');scroll.className='table-scroll';
    const table=el('table'), head=el('thead'), body=el('tbody'), first=el('tr');
    for(const h of headers.slice(0,12)){const cell=el('th',h);cell.scope='col';if(localizeHeaders)label(cell,h);first.append(cell);}
    head.append(first);table.append(head,body);
    for(const row of rows.slice(0,20)) {const tr=el('tr');for(const val of row.slice(0,12))tr.append(el('td',String(val??'').slice(0,1024)));body.append(tr);}
    scroll.append(table);details.append(scroll);
    if(rows.length>20||headers.length>12||rows.some(row=>row.some(v=>String(v??'').length>1024)))details.append(label(el('p'),"labels.preview-is-limited-the-full"));
}
export function raidPreview(scope,plan) {
    const details=preview(scope,"labels.capacity-distribution"), total=plan.raw+plan.spareBytes;
    const bar=el('div');bar.className='capacity-bar';bar.setAttribute('aria-hidden','true');details.append(bar);
    for(const [key,bytes,kind] of [
        ["labels.usable-capacity",plan.usable-plan.reservation,'usable'],["labels.reserved-capacity",plan.reservation,'reserved'],["labels.mirror-parity-overhead",plan.aligned-plan.usable,'parity'],["labels.unequal-size-unused-capacity",plan.raw-plan.aligned,'unused'],["labels.hot-spares",plan.spareBytes,'spares']
    ]){
        if(!bytes)continue;
        const share=Number(bytes*10000n/total)/100;
        const segment=el('span');segment.className=`capacity-${kind}`;segment.style.flexGrow=String(Math.max(share,0.001));bar.append(segment);
        const row=el('div');row.className='capacity-key';const dot=el('span');dot.className=`capacity-${kind}`;row.append(dot,label(el('span'),key),el('code',`${share.toFixed(2)}% · ${bytes} B`));details.append(row);
    }
}
export function regexPreview(scope,text,ranges) {
    if(!ranges?.length)return;
    const details=preview(scope,"labels.highlighted-matches"), pre=el('pre');pre.className='output match-preview';let cursor=0;
    for(const [start,end] of ranges) {
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<cursor||end<start||end>text.length)continue;
        pre.append(document.createTextNode(text.slice(cursor,start)));
        const mark=el('mark',text.slice(start,end)||'│');if(start===end)mark.title=t("labels.zero-width-match");pre.append(mark);cursor=end;
    }
    pre.append(document.createTextNode(text.slice(cursor)));details.append(pre);
}
export function jwtPreview(scope,parts) {
    const details=preview(scope,"labels.decoded-segments");
    for(const [name,value] of [["labels.header-unverified",parts.header],["labels.payload-unverified",parts.payload]]){
        details.append(label(el('h3'),name));const pre=el('pre',JSON.stringify(value,null,2));pre.className='output';details.append(pre);
    }
    details.append(label(el('h3'),"labels.signature-unverified"));
    const signature=el('pre',parts.signature||'—');signature.className='output';details.append(signature);
    details.append(label(el('p'),"labels.signature-not-verified"));
}
