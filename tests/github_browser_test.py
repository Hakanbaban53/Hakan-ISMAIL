"""Secure virtual origin: live portfolio refresh, offline fallback and tool CSP."""
import json, mimetypes, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
ORIGIN='https://hakanismail.info'
PROJECTS=json.loads((ROOT/'data/projects.json').read_text())['projects']
policy=next(line.split(': ',1)[1] for line in (DIST/'_headers').read_text().splitlines() if line.startswith('  Content-Security-Policy:'))
def repository(project):
    owner,name=project['id'].split('/')
    return {'id':1,'name':name,'full_name':project['id'],'owner':{'login':owner},'private':False,'visibility':'public',
            'archived':name=='rcman' or project['archived'],'language':'<img src=x onerror=alert(1)>' if name=='rcman' else 'Test language'}
with sync_playwright() as pw:
    binary=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    browser=pw.chromium.launch(executable_path=binary,headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(locale='en-US')
    mode='live'
    requests=[]
    def handle(route):
        u=urlparse(route.request.url)
        if u.netloc!='hakanismail.info':
            route.abort();return
        if u.path.startswith('/api/github/'):
            requests.append(u.path)
            if mode=='offline':route.fulfill(status=503,content_type='application/json',body='{}');return
            owner='zarestia-dev' if '/orgs/' in u.path else 'hakanbaban53'
            data=[repository(p) for p in PROJECTS if p['id'].lower().startswith(owner+'/')]
            route.fulfill(status=200,content_type='application/json',body=json.dumps(data));return
        p=(DIST/u.path.lstrip('/')).resolve()
        if p.is_dir():p=p/'index.html'
        if not p.is_file():route.fulfill(status=404);return
        mime={'.mjs':'text/javascript','.js':'text/javascript'}.get(p.suffix,mimetypes.guess_type(p.name)[0] or 'application/octet-stream')
        headers={}
        if p.suffix=='.html':
            headers['Content-Security-Policy']=policy+(", connect-src 'none'" if u.path.startswith('/tools') else ', connect-src '+ORIGIN+'/api/github/')
        route.fulfill(content_type=mime,headers=headers,body=p.read_bytes())
    ctx.route('**/*',handle)
    page=ctx.new_page()
    page.goto(ORIGIN+'/projects/')
    expect(page.locator('#project-live')).to_be_visible()
    expect(page.locator('#project-snapshot')).to_be_hidden()
    card=page.locator('[data-repo="Zarestia-Dev/rcman"]')
    expect(card).to_be_hidden()
    page.locator('[data-filter="archive"]').click()
    expect(card).to_be_visible()
    expect(page.locator('[data-group="archive"] [data-repo="Zarestia-Dev/rcman"]')).to_be_visible()
    expect(card.locator('[data-project-language]')).to_contain_text('<img src=x onerror=alert(1)>')
    assert card.locator('[data-project-language] img').count()==0
    expect(card.locator('.archive-tag')).to_be_visible()
    assert len(requests)==2
    page.locator('.language-switch summary').click()
    page.locator('[name=site-language][value=tr]').check()
    expect(page.locator('#project-live')).to_have_text('GitHub üzerinden güncellendi')
    expect(card.locator('[data-project-language]')).to_contain_text('<img src=x onerror=alert(1)>')
    page.goto(ORIGIN+'/')
    expect(page.locator('[data-repo="Zarestia-Dev/rcman"] .archive-tag')).to_be_visible()
    mode='offline'
    page.goto(ORIGIN+'/projects/')
    page.wait_for_load_state('networkidle')
    expect(page.locator('#project-snapshot')).to_be_visible()
    expect(page.locator('[data-repo="Zarestia-Dev/rcman"]')).to_have_attribute('data-archived','false')
    before=len(requests)
    page.goto(ORIGIN+'/tools/json/')
    page.wait_for_function("document.documentElement.dataset.siteReady==='true'")
    assert page.evaluate("fetch('/api/github/users/Hakanbaban53/repos').then(()=>false,()=>true)"),'CSP blocked tool fetch'
    assert len(requests)==before,'no tool network calls'
    ctx.close();browser.close()
print('PASS project live metadata, archive groups, language switching, untrusted data, snapshot fallback and tool network isolation')
