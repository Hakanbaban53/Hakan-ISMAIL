import { browserLanguage, translateKey } from './lib/i18n.mjs';
import { convertRadix, colorModelValue, parseHttpUrl } from './lib/tools.mjs';

const emit = el => el.dispatchEvent(new Event('input', {bubbles:true}));
const make = (tag, attrs = {}) => Object.assign(document.createElement(tag), attrs);

// Visual helpers keep the existing raw input as the single source of truth.
// They are optional; invalid manual text is never silently replaced by a guess.
export function bindStructuredControls(scope, tool, signal, calculate) {
    const $ = id => scope.querySelector(`#${id}`);
    const on = (el, event, handler) => el.addEventListener(event, handler, {signal});
    const t = key => translateKey(key, browserLanguage());
    function caption(el, key, attr = 'textContent') {
        el[attr] = t(key); el.dataset.uxLabel=key; el.dataset.uxAttribute=attr; return el;
    }
    function button(key, fn) {
        const el = caption(make('button', {type:'button',className:'btn'}), key);
        if(fn)on(el, 'click', fn); return el;
    }
    function labeledInput(label, attrs = {}) {
        const wrap = make('label', {className:'field ux-field'});
        const span = caption(make('span'), label);
        const el = make('input', attrs); if(el.type==='text') {el.autocomplete='off';el.autocapitalize='off';} wrap.append(span,el);
        return [wrap,el];
    }
    function editorDetails(raw, key) {
        const details = make('details', {className:'advanced-options ux-generated'});
        details.append(caption(make('summary'),key));
        const body = make('div', {className:'form-stack'}); details.append(body);
        raw.closest('.field').after(details); return body;
    }
    function setRaw(raw, value) { raw.value = value; emit(raw); }

    // Prefix and address fields share the raw CIDR editor; the prefix is numeric.
    if (['cidr','ipv6','vlsm'].includes(tool)) {
        const raw = $(tool==='cidr'?'cidr':tool==='ipv6'?'text-input':'vlsm-network');
        const wrap = make('div', {className:'inline-fields ux-generated'});
        const [addressLabel,address] = labeledInput('labels.ip-address', {type:'text',className:'mono',spellcheck:false});
        const [prefixLabel,prefix] = labeledInput("labels.prefix-length", {type:'number',min:'0',max:tool==='ipv6'?'128':'32',step:'1'});
        wrap.append(addressLabel,prefixLabel); raw.closest('.field').append(wrap);
        const sync = () => {
            const match = /^(.*?)\/(\d+)$/.exec(raw.value.trim());
            address.value = match ? match[1] : raw.value; prefix.value = match ? match[2] : '';
        };
        const write = () => setRaw(raw, `${address.value}/${prefix.value}`);
        on(raw,'input',sync); on(address,'input',write); on(prefix,'input',write); sync();
    }
    // Editable lists use raw text for expert paste/import and the actual solver.
    if (tool === 'raid' || tool === 'vlsm') {
        const disk = tool==='raid', raw=$(disk?'raid-drives':'vlsm-requests');
        const body=editorDetails(raw,disk?"labels.edit-drives-individually":"labels.edit-subnet-requests");
        const rows=make('div',{className:'ux-list'}), note=make('p',{className:'hint'});
        body.append(rows,note);
        let busy=false;
        const read=()=> {
            if(raw.value.length>16000)return null;
            const text=raw.value.trim();
            if(!text)return [];
            if(disk){const values=text.split(/[\s,]+/);return values.every(v=>/^\d+(?:\.\d+)?$/.test(v))?values.map(v=>[v]):null;}
            const items=text.split(/\r?\n/).filter(Boolean).map(line=>/^([^:\r\n]+):\s*(\d+)\s*$/.exec(line));
            return items.every(Boolean)?items.map(m=>[m[1].trim(),m[2]]):null;
        };
        function write() {
            const data=[...rows.children].map(row=>[...row.querySelectorAll('input')].map(el=>el.value));
            busy=true;setRaw(raw,data.map(v=>disk?v[0]:`${v[0]}: ${v[1]}`).join('\n'));busy=false;
        }
        function render() {
            const data=read(); rows.replaceChildren();
            note.textContent=data===null?t("labels.correct-the-manual-list-before-editing-rows"):'';
            if(!data)return;
            if(data.length>64){note.textContent=t("labels.use-the-manual-editor-for");return;}
            for(const values of data) {
                const row=make('div',{className:'ux-list-row'});
                for(const [column,value] of values.entries()) {
                    const [label,input]=labeledInput(disk?"labels.drive-capacity":column?"labels.hosts":"labels.subnet-name",{type:disk||column?'number':'text',value});
                    if(input.type==='number'){input.min=disk?'0.000000001':'1';input.step=disk?'any':'1';}
                    row.append(label);
                }
                const remove=button("labels.remove-row");remove.dataset.removeRow='';row.append(remove);rows.append(row);
            }
        }
        on(rows,'input',write);
        on(rows,'click',event=>{const remove=event.target.closest('[data-remove-row]');if(remove){remove.parentElement.remove();write();}});
        body.append(button("labels.add-row",()=>{const data=read();if(!data||data.length>=64)return;setRaw(raw,[raw.value.trim(),disk?'4':'Subnet: 10'].filter(Boolean).join('\n'));}));
        on(raw,'input',()=>{if(!busy)render();});render();
    }
    if (tool === 'url') {
        const raw=$('text-input'), body=editorDetails(raw,"labels.edit-url-query-parameters");
        const rows=make('div',{className:'ux-list'}), note=caption(make('p',{className:'hint'}),"labels.applying-query-edits-may-invalidate-signed-urls");
        const message=make('p',{className:'hint'});body.append(note,rows,message);
        let source='';
        addEventListener('pagehide',()=>{source='';rows.replaceChildren();},{signal});
        function add(name='',value='') {
            const row=make('div',{className:'ux-list-row'});
            for(const [key,val] of [["labels.parameter-name",name],["labels.parameter-value",value]])row.append(labeledInput(key,{type:'text',value:val,spellcheck:false})[0]);
            const remove=button("labels.remove-row");remove.dataset.removeRow='';row.append(remove);rows.append(row);
        }
        function load(){
            rows.replaceChildren();source='';message.textContent='';
            try {
                const url = parseHttpUrl(raw.value, {allowCredentials:false});
                if (url.href.length > 100000) throw Error();
                const params=[...url.searchParams];if(params.length>64){message.textContent=t("labels.use-the-manual-editor-for");return;}
                source=raw.value;for(const pair of params)add(...pair);
            } catch {message.textContent=t("labels.enter-a-complete-http-or");}
        }
        on(rows,'click',event=>{const remove=event.target.closest('[data-remove-row]');if(remove)remove.parentElement.remove();});
        body.append(button("labels.load-query-parameters",load),button("labels.add-row",()=>{if(source===raw.value&&rows.children.length<64)add();}),button("labels.apply-query-edits",()=>{
            if(!source||source!==raw.value){message.textContent=t("labels.reload-the-query-parameters-before-applying-edits");return;}
            const url=parseHttpUrl(source,{allowCredentials:false});url.search='';
            for(const row of rows.children){const [name,value]=[...row.querySelectorAll('input')].map(el=>el.value);url.searchParams.append(name,value);}
            if(url.href.length>100000){message.textContent=t("runtime.errors.url-or-parameter-list-is-too-large");return;}
            setRaw(raw,url.href);load();calculate?.();
        }));
    }
    if (tool === 'random') {
        const length=$('password-length'), range=make('input',{type:'range',min:'8',max:'128',step:'1',value:length.value,className:'ux-generated'});
        caption(range,"labels.password-length",'ariaLabel');length.after(range);
        on(range,'input',()=>setRaw(length,range.value));on(length,'input',()=>{range.value=length.value;});
    }
    if (tool === 'base') {
        const raw=$('amount'), base=$('base'), body=editorDetails(raw,"labels.edit-in-any-base");
        const fields=[["labels.binary",2],["labels.octal",8],["labels.decimal",10],["labels.hexadecimal",16]].map(([label,radix])=>{
            const [wrap,el]=labeledInput(label,{type:'text',className:'mono',spellcheck:false,maxLength:256});body.append(wrap);
            on(el,'input',()=>{base.value=String(radix);setRaw(raw,el.value);sync(el);});return [radix,el];
        });
        function sync(skip) { for(const [radix,el] of fields)if(el!==skip){try{el.value=convertRadix(raw.value,base.value,radix);}catch{el.value='';}} }
        on(raw,'input',()=>sync(document.activeElement));on(base,'change',()=>sync());sync();
    }
    if (tool === 'color') {
        const raw=$('text-input'), body=editorDetails(raw,"labels.rgb-channels");
        const channels=["labels.red","labels.green","labels.blue"].map(label=>{
            const [wrap,slider]=labeledInput(label,{type:'range',min:'0',max:'255',step:'1'});
            const number=make('output');wrap.append(number);body.append(wrap);
            on(slider,'input',()=>{
                const hex='#'+channels.map(([s])=>Number(s.value).toString(16).padStart(2,'0')).join('');
                setRaw(raw,colorModelValue(hex,'hex',$('color-model').value));calculate?.();
            });return [slider,number];
        });
        function sync(){try{const rgb=colorModelValue(raw.value,$('color-model').value,'rgb').split(',').map(Number);channels.forEach(([slider,number],i)=>{slider.value=String(rgb[i]);number.textContent=slider.value;});}catch{/* Keep valid color controls until manual input is valid. */}}
        on(raw,'input',sync);on($('color-model'),'change',sync);on($('color-pick'),'input',()=>queueMicrotask(sync));sync();
    }
    if (tool === 'duration') {
        const raw=$('duration-exact-value'), body=editorDetails(raw,"labels.hours-minutes-and-seconds");
        const fields=["labels.hours","labels.minutes","labels.seconds"].map((key,i)=>{
            const [wrap,el]=labeledInput(key,{type:'number',min:'0',step:i===2?'0.000000001':'1',value:'0'});body.append(wrap);return el;
        });
        body.append(button("labels.use-duration",()=>{
            if(!fields.every(el=>el.reportValidity()))return;
            $('duration-exact-mode').value='units';$('duration-exact-mode').dispatchEvent(new Event('change',{bubbles:true}));
            setRaw(raw,`${fields[0].value||0}h ${fields[1].value||0}min ${fields[2].value||0}s`);
        }));
    }
    if (tool === 'date-diff') {
        const date=$('calendar-end');date.after(button("labels.today-utc",()=>setRaw(date,new Date().toISOString().slice(0,10))));
    }
    if (tool === 'json' || tool === 'csv' || tool === 'regex' || tool === 'text') {
        const raw=$(tool==='json'?'json':'text-input'), stats=make('p',{className:'hint editor-stats ux-generated'});
        raw.after(stats);
        const sync=()=>{
            if(raw.value.length>1000000){stats.textContent='';return;}
            const lang=browserLanguage(), count=new Intl.NumberFormat(lang);
            stats.textContent=`${t("labels.lines")}: ${count.format(raw.value?raw.value.split(/\r\n|\r|\n/).length:0)} · UTF-8: ${count.format(new TextEncoder().encode(raw.value).length)} B`;
        };
        on(raw,'input',sync);on(document,'site:language',sync);sync();
    }
    on(document,'site:language',()=>{for(const el of scope.querySelectorAll('[data-ux-label]'))el[el.dataset.uxAttribute]=t(el.dataset.uxLabel);});
}
