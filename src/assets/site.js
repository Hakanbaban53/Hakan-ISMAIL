import './locale-ui.mjs';
import { initWorkspace } from './workspace.mjs';
import { browserLanguage, translateKey, countLabel as localizedCount, searchMatches } from './lib/i18n.mjs';
let locale=browserLanguage();
const t=key=>translateKey(key,locale);
document.addEventListener('site:language',()=>{locale=browserLanguage();refreshFavorites();});
const themeMode = document.querySelector('#theme-mode');
if (themeMode) {
    themeMode.value = document.documentElement.dataset.theme || 'system';
    themeMode.addEventListener('change', () => {
        if (themeMode.value === 'system') {
            delete document.documentElement.dataset.theme;
        }
        else {
            document.documentElement.dataset.theme = themeMode.value;
        }
        try {
            localStorage.setItem('hi-theme', themeMode.value);
        }
        catch { /* The current page still works without storage. */ }
    });
}
const favoriteKey='hi-favorites-v1';
const quickLinks=[...document.querySelectorAll('[data-quick-tool]')];
const knownToolIds=new Set(quickLinks.map(link=>link.dataset.quickTool));
function readFavorites() {
    try {
        const list=JSON.parse(localStorage.getItem(favoriteKey)||'[]');
        return new Set(Array.isArray(list)?list.filter(id=>knownToolIds.has(id)):[]);
    } catch {return new Set();}
}
let favorites=readFavorites();
function announce(message,kind='success',source=null) {
    document.dispatchEvent(new CustomEvent('site:toast',{detail:{message:t(message),key:message,kind,source}}));
}
function refreshFavorites() {
    for(const button of document.querySelectorAll('[data-favorite-id]')) {
        const selected=favorites.has(button.dataset.favoriteId);
        const label=t(selected?"runtime.labels.remove-favorite":"runtime.labels.add-favorite");
        button.setAttribute('aria-pressed',String(selected));
        button.setAttribute('aria-label',label);button.title=label;
        button.querySelector('span').textContent=selected?'★':'☆';
    }
    for(const link of quickLinks)link.querySelector('.quick-star').textContent=favorites.has(link.dataset.quickTool)?'★':'';
    document.dispatchEvent(new Event('site:favorites'));
}
document.addEventListener('click',event=>{
    const button=event.target.closest('[data-favorite-id]');
    if(!button)return;
    const id=button.dataset.favoriteId;
    if(!knownToolIds.has(id))return;
    const adding=!favorites.has(id);
    if(adding)favorites.add(id);else favorites.delete(id);
    try {localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));announce(adding?"runtime.status.favorite-added":"runtime.status.favorite-removed",'success',button);}
    catch {announce("runtime.status.local-storage-unavailable",'error',button);}
    refreshFavorites();
});
addEventListener('storage',event=>{if(event.key===favoriteKey||event.key===null){favorites=readFavorites();refreshFavorites();}});
refreshFavorites();
document.addEventListener('site:workspace',refreshFavorites);

function initQuickAccess() {
    const dialog=document.querySelector('#quick-access'), opener=document.querySelector('#quick-open');
    if(!dialog||!opener||typeof dialog.showModal!=='function'){if(opener)opener.hidden=true;return;}
    const search=dialog.querySelector('#quick-search'), onlyFavorites=dialog.querySelector('#quick-favorites'), empty=dialog.querySelector('#quick-empty');
    let filter=false;
    function update() {
        const query=search.value.trim();let count=0;
        for(const link of quickLinks) {
            link.hidden=(filter&&!favorites.has(link.dataset.quickTool))||!(searchMatches(link.textContent,query,locale)||searchMatches(link.dataset.keywords,query,'en'));
            if(!link.hidden)count++;
        }
        empty.hidden=count!==0;
        empty.textContent=t(filter&&!favorites.size?"runtime.labels.no-favorites-yet":"runtime.labels.no-matching-tools");
    }
    function open() {
        if(dialog.open)return;
        search.value='';filter=false;onlyFavorites.setAttribute('aria-pressed','false');update();
        dialog.showModal();search.focus();
    }
    opener.addEventListener('click',open);
    dialog.querySelector('#quick-close').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();dialog.close();}});
    dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
    search.addEventListener('input',update);
    search.addEventListener('keydown',event=>{if(event.key==='Enter'){const link=quickLinks.find(item=>!item.hidden);if(link){event.preventDefault();link.click();}}});
    onlyFavorites.addEventListener('click',()=>{filter=!filter;onlyFavorites.setAttribute('aria-pressed',String(filter));update();});
    document.addEventListener('site:favorites',update);
    document.addEventListener('keydown',event=>{
        if(event.key.toLowerCase()!=='k'||!(event.ctrlKey||event.metaKey)||event.altKey||dialog.open)return;
        const active=document.activeElement;
        if(active?.matches('textarea,[contenteditable],input[type=password]'))return;
        // Catalog keeps its existing Ctrl+K search. Ctrl+Shift+K opens this dialog everywhere.
        if(!event.shiftKey&&!document.body.classList.contains('workspace-active')&&document.querySelector('#project-search,#tool-search'))return;
        event.preventDefault();open();
    });
    opener.setAttribute('aria-keyshortcuts','Control+Shift+K Meta+Shift+K');
    update();
}
initQuickAccess();
for(const menu of document.querySelectorAll('.language-switch')) {
    document.addEventListener('pointerdown',event=>{if(menu.open&&!menu.contains(event.target))menu.open=false;});
    menu.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){event.preventDefault();menu.open=false;menu.querySelector('summary').focus();}});
}

function initCatalog() {
    const search = document.querySelector('#project-search, #tool-search');
    if (!search)
        return;
    const isProjects = search.id === 'project-search';
    const itemSelector = isProjects ? '[data-project]' : '[data-tool-card]';
    const items = document.querySelectorAll(itemSelector);
    const groups = document.querySelectorAll(isProjects ? '[data-group]' : '[data-tool-group]');
    const buttons = document.querySelectorAll('[data-filter]');
    const countLabel = document.getElementById(isProjects ? 'result-count' : 'tool-count');
    const empty = document.getElementById(isProjects ? 'no-projects' : 'no-tools');
    const noun = isProjects ? 'project' : 'tool';
    let filter = isProjects ? 'current' : 'all', initialized=false, showFavorites=false;
    const originalGroups = new Map([...items].map(item=>[item, item.parentElement]));
    const categories = new Map([...items].map(item=>[item, item.dataset.categoryId]));
    const pinned = document.querySelector('#pinned-tools .boxed-list');
    const favoritesFilter=document.querySelector('#favorites-filter');
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    const animations=new WeakMap();
    function matchesFilter(item) {
        if (filter === 'all') return true;
        if (!isProjects) return categories.get(item) === filter;
        const archived = item.dataset.archived === 'true';
        if (filter === 'archive')
            return archived;
        return !archived && (filter === 'current' || item.dataset.owner === filter);
    }
    function update() {
        const query = search.value.trim();
        let count = 0;
        if (pinned) for (const item of items) {
            const destination = favorites.has(item.dataset.toolId) ? pinned : originalGroups.get(item);
            if (item.parentElement !== destination) destination.append(item);
        }
        for (const item of items) {
            const wasHidden=item.hidden;
            item.hidden = !matchesFilter(item) || (showFavorites&&!favorites.has(item.dataset.toolId)) || !(searchMatches(isProjects ? [...item.querySelectorAll('.project-title,.project-desc')].map(el=>el.textContent).join(' ') : item.textContent,query,locale)||searchMatches(item.dataset.keywords||'',query,'en'));
            if (!item.hidden) {
                count++;
                if(initialized && wasHidden && !reducedMotion.matches && item.animate) {
                    animations.get(item)?.cancel();
                    animations.set(item,item.animate([{opacity:.4},{opacity:1}],{duration:150,easing:'ease-out'}));
                }
            } else animations.get(item)?.cancel();
        }
        for (const group of groups) {
            group.hidden = !group.querySelector(`${itemSelector}:not([hidden])`);
        }
        countLabel.textContent = localizedCount(count,noun,locale);
        empty.hidden = count !== 0;
        if(!isProjects){empty.querySelector('h2').textContent=t(showFavorites&&!favorites.size?"runtime.labels.no-favorites-yet":"runtime.labels.no-matching-tools");empty.querySelector('p').textContent=t(showFavorites&&!favorites.size?"runtime.status.add-a-favorite-from-any-tool-page":"runtime.status.try-another-search-term");}
        initialized=true;
    }
    for (const button of buttons) {
        button.addEventListener('click', () => {
            filter = button.dataset.filter;
            for (const other of buttons)
                other.setAttribute('aria-pressed', String(other === button));
            update();
        });
    }
    favoritesFilter?.addEventListener('click',()=>{showFavorites=!showFavorites;favoritesFilter.setAttribute('aria-pressed',String(showFavorites));update();});
    document.addEventListener('site:favorites',update);
    if (isProjects) document.addEventListener('site:projects',update);
    document.addEventListener('site:language',()=>{search.title=t("runtime.labels.search-ctrl-command-k");update();});
    search.addEventListener('input', update);
    search.setAttribute('aria-keyshortcuts','Control+K Meta+K');
    search.title=t("runtime.labels.search-ctrl-command-k");
    search.addEventListener('keydown',e=>{if(e.key==='Escape' && search.value){e.preventDefault();search.value='';update();}});
    document.addEventListener('keydown',e=>{
        const active=document.activeElement;
        if(!document.body.classList.contains('workspace-active') && e.key.toLowerCase()==='k' && (e.ctrlKey||e.metaKey) && !e.altKey && !e.shiftKey && !active?.matches('textarea,[contenteditable],input[type=password]')) {
            e.preventDefault();search.focus();
        }
    });
    update();
}
initCatalog();
if (document.querySelector('[data-project]')) {
    const { refreshProjects } = await import('./github-projects.mjs');
    void refreshProjects();
}
for (const img of document.querySelectorAll('.official-logo')) {
    function show() {
        if (img.naturalWidth > 0) {
            img.hidden = false;
            img.parentElement.querySelector('svg').setAttribute('hidden', '');
        }
    }
    img.addEventListener('load', show);
    if (img.complete)
        show();
}

function initToasts() {
    const layer=document.querySelector('#toast-layer'), live=document.querySelector('#toast-announcement');
    if(!layer||!live)return;
    const visible=[];
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    function dismiss(item,restoreFocus=false,immediate=false) {
        if(item.closed)return;
        item.closed=true;clearTimeout(item.timer);
        const index=visible.indexOf(item);if(index>=0)visible.splice(index,1);
        if(restoreFocus&&item.element.contains(document.activeElement))item.source?.focus?.({preventScroll:true});
        if(!immediate&&!motion.matches&&item.element.animate) {
            item.element.inert=true;item.element.style.pointerEvents='none';
            try {item.element.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(8px)'}],{duration:160,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{}).finally(()=>item.element.remove());return;} catch { /* Immediate removal is safe. */ }
        }
        item.element.remove();
    }
    function resume(item) {
        clearTimeout(item.timer);
        if(item.closed||item.hover||item.focus)return;
        item.started=performance.now();
        item.timer=setTimeout(()=>dismiss(item),item.remaining);
    }
    function pause(item) {
        if(item.timer!==null)item.remaining=Math.max(0,item.remaining-(performance.now()-item.started));
        clearTimeout(item.timer);item.timer=null;
    }
    document.addEventListener('site:toast',event=>{
        if(!layer.isConnected)return;
        const {message,key,kind='info',source=null,announce=true}=event.detail??{};
        if(typeof message!=='string'||!message.trim())return;
        const text=message.slice(0,240), type=['success','error','info'].includes(kind)?kind:'info';
        const duration=type==='error'?7000:4500;
        const existing=visible.find(item=>item.message===text&&item.kind===type);
        if(existing){pause(existing);existing.remaining=duration;existing.source=source;resume(existing);return;}
        if(visible.length>=3){const replace=visible.find(item=>!item.focus);if(!replace)return;dismiss(replace,false,true);}
        const element=document.createElement('div');element.className=`site-toast ${type}`;
        const symbol=document.createElement('span');symbol.className='toast-symbol';symbol.setAttribute('aria-hidden','true');symbol.textContent={success:'✓',error:'!',info:'i'}[type];
        const label=document.createElement('span');label.className='toast-message';label.textContent=text;
        const close=document.createElement('button');close.type='button';close.className='toast-close';close.setAttribute('aria-label',t("runtime.labels.dismiss-notification"));close.textContent='×';
        element.append(symbol,label,close);layer.append(element);
        const item={element,source,key,message:text,kind:type,remaining:duration,timer:null,started:0,hover:false,focus:false,closed:false};visible.push(item);
        close.addEventListener('click',()=>dismiss(item,true));
        close.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dismiss(item,true);}});
        element.addEventListener('pointerenter',()=>{item.hover=true;pause(item);});
        element.addEventListener('pointerleave',()=>{item.hover=false;resume(item);});
        element.addEventListener('focusin',()=>{item.focus=true;pause(item);});
        element.addEventListener('focusout',e=>{if(!element.contains(e.relatedTarget)){item.focus=false;resume(item);}});
        if(announce)live.textContent=text;
        if(!motion.matches&&element.animate)try { element.animate([{opacity:0,transform:'translateY(16px) scale(.96)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:460,easing:getComputedStyle(document.documentElement).getPropertyValue('--spring-ease').trim()||'ease-out'}); } catch { /* The toast stays visible without animation. */ }
        resume(item);
    });
    document.addEventListener('site:language',()=>{
        for(const item of visible){
            if(item.key){item.message=t(item.key);item.element.querySelector('.toast-message').textContent=item.message;}
            item.element.querySelector('.toast-close').setAttribute('aria-label',t("runtime.labels.dismiss-notification"));
        }
        live.textContent='';
    });
    addEventListener('pagehide',()=>{for(const item of [...visible])dismiss(item,false,true);live.textContent='';layer.replaceChildren();});
    motion.addEventListener('change',()=>{if(motion.matches)for(const item of visible)for(const animation of item.element.getAnimations())animation.cancel();});
}
initToasts();

initWorkspace();
if (document.body.dataset.tool) {
    const { mountTool } = await import('./tool-ui.js');
    mountTool(document.querySelector('main'), document.body.dataset.tool);
}
document.documentElement.dataset.siteReady="true";
