// Technical values are independent of the interface language.
export const journalPresets = Object.freeze({all:['',''],today:['today',''],yesterday:['yesterday','today'],hour:['-1h',''],quarter:['-15min',''],day:['-24h',''],week:['-7d','']});
export function journalTimeRange(mode, {since='',until='',start='',end=''} = {}) {
    if (Object.hasOwn(journalPresets, mode)) {
        const [since,until] = journalPresets[mode];
        return {since,until};
    }
    if (mode === 'manual') return {since,until};
    if (mode !== 'custom') throw Error('Choose a time range.');
    if (!start && !end) throw Error('Select a start or end date.');
    const normalize = value => value && value.length === 16 ? `${value}:00` : value;
    start=normalize(start); end=normalize(end);
    if (start && end && start > end) throw Error('End must not precede start.');
    // A datetime-local picker contains a wall-clock value, not an instant.
    // journalctl interprets it using the target system's own timezone.
    return {since:start.replace('T',' '),until:end.replace('T',' ')};
}

export function journalRange(scope) {
    const get = id => scope.querySelector(`#journal-${id}`).value;
    return journalTimeRange(get('range'), {since:get('since'),until:get('until'),start:get('start'),end:get('end')});
}

export function bindToolControls(scope, tool, { signal }) {
    const $ = id => scope.querySelector(`#${id}`);
    const on = (el,event,fn) => el?.addEventListener(event,fn,{signal});
    const emit = (el,type='input') => el.dispatchEvent(new Event(type,{bubbles:true}));
    const assign = (el,value) => { el.value = value; emit(el); if (el.tagName === 'SELECT') emit(el,'change'); };

    // Explicit presets never overwrite data merely because an option is focused.
    for (const button of scope.querySelectorAll('[data-fill]')) {
        on(button,'click',()=>{
            const target = $(button.dataset.fill);
            if (target) assign(target,button.dataset.value);
        });
    }
    for (const button of scope.querySelectorAll('[data-example]')) {
        on(button,'click',()=>{
            const target = $(button.dataset.example);
            if (target) {
                const mode = tool==='encode' ? $('encode-mode').value : null;
                const examples = {b64d:'SGVsbG8sIHdvcmxkIQ==',b64ud:'SGVsbG8sIHdvcmxkIQ',urld:'Hello%2C%20world%21',formd:'Hello%2C+world%21',hexd:'48656c6c6f2c20776f726c6421',b64hex:'SGVsbG8=',hexb64:'48656c6c6f',htmld:'&lt;Hello&gt;',base32_decode:'JBSWY3DP',base32hex_decode:'91IMOR3F'};
                const example=tool==='csv'&&$('csv-mode').value==='json'?'[{"name":"rcman","active":true}]':examples[mode]??target.defaultValue;
                assign(target,example); target.focus();
            }
        });
    }
    for (const button of scope.querySelectorAll('[data-clear-input]')) {
        on(button,'click',()=>{
            const target = $(button.dataset.clearInput);
            if (target) { assign(target,''); target.focus(); }
        });
    }
    // This is an opt-in editor convenience, not automatic transfer of sensitive values.
    for (const button of scope.querySelectorAll('[data-use-output]')) {
        on(button,'click',()=>{ const text=$('output').textContent;if(text&&!button.disabled)assign($(button.dataset.useOutput),text); });
    }
    if (tool === 'journal') {
        const range=$('journal-range'), boot=$('journal-boot-choice');
        const updateRange=()=>{ $('journal-custom-range').hidden=range.value!=='custom'; $('journal-manual-range').hidden=range.value!=='manual'; };
        const updateBoot=()=>{ $('journal-boot-manual').hidden=boot.value!=='custom'; if(boot.value!=='custom')$('journal-boot').value=boot.value; };
        on(range,'input',updateRange); on(boot,'input',updateBoot); updateRange(); updateBoot();
        const follow = $('journal-follow'), reverse = $('journal-reverse');
        // Choosing either direction deselects the incompatible one before calculation.
        for (const [current, other] of [[follow, reverse], [reverse, follow]]) {
            on(current, 'input', () => { if (current.checked) other.checked = false; });
        }

    }
    if (tool === 'regex') {
        const flags=$('regex-flags'), boxes=[...scope.querySelectorAll('[data-regex-flag]')];
        const sync=()=>{for(const box of boxes)box.checked=flags.value.includes(box.value);};
        on(flags,'input',sync);
        for (const box of boxes) on(box,'change',()=>{
            assign(flags,boxes.filter(el=>el.checked).map(el=>el.value).join(''));
        });
        sync();
    }
    if (tool === 'date-diff') {
        for (const button of scope.querySelectorAll('[data-date-days]')) on(button,'click',()=>{
            const end = new Date(), start = new Date(end.getTime()-Number(button.dataset.dateDays)*86400000);
            $('date-start').value=start.toISOString().slice(0,19); $('date-end').value=end.toISOString().slice(0,19);
            emit($('date-start'));
        });
    }
    if (tool === 'dns') {
        const examples = {A:['app.example.org','192.0.2.10'],AAAA:['app.example.org','2001:db8::10'],CNAME:['www.example.org','app.example.org'],NS:['example.org','ns1.example.org'],MX:['example.org','mail.example.org'],PTR:['192.0.2.10','app.example.org'],TXT:['example.org','v=spf1 -all'],SRV:['_https._tcp.example.org','app.example.org']};
        const type = $('dns-type'), owner = $('dns-owner'), target = $('dns-value');
        const drafts = new Map();
        let previous = type.value;
        const update = () => {
            const [ownerExample, targetExample] = examples[type.value];
            owner.placeholder = ownerExample; target.placeholder = targetExample;
            $('dns-priority-wrap').hidden = !['MX','SRV'].includes(type.value);
            $('dns-srv-wrap').hidden = type.value !== 'SRV';
        };
        on(type, 'change', () => {
            if (type.value !== previous) {
                drafts.set(previous, [owner.value, target.value]);
                [owner.value, target.value] = drafts.get(type.value) || ['', ''];
                previous = type.value;
                emit(target);
            }
            update();
        });
        on($('dns-example'),'click',()=>{const [owner,value]=examples[$('dns-type').value];$('dns-owner').value=owner;assign($('dns-value'),value);});update();
    }
    if (tool === 'color') {
        on($('contrast-pick'),'input',()=>assign($('contrast-color'),$('contrast-pick').value));
        on($('contrast-color'),'input',()=>{if(/^#[0-9a-f]{6}$/i.test($('contrast-color').value))$('contrast-pick').value=$('contrast-color').value;});
    }
    if (tool === 'vlsm') {
        on($('vlsm-add'),'click',()=>{
            const name=$('vlsm-name'), hosts=$('vlsm-hosts'), requests=$('vlsm-requests');
            if (!name.reportValidity() || !hosts.reportValidity() || !name.value.trim()) return;
            const next=[requests.value.trimEnd(),`${name.value.trim()}: ${hosts.value}`].filter(Boolean).join('\n');
            if(next.length>16000)return;
            assign(requests,next);name.value='';name.focus();
        });
    }
}
