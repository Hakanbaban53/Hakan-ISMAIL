import { browserLanguage, translateKey, translate, message, localError, countLabel } from './lib/i18n.mjs';
import { vlsmAllocation, formatVlsmPlan, comparePorts, portSet, dnsRecord, raidPlan, formatRaidPlan, serviceUnit, journalQuery } from './lib/admin-tools.mjs';
import { subnet, subnetFromMask, ipv4Split, ipv4Contains, ipv6Subnet, ipv6Inspect, ipv6Split, ipv6Contains, networkRangeToCidrs, networkAggregate, networkCompare, networkSubtract } from './lib/network.mjs';
import { cronExpression, describeCron, cronFieldExpression, nextRunsAtOffset, nextRunsInZone, expandCronMacro, unixToDate, dateToUnix, dateFromISO, timestampZones, preciseTimestamp, durationConvert, exactDuration, dateDifference, calendarDifference, systemdTimer, systemdMonotonicTimer, convertTimestampUnit } from './lib/time.mjs';
import { hashBytes, hmacBytes, compareDigest, generatePassword, secureToken, uuidV7, inspectUuid, jwtParts, jwtDecode, verifyJwtHmac } from './lib/crypto.mjs';
import { convertBase, convertBytes, byteConversions, transferTime, transferPlan, transferWindow, inspectUrl, compareUrls, cleanUrl, appendUrlParams, textStats, textTransform, localeText, localeWordCount, unicodeInspect, textFrequency, colorConvert, perceptualColor, colorInput, colorModelValue, contrastRatio, colorComposite, safeJsonFormat, inspectJson, jsonLossless, jsonPointer, chmodFromBits, bitsFromChmod, specialFromChmod, parseSymbolicPermissions, applyUmask, symbolicChmod, encodeText, csvToJson, jsonToCsv, parseCsv, detectCsvDelimiter, parseHeaders, inspectHeaders, analyzeHeaders, exactBytes, blockAlignment, convertRadix, integerBits } from './lib/tools.mjs';
import { clearPreview, relabelPreview, tablePreview, raidPreview, regexPreview, jwtPreview } from './result-preview.mjs';
import { privateTools } from './workspace-drafts.mjs';
import { bindStructuredControls } from './structured-controls.mjs';
import { bindToolLayout } from './tool-layout.mjs';
import { bindToolControls, journalRange } from './tool-controls.mjs';

export function mountTool(scope, tool, {restored = false} = {}) {
    const controller = new AbortController();
    const { signal } = controller;
    const $ = id => scope.querySelector(`#${id}`), value = id => $(id).value;
    let locale=browserLanguage();
    let primaryAction = null, liveCalculation = null;
    const t=key=>translateKey(key,locale);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const feedback = new WeakMap();
    function animateFeedback(element) {
        feedback.get(element)?.cancel();
        if (reducedMotion.matches || element.hidden || !element.animate) return;
        feedback.set(element, element.animate([{opacity:.8},{opacity:1}],{duration:180,easing:'cubic-bezier(0.215, 0.61, 0.355, 1)'}));
    }
    reducedMotion.addEventListener('change',()=>{
        if(reducedMotion.matches)for(const el of scope.querySelectorAll('[data-copy],#subnet-result'))feedback.get(el)?.cancel();
    }, { signal });
    let reusableOutput = true;
    const exportButtons = [...scope.querySelectorAll('[data-copy],[data-download],[data-use-output]')];
    function updateExports() {
        for (const button of exportButtons) {
            const target = $(button.dataset.copy || button.dataset.download || 'output');
            button.disabled = !target?.textContent || (button.hasAttribute('data-use-output') && !reusableOutput);
        }
    }
    const set = (id,t, reusable = true) => {
        if (id === 'output') { reusableOutput = reusable; clearPreview(scope); }
        const el=$(id), changed=el.textContent!==String(t);
        el.textContent=t;
        if ((changed || id === 'output') && exportButtons.some(button => (button.dataset.copy || button.dataset.download || 'output') === id)) updateExports();
    };
    const notify = (message, kind = 'success', source = null) => document.dispatchEvent(new CustomEvent('site:toast', {detail:{message:t(message),key:message,kind,source,announce:false}}));
    let currentStatus={key:'',error:false,params:null};
    function renderStatus(){const {key,error,params}=currentStatus;set('status',params?message(key,params,locale):error?localError(key,locale):translate(key,locale));$('status').classList.toggle('error',error);}
    const status=(key='',error=false,params=null)=>{currentStatus={key,error,params};renderStatus();};
    document.addEventListener('site:language',()=>{locale=browserLanguage();renderStatus();relabelPreview(scope);if(primaryAction)primaryAction.title=t("runtime.labels.run-ctrl-command-enter");}, { signal });
    let revision = 0, asyncButtons = [], cancelWorker = () => {}, liveTimer;
    function cancelAsync() {
        clearTimeout(liveTimer);
        revision++;
        for (const id of asyncButtons) $(id).disabled = false;
        asyncButtons = [];
    }
    function clearResult() {
        set('output','');
        $('subnet-result')?.replaceChildren();
        if ($('swatch')) $('swatch').style.background = 'transparent';
        $('contrast-sample')?.removeAttribute('style');
    }
    function invalidate() {
        cancelAsync(); cancelWorker(); clearResult();
        status("runtime.status.inputs-changed-run-again");
    }
    // Live editors own their own result updates. Manual tools must not export stale data.
    if (!['cron','chmod'].includes(tool)) {
        scope.querySelector('.tool-layout > .panel').addEventListener('input', invalidate, {capture:true,signal});
    }
    async function runAsync(buttonIds, task) {
        cancelAsync();
        const ticket = revision;
        asyncButtons = buttonIds;
        for (const id of asyncButtons) $(id).disabled = true;
        clearResult(); status("runtime.status.calculating");
        try {
            const result = await task();
            if (ticket === revision) {
                set('output', result.output);
                status(result.message || '', result.error || false);
            }
        } catch (e) {
            if (ticket === revision) { clearResult(); status(e.message || String(e), true); }
        } finally {
            if (ticket === revision) {
                for (const id of asyncButtons) $(id).disabled = false;
                asyncButtons = [];
            }
        }
    }
    const run = fn => { try {
        cancelAsync();
        status();
        fn();
    }
    catch (e) {
        clearResult();
        status(e.message || String(e), true);
    } };
    function on(id, event, fn) { $(id).addEventListener(event, fn, {signal}); }
    const bindResult = (id, calculate) => on(id,'click',()=>run(()=>set('output',calculate())));
    for (const control of scope.querySelectorAll('[data-import]')) {
        const editor = $(control.dataset.import);
        let ticket = 0;
        editor.addEventListener('input', () => ticket++, {signal});
        control.addEventListener('change', async () => {
            const file = control.files[0], current = ++ticket;
            if (!file) return;
            control.value = '';
            try {
                if(file.size>1000000) throw Error('Text file exceeds one million bytes.');
                const content = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
                if(signal.aborted || current!==ticket)return;
                editor.value = content;
                editor.dispatchEvent(new Event('input',{bubbles:true}));
                status("runtime.status.file-loaded-locally-run-the-calculation");
                editor.focus();
            } catch (e) { if(!signal.aborted && current===ticket) status(e.message || "runtime.errors.cannot-read-utf-8-file",true); }
        }, {signal});
    }
    for (const button of scope.querySelectorAll('[data-copy]'))
        button.addEventListener('click', async () => {
            const text = $(button.dataset.copy).textContent;
            if (!text) {
                status("runtime.status.nothing-to-copy", true);
                notify("runtime.status.nothing-to-copy", 'error', button);
                return;
            }
            try {
                if (!navigator.clipboard?.writeText)
                    throw Error();
                await navigator.clipboard.writeText(text);
                if(signal.aborted)return;
                status("runtime.status.copied");
                notify("runtime.status.copied", 'success', button);
                animateFeedback(button);
            }
            catch {
                if(signal.aborted)return;
                status("runtime.status.clipboard-unavailable-select-the-output", true);
                notify("runtime.status.clipboard-unavailable-copy-manually", 'error', button);
            }
        });
    for (const button of scope.querySelectorAll('[data-download]')) {
        button.addEventListener('click', () => {
            const text = $(button.dataset.download).textContent;
            if (!text) {status("runtime.status.nothing-to-save", true); notify("runtime.status.nothing-to-save", 'error', button); return;}
            let url;
            try {
                url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
                const link=document.createElement('a');
                link.href=url;
                const extension=tool==='service'?'service':tool==='timer'?'timer':tool==='csv'?(value('csv-mode')==='csv'?'json':'csv'):tool==='vlsm'&&value('vlsm-format')==='json'?'json':'txt';
                link.download=`${tool}-${button.dataset.download}.${extension}`;
                document.body.append(link); link.click(); link.remove();
                status("runtime.status.download-requested"); notify("runtime.status.download-requested", 'success', button);
            } catch { status("runtime.status.download-unavailable",true); notify("runtime.status.download-unavailable", 'error', button); }
            finally { if(url)setTimeout(()=>URL.revokeObjectURL(url),1000); }
        });
    }
    bindToolControls(scope, tool, { signal });

    switch (tool) {
        case 'cron': {
            const fields = ["runtime.labels.minute","runtime.labels.hour","runtime.labels.day-of-month","runtime.labels.month","runtime.labels.weekday"];
            let preview=null;
            const ids = fields.map((_,i) => `cron-f${i}`);
            const checkedValues = name => [...scope.querySelectorAll(`input[name="${name}"]:checked`)].map(el => el.value);
            const clearPreview = () => {
                preview=null;
                $('runs').replaceChildren();
                $('cron-fields').replaceChildren();
                set('cron-description','');
                set('cron-line-output','');
                $('cron-line').hidden = true;
            };
            const advancedExpression = () => {
                for (const id of ids) {
                const mode = value(`${id}-mode`);
                $(`${id}-choices`).hidden = mode !== 'values';
                $(`${id}-range`).hidden = mode !== 'range';
                $(`${id}-step-wrap`).hidden = !['range','step'].includes(mode);
                $(`${id}-custom-wrap`).hidden = mode !== 'custom';
                // Do not leave an old valid summary visible after a validation failure.
                set(`${id}-summary`,'…');
                }
                return ids.map((id,i) => {
                const mode = value(`${id}-mode`);
                const result = cronFieldExpression(i,mode,{values:checkedValues(`${id}-values`),start:value(`${id}-start`),end:value(`${id}-end`),step:value(`${id}-step`),custom:value(`${id}-custom`)});
                set(`${id}-summary`,result);
                return result;
                }).join(' ');
            };
            function renderPreview() {
                if(!preview)return;
                const {expanded,reboot,dates,count,offset,iana}=preview;
                const zone=iana || $('cron-offset').selectedOptions[0].textContent;
                const weekdays=Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(locale,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,0,7+i))));
                $('runs').replaceChildren();$('cron-fields').replaceChildren();
                set('cron-description',reboot?t("runtime.cron.runs-when-the-cron-daemon"):describeCron(expanded,{zone,format:(key,params)=>message(key,params,locale),weekdayNames:locale==='en'?null:weekdays,formatDays:days=>locale==='en'?days.join(', '):new Intl.ListFormat(locale).format(days)}));
                set('run-heading',reboot?t("runtime.cron.no-calendar-runs"):message("runtime.cron.next-count-runs-zone",{count,zone},locale));
                (reboot?[]:expanded.split(' ')).forEach((part,i) => {
                    const cell = document.createElement('div'), code = document.createElement('code'), label = document.createElement('small');
                    code.textContent=part; label.textContent=t(fields[i]); cell.append(code,label); $('cron-fields').append(cell);
                });
                const format = date => new Intl.DateTimeFormat(locale==='en'?'en-GB':locale,{weekday:'short',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:iana||'UTC'}).format(date);
                for(const date of dates) {
                    const li=document.createElement('li'), label=document.createElement('span'), time=document.createElement('code');
                    label.textContent=format(iana?date:new Date(date.getTime()+offset*60000));
                    time.textContent=date.toISOString().slice(0,16).replace('T',' ')+'Z';
                    li.append(label,time); $('runs').append(li);
                }
            }
            document.addEventListener('site:language',renderPreview, { signal });
            const update = () => {
                const mode = value('cron-mode');
                $('advanced-fields').hidden = mode !== 'advanced';
                $('interval-field').hidden = !['minutes', 'hours'].includes(mode);
                $('time-fields').hidden = ['minutes', 'custom','advanced'].includes(mode);
                $('hour-field').hidden = mode === 'hours';
                $('days-field').hidden = mode !== 'weekly';
                $('monthday-field').hidden = mode !== 'monthly';
                $('custom-field').hidden = mode !== 'custom';
                $('cron-interval').max = mode === 'hours' ? 23 : 59;
                clearPreview();
                run(() => {
                    const expr = mode === 'advanced' ? advancedExpression() : mode==='custom'?value('cron-custom').trim().replace(/\s+/g,' '):cronExpression(mode, { interval: value('cron-interval'), minute: value('cron-minute'), hour: value('cron-hour'), day: value('cron-day'), days: checkedValues('weekday'), custom: value('cron-custom') });
                    const offset = Number(value('cron-offset'));
                    const iana = value('cron-zone').trim();
                    $('cron-offset').disabled = Boolean(iana);
                    const from = value('cron-start') ? dateToUnix(value('cron-start')).date : new Date();
                    const count = Number(value('cron-count'));
                    const expanded=expandCronMacro(expr);
                    const reboot=expanded==='@reboot';
                    const dates = reboot?[]:iana?nextRunsInZone(expanded,from,count,iana):nextRunsAtOffset(expanded,from,count,offset);
                    set('output',expr);
                    if(mode!=='custom') $('cron-custom').value=expr;
                    preview={expanded,reboot,dates,count,offset,iana};renderPreview();
                    const command=value('cron-command').trim();
                    if(/[\x00-\x1f\x7f]/.test(command))throw Error('Command must be a single line without control characters.');
                    if(command){$('cron-line').hidden=false;set('cron-line-output',`${expr} ${command}`);}
                    if(!reboot&&dates.length<count)status("runtime.cron.only-count-matching-runs-found",dates.length===0,{count:dates.length});
                });
            };
            const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['Europe/Istanbul','Europe/Berlin','America/New_York','Asia/Tokyo'];
            for (const zone of ['UTC', ...zones]) { const option = document.createElement('option'); option.value = zone; $('cron-zones').append(option); }
            let previousMode=value('cron-mode');
            on('cron-mode','change',() => {
                const nextMode=value('cron-mode'), expr=$('output').textContent;
                if(nextMode==='advanced'&&previousMode!=='advanced'&&expr) {
                    const expanded=expandCronMacro(expr);
                    if(expanded==='@reboot') { $('cron-mode').value=previousMode; status('runtime.status.reboot-requires-raw-editor'); return; }
                    expanded.split(' ').forEach((part,i)=>{
                        $(`${ids[i]}-mode`).value=part==='*'?'any':'custom';
                        $(`${ids[i]}-custom`).value=part;
                    });
                }
                previousMode=nextMode;
                update();
            });
            for(const field of scope.querySelectorAll('.panel input,.panel select:not(#cron-mode)'))field.addEventListener(field.id==='cron-zone'?'change':'input',update,{signal});
            for(const button of scope.querySelectorAll('[data-cron]'))button.addEventListener('click',()=>{
                $('cron-mode').value='custom'; previousMode='custom'; $('cron-custom').value=button.dataset.cron; update();
            });
            for(const button of scope.querySelectorAll('[data-cron-select]'))button.addEventListener('click',()=>{
                const [i,action]=button.dataset.cronSelect.split(':');
                for(const box of scope.querySelectorAll(`input[name="${ids[Number(i)]}-values"]`))box.checked=action==='all';
                update();
            });
            update();
            break;
        }
        case 'cidr': {
            const currentNetwork = () => value('cidr-mode')==='mask' ? subnetFromMask(value('mask-ip'),value('mask')).network : value('cidr');
            const calculate = () => { $('subnet-result').hidden=false; $('output').hidden=true; $('subnet-result').replaceChildren(); run(() => { const result = subnet(currentNetwork()); const names = { network: "runtime.labels.network", mask: "runtime.labels.subnet-mask", wildcard: "runtime.labels.wildcard-mask", broadcast: "runtime.labels.broadcast", first: "runtime.labels.first-usable", last: "runtime.labels.last-usable", total: "runtime.labels.total-addresses", usable: "runtime.labels.usable-addresses" }; const lines = []; for (const [k, v] of Object.entries(result)) {
                const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
                dt.dataset.labelKey=names[k];
                dt.textContent = t(names[k]);
                if(typeof v==='number')dd.dataset.number=String(v);
                dd.textContent = typeof v === 'number' ? v.toLocaleString(locale==='en'?'en-US':locale) : v;
                lines.push(`${translate(names[k],'en')}: ${typeof v==='number'?v.toLocaleString('en-US'):v}`);
                row.append(dt, dd);
                $('subnet-result').append(row);
            } set('output', lines.join('\n')); animateFeedback($('subnet-result')); }); };
            document.addEventListener('site:language',()=>{
                for(const label of $('subnet-result').querySelectorAll('[data-label-key]'))label.textContent=t(label.dataset.labelKey);
                for(const number of $('subnet-result').querySelectorAll('[data-number]'))number.textContent=Number(number.dataset.number).toLocaleString(locale==='en'?'en-US':locale);
            }, { signal });
            on('calculate', 'click', calculate);
            const updateMode=()=>{const mask=value('cidr-mode')==='mask'; $('cidr').closest('.field').hidden=mask; $('cidr-examples').hidden=mask; $('mask-fields').hidden=!mask; calculate();};
            on('cidr-mode','change',updateMode);
            for (const id of ['cidr','mask-ip','mask']) on(id,'keydown',e=>{if(e.key==='Enter')calculate();});
            const advanced = fn => { $('subnet-result').hidden=true; $('output').hidden=false; run(()=>set('output',fn())); };
            on('split-ipv4','click',()=>advanced(()=>ipv4Split(currentNetwork(),value('ipv4-prefix'))));
            on('contains-ipv4','click',()=>advanced(()=>ipv4Contains(currentNetwork(),value('ipv4-address'))?translate("runtime.status.address-is-inside-the-network", "en"):translate("runtime.status.address-is-outside-the-network", "en")));
            on('range-cover','click',()=>advanced(()=>networkRangeToCidrs(value('range-first'),value('range-last'),4)));
            on('aggregate','click',()=>advanced(()=>networkAggregate(value('network-list'),4)));
            on('compare-network-run','click',()=>advanced(()=>networkCompare(currentNetwork(),value('compare-network'),4)));
            on('subtract-network','click',()=>advanced(()=>networkSubtract(currentNetwork(),value('network-list'),4)));
            updateMode();
            break;
        }
        case 'chmod': {
            const boxes = Array.from({ length: 9 }, (_, i) => $('perm-' + i));
            const special = Array.from({ length: 3 }, (_, i) => $('special-' + i));
            const render = (fromInput = false) => { const p = chmodFromBits(boxes.map(b => b.checked),special.map(b=>b.checked)); if (fromInput !== true) $('chmod').value = p.octal; set('output', `chmod ${p.octal} filename`); set('symbolic', p.symbolic); set('explicit', p.explicit); status(); };
            const fromInput = () => { set('symbolic', ''); set('explicit', ''); run(() => { bitsFromChmod(value('chmod')).forEach((b, i) => boxes[i].checked = b); specialFromChmod(value('chmod')).forEach((b,i)=>special[i].checked=b); render(true); }); };
            [...boxes,...special].forEach(b => b.addEventListener('change', render, {signal}));
            on('chmod', 'input', fromInput);
            on('parse-symbolic','click',()=>run(()=>{$('chmod').value=parseSymbolicPermissions(value('symbolic-input')).octal;fromInput();}));
            on('apply-umask','click',()=>run(()=>{$('chmod').value=applyUmask(value('requested-mode'),value('umask')).octal;fromInput();}));
            on('chmod-apply','click',()=>run(()=>{$('chmod').value=symbolicChmod(value('chmod'),value('chmod-change'),$('chmod-directory').checked).octal;fromInput();}));
            fromInput();
            break;
        }
        case 'timestamp': {
            const currentDate = () => { let date; if (value('timestamp-mode') === 'unix')
                date = unixToDate(value('timestamp'), value('timestamp-unit'));
            else if(value('timestamp-mode')==='iso') date=dateFromISO(value('timestamp-iso'));
            else date = dateToUnix(value('timestamp-date')).date; return date; };
            const calculate = () => run(() => { const date=currentDate();set('output', `UTC: ${date.toISOString()}\nLocal: ${date.toLocaleString(locale)}\nSeconds: ${Math.floor(date.getTime() / 1000)}\nMilliseconds: ${date.getTime()}`); });
            const now = () => { const d = new Date(); $('timestamp').value = value('timestamp-unit') === 'seconds' ? Math.floor(d.getTime() / 1000) : d.getTime(); $('timestamp-date').value = d.toISOString().slice(0, 19); $('timestamp-iso').value=d.toISOString(); calculate(); };
            on('timestamp-mode', 'change', () => { $('unix-fields').hidden = value('timestamp-mode') !== 'unix'; $('date-fields').hidden = value('timestamp-mode') !== 'date'; $('iso-fields').hidden=value('timestamp-mode')!=='iso'; calculate(); });
            let previousUnit = value('timestamp-unit');
            on('timestamp-unit', 'change', () => {
                const unit = value('timestamp-unit');
                try {
                    $('timestamp').value = convertTimestampUnit(value('timestamp'), previousUnit, unit);
                    previousUnit = unit; calculate();
                } catch (error) { $('timestamp-unit').value = previousUnit; clearResult(); status(error.message, true); }
            });
            on('compare-zones','click',()=>run(()=>set('output',timestampZones(currentDate(),value('timestamp-zones').split(/\r\n|\r|\n/).map(x=>x.trim()).filter(Boolean)))));
            bindResult('precise-timestamp',()=>preciseTimestamp(value('precise-time'),value('precise-unit')));
            on('now', 'click', now);
            on('calculate', 'click', calculate);
            if (restored) {
                $('unix-fields').hidden = value('timestamp-mode') !== 'unix';
                $('date-fields').hidden = value('timestamp-mode') !== 'date';
                $('iso-fields').hidden = value('timestamp-mode') !== 'iso';
                calculate();
            } else now();
            break;
        }
        case 'json': {
            const format = compact => run(() => set('output', safeJsonFormat(value('json'), compact,value('json-indent')==='tab'?'\t':Number(value('json-indent')),$('json-sort').checked)));
            on('format', 'click', () => format(false));
            on('minify', 'click', () => format(true));
            on('resolve-pointer','click',()=>run(()=>set('output',jsonPointer(value('json'),value('json-pointer')))));
            for(const [id,compact] of [['lossless-format',false],['lossless-minify',true]])on(id,'click',()=>run(()=>set('output',jsonLossless(value('json'),compact,value('json-indent')==='tab'?'\t':Number(value('json-indent'))))));
            on('json-inspect','click',()=>run(()=>set('output',inspectJson(value('json')),false)));
            on('validate','click',()=>run(()=>{inspectJson(value('json'));clearResult();status("runtime.status.syntax-is-valid");}));
            on('clear', 'click', () => { $('json').value = ''; set('output', ''); status(); $('json').focus(); });
            format(false);
            break;
        }
        case 'encode': {
            const pairs=[['b64e','b64d'],['urle','urld'],['b64ue','b64ud'],['forme','formd'],['hexe','hexd'],['b64hex','hexb64'],['htmle','htmld'],['base32_encode','base32_decode'],['base32hex_encode','base32hex_decode']];
            const inverse=new Map(pairs.flatMap(([a,b])=>[[a,b],[b,a]]));
            const reverse=$('reverse-encode');
            const syncReverse=()=>{reverse.disabled=!inverse.has(value('encode-mode'))||!$('output').textContent;};
            const calculate = () => {run(() => set('output',encodeText(value('encode-input'),value('encode-mode'))));syncReverse();};
            on('reverse-encode','click',()=>{const next=inverse.get(value('encode-mode'));if(!next||reverse.disabled)return;$('encode-input').value=$('output').textContent;$('encode-mode').value=next;calculate();});
            on('encode-input','input',syncReverse);
            on('calculate', 'click', calculate);
            on('clear', 'click', () => { $('encode-input').value = ''; set('output', ''); status();syncReverse(); });
            on('encode-mode', 'change', calculate);
            calculate();
            break;
        }
        case 'hash': {
            const calculate = (mode='hash') => {
                const file = value('hash-source')==='file'?$('hash-file').files[0]:null, text = value('hash-text');
                const algorithm=value('hash-mode'), expected=value('hash-expected');
                const key=value('hmac-key'), encoding=value('hmac-encoding');
                return runAsync(['calculate','hmac','hash-all'],async()=>{
                    if(value('hash-source')==='file'&&!file)throw Error('Choose a file first.');
                    if(file&&file.size>64*1024*1024)throw Error('File exceeds the 64 MiB limit.');
                    if(!file&&text.length>1000000)throw Error('Text exceeds one million characters.');
                    const bytes=file?await file.arrayBuffer():new TextEncoder().encode(text);
                    if(mode==='all') {
                        const rows=[];
                        for(const alg of ['SHA-256','SHA-384','SHA-512'])rows.push(`${alg}: ${await hashBytes(bytes,alg)}`);
                        return {output:rows.join('\n'),message:"runtime.status.sha-2-hashes-ready"};
                    }
                    const digest=await (mode==='hmac'?hmacBytes(bytes,algorithm,key,encoding):hashBytes(bytes,algorithm));
                    const comparison=compareDigest(digest,expected);
                    return {output:digest,message:comparison||"runtime.status.hash-ready",error:comparison==='Digest does not match.'};
                });
            };
            on('calculate','click',()=>calculate());
            on('hmac','click',()=>calculate('hmac'));
            on('hash-all','click',()=>calculate('all'));
            on('clear-key','click',()=>{$('hmac-key').value='';invalidate();status("runtime.status.secret-cleared");});
            const sourceMode=()=>{const file=value('hash-source')==='file';$('hash-file').closest('.field').hidden=!file;$('hash-text').closest('.field').hidden=file;$('clear-file').hidden=!file;};
            on('hash-source','change',()=>{sourceMode();invalidate();});
            on('hash-file','change',()=>{if($('hash-file').files.length){$('hash-source').value='file';sourceMode();}invalidate();});
            on('clear-file','click',()=>{$('hash-file').value='';$('hash-source').value='text';sourceMode();invalidate();status("runtime.status.file-cleared");});sourceMode();
            calculate();
            break;
        }
        case 'jwt': {
            const time=()=>value('jwt-time')?dateToUnix(value('jwt-time')).date:new Date();
            const decode=()=>run(()=>{set('output',jwtDecode(value('text-input'),time()));jwtPreview(scope,jwtParts(value('text-input')));});
            on('calculate','click',decode);
            on('verify-jwt','click',()=>runAsync(['calculate','verify-jwt'],async()=>({output:await verifyJwtHmac(value('text-input'),{algorithm:value('jwt-algorithm'),key:value('jwt-key'),issuer:value('jwt-issuer'),audience:value('jwt-audience'),now:time(),leeway:value('jwt-leeway'),requireExpiry:$('jwt-expiry').checked})})));
            on('clear-jwt-key','click',()=>{$('jwt-key').value='';invalidate();status("runtime.status.secret-cleared");});
            decode();break;
        }
        case 'random': {
            const calculate = () => run(() => {
                const count=Number(value('password-count'));
                if(!Number.isInteger(count)||count<1||count>20)throw Error('Generate 1–20 passwords at a time.');
                const groups=[...scope.querySelectorAll('[name=password-group]:checked')].map(e=>e.value);
                set('output',Array.from({length:count},()=>generatePassword(value('password-length'),groups,$('password-ambiguous').checked)).join('\n'));
            });
            on('calculate', 'click', calculate);
            on('uuid', 'click', () => run(() => { if (!crypto.randomUUID)
                throw Error('UUID generation requires HTTPS or localhost.'); set('output', crypto.randomUUID()); }));
            on('random-token','click',()=>run(()=>set('output',secureToken(value('token-length'),value('token-encoding')))));
            on('uuid-v7','click',()=>run(()=>set('output',uuidV7())));
            bindResult('inspect-uuid',()=>inspectUuid(value('uuid-inspect')));
            calculate();
            break;
        }
        case 'regex': {
            // Worker + timeout keeps untrusted patterns off the UI thread.
            let active = null;
            cancelWorker=()=>{if(active)active();};
            const calculate = () => {
                if(active)active();
                set('output','');status("runtime.status.testing"); $('cancel-regex').disabled=false; $('output').setAttribute('aria-busy','true');
                let worker, timeout, done=false;
                const testedText=value('text-input');
                const finish = () => {
                    if(done)return;
                    done=true;
                    clearTimeout(timeout);
                    worker?.terminate();
                    active=null; $('cancel-regex').disabled=true; $('output').removeAttribute('aria-busy');
                };
                try {
                    worker = new Worker(new URL('./regex-worker.js',import.meta.url),{type:'module'});
                    active=finish;
                    timeout=setTimeout(()=>{finish();status("runtime.status.pattern-exceeded-the-two-second-time-limit",true);},2000);
                    worker.onmessage=({data})=>{if(done)return;finish(); if(data.error)status(data.error,true);else {set('output',data.result);regexPreview(scope,testedText,data.ranges);status();}};
                    worker.onerror=e=>{e.preventDefault();if(done)return;finish();status("runtime.status.regex-worker-unavailable",true);};
                    worker.postMessage({pattern:value('regex-pattern'),flags:value('regex-flags'),text:value('text-input'),operation:value('regex-operation'),replacement:value('regex-replacement')});
                } catch(e) {finish();status(e.message,true);}
            };
            on('calculate','click',calculate);
            on('cancel-regex','click',()=>{if(active){active();status("runtime.status.cancelled");notify("runtime.status.regex-cancelled", 'info', $('cancel-regex'));}});
            const updateOperation=()=>{$('regex-replacement-wrap').hidden=value('regex-operation')!=='replace';};
            on('regex-operation','change',updateOperation); updateOperation();
            if (restored) status("runtime.status.inputs-changed-run-again"); else calculate();
            break;
        }
        case 'vlsm': case 'ports': case 'dns': case 'raid': case 'service': case 'journal': {
            const calculate=()=>run(()=>{
                const checked=id=>$(id).checked;
                let plan;
                const result={
                    vlsm:()=>{plan=vlsmAllocation(value('vlsm-network'),value('vlsm-requests'),{pointToPoint:checked('vlsm-p2p')});return formatVlsmPlan(plan,value('vlsm-format'));},
                    ports:()=>comparePorts(value('ports-a'),value('ports-b'),value('port-protocol')),
                    dns:()=>dnsRecord(value('dns-type'),value('dns-owner'),value('dns-value'),value('dns-ttl'),value('dns-priority'),{weight:value('dns-weight'),port:value('dns-port')}),
                    raid:()=>{plan=raidPlan(value('raid-level'),value('raid-drives'),value('raid-unit'),{spares:value('raid-spares'),reserve:value('raid-reserve')});return formatRaidPlan(plan);},
                    service:()=>serviceUnit({description:value('service-description'),executable:value('service-exec'),args:value('service-args'),user:value('service-user'),directory:value('service-dir'),restart:value('service-restart'),delay:value('service-delay'),harden:checked('service-harden'),type:value('service-type'),online:checked('service-online'),remain:checked('service-remain'),writable:value('service-writable')}),
                    journal:()=>journalQuery({unit:value('journal-unit'),priority:value('journal-priority'),boot:value('journal-boot'),...journalRange(scope),lines:value('journal-lines'),format:value('journal-format'),follow:checked('journal-follow'),user:checked('journal-user'),identifier:value('journal-identifier'),pid:value('journal-pid'),reverse:checked('journal-reverse')})
                }[tool]();
                set('output',result);
                if(tool==='raid')raidPreview(scope,plan);
                if(tool==='vlsm'){tablePreview(scope,"labels.subnet-allocation",["labels.subnet-name","runtime.labels.network","labels.hosts","runtime.labels.usable-addresses"],plan.subnets.map(r=>[r.name,r.network,r.requested,r.usable]),{localizeHeaders:true});}
            });
            on('calculate','click',calculate);
            if (tool === 'journal') scope.querySelector('.tool-layout > .panel').addEventListener('input', () => calculate(), {signal});
            if(tool==='service') {
                const syncType=()=>{const oneshot=value('service-type')==='oneshot', restart=$('service-restart');restart.querySelector('option[value=always]').disabled=oneshot;if(oneshot&&restart.value==='always')restart.value='no';$('service-remain').disabled=!oneshot;if(!oneshot)$('service-remain').checked=false;};
                on('service-type','input',syncType);syncType();
            }
            if(tool==='ports')bindResult('nft-ports',()=>portSet(value('ports-b'),value('port-protocol')));
            calculate();break;
        }
        case 'bytes':
        case 'transfer':
        case 'base':
        case 'url':
        case 'text':
        case 'color':
        case 'ipv6':
        case 'timer':
        case 'duration':
        case 'date-diff':
        case 'csv':
        case 'headers': {
            const calculators = {
                bytes: () => convertBytes(value('amount'),value('unit')),
                transfer: () => value('transfer-mode')==='duration'?transferTime(value('amount'),value('unit'),value('rate'),value('rate-unit'),value('efficiency'),value('streams')):transferPlan(value('amount'),value('unit'),value('rate'),value('rate-unit'),value('efficiency'),value('transfer-seconds'),value('transfer-mode')),
                base: () => convertBase(value('amount'),value('base'),value('base-width')),
                url: () => inspectUrl(value('text-input')),
                text: () => textStats(value('text-input')),
                color: () => {
                    const color=colorInput(value('text-input'),value('color-model')), compare=value('contrast-color');
                    const result=colorConvert(color), contrast=contrastRatio(color,compare);
                    const first=result.split('\n')[0].slice(5), second=colorConvert(compare).split('\n')[0].slice(5);
                    $('swatch').style.background=first;
                    $('color-pick').value=first.toLowerCase();
                    $('contrast-sample').style.color=first; $('contrast-sample').style.background=second;
                    return result+'\n\n'+contrast;
                },
                ipv6: () => ipv6Subnet(value('text-input')),
                timer: () => value('timer-mode')==='monotonic'?systemdMonotonicTimer(value('timer-service'),value('timer-boot'),value('timer-repeat'),value('timer-accuracy'),value('timer-delay')):systemdTimer(value('timer-service'),value('timer-schedule'),value('timer-time'),$('timer-persistent').checked,value('timer-delay'),{zone:value('timer-zone').trim(),accuracy:value('timer-calendar-accuracy')}),
                duration: () => durationConvert(value('amount'),value('unit')),
                'date-diff': () => dateDifference(value('date-start'),value('date-end')),
                csv: () => (value('csv-mode')==='csv'?csvToJson:jsonToCsv)(value('text-input'),value('csv-delimiter')==='tab'?'\t':value('csv-delimiter'),$('csv-neutralize').checked),
                headers: () => inspectHeaders(value('text-input'),$('headers-hide').checked),
            };
            const calculate=()=> {
                if(tool==='color') {
                    $('swatch').style.background='transparent';
                    $('contrast-sample').removeAttribute('style');
                }
                run(()=>{
                    const result=calculators[tool]();set('output',result);
                    if(tool==='bytes')tablePreview(scope,"labels.unit-conversions",["labels.unit","labels.value"],byteConversions(value('amount'),value('unit')),{localizeHeaders:true});
                    if(tool==='headers'){const {fields}=parseHeaders(value('text-input'),$('headers-hide').checked);tablePreview(scope,"labels.header-fields",["labels.header","labels.value"],[...fields].flatMap(([key,values])=>values.map(v=>[key,v])),{localizeHeaders:true});}
                    if(tool==='csv'){
                        const delimiter=value('csv-delimiter')==='tab'?'\t':value('csv-delimiter');
                        // Preview the actual CSV data; do not alter the exported text.
                        try { const {headers,rows}=parseCsv(value('csv-mode')==='csv'?value('text-input'):result,delimiter);tablePreview(scope,"labels.table-preview",headers,rows); } catch { /* Text output remains available if a table is ambiguous. */ }
                    }
                });
            };
            on('calculate','click',calculate);
            liveCalculation = calculate;
            if (['bytes','base','text','color','duration'].includes(tool)) {
                const inputIds = {bytes:['amount','unit'],base:['amount','base','base-width'],text:['text-input'],color:['text-input','contrast-color'],duration:['amount','unit']}[tool];
                for (const id of inputIds) on(id,'input',()=>{
                    clearTimeout(liveTimer);
                    if(tool==='text' && value('text-input').length>10000)return;
                    liveTimer=setTimeout(calculate,150);
                });
                signal.addEventListener('abort',()=>clearTimeout(liveTimer),{once:true});
            }
            if(tool==='bytes'){bindResult('convert-exact-bytes',()=>exactBytes(value('exact-bytes'),value('unit')));bindResult('align-blocks',()=>blockAlignment(value('exact-bytes'),value('unit'),value('block-size')));}
            if(tool==='base'){bindResult('convert-radix',()=>convertRadix(value('radix-value'),value('radix-from'),value('radix-to')));bindResult('inspect-bits',()=>integerBits(value('amount'),value('base'),value('bits-width')));}
            if(tool==='transfer') {
                const showMode=()=>{const mode=value('transfer-mode');$('amount').closest('.field').hidden=mode==='max-size';$('rate').closest('.field').hidden=mode==='required-rate';$('transfer-seconds').closest('.field').hidden=mode==='duration';$('streams').closest('.field').hidden=mode!=='duration';};
                on('transfer-mode','change',()=>{showMode();calculate();});showMode();
            }
            if(tool==='transfer')bindResult('transfer-window-run',()=>transferWindow(value('rate'),value('rate-unit'),value('transfer-rtt'),value('transfer-window'),value('streams'),value('efficiency')));
            if(tool==='url') {
                bindResult('compare-url',()=>compareUrls(value('text-input'),value('url-compare')));
                on('build-url','click',()=>run(()=>set('output',appendUrlParams(value('text-input'),value('url-params')))));
                on('clean-url','click',()=>run(()=>set('output',cleanUrl(value('text-input'),{remove:value('url-remove').split(/\r\n|\r|\n/).filter(Boolean),sort:$('url-sort').checked,fragment:$('url-drop-fragment').checked}))));
            }
            if(tool==='ipv6') {
                bindResult('compare-network-run',()=>networkCompare(value('text-input'),value('compare-network'),6));
                bindResult('subtract-network',()=>networkSubtract(value('text-input'),value('network-list'),6));
                on('range-cover','click',()=>run(()=>set('output',networkRangeToCidrs(value('range-first'),value('range-last'),6))));
                on('aggregate','click',()=>run(()=>set('output',networkAggregate(value('network-list'),6))));
                on('inspect-ipv6','click',()=>run(()=>set('output',ipv6Inspect(value('text-input')))));
                on('split-ipv6','click',()=>run(()=>set('output',ipv6Split(value('text-input'),value('ipv6-prefix')))));
                on('contains-ipv6','click',()=>run(()=>set('output',ipv6Contains(value('text-input'),value('ipv6-address'))?translate("runtime.status.address-is-inside-the-network", "en"):translate("runtime.status.address-is-outside-the-network", "en"))));
            }
            if(tool==='duration') {
                const durationValues={iso:'P1DT2H3M4.5S',clock:'01:30:00.5',nanoseconds:'1000000001',units:'1h 30min 250ms'};
                let previousMode=value('duration-exact-mode');
                on('duration-exact-mode','change',()=>{durationValues[previousMode]=value('duration-exact-value');previousMode=value('duration-exact-mode');$('duration-exact-value').value=durationValues[previousMode];});
                on('exact-duration','click',()=>run(()=>set('output',exactDuration(value('duration-exact-value'),value('duration-exact-mode')))));
            }
            if(tool==='date-diff') {
                const calendar = business => run(()=>set('output',calendarDifference(value('calendar-start'),value('calendar-end'),{business,inclusive:$('calendar-inclusive').checked,holidays:value('calendar-holidays').split(/\r\n|\r|\n/).map(x=>x.trim()).filter(Boolean),workdays:[...scope.querySelectorAll('[name=workday]:checked')].map(x=>Number(x.value))})));
                on('calendar-days','click',()=>calendar(false));
                on('business-days','click',()=>calendar(true));
            }
            if(tool==='csv')on('detect-delimiter','click',()=>run(()=>{if(value('csv-mode')!=='csv')throw Error('Select CSV to JSON first.');const delimiter=detectCsvDelimiter(value('text-input'));$('csv-delimiter').value=delimiter==='\t'?'tab':delimiter;set('output',csvToJson(value('text-input'),delimiter));status("runtime.status.delimiter-detected");}));
            if(tool==='headers')bindResult('analyze-headers',()=>analyzeHeaders(value('text-input')));
            if(tool==='text'){
                if (!restored) $('text-locale').value=locale;
                for(const [id,op] of [['locale-upper','upper'],['locale-lower','lower'],['locale-sort','sort']])bindResult(id,()=>localeText(value('text-input'),op,value('text-locale')));
                bindResult('locale-words',()=>countLabel(localeWordCount(value('text-input'),value('text-locale')),'word',locale));
                bindResult('text-frequency',()=>textFrequency(value('text-input')));on('transform','click',()=>run(()=>set('output',textTransform(value('text-input'),value('text-operation')))));on('unicode-inspect','click',()=>run(()=>set('output',unicodeInspect(value('text-input')))));}
            if(tool==='timer') {
                const showMode=()=>{const monotonic=value('timer-mode')==='monotonic';$('timer-calendar-fields').hidden=monotonic;$('timer-calendar-precision').hidden=monotonic;$('timer-monotonic-fields').hidden=!monotonic;};
                on('timer-mode','change',()=>{showMode();calculate();});showMode();
            }
            if(tool==='color')bindResult('perceptual-color',()=>perceptualColor(colorInput(value('text-input'),value('color-model'))));
            if(tool==='color')bindResult('color-composite',()=>{clearResult();return colorComposite(colorInput(value('text-input'),value('color-model')),value('contrast-color'),value('color-opacity'));});
            if(tool==='color') {
                let previous=value('color-model');
                on('color-model','change',()=>{
                    try {
                        $('text-input').value=colorModelValue(value('text-input'),previous,value('color-model'));
                        previous=value('color-model');calculate();
                    } catch(e) { $('color-model').value=previous;clearResult();status(e.message,true); }
                });
                on('color-pick','input',()=>{
                    $('text-input').value=colorModelValue(value('color-pick'),'hex',previous);calculate();
                });
                on('text-input','input',()=>{
                    try { $('color-pick').value=colorModelValue(value('text-input'),previous,'hex'); } catch { /* Keep the last valid swatch during editing. */ }
                });
            }
            calculate();
            break;
        }
    }

    // One shortcut for the primary action; never intercept ordinary Enter in editors.
    primaryAction = $('calculate') || $('format');
    if (primaryAction) {
        primaryAction.setAttribute('aria-keyshortcuts','Control+Enter Meta+Enter');
        primaryAction.title=t("runtime.labels.run-ctrl-command-enter");
        document.addEventListener('keydown',event=>{
            if(event.defaultPrevented || scope.hidden || document.querySelector('#quick-access')?.open) return;
            if(event.key==='Enter' && (event.ctrlKey||event.metaKey) && !event.shiftKey && !event.altKey && !primaryAction.disabled) {
                event.preventDefault();primaryAction.click();
            }
        }, { signal });
    }
    bindStructuredControls(scope, tool, signal, liveCalculation);
    bindToolLayout(scope, primaryAction, signal);
    updateExports();
    function clearPrivateInputs() {
        if (!privateTools.has(tool)) return;
        cancelAsync(); cancelWorker(); clearResult();
        for (const el of scope.querySelectorAll('textarea,input[type=text],input[type=password],input[type=file],input[type=url]')) el.value='';
        status();
    }
    addEventListener('pagehide',clearPrivateInputs,{signal});
    return () => {
        clearPrivateInputs();
        controller.abort();
        cancelAsync();
        cancelWorker();
        for(const el of scope.querySelectorAll('*'))feedback.get(el)?.cancel();
    };
}
