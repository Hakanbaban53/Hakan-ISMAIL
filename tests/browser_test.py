"""Test the built site at a secure virtual HTTPS origin, or SITE_URL if provided."""
import os,re,mimetypes,hashlib
from pathlib import Path
from urllib.parse import urlparse,unquote
from playwright.sync_api import sync_playwright,expect
import browser_checks as checks
from browser_checks import ROOT,DIST,PREV,ORIGIN,ROUTES,ck,loc,check_layout,functional,advanced_functional,motion_checks,toast_checks,professional_functional,localized_functional,select_language,language_switch_checks
errors=[]
def navigation_checks(context,p):
 p.goto(ORIGIN+'/tools/');p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 fill=checks.fill
 fill(p,'tool-search','Journal');p.evaluate("window.catalogNode=document.querySelector('#tool-search')")
 p.locator('[data-tool-id="journal"]').click();expect(p).to_have_url(ORIGIN+'/tools/journal/');expect(p.locator('#workspace-content #output')).to_contain_text('journalctl')
 ck(p.evaluate("window.catalogNode.isConnected && document.querySelector('#tool-catalog').hidden"),'catalog stays mounted')
 expect(p.locator('#workspace-content h1')).to_be_focused();checks.choose(p,'journal-range','custom');checks.fill(p,'journal-start','2026-02-01T09:00');checks.fill(p,'journal-end','2026-02-02T12:00');checks.click(p,'calculate');checks.contains(p,"--since='2026-02-01 09:00:00'")
 select_language(p,'tr');expect(p.locator('#journal-start')).to_have_value('2026-02-01T09:00');checks.contains(p,"--since='2026-02-01 09:00:00'")
 select_language(p,'en');p.locator('#workspace-back').click();expect(p).to_have_url(ORIGIN+'/tools/');expect(p.locator('#tool-search')).to_have_value('Journal');expect(p.locator('[data-tool-id="journal"]')).to_be_focused()
 p.go_forward();expect(p).to_have_url(ORIGIN+'/tools/journal/');expect(p.locator('#workspace-content #output')).to_contain_text('journalctl');p.go_back();expect(p.locator('#tool-workspace')).to_be_hidden()
 p.emulate_media(reduced_motion='reduce');p.locator('[data-tool-id="journal"]').click();expect(p.locator('#tool-workspace')).to_be_visible();ck(p.evaluate("getComputedStyle(document.querySelector('#tool-workspace')).animationName==='none'"),'reduced motion workspace');p.locator('#workspace-back').click();expect(p.locator('#tool-workspace')).to_be_hidden();p.emulate_media(reduced_motion='no-preference')
 p.goto(ORIGIN+'/tools/journal/');expect(p.locator('#output')).to_contain_text('journalctl');ck(p.locator('#tool-workspace').count()==0,'standalone deep link');print('PASS same-document workspace, history, locale, focus, reduced motion, direct links',flush=True)
def semantic_locale_checks(p):
 p.goto(ORIGIN+'/tools/journal/');p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 for lang,label,title in [('tr','Bugün','Journal sorgusu oluşturucu'),('de','Heute','Journal-Abfrageeditor'),('en','Today','Journal query builder')]:
  select_language(p,lang);expect(p.locator('#journal-range option[value=today]')).to_have_text(label)
  expect(p.locator('#journal-range')).to_have_value('today');expect(p).to_have_title(title+' - Hakan İSMAİL')
 p.goto(ORIGIN+'/tools/json/');p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 p.locator('#json').fill('{"Copy":"Today"}');p.locator('#format').click()
 before=p.locator('#output').text_content()
 for lang in ['tr','de','en']:
  select_language(p,lang);expect(p.locator('#json')).to_have_value('{"Copy":"Today"}');expect(p.locator('#output')).to_have_text(before)
 select_language(p,'auto')
 print('PASS semantic localization: option identity, tab titles and literal user data',flush=True)
def browser_security_checks(p):
 p.goto(ORIGIN+'/tools/json/');p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 candidate='{"html":"<img src=x onerror=alert(1)>"}'
 p.locator('#json').fill(candidate);p.locator('#format').click()
 expect(p.locator('#output')).to_contain_text('<img src=x onerror=alert(1)>')
 ck(p.locator('#output img').count()==0,'user data stays text')
 p.goto(ORIGIN+'/tools/csv/');expect(p.locator('#csv-neutralize')).to_be_checked()
 p.goto(ORIGIN+'/tools/');p.locator('[data-tool-id="headers"]').click();p.locator('#text-input').fill('Authorization: Bearer local-test-secret')
 p.locator('#workspace-back').click();expect(p.locator('#tool-workspace')).to_be_hidden()
 p.locator('[data-tool-id="headers"]').click();expect(p.locator('#text-input')).not_to_have_value('Authorization: Bearer local-test-secret')
 print('PASS security: literal output, default formula protection and sensitive draft disposal',flush=True)
def serve(route):
 u=urlparse(route.request.url)
 if u.netloc!=urlparse(ORIGIN).netloc:
  if u.netloc not in ('imgproxy.flathub.org','raw.githubusercontent.com'):errors.append('External request '+route.request.url)
  route.abort();return
 if u.path.startswith('/api/github/'):
  route.fulfill(status=200,content_type='application/json',body='[]');return
 legacy=re.match(r'^/(tr|de)(/.*)?$',u.path)
 if legacy and (legacy.group(2) or '/') in ROUTES:
  route.fulfill(status=301,headers={'Location':(legacy.group(2) or '/')+('?' + u.query if u.query else '')});return
 p=(DIST/unquote(u.path).lstrip('/')).resolve()
 if not p.is_relative_to(DIST):route.fulfill(status=404,body='Not found');return
 if p.is_dir():p=p/'index.html'
 status=200
 if not p.is_file():p=DIST/'404.html';status=404
 mime={'.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml'}.get(p.suffix,mimetypes.guess_type(p.name)[0] or 'application/octet-stream')
 headers={}
 if mime.startswith('text/html'):
  for line in (DIST/'_headers').read_text().splitlines()[1:]:
   if not line.startswith('  '):break
   key,value=line.strip().split(':',1);headers[key]=value.strip()
  if u.path.startswith('/tools/') or u.path=='/tools':
   headers['Content-Security-Policy']=headers['Content-Security-Policy']+", connect-src 'none'"
 route.fulfill(status=status,content_type=mime,headers=headers,body=p.read_bytes())
def checkpage(p,route,width):
 r=p.goto(ORIGIN+route,wait_until='load');ck(r.status==200,route);p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 for js,label in [('document.querySelectorAll("h1").length===1','one H1'),('document.documentElement.scrollWidth <= innerWidth','no overflow'),('document.querySelectorAll("main").length===1','main'),('[...document.images].every(i=>i.classList.contains("official-logo") ? (i.hidden || i.naturalWidth>0) : (i.complete&&i.naturalWidth>0))','images'),('new Set([...document.querySelectorAll("[id]")].map(x=>x.id)).size===document.querySelectorAll("[id]").length','unique IDs'),('[...document.querySelectorAll("label[for]")].every(x=>document.getElementById(x.htmlFor))','labels'),('[...document.querySelectorAll("input,select,textarea")].every(x=>x.labels?.length||x.getAttribute("aria-label")||x.getAttribute("aria-labelledby"))','accessible controls'),('!!document.querySelector(".personal-logo")','personal logo')]:ck(p.evaluate(js),(route,width,label))
 check_layout(p,route,width)
 if route.startswith('/tools/') and route!='/tools/':expect(loc(p,'output')).not_to_have_text('');ck(p.locator('.back-button').is_visible(),route+' back')
with sync_playwright() as pw:
 binary=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
 browser=pw.chromium.launch(executable_path=binary,headless=True,args=['--no-sandbox'])
 for width,height,theme in [(1440,900,'light'),(1440,900,'dark'),(390,844,'light'),(320,740,'dark'),(761,900,'light'),(800,900,'dark')]:
  context=browser.new_context(viewport={'width':width,'height':height},color_scheme=theme,locale='en-US',permissions=['clipboard-read','clipboard-write'])
  if 'SITE_URL' not in os.environ:context.route('**/*',serve)
  p=context.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.on('response',lambda r:errors.append(str(r.status)+' '+r.url) if r.status>=400 else None)
  for route in ROUTES:
   checkpage(p,route,width)
   if width==1440 and theme=='light':
    functional(p,route);advanced_functional(p,route);motion_checks(p,route);toast_checks(p,route);professional_functional(p,route)
   if route in ['/','/projects/','/tools/','/tools/cron/','/tools/color/']:
    p.goto(ORIGIN+route,wait_until='load');p.screenshot(path=str(PREV/f"{route.strip('/').replace('/','-') or 'home'}-{width}-{theme}.png"),full_page=True)
  if width==1440 and theme=='light':
   navigation_checks(context,p)
   browser_security_checks(p)
   semantic_locale_checks(p)
   for lang in ['tr','de']:
    p.goto(ORIGIN+'/tools/');select_language(p,lang)
    for logical in ['/tools/','/tools/text/','/tools/json/','/tools/color/','/tools/encode/','/tools/cron/']:
     checkpage(p,logical,width);localized_functional(p,logical,lang)
   p.goto(ORIGIN+'/tools/json/')
   # Session choice follows same-tab navigation; no permanent storage by default.
   select_language(p,'tr');ck(p.evaluate("localStorage.getItem('hi-language')===null && sessionStorage.getItem('hi-language-session')==='tr'"),'tab-only preference')
   p.reload();expect(p.locator('html')).to_have_attribute('lang','tr')
   new=context.new_page();new.goto(ORIGIN+'/tools/');expect(new.locator('html')).to_have_attribute('lang','en')
   p.locator('.language-switch summary').click();p.locator('#language-remember').check();p.locator('.language-switch summary').press('Escape')
   ck(p.evaluate("localStorage.getItem('hi-language')==='tr' && sessionStorage.getItem('hi-language-session')===null"),'persistent preference')
   new.reload();expect(new.locator('html')).to_have_attribute('lang','tr')
   select_language(p,'de');expect(new.locator('html')).to_have_attribute('lang','de')
   select_language(p,'auto');expect(p.locator('html')).to_have_attribute('lang','en');expect(new.locator('html')).to_have_attribute('lang','en');new.close()
   language_switch_checks(p,'/tools/json/')
   p.goto(ORIGIN+'/tr/tools/text/');expect(p).to_have_url(ORIGIN+'/tools/text/')
   print('PASS common URLs, localized tools, session/persistent preferences and storage synchronization',flush=True)
  if width==390:
   p.goto(ORIGIN+'/');p.locator('.bottom-nav a[href$="tools/"]').click();expect(p).to_have_url(ORIGIN+'/tools/');p.locator('[data-tool-id="cron"]').click();expect(p).to_have_url(ORIGIN+'/tools/cron/');p.locator('[aria-label="Back to tools"]').click();expect(p).to_have_url(ORIGIN+'/tools/')
  context.close();print(f'PASS {len(ROUTES)} routes at {width}px ({theme})',flush=True)
 for locale,lang in [('tr-TR','tr'),('de-AT','de'),('fr-FR','en')]:
  ctx=browser.new_context(locale=locale)
  if 'SITE_URL' not in os.environ:ctx.route('**/*',serve)
  tab=ctx.new_page();tab.goto(ORIGIN+'/tools/');expect(tab.locator('html')).to_have_attribute('lang',lang);ctx.close()
 context=browser.new_context(locale='en-US')
 if 'SITE_URL' not in os.environ:context.route('**/*',serve)
 p=context.new_page()
 for legacy in ['resume','connect','about']:p.goto(ORIGIN+'/'+legacy+'/');expect(p).to_have_url(ORIGIN+'/#about')
 r=p.goto(ORIGIN+'/missing-test/');ck(r.status==404,'404 response');expect(p.locator('h1')).to_have_text('Page not found');context.close();browser.close()
assert not errors,errors
print(f'PASS: {checks.checks} explicit assertions plus Playwright expectations; {len(ROUTES)*6} page/theme/viewport combinations; all tools, navigation, clipboard, redirects and 404.')
