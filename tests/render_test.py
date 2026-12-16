"""Offline Chromium rendering and UI tests for environments blocking navigation.
Uses built markup/styles/scripts; secure-origin and navigation checks belong to browser_test.py.
"""
import base64, re, mimetypes, os, json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import browser_checks as shared
from browser_checks import ROOT,DIST,PREV,ROUTES,ck,check_layout,functional,advanced_functional,motion_checks,toast_checks,professional_functional,localized_functional,language_switch_checks
ASSETS=next((DIST/'assets').iterdir())
css=(ASSETS/'styles.css').read_text(); theme=(ASSETS/'theme.js').read_text()
# Resolve the same local module graph for the offline-only harness. No fake tool results.
from functools import lru_cache
@lru_cache(maxsize=None)
def module_url(path):
 source=module_source(path)
 return 'data:text/javascript;base64,'+base64.b64encode(source.encode()).decode()
def module_source(path):
 source=path.read_text()
 if path.name=='workspace.mjs' and os.environ.get('WORKSPACE_OFFLINE'):
  # about:blank cannot use cross-path history entries. Only adapt the URL
  # mapping in this offline harness; real route handling is in browser_test.py.
  source=source.replace("if (!['http:', 'https:'].includes(catalogURL.protocol)) return;", "if (!['http:', 'https:', 'about:'].includes(catalogURL.protocol)) return;")
  source=source.replace('[el.dataset.toolId, el.href]', "[el.dataset.toolId, catalogURL.href.split('#')[0]+'#'+el.dataset.toolId]")
 if path.name=='tool-ui.js':
  worker=module_source(ASSETS/'regex-worker.js')
  source=source.replace("new URL('./regex-worker.js',import.meta.url)", 'URL.createObjectURL(new Blob(['+json.dumps(worker)+'],{type:"text/javascript"}))')
 return re.sub(r"(['\"])(\./[^'\"]+\.(?:mjs|js))\1",lambda m: m[1]+module_url((path.parent/m[2]).resolve())+m[1],source)
errors=[]

def render(p,route,width):
 path=DIST/route.strip('/')/'index.html';html=path.read_text();html=re.sub(r'<script\b.*?</script>','',html,flags=re.S);html=re.sub(r'<link\b[^>]+>','',html)
 def embed(m):
  file=(path.parent/m.group(1)).resolve();assert file.is_relative_to(DIST) and file.exists(),file
  mime=mimetypes.guess_type(file.name)[0];return 'src="data:'+mime+';base64,'+base64.b64encode(file.read_bytes()).decode()+'"'
 html=re.sub(r'(<img class="official-logo" )src="https:[^"]+"',r'\1',html);html=re.sub(r'src="([^" ]+\.(?:png|svg|ico))"',embed,html);html=html.replace('</head>','<style>'+css+'</style></head>');p.set_content(html);p.add_script_tag(content=theme);p.add_script_tag(content=module_source(ASSETS/'site.js'),type='module');p.wait_for_function("document.documentElement.dataset.siteReady==='true'")
 logical=route
 if logical.startswith('/tools/') and logical!='/tools/':p.wait_for_function("document.querySelector('#output')?.textContent || document.querySelector('#status')?.classList.contains('error')")
 ck(p.locator('h1').count()==1,route+' H1');ck(p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(route,width,'overflow',p.evaluate('document.documentElement.scrollWidth')));ck(p.evaluate('[...document.images].every(i=>i.classList.contains("official-logo") ? (i.hidden||i.naturalWidth>0) : (i.complete&&i.naturalWidth>0))'),route+' images');ck(p.evaluate('new Set([...document.querySelectorAll("[id]")].map(x=>x.id)).size===document.querySelectorAll("[id]").length'),route+' unique IDs');ck(p.evaluate('[...document.querySelectorAll("label[for]")].every(x=>document.getElementById(x.htmlFor))'),route+' labels');ck(p.evaluate('[...document.querySelectorAll("input,select,textarea")].every(x=>x.labels?.length||x.getAttribute("aria-label")||x.getAttribute("aria-labelledby"))'),route+' accessible controls');ck(p.locator('.personal-logo').count()>=1,route+' logo')
 check_layout(p,logical,width)
 if route=='/':
  ck(p.evaluate("parseFloat(getComputedStyle(document.querySelector('.btn')).transitionDuration)>0"),'motion enabled')
  p.emulate_media(reduced_motion='reduce')
  ck(p.evaluate("parseFloat(getComputedStyle(document.querySelector('.btn')).transitionDuration)===0"),'reduced motion')
  p.emulate_media(reduced_motion='no-preference')
 if logical.startswith('/tools/') and logical not in ['/tools/','/tools/hash/','/tools/regex/']:expect(p.locator('#output')).not_to_have_text('')

def workspace_offline(p,lang,width,scheme):
 # Real DOM, module mounting, and same-document history; only URLs are fragments.
 expect(p.locator('#tool-workspace')).to_be_hidden()
 p.evaluate("window.catalogNode=document.querySelector('#tool-search')")
 ids=p.locator('[data-tool-card]').evaluate_all('(els)=>els.map(e=>e.dataset.toolId)')
 if os.environ.get('WORKSPACE_IDS'):ids=os.environ['WORKSPACE_IDS'].split(',')
 for id in ids:
  p.locator(f'[data-tool-card][data-tool-id="{id}"]').click()
  expect(p.locator('#tool-workspace')).to_be_visible()
  expect(p.locator('#workspace-back')).to_be_visible()
  p.wait_for_function("document.querySelector('#workspace-content #output')?.textContent || document.querySelector('#workspace-content #status')?.classList.contains('error')",timeout=5000)
  ck(p.evaluate("window.catalogNode.isConnected && document.querySelector('#tool-catalog').hidden"),'catalog retained')
  ck(p.evaluate("new Set([...document.querySelectorAll('[id]')].map(x=>x.id)).size===document.querySelectorAll('[id]').length"),'unique workspace IDs')
  ck(p.evaluate("document.documentElement.scrollWidth<=innerWidth && document.querySelector('#main').scrollWidth<=document.querySelector('#main').clientWidth"),(id,'workspace overflow'))
  check_layout(p,id,width)
  if id=='journal':
   expect(p.locator('#journal-range option[value=today]')).to_have_text({'tr':'Bugün','de':'Heute','en':'Today'}[lang])
   shared.choose(p,'journal-range','custom');shared.fill(p,'journal-start','2026-02-01T09:00');shared.fill(p,'journal-end','2026-02-02T12:00');shared.click(p,'calculate');shared.contains(p,"--since='2026-02-01 09:00:00'")
   shared.select_language(p,'de' if lang!='de' else 'tr');expect(p.locator('#journal-start')).to_have_value('2026-02-01T09:00');shared.contains(p,"--since='2026-02-01 09:00:00'");shared.select_language(p,lang)
   p.screenshot(path=str(PREV/f'{lang}-journal-overlay-{width}-{scheme}.png'),animations='disabled')
  if id=='color':
   shared.fill(p,'text-input','#ff0000');shared.choose(p,'color-model','oklch');shared.contains(p,'HEX: #FF0000');shared.choose(p,'color-model','rgb');expect(p.locator('#text-input')).to_have_value('255, 0, 0')
  if id=='encode':
   shared.choose(p,'encode-mode','b64d');p.locator('[data-example="encode-input"]').click();shared.click(p,'calculate');shared.contains(p,'Hello, world!')
  p.locator('#workspace-back').click();expect(p.locator('#tool-workspace')).to_be_hidden();expect(p.locator('[data-tool-card][data-tool-id="'+id+'"]')).to_be_focused()
  print('PASS workspace '+id,flush=True)
 if ids:
  p.go_forward();expect(p.locator('#tool-workspace')).to_be_visible();p.go_back();expect(p.locator('#tool-workspace')).to_be_hidden()

if __name__ == '__main__':
 views=[(1440,900,'light'),(1440,900,'dark'),(390,844,'light'),(320,740,'dark'),(761,900,'light'),(800,900,'dark')]
 rendered=0
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),headless=True,args=['--no-sandbox'])
  for width,height,scheme in views:
   if os.environ.get('RENDER_SCHEMES') and scheme not in os.environ['RENDER_SCHEMES'].split(','):continue
   if os.environ.get('RENDER_WIDTHS') and str(width) not in os.environ['RENDER_WIDTHS'].split(','):continue
   for lang in os.environ.get('RENDER_LOCALES','en').split(','):
    context=browser.new_context(viewport={'width':width,'height':height},color_scheme=scheme,device_scale_factor=1,locale={'en':'en-US','tr':'tr-TR','de':'de-DE'}[lang])
    rendered_before=rendered
    for route in ROUTES:
     if os.environ.get("RENDER_ROUTES") and route not in os.environ["RENDER_ROUTES"].split(","):continue
     # A new document/realm prevents module caching across offline set_content calls.
     p=context.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
     try:render(p,route,width)
     except Exception as error:raise AssertionError(f"Render failed for {route} ({lang}) at {width}px ({scheme})") from error
     rendered+=1;expect(p.locator('html')).to_have_attribute('lang',lang)
     if os.environ.get('WORKSPACE_OFFLINE') and route=='/tools/': workspace_offline(p,lang,width,scheme)
     if route in ['/','/projects/','/tools/','/tools/cron/','/tools/color/','/tools/text/','/tools/json/','/tools/ipv6/','/tools/timer/','/tools/regex/','/tools/vlsm/','/tools/ports/','/tools/dns/','/tools/raid/','/tools/service/','/tools/journal/']:
      p.screenshot(path=str(PREV/f"{lang}-{route.strip('/').replace('/','-') or 'home'}-{width}-{scheme}.png"),full_page=True,animations='disabled')
     if width==1440 and scheme=='light' and not os.environ.get('RENDER_LAYOUT_ONLY'):
      if lang!='en':localized_functional(p,route,lang)
      elif not os.environ.get('LANGUAGE_ONLY'):
       if route=='/tools/regex/' and not p.locator('#output').text_content():
        expect(p.locator('#status')).to_contain_text('worker unavailable');print('Regex worker blocked by offline Chromium; fallback verified',flush=True)
       else:
        functional(p,route,secure=False);advanced_functional(p,route,secure=False);motion_checks(p,route);toast_checks(p,route,secure=False);professional_functional(p,route,secure=False)
      if os.environ.get('LANGUAGE_ONLY') and route in ['/','/tools/','/tools/json/','/tools/cron/','/tools/text/','/tools/cidr/']:
       language_switch_checks(p,route)
     if os.environ.get('LANGUAGE_ONLY') and route in ['/','/tools/','/tools/json/']:
      p.locator('.language-switch summary').click();ck(p.evaluate("(()=>{const r=document.querySelector('.language-menu').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()"),'language menu fits viewport')
      p.screenshot(path=str(PREV/f"{lang}-{route.strip('/').replace('/','-') or 'home'}-language-menu-{width}-{scheme}.png"),animations='disabled')
     p.close()
    context.close();print(f'PASS {rendered-rendered_before} rendered routes ({lang}) at {width}px ({scheme})',flush=True)
  browser.close()
 assert not errors,errors
 print(f'PASS {shared.checks} explicit assertions plus Playwright expectations; {rendered} rendered route/viewport/theme combinations.')
