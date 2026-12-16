import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {messages} from '../src/lib/messages.mjs';
import {countLabel,language,localError,message,searchMatches,translate} from '../src/lib/i18n.mjs';
import {staticMessages} from '../src/lib/translations.mjs';
import {translateStatic,detectLanguage,readPreference,savePreference,languageKey,sessionLanguageKey} from '../src/lib/i18n.mjs';
import {jsonPointer,localeText,localeWordCount,sourceLiteral,perceptualColor,perceptualToHex,regexMatchesJson} from '../src/lib/tools.mjs';

const placeholders=s=>[...s.matchAll(/\{([a-z]+)\}/g)].map(m=>m[1]).sort();
test('translation catalogs cover both languages, share no entries and preserve placeholders',()=>{
    for(const [key,entry] of Object.entries({...staticMessages,...messages})){
        assert.deepEqual(Object.keys(entry).sort(),['de','tr'],key);
        for(const lang of ['de','tr']) {
            assert.equal(typeof entry[lang],'string');assert.ok(entry[lang].trim(),key);
            if(!/^(?:tool|project|word)\.(?:one|other)$|^technical\.error$/.test(key))assert.deepEqual(placeholders(entry[lang]),placeholders(key),`${lang}: ${key}`);
        }
    }
    assert.ok(Object.keys(staticMessages).every(k=>!Object.hasOwn(messages,k)));
    assert.equal(language('fr'),'en');
    assert.equal(countLabel(1,'tool','tr'),'1 araç');
    assert.equal(countLabel(2,'tool','tr'),'2 araç');
    assert.equal(countLabel(1,'tool','de'),'1 Werkzeug');
    assert.equal(countLabel(1000,'tool','de'),'1.000 Werkzeuge');
    assert.equal(countLabel(0,'word','en'),'0 words');
    assert.equal(message('At {time} {zone} on {days}.',{time:'12:00',zone:'UTC',days:'Montag'},'de'),'An folgenden Tagen um 12:00 Uhr (UTC): Montag.');
    assert.ok(localError('unknown <error>','tr').includes('unknown <error>'));
    assert.equal(translate('Copied to clipboard.','tr'),'Panoya kopyalandı.');
});
test('shared translation catalog localizes prose and count labels, not unknown technical keys',()=>{
    for(const lang of ['tr','de']){
        assert.notEqual(translateStatic('Search tools',lang),'Search tools');
        assert.equal(translateStatic('ProtectSystem=strict',lang),'ProtectSystem=strict');
        assert.equal(translateStatic('0 9 * * *',lang),'0 9 * * *');
        assert.ok(translateStatic('Personal project · Rust',lang).endsWith(' · Rust'));
    }
    assert.equal(translateStatic('1000 tools','de'),'1.000 Werkzeuge');
    assert.equal(translateStatic('Search tools','en'),'Search tools');
});
function store(initial={}) {
    const values=new Map(Object.entries(initial));
    return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
}
test('automatic language uses browser preference order and safe English fallback',()=>{
    for(const [preferred,expected] of [[['tr-TR'],'tr'],[['de-AT','en-US'],'de'],[['fr-FR','tr-CY','de-DE'],'tr'],[['en-GB','tr-TR'],'en'],[['ja-JP','fr'],'en'],[[],'en'],[[null,42,'DE-de'],'de']])assert.equal(detectLanguage(preferred),expected);
});
test('manual locale is tab-only by default, remember persists, auto clears both',()=>{
    const local=store(),session=store();
    assert.deepEqual(readPreference(local,session),{mode:'auto',remember:false});
    assert.deepEqual(savePreference(local,session,'tr',false),{mode:'tr',remember:false,ok:true});
    assert.equal(session.getItem(sessionLanguageKey),'tr');assert.equal(local.getItem(languageKey),null);
    assert.deepEqual(readPreference(local,session),{mode:'tr',remember:false});
    assert.deepEqual(readPreference(local,store()),{mode:'auto',remember:false});
    assert.deepEqual(savePreference(local,session,'de',true),{mode:'de',remember:true,ok:true});
    assert.equal(local.getItem(languageKey),'de');assert.equal(session.getItem(sessionLanguageKey),null);
    assert.deepEqual(readPreference(local,store()),{mode:'de',remember:true});
    assert.deepEqual(savePreference(local,session,'de',false),{mode:'de',remember:false,ok:true});
    assert.equal(local.getItem(languageKey),null);assert.equal(session.getItem(sessionLanguageKey),'de');
    assert.deepEqual(savePreference(local,session,'auto',false),{mode:'auto',remember:false,ok:true});
    assert.equal(local.getItem(languageKey),null);assert.equal(session.getItem(sessionLanguageKey),null);
});
test('invalid, conflicting or inaccessible storage never prevents language selection',()=>{
    const local=store({[languageKey]:'de'}),session=store({[sessionLanguageKey]:'tr'});
    assert.deepEqual(readPreference(local,session),{mode:'tr',remember:false});
    assert.deepEqual(readPreference(store({[languageKey]:'__proto__'}),store({[sessionLanguageKey]:'fr'})),{mode:'auto',remember:false});
    const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')},removeItem(){throw Error('denied')}};
    assert.deepEqual(readPreference(denied,denied),{mode:'auto',remember:false});
    assert.deepEqual(savePreference(denied,session,'de',true),{mode:'de',remember:false,ok:false});
    assert.equal(session.getItem(sessionLanguageKey),'de');
    assert.deepEqual(savePreference(denied,denied,'tr',false),{mode:'tr',remember:false,ok:false});
});
test('Turkish and Azerbaijani casing, German ß, accent folding and numeric collation',()=>{
    for(const lang of ['tr','az']){
        assert.equal(localeText('Iİıi','lower',lang),'ıiıi');
        assert.equal(localeText('Iİıi','upper',lang),'IİIİ');
    }
    assert.equal(localeText('straße','upper','de'),'STRASSE');
    assert.equal(localeText('z\nç\nc\na','sort','tr'),'a\nc\nç\nz');
    assert.equal(localeText('10\n2\n1','sort','en',{numeric:true}),'1\n2\n10');
    assert.ok(searchMatches('İşlem','işlem','tr'));assert.ok(searchMatches('Işık','ışık','tr'));
    assert.ok(searchMatches('Straße','STRASSE','de'));assert.ok(searchMatches('Résumé','resume','en'));
    assert.throws(()=>localeText('a','upper','bad'));assert.throws(()=>localeText('a','unknown','en'));
});
test('word segmentation is locale-aware and does not count punctuation as words',()=>{
    assert.equal(localeWordCount('Merhaba, dünya!','tr'),2);
    assert.equal(localeWordCount('Guten Tag!','de'),2);
    assert.equal(localeWordCount('... 😀','en'),0);
    assert.ok(localeWordCount('日本語の文章です','ja')>1);
});
test('source literals preserve quotes, escapes and Unicode without interpreting input',()=>{
    const text='İstanbul Straße 🐧\n"\\\t\u0000\u2028\u202e\u{e0001}';
    const js=sourceLiteral(text,'javascript');assert.equal(runInNewContext(js),text);
    assert.ok(js.includes('\\u202e'));assert.ok(js.includes('\\u{e0001}'));
    const lone='\ud800';assert.equal(runInNewContext(sourceLiteral(lone,'javascript')),lone);
    assert.equal(sourceLiteral(lone,'python'),'"\\ud800"');
    for(const lang of ['rust','go'])assert.throws(()=>sourceLiteral(lone,lang),/scalar/);
    assert.equal(sourceLiteral('\u0000\u202e\u{e0001}','rust'),'"\\u{0}\\u{202e}\\u{e0001}"');
    for(const lang of ['python','go'])assert.equal(sourceLiteral('\u0000\u202e\u{e0001}',lang),'"\\u0000\\u202e\\U000e0001"');
    assert.throws(()=>sourceLiteral('x','ruby'));
});
test('JSON Pointer preserves numeric lexemes and escape spelling, including RFC 6901 paths',()=>{
    const source='{"a/b":{"~key":[9007199254740993,-0,1.1234567890123456789e+30,"\\u0041"]},"__proto__":false,"":null}';
    for(const [path,expected] of [['/a~1b/~0key/0','9007199254740993'],['/a~1b/~0key/1','-0'],['/a~1b/~0key/2','1.1234567890123456789e+30'],['/a~1b/~0key/3','"\\u0041"'],['/__proto__','false'],['/','null']])assert.equal(jsonPointer(source,path),expected);
    for(const pointer of ['/a~1b/~0key/00','/a~1b/~0key/-','/a~1b/~0key/999999999999999999999999','/absent','/a~2b'])assert.throws(()=>jsonPointer(source,pointer));
    assert.throws(()=>jsonPointer('{"x":1,"\\u0078":2}','/x'),/duplicate/);
    assert.equal(jsonPointer('{"x":1,"x":2,"y":3}','/y'),'3');
    assert.throws(()=>jsonPointer('['.repeat(129)+'0'+']'.repeat(129),'/0'),/depth/);
});
test('OKLab and OKLCH reference red, neutral colors, gamut and RGB round trips',()=>{
    assert.equal(perceptualColor('#ff0000'),'oklab(0.627955 0.224863 0.125846)\noklch(0.627955 0.257683 29.233885)');
    assert.equal(perceptualColor('#000'),'oklab(0 0 0)\noklch(0 0 0)');
    assert.throws(()=>perceptualToHex('0.5,0.5,0.5','oklab'),/gamut/);
    assert.throws(()=>perceptualToHex('1.1,0,0','oklch'));
    for(const r of [0,32,128,224,255])for(const g of [0,32,128,224,255])for(const b of [0,32,128,224,255]){
        const hex='#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join('');
        const lines=perceptualColor(hex).split('\n');
        for(const [i,model] of ['oklab','oklch'].entries())assert.equal(perceptualToHex(lines[i].slice(model.length+1,-1).replaceAll(' ',','),model),hex);
    }
});
test('structured regex results retain UTF-16 offsets, null groups and limit semantics',()=>{
    const result=JSON.parse(regexMatchesJson('(?<letter>a)|(b)','g','🐧ab'));
    assert.equal(result.offsetUnit,'UTF-16');assert.equal(result.limitReached,false);
    assert.deepEqual(result.matches,[{start:2,end:3,text:'a',groups:['a',null],namedGroups:{letter:'a'}},{start:3,end:4,text:'b',groups:[null,'b'],namedGroups:{letter:null}}]);
    assert.deepEqual(JSON.parse(regexMatchesJson('(?:)','gu','🐧')).matches.map(x=>x.start),[0,2]);
    assert.deepEqual(JSON.parse(regexMatchesJson('(?:)','g','🐧')).matches.map(x=>x.start),[0,1,2]);
    assert.equal(JSON.parse(regexMatchesJson('a','g','a'.repeat(101))).limitReached,true);
    assert.equal(JSON.parse(regexMatchesJson('a','g','b')).matches.length,0);
});
