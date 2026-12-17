import { number } from './validation.mjs';

const specs = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
function parseField(raw, index) {
    const [min, max] = specs[index];
    let input = raw.toUpperCase();
    if (index === 3)
        input = input.replace(/[A-Z]+/g, name => monthNames.includes(name) ? String(monthNames.indexOf(name) + 1) : name);
    if (index === 4)
        input = input.replace(/[A-Z]+/g, name => dayNames.includes(name) ? String(dayNames.indexOf(name)) : name);
    const values = new Set();
    for (const part of input.split(',')) {
        const [range, stepText, ...rest] = part.split('/');
        if (rest.length || !range || stepText === '')
            throw new Error(`Invalid cron field: ${raw}`);
        const step = stepText === undefined ? 1 : number(stepText, 1, max - min + 1);
        let start, end;
        if (range === '*') {
            start = min;
            end = max;
        }
        else if (range.includes('-')) {
            const split = range.split('-');
            if (split.length !== 2)
                throw new Error(`Invalid range: ${range}`);
            start = number(split[0], min, max);
            end = number(split[1], min, max);
        }
        else {
            start = number(range, min, max);
            if (stepText !== undefined)
                throw new Error('Use a range or * before a step.');
            end = start;
        }
        if (start > end)
            throw new Error(`Range must be ascending: ${range}`);
        for (let n = start; n <= end; n += step)
            values.add(index === 4 && n === 7 ? 0 : n);
    }
    return { values: [...values].sort((a, b) => a - b), set: values, wild: input.startsWith('*') };
}
export function parseCron(expr) {
    const raw = String(expr).trim();
    if (raw.length > 1024) throw Error('Cron expression is too long.');
    const fields = raw.split(/\s+/);
    if (fields.length !== 5)
        throw new Error('Enter exactly five fields: minute, hour, day, month, weekday.');
    return fields.map(parseField);
}
export function nextRuns(expr, from = new Date(), count = 5) {
    count = number(count, 1, 100);
    const [minute, hour, dom, month, dow] = parseCron(expr);
    if (!Number.isFinite(from.getTime()))
        throw new Error('Invalid starting date.');
    const day = new Date(from);
    day.setUTCHours(0, 0, 0, 0);
    const end = new Date(day);
    end.setUTCFullYear(end.getUTCFullYear() + 16);
    const out = [];
    while (day < end && out.length < count) {
        if (month.set.has(day.getUTCMonth() + 1)) {
            const d = dom.set.has(day.getUTCDate()), w = dow.set.has(day.getUTCDay());
            if (dom.wild || dow.wild ? d && w : d || w) {
                for (const h of hour.values) {
                    for (const m of minute.values) {
                        const next = new Date(day);
                        next.setUTCHours(h, m, 0, 0);
                        if (next > from) {
                            out.push(next);
                            if (out.length === count)
                                return out;
                        }
                    }
                }
            }
        }
        day.setUTCDate(day.getUTCDate() + 1);
    }
    return out;
}
export function cronExpression(mode, { interval = 5, minute = 0, hour = 9, days = [1], day = 1, custom = '0 9 * * 1-5' } = {}) {
    let value;
    switch (mode) {
        case 'minutes':
            value = `*/${number(interval, 1, 59)} * * * *`;
            break;
        case 'hours':
            value = `${number(minute, 0, 59)} */${number(interval, 1, 23)} * * *`;
            break;
        case 'daily':
            value = `${number(minute, 0, 59)} ${number(hour, 0, 23)} * * *`;
            break;
        case 'weekly':
            if (!days.length)
                throw new Error('Choose at least one weekday.');
            value = `${number(minute, 0, 59)} ${number(hour, 0, 23)} * * ${[...new Set(days.map(d => number(d, 0, 6)))].sort((a, b) => a - b).join(',')}`;
            break;
        case 'monthly':
            value = `${number(minute, 0, 59)} ${number(hour, 0, 23)} ${number(day, 1, 31)} * *`;
            break;
        case 'custom':
            value = custom.trim().replace(/\s+/g, ' ');
            break;
        default: throw new Error('Unknown schedule.');
    }
    parseCron(value);
    return value;
}
export function describeCron(expr,{zone='UTC',format=(key,params)=>key.replace(/\{([a-z]+)\}/g,(_,name)=>params[name]),weekdayNames=null,formatDays=days=>days.join(', ')}={}) {
    const [m, h, d, mo, w] = parseCron(expr);
    const fields = expr.trim().split(/\s+/);
    const full = (f, i) => f.values.length === (i === 4 ? 7 : specs[i][1] - specs[i][0] + 1);
    const time = (h.values.length === 1 && m.values.length === 1) ? `${String(h.values[0]).padStart(2, '0')}:${String(m.values[0]).padStart(2, '0')}` : null;
    const weekdays = weekdayNames || ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    if (full(mo, 3) && (d.wild || w.wild ? full(d, 2) && full(w, 4) : full(d, 2) || full(w, 4))) {
        if (time)
            return format('Every day at {time} {zone}.',{time,zone});
        if (full(h, 1) && full(m, 0))
            return format('Every minute.',{});
        if (full(h, 1) && /^\*\/\d+$/.test(fields[0]))
            return format('Every {interval} minutes within each hour (resets at the next hour).',{interval:fields[0].slice(2)});
        if (full(h, 1) && m.values.length === 1)
            return format('Every hour at minute {minute}.',{minute:String(m.values[0]).padStart(2,'0')});
        if (/^\*\/\d+$/.test(fields[1]) && m.values.length === 1)
            return format('Every {interval} hours from midnight, at minute {minute} ({zone}).',{interval:fields[1].slice(2),minute:String(m.values[0]).padStart(2,'0'),zone});
    }
    if (time && full(mo, 3) && full(d, 2) && d.wild && !full(w, 4))
        return format('At {time} {zone} on {days}.',{time,zone,days:formatDays(w.values.map(v=>weekdays[v]))});
    if (time && full(mo, 3) && full(w, 4) && w.wild && d.values.length === 1)
        return format('On day {day} of each month at {time} {zone} (skips months without that day).',{day:d.values[0],time,zone});
    const rule=format(!d.wild&&!w.wild?'Either the day of the month or the weekday must match.':'Both day fields must match.',{});
    return format('Runs at matching minutes ({minutes}) and hours ({hours}), in month(s) {months}. {rule} Day: {day}; weekday: {weekday}. Preview uses {zone}.',{minutes:fields[0],hours:fields[1],months:fields[3],rule,day:fields[2],weekday:fields[4],zone});
}
export function unixToDate(value, unit = 'seconds') { if (String(value).trim() === '' || !Number.isFinite(Number(value)))
    throw new Error('Enter a numeric Unix timestamp.'); if (!['seconds', 'milliseconds'].includes(unit))
    throw new Error('Invalid timestamp unit.'); const date = new Date(Number(value) * (unit === 'seconds' ? 1000 : 1)); if (!Number.isFinite(date.getTime()))
    throw new Error('Timestamp is outside the supported date range.'); return date; }
export function dateToUnix(value) { if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(value))
    throw new Error('Choose a valid UTC date and time.'); const date = new Date(value + 'Z'); if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value.slice(0, 19)))
    throw new Error('Invalid UTC date and time.'); return { seconds: Math.floor(date.getTime() / 1000), milliseconds: date.getTime(), date }; }
// Advanced controls use the same five-field parser as the raw expression.
export function cronFieldExpression(index, mode, { values = [], start, end, step = 1, custom = '*' } = {}) {
    const [min, max] = specs[index] || [];
    if (min === undefined) throw Error('Unknown cron field.');
    let expression;
    switch (mode) {
        case 'any': expression = '*'; break;
        case 'values':
            if (!values.length) throw Error('Choose at least one value.');
            expression = [...new Set(values.map(v => number(v, min, max)))].sort((a,b) => a-b).join(',');
            break;
        case 'range': expression = `${number(start,min,max)}-${number(end,min,max)}/${number(step,1,max-min+1)}`; break;
        case 'step': expression = `*/${number(step,1,max-min+1)}`; break;
        case 'custom': expression = String(custom).trim(); break;
        default: throw Error('Unknown field mode.');
    }
    parseField(expression,index);
    return mode === 'range' || mode === 'step' ? expression.replace(/\/1$/, '') : expression;
}
export function nextRunsAtOffset(expr, from, count, offset = 0) {
    const minutes = Number(offset);
    if (String(offset).trim() === '' || !Number.isInteger(minutes) || minutes < -720 || minutes > 840) throw Error('Choose a UTC offset from −12:00 to +14:00.');
    return nextRuns(expr, new Date(from.getTime() + minutes * 60000), count).map(d => new Date(d.getTime() - minutes * 60000));
}
export function durationConvert(raw, unit) {
    const factors={ms:0.001,s:1,min:60,h:3600,d:86400,w:604800};
    if (!Object.hasOwn(factors,unit)||!String(raw).trim()||!Number.isFinite(Number(raw))||Number(raw)<0) throw Error('Enter a finite non-negative duration.');
    const seconds=Number(raw)*factors[unit];
    if(!Number.isFinite(seconds)||seconds>Number.MAX_SAFE_INTEGER/1000) throw Error('Duration is too large.');
    const totalMillis=Math.round(seconds*1000), whole=Math.floor(totalMillis/1000), millis=totalMillis%1000;
    return `${Math.floor(whole/86400)}d ${Math.floor(whole%86400/3600)}h ${Math.floor(whole%3600/60)}m ${whole%60}s ${millis}ms\n`+Object.entries(factors).map(([u,f])=>`${u}: ${Number((seconds/f).toPrecision(12))}`).join('\n');
}
export function exactDuration(raw, mode) {
    const text=String(raw).trim();
    if (text.length>128) throw Error('Duration is too large.');
    const second=1_000_000_000n;
    function asNs(value) {
        if (!/^\d+(?:\.\d{1,9})?$/.test(value)) throw Error('Use at most nine fractional digits.');
        const [whole,fraction='']=value.split('.');
        return BigInt(whole)*second+BigInt(fraction.padEnd(9,'0'));
    }
    let ns;
    if (mode==='nanoseconds') {
        if (!/^-?\d+$/.test(text)) throw Error('Enter integer nanoseconds.');
        ns=BigInt(text);
    } else if (mode==='iso') {
        const m=/^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d{1,9})?)S)?)?$/.exec(text);
        if (!m || !m.slice(2).some(x=>x!==undefined) || text.endsWith('T')) throw Error('Use elapsed ISO duration, e.g. P2DT3H4M5.6S. Years and months need a calendar anchor.');
        ns=m.slice(2).reduce((sum,x,i)=>sum+asNs(x??'0')*[86400n,3600n,60n,1n][i],0n)*(m[1]?-1n:1n);
    } else if(mode==='units') {
        const match=/^(-)?(\d+(?:\.\d{1,9})?\s*(?:min|ms|us|ns|d|h|s)(?:\s+\d+(?:\.\d{1,9})?\s*(?:min|ms|us|ns|d|h|s))*)$/.exec(text);
        if(!match)throw Error('Use elapsed units, e.g. 1h 30min 250ms.');
        const factors={d:86400n*second,h:3600n*second,min:60n*second,s:second,ms:1000000n,us:1000n,ns:1n};
        ns=0n;
        for(const [,value,unit] of match[2].matchAll(/(\d+(?:\.\d{1,9})?)\s*(min|ms|us|ns|d|h|s)/g)) {
            const scaled=asNs(value)*factors[unit];
            if(scaled%second)throw Error('Duration is more precise than one nanosecond.');
            ns+=scaled/second;
        }
        if(match[1])ns=-ns;
    } else if (mode==='clock') {
        const m=/^(-)?(\d+):([0-5]\d):([0-5]\d(?:\.\d{1,9})?)$/.exec(text);
        if (!m) throw Error('Use HH:MM:SS[.fraction]; minutes and seconds must be below 60.');
        ns=(asNs(m[2])*3600n+asNs(m[3])*60n+asNs(m[4]))*(m[1]?-1n:1n);
    } else throw Error('Unknown duration mode.');
    const limit=(1n<<127n)-1n;
    if (ns > limit || ns < -limit-1n) throw Error('Duration overflow.');
    const sign=ns<0n?'-':'', abs=ns<0n?-ns:ns, whole=abs/second, frac=abs%second;
    const d=whole/86400n,h=whole%86400n/3600n,m=whole%3600n/60n,s=whole%60n;
    return `${sign}${d}d ${h}h ${m}m ${s}s ${frac}ns\nNanoseconds: ${ns}\nISO elapsed: ${sign}P${d}DT${h}H${m}M${s}.${String(frac).padStart(9,'0')}S`;
}
export function systemdTimer(service, schedule, time, persistent, delay, {zone='',accuracy=''}={}) {
    if(!/^[A-Za-z0-9][A-Za-z0-9_.@-]{0,100}\.service$/.test(service))throw Error('Enter a valid service name ending in .service.');
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Enter a time as HH:MM.');
    const calendars={daily:'*-*-*',weekdays:'Mon..Fri *-*-*',weekly:'Mon *-*-*',monthly:'*-*-01',yearly:'*-01-01'};
    if(!Object.hasOwn(calendars,schedule))throw Error('Choose a supported calendar schedule.');
    const seconds=number(delay,0,86400);
    if(zone) {
        if(!/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(zone))throw Error('Choose UTC or an IANA timezone identifier.');
        try { new Intl.DateTimeFormat('en',{timeZone:zone}); }catch {throw Error('Unknown timezone.');}
    }
    const window=accuracy===''?'':`AccuracySec=${number(accuracy,1,86400)}s\n`;
    return `[Unit]\nDescription=Schedule ${service}\n\n[Timer]\nOnCalendar=${calendars[schedule]} ${time}:00${zone?' '+zone:''}\n${window}Persistent=${persistent?'true':'false'}\nRandomizedDelaySec=${seconds}s\nUnit=${service}\n\n[Install]\nWantedBy=timers.target`;
}
export function dateDifference(first, second) {
    const a=dateToUnix(first).milliseconds, b=dateToUnix(second).milliseconds;
    const delta=b-a;
    return `Direction: ${delta<0?'End precedes start':delta>0?'End follows start':'Same instant'}\n${durationConvert(Math.abs(delta),'ms')}`;
}
export function calendarDifference(start,end,{business=false,inclusive=false,holidays=[],workdays=[1,2,3,4,5]}={}) {
    const day=86400000;
    const parse=value=>{
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('Enter YYYY-MM-DD.');
        return dateToUnix(value+'T00:00').milliseconds/day;
    };
    const a=parse(start),b=parse(end),delta=b-a;
    const direction=delta<0?'End precedes start':delta>0?'End follows start':'Same instant';
    if (!business) return `Direction: ${direction}\nCalendar days: ${Math.abs(delta)+Number(inclusive)}`;
    if (Math.abs(delta)>36600 || holidays.length>10000) throw Error('Business-day range or holiday list too large.');
    if (!Array.isArray(workdays) || !workdays.length || workdays.some(d=>!Number.isInteger(d)||d<0||d>6)) throw Error('Choose at least one working weekday.');
    const weekdays=new Set(workdays), excluded=new Set(holidays.map(parse));
    let count=0;
    for (let d=Math.min(a,b),end=Math.max(a,b)+Number(inclusive);d<end;d++) {
        const weekday=new Date(d*day).getUTCDay();
        if (weekdays.has(weekday) && !excluded.has(d)) count++;
    }
    return `Direction: ${direction}\nBusiness days: ${count}`;
}
export function dateFromISO(raw) {
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(Z|[+-]\d{2}:\d{2})$/.exec(String(raw).trim());
    if (!match) throw Error('Enter ISO 8601 with Z or an explicit offset, e.g. 2026-01-01T09:00:00+03:00.');
    const base = dateToUnix(match[1]).milliseconds;
    if (match[2]==='Z') return new Date(base);
    const [h,m]=match[2].slice(1).split(':').map(Number);
    if (h>14||m>59||(h===14&&m!==0)) throw Error('Offset must be within ±14:00.');
    return new Date(base-(match[2][0]==='-'?-1:1)*(h*60+m)*60000);
}
export function timestampZones(date,zones) {
    if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw Error('Choose a valid instant.');
    if(!Array.isArray(zones)||!zones.length||zones.length>16||zones.some(z=>typeof z!=='string'||z.length>100))throw Error('Choose 1-16 time zones.');
    return ['UTC instant: '+date.toISOString(),...zones.map(zone=>{
        try {
            const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
            return `${zone}: ${formatter.format(date)}`;
        } catch {throw Error(`Unknown or unsupported time zone: ${zone}`);}
    })].join('\n');
}
export function systemdMonotonicTimer(service,boot,repeat,accuracy,delay) {
    if(!/^[A-Za-z0-9][A-Za-z0-9_.@-]{0,100}\.service$/.test(service))throw Error('Enter a valid service name ending in .service.');
    const first=number(boot,1,31536000), interval=number(repeat,0,31536000), window=number(accuracy,1,86400), random=number(delay,0,86400);
    return `[Unit]\nDescription=Schedule ${service}\n\n[Timer]\nOnBootSec=${first}s\n${interval?`OnUnitActiveSec=${interval}s\n`:''}AccuracySec=${window}s\nRandomizedDelaySec=${random}s\nUnit=${service}\n\n[Install]\nWantedBy=timers.target`;
}

// Exact integer timestamps; Date is used only for the whole-second calendar part.
export function preciseTimestamp(raw, unit) {
    const factors = {seconds:1_000_000_000n, milliseconds:1_000_000n, microseconds:1000n, nanoseconds:1n};
    const text = String(raw).trim();
    if (!Object.hasOwn(factors,unit) || !/^-?\d{1,32}$/.test(text)) throw Error('Enter an integer timestamp and a valid unit.');
    const ns = BigInt(text)*factors[unit];
    const fraction = (ns%factors.seconds+factors.seconds)%factors.seconds;
    const date = new Date(Number((ns-fraction)/factors.seconds*1000n));
    if (!Number.isFinite(date.getTime()) || ns > 8640000000000000000000n) throw Error('Timestamp is outside the supported date range.');
    const sign = ns<0n?'-':'', abs = ns<0n?-ns:ns;
    const decimal = factor => {
        const remainder = abs%factor;
        return sign+String(abs/factor)+(remainder?'.'+String(remainder).padStart(String(factor).length-1,'0').replace(/0+$/,''):'');
    };
    return `UTC: ${date.toISOString().replace('.000Z','.'+String(fraction).padStart(9,'0')+'Z')}\n`+Object.entries(factors).map(([key,factor])=>`${key}: ${decimal(factor)}`).join('\n');
}

// Standard nickname expansion without changing the original five-field API.
const cronMacros = { '@yearly':'0 0 1 1 *', '@annually':'0 0 1 1 *', '@monthly':'0 0 1 * *', '@weekly':'0 0 * * 0', '@daily':'0 0 * * *', '@midnight':'0 0 * * *', '@hourly':'0 * * * *' };
export function expandCronMacro(raw) {
    const text = String(raw).trim();
    if (text === '@reboot') return text;
    if (Object.hasOwn(cronMacros,text)) return cronMacros[text];
    parseCron(text);
    return text.replace(/\s+/g,' ');
}

export function convertTimestampUnit(raw, from, to) {
    const date = unixToDate(raw, from);
    if (!['seconds', 'milliseconds'].includes(to)) throw Error('Choose a timestamp unit.');
    return String(date.getTime() / (to === 'seconds' ? 1000 : 1));
}


// Preview matching wall-clock minutes in an IANA zone. Nonexistent local times
// are skipped and repeated times include both instants. Actual cron daemons may
// apply different DST catch-up policies; this is a wall-clock preview.
export function nextRunsInZone(expr, from, count, zone) {
    count = number(count, 1, 100);
    if (!Number.isFinite(from.getTime())) throw Error('Invalid starting date.');
    const formatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone, calendar:'gregory', numberingSystem:'latn',
        year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
    });
    const wall = instant => {
        const p = Object.fromEntries(formatter.formatToParts(instant).map(part=>[part.type,part.value]));
        const date=new Date(0);date.setUTCFullYear(+p.year,+p.month-1,+p.day);date.setUTCHours(+p.hour,+p.minute,+p.second,0);return date.getTime();
    };
    const [minute,hour,dom,month,dow] = parseCron(expr);
    const day = new Date(wall(from)); day.setUTCHours(0,0,0,0);
    // Include the previous local day in case a backward transition crosses midnight.
    day.setUTCDate(day.getUTCDate()-1);
    const end = new Date(day); end.setUTCFullYear(end.getUTCFullYear()+16);
    const results=[];let enough=false;
    while(day<end) {
        const d=dom.set.has(day.getUTCDate()), w=dow.set.has(day.getUTCDay());
        if(month.set.has(day.getUTCMonth()+1) && (dom.wild||dow.wild ? d&&w : d||w)) {
            // Gather offsets around the local day, then round-trip each candidate.
            // A candidate that maps to a different wall minute is a DST gap.
            const midnight=day.getTime(), offsets=new Set();
            for(let h=-36;h<=48;h+=6) {
                const sample=midnight+h*3600000;
                offsets.add(wall(new Date(sample))-sample);
            }
            for(const h of hour.values) for(const m of minute.values) {
                const local=midnight+(h*60+m)*60000;
                for(const offset of offsets) {
                    const candidate=local-offset;
                    if(candidate>from.getTime()&&wall(new Date(candidate))===local)results.push(candidate);
                }
            }
        }
        day.setUTCDate(day.getUTCDate()+1);
        if(enough)break;
        enough=results.length>=count;
    }
    return [...new Set(results)].sort((a,b)=>a-b).slice(0,count).map(ms=>new Date(ms));
}
