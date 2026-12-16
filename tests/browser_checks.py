"""Shared browser assertions. Secure-origin tests opt in explicitly."""
import os, re, hashlib
from urllib.parse import urljoin, urlparse
from pathlib import Path
from playwright.sync_api import expect
ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
PREV=ROOT/'previews'
PREV.mkdir(exist_ok=True)
ORIGIN=os.environ.get('SITE_URL','https://hakan-site.test').rstrip('/')
ROUTES=['/','/projects/','/tools/']+['/tools/'+p.parent.name+'/' for p in sorted((DIST/'tools').glob('*/index.html'))]
checks=0

def check_layout(page,route,width):
 for js,label in [
  ('document.documentElement.scrollWidth<=innerWidth','no horizontal overflow'),
  ("(() => {const header=document.querySelector('.header-inner').getBoundingClientRect(), picker=document.querySelector('.theme-picker').getBoundingClientRect(), select=document.querySelector('#theme-mode').getBoundingClientRect(), arrow=document.querySelector('.theme-picker>.icon').getBoundingClientRect();return picker.left>=header.left && picker.right<=header.right-5 && select.left>=picker.left-1 && select.right<=picker.right+1 && arrow.left>=select.left && arrow.right<=select.right-9 && arrow.width>0;})()",'theme control and chevron fully within header'),
  ("(() => {const start=document.querySelector('.header-start').getBoundingClientRect(), end=document.querySelector('.header-controls').getBoundingClientRect(), mid=document.querySelector('.nav,.header-title'); if(!mid||getComputedStyle(mid).display==='none')return start.right<=end.left; const m=mid.getBoundingClientRect();return start.right<=m.left+1 && m.right<=end.left+1;})()",'header components do not overlap')]:
  ck(page.evaluate(js),(route,width,label))
 ck(page.evaluate('''[...document.querySelectorAll(".field select")].every(el => {
  const arrow = el.parentElement.querySelector(".icon");
  if (!arrow || getComputedStyle(el).appearance !== "none") return false;
  if (!el.getClientRects().length) return true;
  const s=el.getBoundingClientRect(), a=arrow.getBoundingClientRect();
  return s.right-a.right>=11 && Math.abs((s.top+s.bottom)-(a.top+a.bottom))<=2 &&
    parseFloat(getComputedStyle(el).paddingRight)>=36 && getComputedStyle(arrow).pointerEvents==="none";
 })'''),(route,width,'inset dropdown chevrons and text clearance'))
def ck(x,msg):
 global checks
 assert x,msg
 checks+=1
def loc(p,id):return p.locator('#'+id)
def fill(p,id,v):loc(p,id).fill(v)
def click(p,id):loc(p,id).click()
def choose(p,id,v):loc(p,id).select_option(v)
def out(p):return loc(p,'output').text_content()
def contains(p,s):expect(loc(p,'output')).to_contain_text(s)
def bad(p):expect(loc(p,'status')).to_have_class(re.compile('error'));ck(out(p)=='','error cleared output')
def functional(p,route,secure=True):
 t=route.split('/')[-2] if route.startswith('/tools/') and route!='/tools/' else ''
 if route=='/':
  for mode in ('dark','light','system'):
   choose(p,'theme-mode',mode);ck(p.evaluate('document.documentElement.dataset.theme||"system"')==mode,'theme '+mode)
  if secure:
   choose(p,'theme-mode','dark');p.reload();expect(loc(p,'theme-mode')).to_have_value('dark');choose(p,'theme-mode','system')
   p.locator('.welcome a').first.click();expect(p).to_have_url(ORIGIN+'/projects/');p.locator('.nav a[href$="tools/"]').click();expect(p).to_have_url(ORIGIN+'/tools/');p.locator('[data-tool-id="cron"]').click();expect(p).to_have_url(ORIGIN+'/tools/cron/');p.locator('[aria-label="Back to tools"]').click();expect(p).to_have_url(ORIGIN+'/tools/');p.locator('.brand').click();expect(p).to_have_url(ORIGIN+'/')
 elif route=='/projects/':
  for f,selector in [('all','[data-project]'),('archive','[data-archived=true]'),('personal','[data-owner=personal][data-archived=false]'),('zarestia','[data-owner=zarestia][data-archived=false]'),('current','[data-archived=false]')]:p.locator('[data-filter='+f+']').click();ck(p.locator('[data-project]:visible').count()==p.locator(selector).count(),f+' filter')
  p.locator('[data-filter=archive]').click();fill(p,'project-search','RealFire');ck(p.locator('[data-project]:visible').count()==1,'project search');fill(p,'project-search','no-such-project-123');expect(loc(p,'no-projects')).to_be_visible()
 elif route=='/tools/':
  ck(p.locator('[data-tool-card]').count()==len(ROUTES)-3,'all tools');fill(p,'tool-search','JWT');ck(p.locator('[data-tool-card]:visible').count()==1,'tool search');fill(p,'tool-search','no-such-tool');expect(loc(p,'no-tools')).to_be_visible();fill(p,'tool-search','');ck(p.locator('[data-tool-card]:visible').count()==len(ROUTES)-3,'clear search')
 elif t=='cron':
  for mode,expected in [('minutes','*/5 * * * *'),('hours','0 */5 * * *'),('daily','0 9 * * *'),('weekly','0 9 * * 1,2,3,4,5'),('monthly','0 9 1 * *')]:choose(p,'cron-mode',mode);expect(loc(p,'output')).to_have_text(expected)
  for preset in p.locator('[data-cron]').all():expr=preset.get_attribute('data-cron');preset.click();expect(loc(p,'output')).to_have_text(expr);ck(1<=p.locator('#runs li').count()<=5,'cron runs')
  fill(p,'cron-custom','invalid');bad(p);fill(p,'cron-custom','0 0 31 FEB *');expect(loc(p,'status')).to_contain_text('Only 0');fill(p,'cron-custom','0 9 * * MON-FRI');choose(p,'cron-mode','advanced');expect(loc(p,'output')).to_have_text('0 9 * * MON-FRI')
  p.locator('.cron-editor summary').nth(0).click();choose(p,'cron-f0-mode','range');fill(p,'cron-f0-start','10');fill(p,'cron-f0-end','40');fill(p,'cron-f0-step','15');contains(p,'10-40/15')
  choose(p,'cron-f0-mode','values');p.locator('[data-cron-select="0:none"]').click();bad(p);p.locator('input[name="cron-f0-values"][value="15"] + span').click();contains(p,'15 9')
  p.locator('.cron-editor summary').nth(2).click();choose(p,'cron-f2-mode','values');p.locator('input[name="cron-f2-values"][value="15"] + span').click();contains(p,'15 9 15')
  p.locator('.cron-editor summary').nth(3).click();choose(p,'cron-f3-mode','step');fill(p,'cron-f3-step','3');contains(p,'*/3')
  p.locator('.cron-editor summary').nth(4).click();choose(p,'cron-f4-mode','any');contains(p,'15 9 15 */3 *')
  choose(p,'cron-mode','custom');fill(p,'cron-custom','0 9 * * *');choose(p,'cron-offset','180');fill(p,'cron-start','2026-12-15T06:00');choose(p,'cron-count','10');ck(p.locator('#runs li').count()==10,'run count');expect(p.locator('#runs li').first).to_contain_text('2026-12-16 06:00Z');fill(p,'cron-command','/usr/local/bin/backup.sh');expect(loc(p,'cron-line-output')).to_have_text('0 9 * * * /usr/local/bin/backup.sh')
 elif t=='cidr':
  choose(p,'cidr-mode','mask');fill(p,'mask','255.255.0.0');click(p,'calculate');contains(p,'192.168.0.0/16');fill(p,'mask','255.0.255.0');click(p,'calculate');bad(p);choose(p,'cidr-mode','cidr')
  fill(p,'cidr','203.0.113.4/31');click(p,'calculate');contains(p,'Usable addresses: 2');fill(p,'cidr','1.2.3.4/33');click(p,'calculate');bad(p);fill(p,'cidr','192.168.0.1/24');loc(p,'cidr').press('Enter');contains(p,'192.168.0.0/24')
 elif t=='chmod':fill(p,'chmod','640');expect(loc(p,'symbolic')).to_have_text('rw-r-----');loc(p,'perm-2').check();contains(p,'chmod 740');fill(p,'chmod','888');bad(p);fill(p,'chmod','755');contains(p,'chmod 755');loc(p,'special-0').check();contains(p,'chmod 4755');expect(loc(p,'symbolic')).to_have_text('rwsr-xr-x');fill(p,'chmod','1777');expect(loc(p,'symbolic')).to_have_text('rwxrwxrwt')
 elif t=='timestamp':fill(p,'timestamp','0');click(p,'calculate');contains(p,'1970-01-01T00:00:00.000Z');choose(p,'timestamp-unit','milliseconds');fill(p,'timestamp','1234');click(p,'calculate');contains(p,'Milliseconds: 1234');fill(p,'timestamp','abc');click(p,'calculate');bad(p);choose(p,'timestamp-mode','date');fill(p,'timestamp-date','2000-01-01T00:00');click(p,'calculate');contains(p,'Seconds: 946684800');choose(p,'timestamp-mode','iso');fill(p,'timestamp-iso','2026-01-01T09:00:00+03:00');click(p,'calculate');contains(p,'2026-01-01T06:00:00.000Z');click(p,'now')
 elif t=='json':fill(p,'json','{"a": 1}');click(p,'minify');expect(loc(p,'output')).to_have_text('{"a":1}');click(p,'format');contains(p,'"a": 1');fill(p,'json','{"a":}');click(p,'format');bad(p);click(p,'clear');expect(loc(p,'json')).to_have_value('');fill(p,'json','[1]');click(p,'validate');expect(loc(p,'output')).to_have_text('');expect(loc(p,'status')).to_have_text('Syntax is valid.');expect(p.locator('[data-use-output]')).to_be_disabled();fill(p,'json','{"z":1,"a":2}');choose(p,'json-indent','4');loc(p,'json-sort').check();click(p,'format');ck(out(p).startswith('{\n    "a": 2'),'sorted JSON')
 elif t=='encode':fill(p,'encode-input','İstanbul 🐧');click(p,'calculate');encoded=out(p);fill(p,'encode-input',encoded);choose(p,'encode-mode','b64d');expect(loc(p,'output')).to_have_text('İstanbul 🐧');fill(p,'encode-input','%%%');click(p,'calculate');bad(p);fill(p,'encode-input','a b&c');choose(p,'encode-mode','urle');contains(p,'a%20b%26c');fill(p,'encode-input','a%20b%26c');choose(p,'encode-mode','urld');contains(p,'a b&c');click(p,'clear');expect(loc(p,'encode-input')).to_have_value('');fill(p,'encode-input','test');choose(p,'encode-mode','hexe');contains(p,'74 65 73 74');fill(p,'encode-input','74 65 73 74');choose(p,'encode-mode','hexd');expect(loc(p,'output')).to_have_text('test')
 elif t=='hash':
  if not secure:
   expect(loc(p,'status')).to_contain_text('HTTPS or localhost');ck(True,'secure hash fallback');return
  fill(p,'hash-text','abc');click(p,'calculate');expect(loc(p,'output')).to_have_text(hashlib.sha256(b'abc').hexdigest());choose(p,'hash-source','file');loc(p,'hash-file').set_input_files({'name':'test.txt','mimeType':'text/plain','buffer':b'file-content'});choose(p,'hash-mode','SHA-512');click(p,'calculate');expect(loc(p,'output')).to_have_text(hashlib.sha512(b'file-content').hexdigest());click(p,'clear-file');expect(loc(p,'output')).to_have_text('');click(p,'calculate');expect(loc(p,'output')).to_have_text(hashlib.sha512(b'abc').hexdigest())
 elif t=='random':
  fill(p,'password-length','8');click(p,'calculate');ck(len(out(p))==8,'password length');fill(p,'password-length','7');click(p,'calculate');bad(p);click(p,'uuid')
  if secure:expect(loc(p,'output')).to_have_text(re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
  else:expect(loc(p,'status')).to_contain_text('HTTPS or localhost')
  fill(p,'password-length','24');fill(p,'password-count','3');loc(p,'password-ambiguous').check();click(p,'calculate');ck(len(out(p).splitlines())==3,'three passwords');ck(not re.search(r'[0O1Il]',out(p)),'ambiguous characters excluded')
 elif t=='bytes':fill(p,'amount','1');choose(p,'unit','KiB');click(p,'calculate');contains(p,'B: 1024');fill(p,'amount','-1');click(p,'calculate');bad(p);fill(p,'amount','8');choose(p,'unit','bit');click(p,'calculate');contains(p,'B: 1')
 elif t=='transfer':fill(p,'amount','10');choose(p,'unit','GB');fill(p,'rate','100');choose(p,'rate-unit','Mbps');click(p,'calculate');contains(p,'13m 20s');fill(p,'rate','0');click(p,'calculate');bad(p);fill(p,'rate','100');fill(p,'efficiency','50');fill(p,'streams','4');click(p,'calculate');contains(p,'26m 40s')
 elif t=='base':fill(p,'amount','FF');choose(p,'base','16');click(p,'calculate');contains(p,'Decimal: 255');fill(p,'amount','GG');click(p,'calculate');bad(p);fill(p,'amount','-1');choose(p,'base','10');choose(p,'base-width','8');click(p,'calculate');contains(p,'11111111')
 elif t=='url':fill(p,'text-input','https://user:secret@example.org/?q=1&q=2');click(p,'calculate');contains(p,'"q": "2"');ck('secret' not in out(p),'credentials hidden');fill(p,'text-input','javascript:alert(1)');click(p,'calculate');bad(p);fill(p,'text-input','https://example.org');fill(p,'url-params','q=a+b');click(p,'build-url');contains(p,'q=a%2Bb')
 elif t=='jwt':contains(p,'Signature not verified');fill(p,'text-input','bad');click(p,'calculate');bad(p);fill(p,'text-input','eyJhbGciOiJub25lIn0.eyJzdWIiOiJleGFtcGxlIn0.');click(p,'calculate');contains(p,'"sub": "example"')
 elif t=='text':fill(p,'text-input','hello world\n🐧');click(p,'calculate');contains(p,'Words (whitespace-separated): 3');fill(p,'text-input','');click(p,'calculate');contains(p,'Lines: 0');fill(p,'text-input','b\na\nb');choose(p,'text-operation','unique');click(p,'transform');ck(out(p)=='b\na','unique lines')
 elif t=='color':fill(p,'text-input','#f00');click(p,'calculate');contains(p,'rgb(255, 0, 0)');fill(p,'text-input','#xyz');click(p,'calculate');bad(p);fill(p,'text-input','#3584e4');click(p,'calculate');choose(p,'color-model','rgb');fill(p,'text-input','0,0,0');fill(p,'contrast-color','#fff');click(p,'calculate');contains(p,'Contrast: 21.00:1')
 elif t=='ipv6':
  contains(p,'Network: 2001:0db8:abcd:');fill(p,'text-input','::/0');click(p,'calculate');contains(p,'340282366920938463463374607431768211456');fill(p,'text-input','::/129');click(p,'calculate');bad(p);fill(p,'text-input','::1/128');click(p,'calculate');contains(p,'Addresses: 1')
 elif t=='timer':
  choose(p,'timer-schedule','weekdays');fill(p,'timer-delay','120');click(p,'calculate');contains(p,'OnCalendar=Mon..Fri');contains(p,'RandomizedDelaySec=120s');fill(p,'timer-service','bad');click(p,'calculate');bad(p);fill(p,'timer-service','backup.service');click(p,'calculate')
 elif t=='duration':
  contains(p,'1h 30m');fill(p,'amount','-1');click(p,'calculate');bad(p);fill(p,'amount','2');choose(p,'unit','w');click(p,'calculate');contains(p,'14d')
 elif t=='date-diff':
  contains(p,'1d 12h');fill(p,'date-end','2025-12-31T00:00');click(p,'calculate');contains(p,'End precedes start');fill(p,'date-end','');click(p,'calculate');bad(p);fill(p,'date-end','2026-01-03T00:00');click(p,'calculate');contains(p,'2d')
 elif t=='csv':
  contains(p,'"name": "rcman"');fill(p,'text-input','a,b\n1');click(p,'calculate');bad(p);choose(p,'csv-mode','json');fill(p,'text-input','[{"a":"x","b":"y"}]');click(p,'calculate');contains(p,'"x","y"')
 elif t=='headers':
  contains(p,'[redacted]');ck('session=example' not in out(p),'cookie redacted');loc(p,'headers-hide').uncheck();click(p,'calculate');contains(p,'session=example');fill(p,'text-input','bad');click(p,'calculate');bad(p);fill(p,'text-input','HTTP/1.1 204 No Content\nX-Test: 1');click(p,'calculate');contains(p,'204 No Content')
 elif t=='vlsm':
  contains(p,'Office: 192.168.10.0/25');loc(p,'vlsm-p2p').check();expect(loc(p,'output')).to_have_text('');click(p,'calculate');contains(p,'Uplink: 192.168.10.224/31');fill(p,'vlsm-requests','Too large: 1000');click(p,'calculate');bad(p);fill(p,'vlsm-requests','LAN: 30');click(p,'calculate');contains(p,'LAN: 192.168.10.0/27')
 elif t=='ports':
  contains(p,'Intersection: 7 ports: 443, 8005-8010');fill(p,'ports-a','0');click(p,'calculate');bad(p);fill(p,'ports-a','1-65535');fill(p,'ports-b','1,65535');choose(p,'port-protocol','UDP');click(p,'calculate');contains(p,'A only: 65533 ports: 2-65534')
 elif t=='dns':
  contains(p,'app.example.org. 3600 IN A 192.0.2.10');choose(p,'dns-type','MX');expect(loc(p,'dns-priority-wrap')).to_be_visible();fill(p,'dns-owner','app.example.org');fill(p,'dns-value','mail.example.org');click(p,'calculate');contains(p,'IN MX 10 mail.example.org.');choose(p,'dns-type','PTR');fill(p,'dns-value','mail.example.org');fill(p,'dns-owner','192.0.2.10');click(p,'calculate');contains(p,'10.2.0.192.in-addr.arpa.');fill(p,'dns-owner','192.0.2.999');click(p,'calculate');bad(p);fill(p,'dns-owner','2001:db8::1');click(p,'calculate');contains(p,'.ip6.arpa.')
 elif t=='raid':
  contains(p,'Estimated usable: 12000000000000 B');choose(p,'raid-level','6');click(p,'calculate');contains(p,'Estimated usable: 8000000000000 B');fill(p,'raid-drives','4 4 4');click(p,'calculate');bad(p);choose(p,'raid-level','5');click(p,'calculate');contains(p,'Failure tolerance: 1 drive')
 elif t=='service':
  contains(p,'User=backup');contains(p,'ProtectSystem=strict');fill(p,'service-user','root');click(p,'calculate');bad(p);fill(p,'service-user','backup');fill(p,'service-args','$HOME\n%n');loc(p,'service-harden').uncheck();click(p,'calculate');contains(p,'"$$HOME" "%%n"');ck('ProtectSystem=' not in out(p),'hardening disabled explicitly')
 elif t=='journal':
  contains(p,"--unit='sshd.service'");choose(p,'journal-boot-choice','-1');choose(p,'journal-range','manual');fill(p,'journal-since',"today's time");loc(p,'journal-follow').check();click(p,'calculate');contains(p,"--since='today'\\''s time'");contains(p,'--follow');fill(p,'journal-unit','--help');click(p,'calculate');bad(p);fill(p,'journal-unit','nginx.service');click(p,'calculate');contains(p,"--unit='nginx.service'")
 elif t=='regex':
  contains(p,'2 matches');fill(p,'regex-pattern','(');click(p,'calculate');bad(p);fill(p,'regex-pattern','^(a+)+$');fill(p,'text-input','a'*30000+'!');click(p,'calculate');expect(loc(p,'status')).to_contain_text('time limit',timeout=5000);fill(p,'regex-pattern','a');fill(p,'text-input','aba');click(p,'calculate');contains(p,'2 matches')
 if t=='json':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'json','{"a/b":{"~x":42}}');fill(p,'json-pointer','/a~1b/~0x');click(p,'resolve-pointer');expect(loc(p,'output')).to_have_text('42')
 elif t=='encode':
  fill(p,'encode-input','foobar');choose(p,'encode-mode','base32_encode');expect(loc(p,'output')).to_have_text('MZXW6YTBOI======');fill(p,'encode-input','MZXW6YTBOI======');choose(p,'encode-mode','base32_decode');expect(loc(p,'output')).to_have_text('foobar')
 elif t=='text':
  fill(p,'text-input','a👩‍💻e\u0301');choose(p,'text-operation','reverse_graphemes');click(p,'transform');expect(loc(p,'output')).to_have_text('e\u0301👩‍💻a')
 elif t=='ipv6':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'text-input','2001:db8::1/126');click(p,'inspect-ipv6');contains(p,'Canonical network: 2001:db8::/126');fill(p,'ipv6-prefix','128');click(p,'split-ipv6');contains(p,'2001:db8::3/128');fill(p,'ipv6-address','2001:db8::4');click(p,'contains-ipv6');contains(p,'outside the network')
 elif t=='duration':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();choose(p,'duration-exact-mode','clock');fill(p,'duration-exact-value','-01:30:00.5');click(p,'exact-duration');contains(p,'Nanoseconds: -5400500000000')
 elif t=='date-diff':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'calendar-start','2026-01-02');fill(p,'calendar-end','2026-01-05');loc(p,'calendar-inclusive').check();fill(p,'calendar-holidays','2026-01-02');click(p,'business-days');contains(p,'Business days: 1')
 if t:
  p.locator('[data-copy="output"]').click()
  if secure:expect(loc(p,'status')).to_have_text('Copied to clipboard.');ck(p.evaluate('navigator.clipboard.readText()')==out(p),'clipboard '+t)
  else:expect(loc(p,'status')).to_contain_text('Clipboard unavailable');ck(True,'clipboard fallback')
  expect(p.locator('.site-toast')).to_have_count(1);expect(p.locator('.toast-message')).to_contain_text('Copied to clipboard.' if secure else 'Clipboard unavailable');p.locator('.toast-close').click();expect(p.locator('.site-toast')).to_have_count(0)
  if p.locator('.tool-help').count():p.locator('.tool-help summary').click();ck(p.locator('.tool-help').get_attribute('open') is not None,'help '+t)

def advanced_functional(p,route,secure=True):
 t=route.split('/')[-2] if route.startswith('/tools/') and route!='/tools/' else ''
 if route=='/tools/':
  fill(p,'tool-search','aggregate');ck(p.locator('[data-tool-card]:visible').count()==2,'advanced keyword search');loc(p,'tool-search').press('Escape');ck(p.locator('[data-tool-card]:visible').count()==len(ROUTES)-3,'search escape')
 elif t=='chmod':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'symbolic-input','-rwsr-xr-x');click(p,'parse-symbolic');contains(p,'chmod 4755');fill(p,'umask','0077');choose(p,'requested-mode','666');click(p,'apply-umask');contains(p,'chmod 600')
 elif t=='timestamp':
  choose(p,'timestamp-mode','iso');fill(p,'timestamp-iso','2026-01-01T12:00:00Z');p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();click(p,'compare-zones');contains(p,'15:00:00 GMT+03:00');contains(p,'07:00:00 GMT-05:00')
 elif t=='hash':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'hash-text','Hi There');choose(p,'hash-mode','SHA-256');choose(p,'hmac-encoding','hex');fill(p,'hmac-key','0b'*20);click(p,'hmac')
  if secure:expect(loc(p,'output')).to_have_text('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7')
  else:expect(loc(p,'status')).to_contain_text('HTTPS or localhost')
  click(p,'clear-key');expect(loc(p,'hmac-key')).to_have_value('');expect(loc(p,'output')).to_have_text('')
 elif t=='random':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();click(p,'random-token');expect(loc(p,'output')).to_have_text(re.compile('^[a-f0-9]{64}$'));click(p,'uuid-v7');expect(loc(p,'output')).to_have_text(re.compile('^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
 elif t=='text':
  fill(p,'text-input','a😀\u200b');click(p,'unicode-inspect');contains(p,'1: U+1F600');contains(p,'3: U+200B')
 elif t=='timer':
  choose(p,'timer-mode','monotonic');click(p,'calculate');contains(p,'OnBootSec=60s');contains(p,'OnUnitActiveSec=3600s');ck('Persistent=' not in out(p),'monotonic timer omits Persistent')
 elif t=='cidr':
  fill(p,'cidr','192.0.2.17/24');p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'ipv4-prefix','26');click(p,'split-ipv4');contains(p,'192.0.2.192/26');expect(loc(p,'output')).to_be_visible();expect(loc(p,'subnet-result')).to_be_hidden();fill(p,'range-first','192.0.2.1');fill(p,'range-last','192.0.2.6');click(p,'range-cover');contains(p,'192.0.2.4/31');fill(p,'network-list','192.0.2.0/25\n192.0.2.128/25');click(p,'aggregate');expect(loc(p,'output')).to_have_text('192.0.2.0/24');click(p,'calculate');expect(loc(p,'subnet-result')).to_be_visible()
 elif t=='ipv6':
  if p.locator('.advanced-options').get_attribute('open') is None:p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click()
  fill(p,'range-first','2001:db8::1');fill(p,'range-last','2001:db8::6');click(p,'range-cover');contains(p,'2001:db8::4/127');click(p,'aggregate');expect(loc(p,'output')).to_have_text('2001:db8::/64')
 elif t=='json':
  if p.locator('.advanced-options').get_attribute('open') is None:p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click()
  fill(p,'json','{ "n":9007199254740993,"n":-0 }');click(p,'lossless-minify');expect(loc(p,'output')).to_have_text('{"n":9007199254740993,"n":-0}');click(p,'lossless-format');contains(p,'9007199254740993')
 elif t=='base':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'radix-value','ZZ');click(p,'convert-radix');expect(loc(p,'output')).to_have_text('1295')
 elif t=='bytes':
  choose(p,'unit','B');p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'exact-bytes','9007199254740993');click(p,'convert-exact-bytes');contains(p,'B: 9007199254740993')
 elif t=='transfer':
  choose(p,'transfer-mode','required-rate');fill(p,'amount','10');choose(p,'unit','GB');fill(p,'efficiency','50');fill(p,'transfer-seconds','800');click(p,'calculate');contains(p,'200 Mbps');choose(p,'transfer-mode','max-size');click(p,'calculate');contains(p,'5 GB')
 elif t=='url':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'text-input','https://u:p@example.org/?z=1&utm_source=test&a=2#top');loc(p,'url-sort').check();click(p,'clean-url');expect(loc(p,'output')).to_have_text('https://example.org/?a=2&z=1')
 elif t=='csv':
  choose(p,'csv-mode','json');fill(p,'text-input','[{"name":"=1+1"}]');loc(p,'csv-neutralize').check();click(p,'calculate');contains(p,"'=1+1")
 elif t=='regex':
  choose(p,'regex-operation','replace');fill(p,'regex-pattern','a');fill(p,'regex-flags','g');fill(p,'text-input','aba');fill(p,'regex-replacement','$&');click(p,'calculate');expect(loc(p,'output')).to_have_text('$&b$&');choose(p,'regex-operation','split');fill(p,'regex-pattern',',');fill(p,'text-input','a,b');click(p,'calculate');contains(p,'"a"');contains(p,'"b"');choose(p,'regex-operation','match');fill(p,'regex-pattern','^(a+)+$');fill(p,'text-input','a'*30000+'!');click(p,'calculate');click(p,'cancel-regex');expect(loc(p,'status')).to_have_text('Cancelled.');expect(loc(p,'cancel-regex')).to_be_disabled();fill(p,'regex-pattern','a');fill(p,'text-input','aba');click(p,'calculate');contains(p,'2 matches')

def motion_checks(p,route):
 if route!='/tools/base/':return
 details=p.locator('.advanced-options');summary=details.locator('summary')
 if details.get_attribute('open') is not None:summary.click()
 p.wait_for_timeout(500)
 ck(p.evaluate("getComputedStyle(document.querySelector('main')).animationName==='none'"),'no page-entry animation')
 closed=details.bounding_box()['height'];summary.click();p.wait_for_timeout(300);opened=details.bounding_box()['height'];ck(opened>closed+100,'details opens')
 ck(p.evaluate("""(()=>{document.querySelector('#radix-value').value='ABC';document.querySelector('#convert-radix').click();return document.querySelector('#output').getAnimations().length===0;})()"""),'no result movement')
 summary.click();p.wait_for_timeout(300);ck(abs(details.bounding_box()['height']-closed)<2,'details closes')
 p.emulate_media(reduced_motion='reduce')
 ck(p.evaluate("getComputedStyle(document.querySelector('main')).animationName==='none'"),'no page animation in reduced motion')
 summary.click();ck(details.bounding_box()['height']>closed+100,'reduced motion opens immediately')
 ck(p.evaluate("""(()=>{document.querySelector('#radix-value').value='ZZ';document.querySelector('#convert-radix').click();return document.querySelector('#output').getAnimations().length===0;})()"""),'no result animation in reduced motion')
 p.emulate_media(reduced_motion='no-preference')


def toast_checks(p,route,secure=True):
 if route!='/tools/vlsm/':return
 fill(p,'vlsm-requests','');expect(p.locator('[data-copy="output"]')).to_be_disabled();expect(p.locator('[data-download="output"]')).to_be_disabled()
 p.evaluate("for(let i=0;i<2;i++) document.dispatchEvent(new CustomEvent('site:toast',{detail:{message:'Notification test',kind:'error'}}))");expect(p.locator('.site-toast')).to_have_count(1)
 p.locator('.toast-close').focus();p.locator('.toast-close').press('Escape');expect(p.locator('.site-toast')).to_have_count(0)
 fill(p,'vlsm-requests','LAN: 30');click(p,'calculate');contains(p,'LAN:')
 p.emulate_media(reduced_motion='reduce')
 p.evaluate("document.dispatchEvent(new CustomEvent('site:toast',{detail:{message:'Notification test',kind:'info'}}))")
 expect(p.locator('.site-toast')).to_have_count(1);expect(p.locator('#toast-announcement')).to_have_text('Notification test');ck(p.evaluate("document.querySelector('.site-toast').getAnimations().length===0"),'reduced motion toast')
 p.locator('.toast-close').click();expect(p.locator('.site-toast')).to_have_count(0)
 p.emulate_media(reduced_motion='no-preference')
 p.evaluate("for(let i=0;i<5;i++) document.dispatchEvent(new CustomEvent('site:toast',{detail:{message:'Test '+i}}))")
 expect(p.locator('.site-toast')).to_have_count(3);expect(p.locator('.toast-message').last).to_have_text('Test 4')
 p.locator('.toast-close').last.focus();p.mouse.move(0,0);p.wait_for_timeout(4900);expect(p.locator('.site-toast')).to_have_count(1);expect(p.locator('.toast-message')).to_have_text('Test 4');p.locator('.toast-close').press('Escape');expect(p.locator('.site-toast')).to_have_count(0)
 if secure:
  with p.expect_download() as event:p.locator('[data-download="output"]').click()
  download=event.value;ck(download.suggested_filename=='vlsm-output.txt','save filename');ck(Path(download.path()).read_text()==out(p),'save exact result');expect(p.locator('.toast-message')).to_have_text('Download requested.');p.locator('.toast-close').click();expect(p.locator('.site-toast')).to_have_count(0)


def professional_functional(p,route,secure=True):
 t=route.split('/')[-2] if route.startswith('/tools/') and route!='/tools/' else ''
 if not t:return
 # Use the same real form controls as a visitor; advanced sections remain opt-in.
 details=p.locator('.advanced-options')
 for section in details.all():
  if section.get_attribute('open') is None:section.locator('summary').click()
 if t=='cron':
  choose(p,'cron-mode','custom');fill(p,'cron-custom','@daily');expect(loc(p,'output')).to_have_text('@daily');ck(p.locator('#runs li').count()>0,'macro calendar preview');fill(p,'cron-custom','@reboot');expect(loc(p,'output')).to_have_text('@reboot');ck(p.locator('#runs li').count()==0,'reboot has no calendar preview')
 elif t in ('cidr','ipv6'):
  fill(p,'cidr' if t=='cidr' else 'text-input','192.0.2.0/24' if t=='cidr' else '2001:db8::/64');fill(p,'compare-network','192.0.2.0/25' if t=='cidr' else '2001:db8::/65');click(p,'compare-network-run');contains(p,'First network contains second');fill(p,'network-list','192.0.2.0/25' if t=='cidr' else '2001:db8::/65');expect(loc(p,'output')).to_have_text('');click(p,'subtract-network');expect(loc(p,'output')).to_have_text('192.0.2.128/25' if t=='cidr' else '2001:db8:0:0:8000::/65')
 elif t=='chmod':
  fill(p,'chmod','644');fill(p,'chmod-change','u+x,g-w');click(p,'chmod-apply');contains(p,'chmod 744')
 elif t=='timestamp':
  fill(p,'precise-time','-1');choose(p,'precise-unit','nanoseconds');click(p,'precise-timestamp');contains(p,'1969-12-31T23:59:59.999999999Z')
 elif t=='json':
  loc(p,'json-sort').uncheck();p.locator('[data-import="json"]').set_input_files({'name':'precision.json','mimeType':'application/json','buffer':b'{"n":9007199254740993}'});expect(loc(p,'json')).to_have_value('{"n":9007199254740993}');expect(loc(p,'output')).to_have_text('');click(p,'minify');expect(loc(p,'output')).to_have_text('{"n":9007199254740993}');loc(p,'json-sort').check();click(p,'format');bad(p);click(p,'json-inspect');contains(p,'number lexemes: 1');fill(p,'json','{"new":true}');expect(loc(p,'output')).to_have_text('');expect(p.locator('[data-copy="output"]')).to_be_disabled();expect(p.locator('[data-download="output"]')).to_be_disabled()
 elif t=='encode':
  fill(p,'encode-input','00 FF 80');choose(p,'encode-mode','hexb64');expect(loc(p,'output')).to_have_text('AP+A');fill(p,'encode-input','AP+A');choose(p,'encode-mode','b64hex');expect(loc(p,'output')).to_have_text('00 ff 80')
 elif t=='hash':
  fill(p,'hash-text','abc');click(p,'hash-all')
  if secure:contains(p,hashlib.sha512(b'abc').hexdigest());fill(p,'hash-text','new');expect(loc(p,'output')).to_have_text('')
  else:expect(loc(p,'status')).to_contain_text('HTTPS or localhost')
 elif t=='random':fill(p,'uuid-inspect','00000000-0000-0000-0000-000000000000');click(p,'inspect-uuid');expect(loc(p,'output')).to_have_text('Nil UUID')
 elif t=='bytes':choose(p,'unit','B');fill(p,'exact-bytes','4097');fill(p,'block-size','4096');click(p,'align-blocks');contains(p,'Padding bytes: 4095')
 elif t=='transfer':fill(p,'rate','100');choose(p,'rate-unit','Mbps');fill(p,'efficiency','100');fill(p,'streams','1');fill(p,'transfer-rtt','40');fill(p,'transfer-window','256');click(p,'transfer-window-run');contains(p,'upper bound: 52.4288 Mbps')
 elif t=='base':choose(p,'base','16');fill(p,'amount','FF00');choose(p,'bits-width','16');click(p,'inspect-bits');contains(p,'Little endian: 00 FF')
 elif t=='url':fill(p,'text-input','https://u:secret@example.org:443/a');fill(p,'url-compare','https://example.org/b');click(p,'compare-url');contains(p,'Same origin: yes');ck('secret' not in out(p),'URL comparison hides credentials')
 elif t=='jwt':
  import base64,hmac
  enc=lambda b:base64.urlsafe_b64encode(b).decode().rstrip('=')
  message=enc(b'{"alg":"HS256"}')+'.'+enc(b'{"exp":1767225660,"iss":"test","aud":"client"}')
  key=bytes.fromhex('ab'*32);signature=enc(hmac.digest(key,message.encode(),'sha256'))
  fill(p,'text-input',message+'.'+signature);fill(p,'jwt-time','2026-01-01T00:00');fill(p,'jwt-key',key.hex());fill(p,'jwt-issuer','test');fill(p,'jwt-audience','client');click(p,'verify-jwt')
  if secure:contains(p,'HMAC signature valid');fill(p,'jwt-audience','bad');click(p,'verify-jwt');bad(p)
  else:expect(loc(p,'status')).to_contain_text('HTTPS or localhost')
  click(p,'clear-jwt-key');expect(loc(p,'jwt-key')).to_have_value('');expect(loc(p,'output')).to_have_text('')
 elif t=='text':fill(p,'text-input','aa😀');click(p,'text-frequency');contains(p,'U+0061  2')
 elif t=='color':choose(p,'color-model','hex');fill(p,'text-input','#000');fill(p,'contrast-color','#fff');fill(p,'color-opacity','50');click(p,'color-composite');contains(p,'HEX: #808080')
 elif t=='timer':choose(p,'timer-schedule','daily');fill(p,'timer-zone','Europe/Istanbul');fill(p,'timer-calendar-accuracy','1');click(p,'calculate');contains(p,'Europe/Istanbul');contains(p,'AccuracySec=1s')
 elif t=='duration':choose(p,'duration-exact-mode','units');fill(p,'duration-exact-value','1h 30min 250ms');click(p,'exact-duration');contains(p,'Nanoseconds: 5400250000000')
 elif t=='date-diff':fill(p,'calendar-start','2026-01-02');fill(p,'calendar-end','2026-01-05');loc(p,'calendar-inclusive').check();p.locator('[name=workday]').evaluate_all('(els)=>els.forEach(e=>e.checked=["0","6"].includes(e.value))');fill(p,'calendar-holidays','2026-01-04');click(p,'business-days');contains(p,'Business days: 1')
 elif t=='csv':choose(p,'csv-mode','csv');fill(p,'text-input','name;value\n"a,b";2');click(p,'detect-delimiter');expect(loc(p,'csv-delimiter')).to_have_value(';');contains(p,'"name": "a,b"')
 elif t=='headers':fill(p,'text-input','HTTP/1.1 200 OK\nCache-Control: public, private\nSet-Cookie: secret=x');click(p,'analyze-headers');contains(p,'conflicting cache');ck('secret=x' not in out(p),'header analysis hides sensitive data')
 elif t=='regex':choose(p,'regex-operation','test-lines');fill(p,'regex-pattern','^a');fill(p,'regex-flags','g');fill(p,'text-input','a\na\nb');click(p,'calculate');contains(p,'2/3 lines match')
 elif t=='vlsm':choose(p,'vlsm-format','json');fill(p,'vlsm-requests','LAN: 30');click(p,'calculate');import json;ck(json.loads(out(p))['allocated']==32,'structured VLSM');choose(p,'vlsm-format','text');click(p,'calculate')
 elif t=='ports':fill(p,'ports-b','80,81,443');choose(p,'port-protocol','TCP');click(p,'nft-ports');expect(loc(p,'output')).to_have_text('tcp dport { 80-81, 443 }')
 elif t=='dns':choose(p,'dns-type','SRV');fill(p,'dns-owner','_sip._tcp.example.org');fill(p,'dns-value','sip.example.org');fill(p,'dns-port','5060');click(p,'calculate');contains(p,'IN SRV 10 0 5060 sip.example.org.');choose(p,'dns-type','TXT');fill(p,'dns-owner','example.org');fill(p,'dns-value','v=spf1 -all');click(p,'calculate');contains(p,'IN TXT "v=spf1 -all"')
 elif t=='raid':fill(p,'raid-drives','4 4 4 6');choose(p,'raid-level','5');fill(p,'raid-spares','1');fill(p,'raid-reserve','10');click(p,'calculate');contains(p,'Capacity after reservation: 7200000000000 B')
 elif t=='service':choose(p,'service-type','oneshot');choose(p,'service-restart','no');loc(p,'service-remain').check();loc(p,'service-online').check();loc(p,'service-harden').check();fill(p,'service-writable','/var/lib/backup');click(p,'calculate');contains(p,'Type=oneshot');contains(p,'ReadWritePaths=/var/lib/backup')
 elif t=='journal':loc(p,'journal-follow').uncheck();loc(p,'journal-reverse').check();fill(p,'journal-identifier','worker');fill(p,'journal-pid','123');click(p,'calculate');contains(p,"--identifier='worker' _PID=123");loc(p,'journal-follow').check();click(p,'calculate');bad(p)
 ck(True,'professional operation '+t)

def select_language(p,lang):
 menu=p.locator('.language-switch')
 if menu.get_attribute('open') is None:menu.locator('summary').click()
 menu.locator(f'input[name=site-language][value={lang}]').check()
 menu.locator('summary').press('Escape')
 expect(menu).not_to_have_attribute('open','')

def localized_functional(p,logical,lang):
 """Exercise locale-specific behavior on the common URL."""
 ck(p.locator('html').get_attribute('lang')==lang,'document language')
 menu=p.locator('.language-switch')
 menu.locator('summary').click()
 ck(menu.locator('#language-current').text_content()==lang.upper(),'current language')
 ck(menu.locator('input[name=site-language]:checked').input_value() in ['auto',lang],'language mode')
 menu.locator('summary').press('Escape');ck(menu.get_attribute('open') is None,'language menu Escape')
 if logical=='/tools/':
  search='ağ' if lang=='tr' else 'netz' if lang=='de' else 'network'
  fill(p,'tool-search',search);ck(0<p.locator('[data-tool-card]:visible').count()<28,'localized catalog search');fill(p,'tool-search','')
  p.locator('#favorites-filter').click();ck(p.locator('#favorites-filter').get_attribute('aria-pressed')=='true','favorites filter');p.locator('#favorites-filter').click()
  loc(p,'quick-open').click();expect(loc(p,'quick-access')).to_be_visible();expect(loc(p,'quick-search')).to_be_focused()
  fill(p,'quick-search','JWT');expect(p.locator('[data-quick-tool]:visible')).to_have_count(1)
  ck(urlparse(urljoin(ORIGIN+logical,p.locator('[data-quick-tool]:visible').get_attribute('href'))).path=='/tools/jwt/','localized quick-access route')
  loc(p,'quick-search').press('Escape');expect(loc(p,'quick-access')).not_to_be_visible()
 elif logical=='/tools/text/':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click()
  expect(loc(p,'text-locale')).to_have_value(lang)
  fill(p,'text-input','Iİıi');choose(p,'text-locale','tr');click(p,'locale-lower');expect(loc(p,'output')).to_have_text('ıiıi');click(p,'locale-upper');expect(loc(p,'output')).to_have_text('IİIİ')
  fill(p,'text-input','Merhaba, dünya!');click(p,'locale-words');expect(loc(p,'output')).to_have_text({'tr':'2 sözcük','de':'2 Wörter','en':'2 words'}[lang])
  star=p.locator('[data-favorite-id=text]');before=star.get_attribute('aria-pressed');star.click();expect(star).to_have_attribute('aria-pressed','false' if before=='true' else 'true')
  star.click();expect(star).to_have_attribute('aria-pressed',before)
 elif logical=='/tools/json/':
  p.locator('.tool-layout > .panel:first-child .advanced-options:not(.ux-generated) > summary').first.click();fill(p,'json','{"number":9007199254740993}');fill(p,'json-pointer','/number');click(p,'resolve-pointer');expect(loc(p,'output')).to_have_text('9007199254740993')
  fill(p,'json-pointer','/missing');click(p,'resolve-pointer');bad(p)
  if lang!='en':ck('Pointer does not resolve.' not in loc(p,'status').text_content(),'translated error')
 elif logical=='/tools/color/':
  fill(p,'text-input','#ff0000');p.locator('.advanced-options summary').first.click();click(p,'perceptual-color');contains(p,'oklch(0.627955 0.257683 29.233885)')
 elif logical=='/tools/encode/':
  fill(p,'encode-input','İstanbul\n"');choose(p,'encode-mode','literal_rust');expect(loc(p,'output')).to_have_text('"İstanbul\\n\\\""')
 elif logical=='/tools/cron/':
  choose(p,'cron-mode','daily');expect(loc(p,'output')).to_have_text('0 9 * * *');ck('UTC' in loc(p,'cron-description').text_content(),'schedule syntax unchanged')
  if lang!='en':ck('Every day' not in loc(p,'cron-description').text_content(),'translated cron description')


def language_switch_checks(p,logical):
 """Live DOM identity and current tool data survive manual switches."""
 old_lang=p.locator('html').get_attribute('lang')
 old_url=p.url
 initial=p.evaluate("""()=>{window.localeTestNodes=[...document.querySelectorAll('main input,main textarea,main select')];return window.localeTestNodes.map(e=>[e.value,e.checked]);}""")
 output=p.locator('#output')
 before=output.text_content() if output.count() else None
 title=p.locator('h1').text_content()
 times=p.locator('#runs code').all_text_contents() if logical=='/tools/cron/' else None
 for lang in ['tr','de','en',old_lang]:
  select_language(p,lang);expect(p.locator('html')).to_have_attribute('lang',lang)
  ck(p.url==old_url,'language switch leaves URL intact')
  ck(p.evaluate("window.localeTestNodes.every(e=>e.isConnected)"),'original input DOM nodes preserved')
  ck(p.evaluate("window.localeTestNodes.map(e=>[e.value,e.checked])")==initial,'form values preserved')
  if before is not None:ck(output.text_content()==before,'existing output preserved')
  if times is not None:ck(p.locator('#runs code').all_text_contents()==times,'cron execution timestamps preserved')
  ck(p.locator('.language-switch #language-current').text_content()==lang.upper(),'locale badge')
 ck(p.locator('h1').text_content()==title,'round trip restores heading')
 select_language(p,'auto');expect(p.locator('html')).to_have_attribute('lang',old_lang)
