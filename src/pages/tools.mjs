import { icon } from '../lib/icons.mjs';
import { l, renderMarkup } from './localization.mjs';

export const tools = [
    ['cron', 'clock', 'systems'],
    ['cidr', 'network', 'systems'],
    ['chmod', 'lock', 'systems'],
    ['timestamp', 'calendar', 'systems'],
    ['json', 'braces', 'developer'],
    ['encode', 'code', 'developer'],
    ['hash', 'hash', 'developer'],
    ['random', 'key', 'developer'],
    ['bytes', 'server', 'systems'],
    ['transfer', 'cloud', 'systems'],
    ['base', 'hash', 'developer'],
    ['url', 'web', 'developer'],
    ['jwt', 'shield', 'developer'],
    ['text', 'braces', 'text-design'],
    ['color', 'sun', 'text-design'],
    ['ipv6', 'network', 'systems'],
    ['timer', 'clock', 'systems'],
    ['duration', 'clock', 'systems'],
    ['date-diff', 'calendar', 'systems'],
    ['csv', 'braces', 'developer'],
    ['headers', 'web', 'developer'],
    ['regex', 'code', 'developer'],
    ['vlsm', 'network', 'infrastructure'],
    ['ports', 'shield', 'infrastructure'],
    ['dns', 'network', 'infrastructure'],
    ['raid', 'server', 'infrastructure'],
    ['service', 'terminal', 'infrastructure'],
    ['journal', 'terminal', 'infrastructure'],
].map(([id, icon, category]) => ({
    id, icon, category: `categories.${category}`,
    name: l(`tools.${id}.title`), description: l(`tools.${id}.description`),
}));
const field = (label, id, control, hint = '') => `<div class="field"><label for="${id}">${label}</label>${hint ? control.replace(`id="${id}"`, `id="${id}" aria-describedby="${id}-hint"`) : control}${hint ? `<small id="${id}-hint">${hint}</small>` : ''}</div>`;
const input = (id, type = 'text', attrs = '') => `<input id="${id}" type="${type}" ${type==='text'&&attrs.includes('class="mono"')?'spellcheck="false" autocapitalize="off" autocomplete="off"':''} ${attrs}>`;
const select = (id, options, current) => `<span class="select-picker"><select id="${id}">${options.map(([v, t]) => `<option value="${v}"${String(v) === String(current) ? ' selected' : ''}>${t}</option>`).join('')}</select>${icon('chevron')}</span>`;
const fileImport = id => `<label class="file-import">${l("labels.open-utf-8-file")} <input type="file" data-import="${id}" accept="text/*,.json,.csv,.log,.txt,.yaml,.conf"></label>`;
const editorActions = id => `<div class="preset-row editor-actions"><button class="btn" type="button" data-example="${id}">${l("labels.load-example")}</button>${['json','encode-input'].includes(id)?'':`<button class="btn" type="button" data-clear-input="${id}">${l("labels.clear-input")}</button>`}${['json','encode-input','text-input'].includes(id)?fileImport(id):''}</div>`;
const text = (id, value = '', attrs = '') => `<textarea id="${id}" spellcheck="false" autocapitalize="off" autocomplete="off" ${attrs}>${value}</textarea>${['json','encode-input','text-input','hash-text','network-list'].includes(id)?editorActions(id):''}`;
const button = (id, label, primary = false) => `<button type="button" class="btn ${primary ? 'primary' : ''}" id="${id}">${label}</button>`;
const outputActions = id => `<div class="copy-actions"><button type="button" class="btn" data-copy="${id}">${l("common.copy")}</button><button type="button" class="btn" data-download="${id}" title="${l("labels.save-local-result")}">${l("common.save")}</button></div>`;
const output = (id = 'output', label = l("common.result"), big = false) => `<div class="copy-row"><h2>${label}</h2>${outputActions(id)}</div><pre class="output${big ? ' big' : ''}" id="${id}" data-empty="${l("labels.run-an-operation-to-see-the-result")}" tabindex="0"></pre>`;
const status = '<p id="status" class="status" role="status" aria-live="polite"></p>';
const panel = (a, b, help = '') => `<div class="tool-layout"><section class="panel">${a}</section><section class="panel">${b}${status}</section></div>${help ? `<details class="panel tool-help"><summary>${l("labels.how-it-works")}</summary>${help}</details>` : ''}`;
const actions = (...buttons) => `<div class="actions">${buttons.join('')}</div>`;
const advanced = (title, body) => `<details class="advanced-options"><summary>${title}</summary><div class="form-stack">${body}</div></details>`;
const networkExtras = version => {
    const v6 = version === 6;
    return `${field(l("labels.first-address"),'range-first',input('range-first','text',`class="mono" value="${v6?'2001:db8::1':'192.168.1.1'}"`))}
            ${field(l("labels.last-address"),'range-last',input('range-last','text',`class="mono" value="${v6?'2001:db8::f':'192.168.1.15'}"`))}
            ${actions(button('range-cover',l("labels.range-to-cidrs")))}
            ${field(l("labels.prefixes-to-aggregate-one-per-line"),'network-list',text('network-list',v6?'2001:db8::/65\n2001:db8:0:0:8000::/65':'192.168.1.0/25\n192.168.1.128/25'))}
            ${actions(button('aggregate',l("labels.aggregate-exact-coverage")))}
            ${field(l("labels.second-network-to-compare"),'compare-network',input('compare-network','text',`class="mono" value="${v6?'2001:db8::/65':'192.168.1.128/25'}"`))}
            ${actions(button('compare-network-run',l("labels.compare-with-input-network")),button('subtract-network',l("labels.subtract-listed-prefixes")))}<p class="hint">${l("tools.network.help.set-operations")}</p>`;
};
const checkbox = (id, label, checked = false) => `<label class="check-option"><input type="checkbox" id="${id}"${checked ? ' checked' : ''}>${label}</label>`;
const options = list => list.map(x => [x,x]);
const numeric = (id, val, min, max, step = 1) => input(id,'number',`value="${val}" min="${min}" max="${max}" step="${step}"`);
const presets = (id, values) => `<div class="preset-row" role="group" aria-label="${l("labels.common-values")}">${values.map(([value,label])=>`<button type="button" class="btn" data-fill="${id}" data-value="${value}">${label}</button>`).join('')}</div>`;
const useOutput = id => `<div class="preset-row"><button type="button" class="btn" data-use-output="${id}" disabled>${l("labels.use-result-as-input")}</button></div>`;

const cronFields = [
    {name:l("runtime.labels.minute"),min:0,max:59,initial:[0]},
    {name:l("runtime.labels.hour"),min:0,max:23,initial:[9]},
    {name:l("runtime.labels.day-of-month"),min:1,max:31,initial:[]},
    {name:l("runtime.labels.month"),min:1,max:12,initial:[],labels:[l("labels.jan"),l("labels.feb"),l("labels.mar"),l("labels.apr"),l("labels.may"),l("labels.jun"),l("labels.jul"),l("labels.aug"),l("labels.sep"),l("labels.oct"),l("labels.nov"),l("labels.dec")]},
    {name:l("runtime.labels.weekday"),min:0,max:6,initial:[1,2,3,4,5],labels:[l("labels.sun"),l("labels.mon"),l("labels.tue"),l("labels.wed"),l("labels.thu"),l("labels.fri"),l("labels.sat")]},
];
function advancedCronField(f, i) {
    const id = `cron-f${i}`;
    const choices = Array.from({length:f.max-f.min+1},(_,j)=>{
        const n=f.min+j;
        return `<label><input type="checkbox" name="${id}-values" value="${n}"${f.initial.includes(n)?' checked':''}><span>${f.labels?.[j] ?? String(n).padStart(2,'0')}</span></label>`;
    }).join('');
    return `<details class="cron-editor"><summary><span>${f.name}<small>${i===4?l("labels.value-06-sun-0-or-7"):`${f.min}–${f.max}`}</small></span><code id="${id}-summary">${f.initial.join(',')||'*'}</code></summary><div class="cron-editor-body">
    ${field(l("labels.match"),`${id}-mode`,select(`${id}-mode`,[['any',l("labels.any-value")],['values',l("labels.specific-values")],['range',l("labels.range-with-step")],['step',l("labels.every-n-values")],['custom',l("labels.custom-field")]],f.initial.length?'values':'any'))}
    <fieldset id="${id}-choices" class="field"${f.initial.length?'':' hidden'}><legend>${l(["labels.select-minute","labels.select-hour","labels.select-day-of-month","labels.select-month","labels.select-weekday"][i])}</legend><div class="actions compact"><button class="btn" type="button" data-cron-select="${i}:all">${l("labels.select-all")}</button><button class="btn" type="button" data-cron-select="${i}:none">${l("common.clear")}</button></div><div class="cron-choice-grid">${choices}</div></fieldset>
    <div class="fields-row" id="${id}-range" hidden>${field(l("labels.from"),`${id}-start`,numeric(`${id}-start`,f.min,f.min,f.max))}${field(l("labels.through"),`${id}-end`,numeric(`${id}-end`,f.max,f.min,f.max))}</div>
    <div id="${id}-step-wrap" hidden>${field(l("labels.step"),`${id}-step`,numeric(`${id}-step`,1,1,f.max-f.min+1),l("labels.a-step-restarts-within-its"))}</div>
    <div id="${id}-custom-wrap" hidden>${field(l("labels.field-expression"),`${id}-custom`,input(`${id}-custom`,'text','class="mono" value="*"'),l("tools.cron.field-syntax-note"))}</div></div></details>`;
}
function cronContent() {
    const offsets = Array.from({length:105},(_,i)=>{
        const n=-720+i*15, abs=Math.abs(n), label=n===0?'UTC':`UTC${n<0?'−':'+'}${String(Math.floor(abs/60)).padStart(2,'0')}:${String(abs%60).padStart(2,'0')}`;
        return [n,label];
    });
    const presets=[['* * * * *',l("labels.every-minute")],['*/15 * * * *',l("labels.every-15-min")],['0 9 * * 1-5',l("labels.weekdays-09-00")],['0 8,18 * * *',l("labels.twice-daily")],['0 0 1 * *',l("labels.monthly")],['0 0 29 FEB *',l("labels.leap-day")]];
    return panel(`<h2>${l("labels.schedule")}</h2><div class="form-stack">
    ${field(l("labels.editor"),'cron-mode',select('cron-mode',[['advanced',l("labels.visual-field-editor")],['minutes',l("labels.every-n-minutes")],['hours',l("labels.every-n-hours")],['daily',l("labels.every-day")],['weekly',l("labels.selected-weekdays")],['monthly',l("labels.every-month")],['custom',l("labels.raw-cron-expression")]]))}
    <div id="advanced-fields" class="cron-editors">${cronFields.map(advancedCronField).join('')}</div>
    <div id="interval-field" hidden>${field(l("labels.interval"),'cron-interval',numeric('cron-interval',5,1,59))}</div>
    <div class="fields-row" id="time-fields" hidden><div id="hour-field">${field(l("labels.hour-023"),'cron-hour',numeric('cron-hour',9,0,23))}</div><div id="minute-field">${field(l("labels.minute-059"),'cron-minute',numeric('cron-minute',0,0,59))}</div></div>
    <fieldset id="days-field" class="field" hidden><legend>${l("labels.weekdays")}</legend><div class="check-row">${[l("labels.mon"),l("labels.tue"),l("labels.wed"),l("labels.thu"),l("labels.fri"),l("labels.sat"),l("labels.sun")].map((d,i)=>`<label><input type="checkbox" name="weekday" value="${(i+1)%7}" ${i<5?'checked':''}>${d}</label>`).join('')}</div></fieldset>
    <div id="monthday-field" hidden>${field(l("runtime.labels.day-of-month"),'cron-day',numeric('cron-day',1,1,31))}</div>
    <div id="custom-field" hidden>${field(l("labels.cron-expression"),'cron-custom',input('cron-custom','text','class="mono" value="0 9 * * 1-5" maxlength="1024"'))}</div>
    <div><span class="field-label">${l("labels.presets")}</span><div class="actions compact">${presets.map(([v,l])=>`<button class="btn" type="button" data-cron="${v}">${l}</button>`).join('')}</div></div>
    <h3>${l("labels.preview-settings")}</h3>${field(l("labels.schedule-timezone-fixed-offset"),'cron-offset',select('cron-offset',offsets,0),l("labels.this-is-a-fixed-utc"))}
    ${field(l("labels.iana-timezone-optional"),'cron-zone',input('cron-zone','text','placeholder="Europe/Istanbul" maxlength="100" list="cron-zones"'),l("tools.cron.iana-timezone-note")) }<datalist id="cron-zones"></datalist>
    ${field(l("labels.start-after-utc-optional"),'cron-start',input('cron-start','datetime-local','step="1"'),l("labels.leave-empty-for-now"))}${field(l("labels.upcoming-runs"),'cron-count',select('cron-count',options([5,10,20,50]),5))}
    ${field(l("labels.optional-shell-command"),'cron-command',input('cron-command','text','placeholder="/usr/local/bin/backup.sh" maxlength="2000"'),l("tools.cron.shell-command-note"))}</div>`,
    `${output('output',l("labels.cron-expression"),true)}<div id="cron-fields" class="cron-fields"></div><p id="cron-description" class="muted"></p><h3 id="run-heading">${l("labels.upcoming-runs")}</h3><ol id="runs" class="run-list"></ol><p class="hint">${l("tools.cron.preview-timezone-note")}</p><div id="cron-line" hidden>${output('cron-line-output',l("labels.complete-crontab-line"))}</div>`,
    `<p>${l("tools.cron.help.syntax")}</p><p>${l("tools.cron.help.preview")}</p><p><a href="https://man7.org/linux/man-pages/man5/crontab.5.html" target="_blank" rel="noopener noreferrer">${l("labels.crontab-5-reference")}</a></p>`);
}
export function toolMarkup(id) {
    switch (id) {
        case 'cron': return cronContent();
        case 'cidr': return panel(`<h2>${l("labels.network-input")}</h2>${field(l("labels.input-format"),'cidr-mode',select('cidr-mode',[['cidr',l("labels.cidr-prefix")],['mask',l("labels.dotted-subnet-mask")]]))}
            ${field(l("labels.ipv4-address-prefix"), 'cidr', input('cidr', 'text', 'value="192.168.1.42/24" class="mono"'), l("labels.examples-10-0-0-0"))}<div id="cidr-examples">${presets('cidr',[['10.0.0.0/8','10.0.0.0/8'],['172.16.0.0/12','172.16.0.0/12'],['192.168.1.0/24','192.168.1.0/24'],['192.0.2.0/31','192.0.2.0/31']])}</div><div id="mask-fields" hidden>${field(l("labels.ipv4-address"),'mask-ip',input('mask-ip','text','value="192.168.1.42" class="mono"'))}
            ${field(l("runtime.labels.subnet-mask"),'mask',input('mask','text','value="255.255.255.0" class="mono"'))}</div>${actions(button('calculate', l("common.calculate"), true))}
            ${advanced(l("labels.network-operations"),`${field(l("labels.new-prefix"),'ipv4-prefix',numeric('ipv4-prefix',26,0,32))}
            ${actions(button('split-ipv4',l("labels.split-network")))}
            ${field(l("labels.address-to-check"),'ipv4-address',input('ipv4-address','text','class="mono" value="192.168.1.2"'))}
            ${actions(button('contains-ipv4',l("labels.check-membership")))}${networkExtras(4)}`)}`, `<div class="copy-row"><h2>${l("labels.network-details")}</h2>${outputActions('output')}</div><dl id="subnet-result" class="metric-list"></dl><pre class="output" id="output" tabindex="0" hidden></pre>`, `<p>${l("tools.cidr.help.addressing")}</p>`);
        case 'chmod': return panel(`<h2>${l("labels.set-permissions")}</h2>${field(l("labels.octal-mode"), 'chmod', input('chmod', 'text', 'value="755" maxlength="4" inputmode="numeric" class="mono"'), l("labels.three-or-four-octal-digits"))}${presets('chmod',[['644','644'],['755','755'],['600','600'],['700','700'],['1777','1777']])}<table class="perm-table"><thead><tr><th>${l("labels.role")}</th><th>${l("labels.read")}</th><th>${l("labels.write")}</th><th>${l("labels.execute")}</th></tr></thead><tbody>${[l("labels.owner"), l("labels.group"), l("labels.others")].map((r, i) => `<tr><th scope="row">${r}</th>${[l("labels.read"), l("labels.write"), l("labels.execute")].map((p, j) => `<td><input type="checkbox" id="perm-${i * 3 + j}" aria-label="${r} ${p}"></td>`).join('')}</tr>`).join('')}</tbody></table><fieldset class="field"><legend>${l("labels.special-permissions")}</legend><div class="check-row">${checkbox('special-0',l("labels.set-uid"))}
            ${checkbox('special-1',l("labels.set-gid"))}
            ${checkbox('special-2',l("labels.sticky-bit"))}</div></fieldset>${advanced(l("labels.symbolic-input-umask"),`${field(l("labels.ls-style-permissions"),'symbolic-input',input('symbolic-input','text','class="mono" value="-rwsr-xr-x" maxlength="10"'))}
            ${actions(button('parse-symbolic',l("labels.read-permissions")))}
            ${field(l("labels.requested-creation-mode"),'requested-mode',select('requested-mode',[['666',l("labels.value-666-files")],['777',l("labels.value-777-directories")]]))}
            ${field('Umask','umask',input('umask','text','class="mono" value="0022" maxlength="4"'))}
            ${actions(button('apply-umask',l("labels.apply-umask")))}<p class="hint">${l("tools.chmod.umask-note")}</p><h3>${l("labels.apply-a-symbolic-change")}</h3>${field(l("labels.change-expression"),'chmod-change',input('chmod-change','text','value="u+x,g-w" class="mono" maxlength="512"'))}
            ${checkbox('chmod-directory',l("labels.treat-target-as-a-directory-for-x"))}
            ${actions(button('chmod-apply',l("labels.apply-to-current-octal-mode")))}<p class="hint">${l("tools.chmod.help.symbolic")}</p>`)}`, `${output('output', l("labels.command"), true)}<dl class="metric-list"><div><dt>${l("labels.symbolic-mode")}</dt><dd id="symbolic"></dd></div><div><dt>${l("labels.explicit-mode")}</dt><dd id="explicit"></dd></div></dl><p class="hint">${l("labels.replace-filename-with-your-path")}</p>`, `<p>${l("tools.chmod.help.bits")}</p>`);
        case 'timestamp': return panel(`<h2>${l("labels.convert-a-timestamp")}</h2><div class="form-stack">${field(l("labels.direction"), 'timestamp-mode', select('timestamp-mode', [['unix', l("labels.unix-timestamp-date")], ['date', l("labels.utc-date-unix-timestamp")], ['iso',l("labels.iso-8601-with-offset-unix-timestamp")]]))}<div id="unix-fields" class="form-stack">${field(l("tools.timestamp.title"), 'timestamp', input('timestamp', 'text', 'class="mono" inputmode="numeric"'))}${presets('timestamp',[['0',l("labels.unix-epoch")]])}
            ${field(l("labels.unit"), 'timestamp-unit', select('timestamp-unit', [['seconds', l("labels.seconds")], ['milliseconds', l("labels.milliseconds")]]))}</div><div id="date-fields" hidden>${field(l("labels.date-and-time-utc"), 'timestamp-date', input('timestamp-date', 'datetime-local', 'step="1"'))}</div><div id="iso-fields" hidden>${field(l("labels.iso-date-with-timezone"),'timestamp-iso',input('timestamp-iso','text','value="2026-01-01T09:00:00+03:00" class="mono"'))}</div></div>${actions(button('now', l("labels.use-current-time")), button('calculate', l("labels.convert"), true))}
            ${advanced(l("labels.time-zone-comparison"),`${field(l("labels.iana-time-zones-one-per-line"),'timestamp-zones',text('timestamp-zones','UTC\nEurope/Istanbul\nAmerica/New_York\nAsia/Tokyo'))}
            ${actions(button('compare-zones',l("labels.compare-same-instant")))}<p class="hint">${l("tools.timestamp.timezone-note")}</p><h3>${l("labels.exact-integer-timestamp")}</h3>${field(l("labels.timestamp"),'precise-time',input('precise-time','text','class="mono" value="1767225600123456789" maxlength="33"'))}
            ${field(l("labels.unit"),'precise-unit',select('precise-unit',[['seconds',l("labels.seconds-2")],['milliseconds',l("labels.milliseconds-2")],['microseconds',l("labels.microseconds")],['nanoseconds',l("labels.nanoseconds")]],'nanoseconds'))}
            ${actions(button('precise-timestamp',l("labels.convert-without-rounding")))}`)}`, `${output('output', l("labels.converted-values"))}`, `<p>${l("tools.timestamp.help.epoch")}</p>`);
        case 'json': return panel(`<h2>${l("labels.json-input")}</h2>${field(l("labels.paste-json"), 'json', text('json', '{\n  "project": "RClone Manager",\n  "openSource": true\n}'))}${useOutput('json')}
            ${field(l("labels.indentation"),'json-indent',select('json-indent',[['2',l("labels.value-2-spaces")],['4',l("labels.value-4-spaces")],['tab',l("labels.tab")]]))}
            ${checkbox('json-sort',l("labels.sort-keys-normalizes-json-numbers-and-escapes"))}
            ${actions(button('format', l("labels.format"), true), button('minify', l("labels.minify")), button('validate',l("labels.validate")), button('clear', l("common.clear")))}<details class="advanced-options"><summary>${l("labels.precision-json-pointer")}</summary><div class="form-stack">${field(l("labels.pointer"),'json-pointer',input('json-pointer','text','class="mono" placeholder="/project"'),l("tools.json.pointer-note"))}
            ${actions(button('resolve-pointer',l("labels.resolve-pointer")),button('json-inspect',l("labels.inspect-structure")))}<h3>${l("labels.format-without-sorting")}</h3><p class="hint">${l("tools.json.lossless-note")}</p>${actions(button('lossless-format',l("labels.format-exactly")),button('lossless-minify',l("labels.minify-exactly")))}</div></details>`, `${output('output', l("labels.formatted-json"))}<p class="hint">${l("tools.json.help.formatting-legacy")}</p>`, `<p>${l("tools.json.help.processing")}</p>`);
        case 'encode': return panel(`<h2>${l("labels.text-input")}</h2><div class="form-stack">${field(l("labels.operation"), 'encode-mode', select('encode-mode', [['b64e', l("labels.base64-encode")], ['b64d', l("labels.base64-decode-utf-8")], ['urle', l("labels.url-component-encode")], ['urld', l("labels.url-component-decode")],['b64ue',l("labels.base64url-encode")],['b64ud',l("labels.base64url-decode")],['forme',l("labels.form-url-encode")],['formd',l("labels.form-url-decode")],['hexe',l("labels.utf-8-to-hex")],['hexd',l("labels.hex-to-utf-8")],['b64hex',l("labels.base64-to-binary-hex")],['hexb64',l("labels.binary-hex-to-base64")],['htmle',l("labels.escape-html")],['htmld',l("labels.unescape-xml-and-numeric-entities")],['base32_encode',l("labels.base32-encode")],['base32_decode',l("labels.base32-decode")],['base32hex_encode',l("labels.base32hex-encode")],['base32hex_decode',l("labels.base32hex-decode")],['nfc','Unicode NFC'],['nfd','Unicode NFD'],['nfkc','Unicode NFKC'],['nfkd','Unicode NFKD'],['literal_javascript',l("labels.javascript-string-literal")],['literal_python',l("labels.python-string-literal")],['literal_rust',l("labels.rust-string-literal")],['literal_go',l("labels.go-string-literal")]]))}
            ${field(l("labels.text"), 'encode-input', text('encode-input', 'Hello, world!'))}${useOutput('encode-input')}</div>${actions(button('calculate', l("labels.convert"), true), button('reverse-encode', l("labels.reverse-conversion")), button('clear', l("common.clear")))}`, `${output('output', l("labels.converted-text"))}<p class="hint">${l("labels.base64-is-an-encoding-not-encryption")}</p><p class="hint">${l("tools.text.source-literal-note")}</p>`, `<p>${l("tools.encode.help.encoding")}</p>`);
        case 'hash': return panel(`<h2>${l("labels.hash-input")}</h2><div class="form-stack">${field(l("labels.algorithm"), 'hash-mode', select('hash-mode', [['SHA-256', 'SHA-256'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512'], ['SHA-1', l("labels.sha-1-legacy")]]))}
            ${field(l("labels.input-source"),'hash-source',select('hash-source',[['text',l("labels.text")],['file',l("labels.file")]]))}
            ${field(l("labels.text"), 'hash-text', text('hash-text', 'Hello, world!'))}
            ${field(l("labels.file"), 'hash-file', input('hash-file', 'file'), l("tools.hash.file-limit-note"))}
            ${field(l("labels.expected-digest-optional"),'hash-expected',input('hash-expected','text',("class=\"mono\" placeholder=\""+l("labels.paste-trusted-hex-digest")+"\"")))}</div>${actions(button('calculate', l("labels.generate-hash"), true),button('hash-all',l("labels.all-sha-2-digests")), button('clear-file', l("labels.clear-file")))}
            ${advanced(l("labels.hmac-message-authentication"),`${field(l("labels.key-format"),'hmac-encoding',select('hmac-encoding',[['utf8',l("labels.utf-8-text")],['hex',l("labels.hex-bytes")]]))}
            ${field(l("labels.secret-key"),'hmac-key',input('hmac-key','password','autocomplete="off" spellcheck="false" maxlength="8192"'))}
            ${actions(button('hmac',l("labels.compute-hmac")),button('clear-key',l("labels.clear-secret")))}<p class="hint">${l("tools.hash.help.hmac")}</p>`)}`, `${output('output', l("labels.hex-digest"))}<p class="hint">${l("tools.hash.help.algorithms")}</p>`, `<p>${l("tools.hash.help.integrity")}</p>`);
        case 'random': return panel(`<h2>${l("labels.password-settings")}</h2><div class="form-stack">${field(l("labels.length-8128"), 'password-length', input('password-length', 'number', 'min="8" max="128" value="24"'))}${presets('password-length',[['16','16'],['24','24'],['32','32'],['64','64']])}<fieldset class="field"><legend>${l("labels.character-groups")}</legend><div class="check-row">${[['lower', l("labels.lowercase")], ['upper', l("labels.uppercase")], ['number', l("labels.numbers")], ['symbol', l("labels.symbols")]].map(([v, l]) => `<label><input type="checkbox" name="password-group" value="${v}" checked>${l}</label>`).join('')}</div></fieldset></div>${checkbox('password-ambiguous',l("labels.exclude-ambiguous-characters-0-o"))}
            ${field(l("labels.number-of-passwords"),'password-count',numeric('password-count',1,1,20))}
            ${actions(button('calculate', l("labels.generate-password"), true))}<h3>UUID v4</h3>${actions(button('uuid', l("labels.generate-uuid")))}
            ${advanced(l("labels.tokens-and-time-ordered-identifiers"),`${field(l("labels.random-bytes"),'token-length',numeric('token-length',32,16,128))}
            ${field(l("labels.encoding"),'token-encoding',select('token-encoding',[['hex','Hex'],['base64url',l("labels.base64url-no-padding")]]))}
            ${actions(button('random-token',l("labels.generate-token")),button('uuid-v7',l("labels.generate-uuid-v7")))}<p class="hint">${l("tools.random.help.uuid-v7")}</p><h3>${l("labels.inspect-a-uuid")}</h3>${field('UUID','uuid-inspect',input('uuid-inspect','text','class="mono" value="01890abc-def0-7000-8000-000000000000" maxlength="36"'))}
            ${actions(button('inspect-uuid',l("labels.inspect-identifier")))}`)}`, `${output('output', l("labels.password-or-uuid"))}<p class="hint">${l("tools.random.secret-note")}</p>`, `<p>${l("tools.random.help.passwords")}</p>`);
        case 'bytes': return panel(`<h2>${l("labels.data-size")}</h2>${field(l("labels.amount"), 'amount', input('amount', 'number', 'value="1" min="0" step="any"'))}${presets('amount',[['1','1'],['100','100'],['1024','1024']])}
            ${field(l("labels.unit"), 'unit', select('unit', options(['B','bit','kB','MB','GB','TB','PB','KiB','MiB','GiB','TiB','PiB'])))}
            ${actions(button('calculate', l("labels.convert"), true))}
            ${advanced(l("labels.exact-decimal-conversion"),`${field(l("labels.exact-value-in-selected-unit"),'exact-bytes',input('exact-bytes','text','class="mono" value="9007199254740993" maxlength="100"'))}
            ${actions(button('convert-exact-bytes',l("labels.convert-exactly")))}<p class="hint">${l("tools.base.exact-output-note")}</p><h3>${l("labels.storage-block-alignment")}</h3>${field(l("labels.block-size-bytes"),'block-size',numeric('block-size',4096,1,1073741824))}
            ${actions(button('align-blocks',l("labels.align-exact-value-to-blocks")))}<p class="hint">${l("tools.bytes.alignment-note")}</p>`)}`, output(), ("<p>"+l("tools.bytes.unit-note")+"</p>"));
        case 'transfer': return panel(`<h2>${l("labels.transfer-details")}</h2>${field(l("labels.calculation-mode"),'transfer-mode',select('transfer-mode',[['duration',l("labels.transfer-duration")],['required-rate',l("labels.required-speed")],['max-size',l("labels.maximum-size")]]))}${field(l("labels.file-size"), 'amount', input('amount', 'number', 'value="10" min="0" step="any"'))}${presets('amount',[['1','1'],['10','10'],['100','100']])}
            ${field(l("labels.size-unit"), 'unit', select('unit', ['GB', 'MB', 'GiB', 'MiB', 'TB', 'TiB', 'B'].map(u => [u, u])))}
            ${field(l("labels.connection-speed"), 'rate', input('rate', 'number', 'value="100" min="0" step="any"'))}
            ${field(l("labels.speed-unit"), 'rate-unit', select('rate-unit', ['Mbps', 'Gbps', 'MB/s', 'MiB/s'].map(u => [u, u])))}
            ${field(l("labels.effective-bandwidth"),'efficiency',numeric('efficiency',100,1,100,'any'),l("labels.accounts-for-overhead-and-congestion"))}
            ${field(l("labels.parallel-streams"),'streams',numeric('streams',1,1,128),l("labels.shows-an-equal-share-of"))}
            ${actions(button('calculate', l("labels.estimate"), true))}
            ${field(l("labels.time-budget-seconds"),'transfer-seconds',numeric('transfer-seconds',600,1,31536000,'any'))}
            ${advanced(l("labels.capacity-planning"),`<h3>${l("labels.bandwidth-delay-product")}</h3>${field(l("labels.round-trip-time-ms"),'transfer-rtt',numeric('transfer-rtt',40,0.001,100000,0.001))}
            ${field(l("labels.tcp-window-per-stream-kib"),'transfer-window',numeric('transfer-window',256,0.001,100000000,0.001))}
            ${actions(button('transfer-window-run',l("labels.estimate-window-limit")))}<p class="hint">${l("tools.transfer.help.capacity")}</p>`)}`, output(), ("<p>"+l("tools.transfer.help.efficiency")+"</p>"));
        case 'base': return panel(`<h2>${l("labels.integer-input")}</h2>${field(l("labels.input-base"), 'base', select('base', [['10', l("labels.decimal")], ['2', l("labels.binary")], ['8', l("labels.octal")], ['16', l("labels.hexadecimal")]]))}
            ${field(l("labels.value"), 'amount', input('amount', 'text', 'value="255" class="mono" maxlength="256"'))}
            ${field(l("labels.twos-complement-width-optional"),'base-width',select('base-width',[[0,l("labels.none")],[8,l("labels.value-8-bits")],[16,l("labels.value-16-bits")],[32,l("labels.value-32-bits")],[64,l("labels.value-64-bits")]]))}
            ${actions(button('calculate', l("labels.convert"), true))}
            ${advanced(l("labels.arbitrary-radix-236"),`${field(l("labels.source-radix"),'radix-from',numeric('radix-from',36,2,36))}
            ${field(l("labels.target-radix"),'radix-to',numeric('radix-to',10,2,36))}
            ${field(l("labels.digits"),'radix-value',input('radix-value','text','class="mono" value="ZZ" maxlength="257"'))}
            ${actions(button('convert-radix',l("labels.convert-radix")))}<h3>${l("labels.bit-pattern-byte-order")}</h3>${field(l("labels.width"),'bits-width',select('bits-width',options([8,16,32,64]),32))}
            ${actions(button('inspect-bits',l("labels.inspect-main-value")))}<p class="hint">${l("tools.base.bit-pattern-note")}</p>`)}`, output(), ("<p>"+l("tools.base.radix-note")+"</p>"));
        case 'url': return panel(`<h2>${l("labels.url-input")}</h2>${field(l("labels.http-s-url"), 'text-input', text('text-input', 'https://example.org/search?q=hello+world'))}
            ${field(l("labels.query-parameters-to-append-optional"),'url-params',text('url-params','','placeholder="key=value&#10;tag=example"'))}
            ${actions(button('calculate', l("labels.inspect"), true),button('build-url',l("labels.append-parameters")))}
            ${advanced(l("labels.clean-and-normalize-url"),`${field(l("labels.query-names-to-remove-one-per-line"),'url-remove',text('url-remove','utm_source\nutm_medium\nutm_campaign'))}
            ${checkbox('url-sort',l("labels.sort-remaining-query-names"))}
            ${checkbox('url-drop-fragment',l("labels.remove-fragment"),true)}
            ${actions(button('clean-url',l("labels.clean-url")))}<p class="hint">${l("tools.url.clean-note")}</p><h3>${l("labels.compare-origins")}</h3>${field(l("labels.second-url"),'url-compare',input('url-compare','text','class="mono" value="https://example.org:443/other"'))}
            ${actions(button('compare-url',l("labels.compare-urls")))}`)}`, output(), ("<p>"+l("tools.url.help.inspection")+"</p>"));
        case 'jwt': return panel(`<h2>${l("labels.jwt-input")}</h2>${field(l("labels.token"), 'text-input', text('text-input', 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJleGFtcGxlIn0.'))}
            ${field(l("labels.evaluate-time-claims-at-utc-optional"),'jwt-time',input('jwt-time','datetime-local','step="1"'))}
            ${actions(button('calculate', l("labels.decode"), true))}
            ${advanced(l("labels.verify-local-hmac-signature"),`${field(l("labels.expected-algorithm"),'jwt-algorithm',select('jwt-algorithm',options(['HS256','HS384','HS512'])))}
            ${field(l("labels.secret-key-hexadecimal-bytes"),'jwt-key',input('jwt-key','password','autocomplete="off" spellcheck="false" maxlength="8192"'))}
            ${field(l("labels.expected-issuer-optional"),'jwt-issuer',input('jwt-issuer','text','maxlength="2048"'))}
            ${field(l("labels.expected-audience-optional"),'jwt-audience',input('jwt-audience','text','maxlength="2048"'))}
            ${field(l("labels.clock-tolerance-seconds"),'jwt-leeway',numeric('jwt-leeway',0,0,300))}
            ${checkbox('jwt-expiry',l("labels.require-expiration-claim"),true)}
            ${actions(button('verify-jwt',l("labels.verify-hmac")),button('clear-jwt-key',l("labels.clear-secret")))}<p class="hint">${l("tools.jwt.help.hmac")}</p>`)}`, output(), ("<p>"+l("tools.jwt.help.decode")+"</p>"));
        case 'text': return panel(`<h2>${l("labels.text-input")}</h2>${field(l("labels.text"), 'text-input', text('text-input', 'Hello, world!'))}
            ${field(l("labels.transform-text"),'text-operation',select('text-operation',[['upper',l("labels.uppercase")],['lower',l("labels.lowercase")],['trim',l("labels.trim-each-line")],['unique',l("labels.remove-duplicate-lines")],['sort',l("labels.sort-lines")],['reverse',l("labels.reverse-code-points")],['reverse_graphemes',l("labels.reverse-grapheme-clusters")],['lf',l("labels.lf-line-endings")],['crlf',l("labels.crlf-line-endings")],['strip_bom',l("labels.strip-leading-bom")],['trim_end',l("labels.trim-line-ends")],['sort_descending',l("labels.sort-descending")],['nfc','Unicode NFC'],['nfd','Unicode NFD'],['nfkc','Unicode NFKC'],['nfkd','Unicode NFKD']]))}
            ${actions(button('calculate', l("labels.count"), true),button('transform',l("labels.transform")),button('unicode-inspect',l("labels.inspect-unicode")))}
            ${actions(button('text-frequency',l("labels.character-frequency")))}${advanced(l("labels.language-aware-text"),`${field(l("labels.text-language"),'text-locale',select('text-locale',[['en','English'],['tr','Türkçe'],['de','Deutsch'],['fr','Français'],['es','Español'],['az','Azərbaycanca'],['lt','Lietuvių'],['el','Ελληνικά'],['ja','日本語'],['zh','中文'],['ko','한국어'],['ar','العربية']]))}${actions(button('locale-upper',l("labels.locale-aware-uppercase")),button('locale-lower',l("labels.locale-aware-lowercase")),button('locale-sort',l("labels.locale-aware-sort")),button('locale-words',l("labels.count-language-aware-words")))}<p class="hint">${l("tools.text.locale-note")}</p>`)}`, output(), ("<p>"+l("tools.text.help.statistics")+"</p>"));
        case 'color': return panel(`<h2>${l("labels.color-input")}</h2>${field(l("labels.input-format"),'color-model',select('color-model',[['hex','HEX'],['rgb','RGB (r, g, b)'],['hsl','HSL (h, s, l)'],['oklab',l("labels.oklab-l-a-b")],['oklch',l("labels.oklch-l-c-h")]]))}
            ${field(l("labels.color"),'text-input',input('text-input','text','value="#3584e4" class="mono"'))}
            ${field(l("labels.compare-with-hex-color"),'contrast-color',input('contrast-color','text','value="#ffffff" class="mono" maxlength="7"'))}
            <div class="inline-fields">${field(l("labels.choose-foreground-color"),'color-pick',input('color-pick','color','value="#3584e4"'))}${field(l("labels.choose-background-color"),'contrast-pick',input('contrast-pick','color','value="#ffffff"'))}</div>${actions(button('calculate',l("labels.convert-compare"),true))}<p class="hint">${l("tools.color.help.perceptual")}</p>
            ${advanced(l("labels.perceptual-color-spaces"),`${actions(button('perceptual-color',l("labels.export-oklab-and-oklch")))}<p class="hint">${l("tools.color.perceptual-note")}</p>`)}${advanced(l("labels.alpha-compositing"),`${field(l("labels.foreground-opacity"),'color-opacity',numeric('color-opacity',50,0,100,1))}
            ${actions(button('color-composite',l("labels.composite-over-comparison-color")))}<p class="hint">${l("tools.color.composite-note")}</p>`)}`, `<div id="swatch" class="color-swatch" aria-hidden="true"></div><div id="contrast-sample" class="contrast-sample">${l("labels.sample-text-aa")}</div>${output()}`, ("<p>"+l("tools.color.help.models")+"</p>"));
        case 'ipv6': return panel(`<h2>${l("labels.network-input")}</h2>${field(l("labels.ipv6-address-prefix"),'text-input',input('text-input','text','value="2001:db8:abcd::1234/64" class="mono"'))}${presets('text-input',[['2001:db8::/32','2001:db8::/32'],['2001:db8:abcd::/48','2001:db8:abcd::/48'],['2001:db8:abcd::/64','2001:db8:abcd::/64'],['2001:db8::1/128','2001:db8::1/128']])}
            ${actions(button('calculate',l("common.calculate"),true))}<details class="advanced-options"><summary>${l("labels.network-operations")}</summary><div class="form-stack">${actions(button('inspect-ipv6',l("labels.canonical-form-reverse-dns")))}
            ${field(l("labels.new-prefix"),'ipv6-prefix',numeric('ipv6-prefix',66,0,128))}
            ${actions(button('split-ipv6',l("labels.split-network")))}
            ${field(l("labels.address-to-check"),'ipv6-address',input('ipv6-address','text','class="mono" value="2001:db8:abcd::1"'))}
            ${actions(button('contains-ipv6',l("labels.check-membership")))}${networkExtras(6)}</div></details>`,output(),("<p>"+l("tools.ipv6.help.addressing")+"</p>"));
        case 'timer': return panel(`<h2>${l("labels.timer-settings")}</h2>${field(l("labels.timer-mode"),'timer-mode',select('timer-mode',[['calendar',l("labels.calendar-timer")],['monotonic',l("labels.monotonic-timer")]]))}${field(l("labels.existing-service-name"),'timer-service',input('timer-service','text','value="backup.service" class="mono"'))}
            <div id="timer-calendar-fields">${field(l("labels.schedule"),'timer-schedule',select('timer-schedule',[['daily',l("labels.daily")],['weekdays',l("labels.weekdays-2")],['weekly',l("labels.weekly")],['monthly',l("labels.monthly-2")],['yearly',l("labels.yearly")]]))}
            ${field(l("labels.time-local-system-clock"),'timer-time',input('timer-time','time','value="09:00"'))}${presets('timer-time',[['00:00','00:00'],['06:00','06:00'],['09:00','09:00'],['18:00','18:00']])}
            ${checkbox('timer-persistent',l("labels.catch-up-after-downtime"),true)}</div>
            ${field(l("labels.randomized-delay-seconds"),'timer-delay',numeric('timer-delay',0,0,86400))}
            ${actions(button('calculate',l("labels.generate-timer"),true))}
            <div id="timer-monotonic-fields">${field(l("labels.after-boot-seconds"),'timer-boot',numeric('timer-boot',60,1,31536000))}
            ${field(l("labels.repeat-after-last-activation-seconds-0-off"),'timer-repeat',numeric('timer-repeat',3600,0,31536000))}
            ${field(l("labels.accuracy-window-seconds"),'timer-accuracy',numeric('timer-accuracy',60,1,86400))}
            <p class="hint">${l("tools.timer.monotonic-note")}</p></div><div id="timer-calendar-precision">${advanced(l("labels.calendar-precision"),`${field(l("labels.iana-timezone-optional"),'timer-zone',input('timer-zone','text','placeholder="Europe/Istanbul" maxlength="100"'))}
            ${field(l("labels.calendar-accuracy-seconds-optional"),'timer-calendar-accuracy',input('timer-calendar-accuracy','number','min="1" max="86400" step="1"'))}<p class="hint">${l("tools.timer.accuracy-note")}</p>`)}</div>`,`${output()}<p class="hint">${l("tools.timer.help.install")}</p>`,("<p>"+l("tools.timer.help.calendar")+"</p>"));
        case 'duration': return panel(`<h2>${l("labels.duration")}</h2>${field(l("labels.amount"),'amount',input('amount','number','value="90" min="0" step="any"'))}${presets('amount',[['1','1'],['60','60'],['90','90'],['3600','3600']])}
            ${field(l("labels.unit"),'unit',select('unit',[['ms',l("labels.milliseconds")],['s',l("labels.seconds")],['min',l("labels.minutes")],['h',l("labels.hours")],['d',l("labels.days")],['w',l("labels.weeks")]],'min'))}
            ${actions(button('calculate',l("labels.convert"),true))}<details class="advanced-options"><summary>${l("labels.exact-duration")}</summary><div class="form-stack">${field(l("labels.input-format"),'duration-exact-mode',select('duration-exact-mode',[['iso',l("labels.iso-elapsed-duration")],['clock',l("labels.clock-notation")],['nanoseconds',l("labels.integer-nanoseconds")],['units',l("labels.compound-elapsed-units")]]))}
            ${field(l("labels.exact-value"),'duration-exact-value',input('duration-exact-value','text','class="mono" value="P1DT2H3M4.5S"'))}
            ${actions(button('exact-duration',l("labels.convert-exactly")))}</div></details>`,output(),("<p>"+l("tools.duration.help.units")+"</p>"));
        case 'date-diff': return panel(`<h2>${l("labels.time-range")}</h2>${field(l("labels.start-utc"),'date-start',input('date-start','datetime-local','value="2026-01-01T00:00" step="1"'))}
            ${field(l("labels.end-utc"),'date-end',input('date-end','datetime-local','value="2026-01-02T12:00" step="1"'))}<div class="preset-row"><button type="button" class="btn" data-date-days="1">${l("labels.last-24-hours")}</button><button type="button" class="btn" data-date-days="7">${l("labels.last-7-days")}</button><button type="button" class="btn" data-date-days="30">${l("labels.last-30-days")}</button></div>
            ${actions(button('calculate',l("common.calculate"),true))}<details class="advanced-options"><summary>${l("labels.calendar-business-days")}</summary><div class="form-stack">${field(l("labels.first-date"),'calendar-start',input('calendar-start','date','value="2026-01-01"'))}
            ${field(l("labels.second-date"),'calendar-end',input('calendar-end','date','value="2026-01-05"'))}
            ${checkbox('calendar-inclusive',l("labels.include-both-endpoints"))}
            ${field(l("labels.holidays-to-exclude-one-yyyy"),'calendar-holidays',text('calendar-holidays',''))}<fieldset class="field"><legend>${l("labels.working-weekdays")}</legend><div class="check-row">${[l("labels.sun"),l("labels.mon"),l("labels.tue"),l("labels.wed"),l("labels.thu"),l("labels.fri"),l("labels.sat")].map((day,i)=>`<label><input type="checkbox" name="workday" value="${i}" ${i>0&&i<6?'checked':''}>${day}</label>`).join('')}</div></fieldset>${actions(button('calendar-days',l("labels.calendar-days")),button('business-days',l("labels.business-days")))}</div></details>`,output(),("<p>"+l("tools.date-diff.help.calculation")+"</p>"));
        case 'csv': return panel(`<h2>${l("labels.tabular-data")}</h2>${field(l("labels.direction"),'csv-mode',select('csv-mode',[['csv',l("labels.csv-to-json")],['json',l("labels.json-to-csv")]]))}
            ${field(l("labels.delimiter"),'csv-delimiter',select('csv-delimiter',[[',',l("labels.comma")],[';',l("labels.semicolon")],['tab',l("labels.tab")]]))}
            ${field(l("common.input"),'text-input',text('text-input','name,language\nrcman,Rust\n"RClone Manager",TypeScript'))}
            ${checkbox('csv-neutralize',l("tools.csv.formula-protection"), true)}
            ${actions(button('calculate',l("labels.convert"),true),button('detect-delimiter',l("labels.detect-csv-delimiter")))}`,output(),("<p>"+l("tools.csv.help.conversion")+"</p>"));
        case 'headers': return panel(`<h2>${l("labels.http-headers")}</h2>${field(l("labels.paste-request-or-response-headers"),'text-input',text('text-input','HTTP/1.1 200 OK\nContent-Type: application/json\nCache-Control: no-cache\nSet-Cookie: session=example\nSet-Cookie: theme=dark'))}
            ${checkbox('headers-hide',l("labels.hide-sensitive-header-values"),true)}
            ${actions(button('calculate',l("labels.inspect"),true),button('analyze-headers',l("labels.analyze-cache-security-headers")))}`,output(),("<p>"+l("tools.headers.help.parsing")+"</p>"));
        case 'regex': return panel(`<h2>${l("labels.regular-expression")}</h2>${field(l("labels.pattern"),'regex-pattern',input('regex-pattern','text','value="(\\w+)=(\\d+)" class="mono" maxlength="500"'))}
            ${field(l("labels.flags"),'regex-flags',input('regex-flags','text','value="gi" maxlength="6" class="mono"'),l("labels.javascript-flags-g-i-m"))}<fieldset class="field"><legend>${l("labels.match-options")}</legend><div class="check-row">${[['g',l("labels.global")],['i',l("labels.ignore-case")],['m',l("labels.multiline")],['s',l("labels.dot-matches-newline")],['u',l("labels.unicode")],['y',l("labels.sticky")]].map(([flag,label])=>`<label><input type="checkbox" data-regex-flag value="${flag}">${label}</label>`).join('')}</div></fieldset>
            ${field(l("labels.test-text"),'text-input',text('text-input','count=42\nsize=1024'))}
            ${field(l("labels.operation"),'regex-operation',select('regex-operation',[['match',l("labels.find-matches")],['match-json',l("labels.structured-matches-json")],['replace',l("labels.replace-with-literal-text")],['split',l("labels.split-into-json-array")],['test-lines',l("labels.test-each-line-independently")]]))}<div id="regex-replacement-wrap" hidden>${field(l("labels.literal-replacement"),'regex-replacement',input('regex-replacement','text','maxlength="500" value="[value]"'))}</div>${actions(button('calculate',l("labels.run-expression"),true),button('cancel-regex',l("common.cancel")))}`,output(),("<p>"+l("tools.regex.help.limits")+"</p><p>"+l("tools.regex.help.structured-matches")+"</p>"));
        case 'vlsm': return panel(`<h2>${l("labels.address-plan")}</h2>${field(l("labels.parent-network"),'vlsm-network',input('vlsm-network','text','value="192.168.10.0/24" class="mono" maxlength="32"'))}
            ${field(l("labels.subnet-requests-name-hosts"),'vlsm-requests',text('vlsm-requests','Office: 100\nLab: 50\nManagement: 20\nUplink: 2','rows="6" maxlength="16000"'),l("labels.one-named-request-per-line"))}<div class="inline-fields">${field(l("labels.subnet-name"),'vlsm-name',input('vlsm-name','text','required pattern="[^:]+" maxlength="64" placeholder="Office"'))}${field(l("labels.hosts"),'vlsm-hosts',input('vlsm-hosts','number','required min="1" max="4294967294" step="1" placeholder="50"'))}</div>${actions(button('vlsm-add',l("labels.add-subnet-request")))}
            ${checkbox('vlsm-p2p',l("labels.use-31-only-for-two"))}
            ${field(l("labels.output-format"),'vlsm-format',select('vlsm-format',[['text',l("labels.readable-plan")],['json',l("labels.structured-json")]]))}
            ${actions(button('calculate',l("labels.plan-subnets"),true))}`,output(),("<p>"+l("tools.vlsm.help.allocation")+"</p>"));
        case 'ports': return panel(`<h2>${l("labels.compare-port-sets")}</h2>${field(l("labels.protocol-label"),'port-protocol',select('port-protocol',options(['TCP','UDP','SCTP']),'TCP'))}
            ${field(l("labels.set-a-existing-ports"),'ports-a',text('ports-a','22, 80, 443, 8000-8010','rows="4" maxlength="12000"'))}
            ${field(l("labels.set-b-proposed-ports"),'ports-b',text('ports-b','443, 8080, 8005-8015','rows="4" maxlength="12000"'),l("labels.ports-165535-use-commas-or"))}${presets('ports-b',[['80, 443','HTTP / HTTPS'],['22','SSH'],['53','DNS'],['25, 465, 587, 993',l("labels.mail")]])}
            ${actions(button('calculate',l("labels.compare-sets"),true),button('nft-ports',l("labels.nftables-set-from-b")))}`,output(),("<p>"+l("tools.ports.help.comparison")+"</p>"));
        case 'dns': return panel(`<h2>${l("labels.dns-record")}</h2>${field(l("labels.record-type"),'dns-type',select('dns-type',options(['A','AAAA','CNAME','NS','MX','PTR','TXT','SRV']),'A'))}
            ${field(l("labels.owner-name-ip-address-for-ptr"),'dns-owner',input('dns-owner','text','value="app.example.org" maxlength="254" class="mono"'))}
            ${field(l("labels.record-value-or-target"),'dns-value',input('dns-value','text','value="192.0.2.10" maxlength="1024" class="mono"'))}${actions(button('dns-example',l("labels.load-record-example")))}
            ${field(l("labels.ttl-in-seconds"),'dns-ttl',numeric('dns-ttl',3600,0,2147483647))}${presets('dns-ttl',[['60','60 s'],['300','300 s'],['3600','1 h'],['86400','24 h']])}<div id="dns-priority-wrap" hidden>${field(l("labels.mx-preference-srv-priority"),'dns-priority',numeric('dns-priority',10,0,65535))}</div><div id="dns-srv-wrap" hidden>${field(l("labels.srv-weight"),'dns-weight',numeric('dns-weight',0,0,65535))}
            ${field(l("labels.srv-port"),'dns-port',numeric('dns-port',443,0,65535))}</div>${actions(button('calculate',l("labels.build-record"),true))}`,output(),("<p>"+l("tools.dns.help.record")+"</p>"));
        case 'raid': return panel(`<h2>${l("labels.storage-layout")}</h2>${field(l("labels.raid-level"),'raid-level',select('raid-level',[['0',l("labels.raid-0-stripe")],['1',l("labels.raid-1-mirror")],['5',l("labels.raid-5-single-parity")],['6',l("labels.raid-6-double-parity")],['10',l("labels.raid-10-mirrored-pairs")]],'5'))}
            ${field(l("labels.drive-capacities-active-drives"),'raid-drives',text('raid-drives','4\n4\n6\n6','rows="5" maxlength="4000"'),l("labels.one-capacity-per-line-all"))}${presets('raid-drives',[['4&#10;4','2 × 4'],['4&#10;4&#10;4&#10;4','4 × 4'],['8&#10;8&#10;8&#10;8&#10;8&#10;8','6 × 8']])}
            ${field(l("labels.capacity-unit"),'raid-unit',select('raid-unit',options(['GB','TB','GiB','TiB']),'TB'))}
            ${actions(button('calculate',l("labels.estimate-capacity"),true))}
            ${advanced(l("labels.spare-drives-capacity-reservation"),`${field(l("labels.hot-spares-last-drives-in-list"),'raid-spares',numeric('raid-spares',0,0,62))}
            ${field(l("labels.reserve-usable-capacity"),'raid-reserve',numeric('raid-reserve',0,0,99))}<p class="hint">${l("tools.raid.help.spares")}</p>`)}`,output(),("<p>"+l("tools.raid.help.capacity")+"</p>"));
        case 'service': return panel(`<h2>${l("labels.service-configuration")}</h2>${field(l("labels.description"),'service-description',input('service-description','text','value="Nightly backup agent" maxlength="160"'))}
            ${field(l("labels.executable-path"),'service-exec',input('service-exec','text','value="/usr/local/bin/backup-agent" class="mono" maxlength="512"'))}
            ${field(l("labels.literal-arguments-one-per-line"),'service-args',text('service-args','--config\n/etc/backup-agent/config.toml','rows="4" maxlength="16000"'))}
            ${field(l("labels.existing-non-root-user"),'service-user',input('service-user','text','value="backup" maxlength="32" class="mono"'))}
            ${field(l("labels.working-directory-optional"),'service-dir',input('service-dir','text','value="/var/lib/backup-agent" class="mono" maxlength="512"'))}
            ${field(l("labels.restart-policy"),'service-restart',select('service-restart',options(['no','on-failure','always']),'on-failure'))}
            ${field(l("labels.restart-delay-seconds"),'service-delay',numeric('service-delay',5,0,3600))}${presets('service-delay',[['0','0 s'],['5','5 s'],['30','30 s'],['60','60 s']])}
            ${checkbox('service-harden',l("labels.enable-filesystem-and-privilege-hardening"),true)}
            ${actions(button('calculate',l("labels.generate-unit"),true))}
            ${advanced(l("labels.execution-filesystem-access"),`${field(l("labels.service-type"),'service-type',select('service-type',options(['exec','simple','oneshot'])))}
            ${checkbox('service-online',l("labels.wait-for-network-online-target"))}
            ${checkbox('service-remain',l("labels.remain-active-after-oneshot-exits"))}
            ${field(l("labels.writable-absolute-paths-one-per-line"),'service-writable',text('service-writable','','placeholder="/var/lib/backup-agent" maxlength="4096"'))}<p class="hint">${l("tools.service.help.oneshot")}</p>`)}`,output(),("<p>"+l("tools.service.help.unit")+"</p>"));
        case 'journal': return panel(`<h2>${l("labels.journal-filters")}</h2>${field(l("labels.unit-names-space-separated"),'journal-unit',input('journal-unit','text','value="sshd.service" class="mono" maxlength="2048"'))}
            ${field(l("labels.priority-and-more-urgent"),'journal-priority',select('journal-priority',[['',l("labels.all-priorities")],['emerg',l("labels.emergency-emerg")],['alert',l("labels.alert-alert")],['crit',l("labels.critical-crit")],['err',l("labels.error-err")],['warning',l("labels.warning-warning")],['notice',l("labels.notice-notice")],['info',l("labels.information-info")],['debug',l("labels.debug-debug")]],'warning'))}
            ${field(l("labels.boot"),'journal-boot-choice',select('journal-boot-choice',[['0',l("labels.current-boot")],['-1',l("labels.previous-boot")],['-2',l("labels.two-boots-ago")],['all',l("labels.all-boots")],['custom',l("labels.custom-boot-index")]],'0'))}
            <div id="journal-boot-manual" hidden>${field(l("labels.boot-index-0-1-2-or-all"),'journal-boot',input('journal-boot','text','value="0" maxlength="5"'))}</div>
            ${field(l("labels.time-range"),'journal-range',select('journal-range',[['all',l("labels.all-time")],['today',l("labels.today")],['yesterday',l("labels.yesterday")],['quarter',l("labels.last-15-minutes")],['hour',l("labels.last-hour")],['day',l("labels.last-24-hours")],['week',l("labels.last-7-days")],['custom',l("labels.choose-dates-and-times")],['manual',l("labels.manual-journalctl-expression")]],'today'))}
            <div id="journal-custom-range" hidden><div class="inline-fields">${field(l("labels.since-optional"),'journal-start',input('journal-start','datetime-local','step="1"'))}${field(l("labels.until-optional"),'journal-end',input('journal-end','datetime-local','step="1"'))}</div><p class="hint">${l("tools.journal.target-clock-note")}</p></div>
            <div id="journal-manual-range" hidden>${field(l("labels.since-optional"),'journal-since',input('journal-since','text','placeholder="today, -2h, 2026-01-01" maxlength="128" class="mono"'))}${field(l("labels.until-optional"),'journal-until',input('journal-until','text','placeholder="now, 2026-01-02" maxlength="128" class="mono"'))}<p class="hint">${l("labels.enter-journalctl-time-expressions-in")}</p></div>
            ${field(l("labels.number-of-lines"),'journal-lines',numeric('journal-lines',100,1,100000))}
            ${field(l("labels.output-format"),'journal-format',select('journal-format',[['short-iso',l("labels.iso-date-and-time-short-iso")],['short-precise',l("labels.microsecond-precision-short-precise")],['short-monotonic',l("labels.time-since-boot-short-monotonic")],['json','JSON'],['json-pretty',l("labels.formatted-json")],['cat',l("labels.message-only-cat")]],'short-iso'))}
            ${checkbox('journal-follow',l("labels.follow-new-messages"))}
            ${checkbox('journal-user',l("labels.user-journal-only"))}
            ${actions(button('calculate',l("labels.build-command"),true))}
            ${advanced(l("labels.process-and-ordering-filters"),`${field(l("labels.syslog-identifier"),'journal-identifier',input('journal-identifier','text','maxlength="128"'))}
            ${field(l("labels.pid-optional"),'journal-pid',input('journal-pid','number','min="1" max="2147483647" step="1"'))}
            ${checkbox('journal-reverse',l("labels.newest-first-not-with-follow"))}`)}`,output(),("<p>"+l("tools.journal.help.command")+"</p>"));
        default: throw new Error('Unknown tool');
    }
}

export function toolContent(id) {
    return renderMarkup(toolMarkup(id), false);
}
