"""Offline regression for the V12 review. Real origin tests stay in browser_test.py."""
import os
from pathlib import Path
os.environ['WORKSPACE_OFFLINE']='1'
from render_test import sync_playwright, expect, render, PREV, check_layout

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or '/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    def open_tool(id):
        p.locator(f'[data-tool-card][data-tool-id="{id}"]').click()
        expect(p.locator('#workspace-content .tool-view-tabs')).to_be_attached()
    def close_tool():
        p.locator('#workspace-back').click();expect(p.locator('#tool-workspace')).to_be_hidden()
    def quick(id):
        p.locator('#quick-open').click();p.locator(f'[data-quick-tool="{id}"]').click();expect(p.locator('#workspace-content .tool-view-tabs')).to_be_attached()
    if not os.environ.get('UX_MOBILE_ONLY'):
        ctx=browser.new_context(viewport={'width':1440,'height':900},locale='en-US',color_scheme='light')
        p=ctx.new_page();render(p,'/tools/',1440)
        open_tool('json');p.locator('#json').fill('{"id":9007199254740993}');p.locator('#format').click();expect(p.locator('#output')).to_contain_text('9007199254740993');p.locator('#validate').click();expect(p.locator('[data-use-output]')).to_be_disabled();expect(p.locator('[data-copy=output]')).to_be_disabled();expect(p.locator('#status')).to_have_text('Syntax is valid.');expect(p.locator('#json')).to_have_value('{"id":9007199254740993}')
        quick('cron');quick('json');expect(p.locator('#json')).to_have_value('{"id":9007199254740993}');close_tool();print('PASS JSON validation + in-memory draft',flush=True)
        open_tool('timestamp');p.locator('#timestamp').fill('1700000000.125');p.locator('#calculate').click();before=p.locator('#output').text_content();p.locator('#timestamp-unit').select_option('milliseconds');expect(p.locator('#timestamp')).to_have_value('1700000000125');expect(p.locator('#output')).to_have_text(before);close_tool();print('PASS timestamp same instant',flush=True)
        open_tool('dns');p.locator('#dns-type').select_option('MX');expect(p.locator('#dns-value')).to_have_value('');p.locator('#dns-example').click();p.locator('#calculate').click();expect(p.locator('#output')).to_contain_text('MX 10 mail.example.org.');p.locator('#dns-type').select_option('A');expect(p.locator('#dns-value')).to_have_value('192.0.2.10');close_tool();print('PASS DNS per-record draft',flush=True)
        open_tool('journal');p.locator('#journal-follow').check();p.locator('#workspace-content .advanced-options summary').click();p.locator('#journal-reverse').check();expect(p.locator('#journal-follow')).not_to_be_checked();expect(p.locator('#output')).to_contain_text('--reverse');close_tool();print('PASS journal exclusive direction',flush=True)
        p.locator('#tool-search').fill('zzzz');quick('json');close_tool();expect(p.locator('#tool-search')).to_be_focused();p.locator('#tool-search').fill('');print('PASS filtered catalog focus',flush=True)
        # Newly explicit operation selectors and visual editors.
        open_tool('encode');p.locator('#encode-input').fill('Hello');p.locator('#calculate').click();expect(p.locator('#output')).to_have_text('SGVsbG8=');p.locator('#reverse-encode').click();expect(p.locator('#encode-mode')).to_have_value('b64d');expect(p.locator('#output')).to_have_text('Hello');close_tool();print('PASS reverse encoder',flush=True)
        open_tool('transfer');p.locator('#transfer-mode').select_option('required-rate');expect(p.locator('#rate')).to_be_hidden();p.locator('#transfer-seconds').fill('800');p.locator('#calculate').click();expect(p.locator('#output')).to_contain_text('100 Mbps');p.locator('#transfer-mode').select_option('max-size');expect(p.locator('#amount')).to_be_hidden();close_tool();print('PASS transfer modes',flush=True)
        open_tool('timer');p.locator('#timer-mode').select_option('monotonic');expect(p.locator('#timer-schedule')).to_be_hidden();expect(p.locator('#output')).to_contain_text('OnBootSec=60s');expect(p.locator('#output')).not_to_contain_text('Persistent=');close_tool();print('PASS timer modes',flush=True)
        open_tool('service');p.locator('#service-restart').select_option('always');p.locator('.tool-layout > .panel:first-child .advanced-options summary').click();p.locator('#service-type').select_option('oneshot');expect(p.locator('#service-restart')).to_have_value('no');expect(p.locator('#service-restart option[value=always]')).to_be_disabled();close_tool();print('PASS service constraints',flush=True)
        open_tool('hash');p.locator('#hash-source').select_option('file');expect(p.locator('#hash-text')).to_be_hidden();expect(p.locator('#hash-file')).to_be_visible();p.locator('#clear-file').click();expect(p.locator('#hash-source')).to_have_value('text');close_tool();print('PASS hash input source',flush=True)
        open_tool('url');p.locator('#text-input').fill('https://example.org/?q=hello&q=world');p.get_by_text('Edit URL query parameters',exact=True).click();p.get_by_role('button',name='Load query parameters').click();fields=p.locator('.ux-list-row input');expect(fields).to_have_count(4);fields.nth(1).fill('new value');p.get_by_role('button',name='Apply query edits').click();expect(p.locator('#text-input')).to_have_value('https://example.org/?q=new+value&q=world');close_tool();print('PASS query editor',flush=True)
        open_tool('raid');p.get_by_text('Edit drives individually',exact=True).click();p.get_by_role('button',name='Add row',exact=True).click();expect(p.locator('.ux-list-row')).to_have_count(5);p.locator('#calculate').click();expect(p.locator('.capacity-bar')).to_be_visible();close_tool();print('PASS disk row editor and actual capacity chart',flush=True)
        open_tool('csv');expect(p.locator('[data-result-preview] table')).to_be_visible();close_tool();open_tool('headers');expect(p.locator('[data-result-preview] table')).to_be_visible();close_tool();print('PASS CSV and HTTP tables',flush=True)
        open_tool('json');p.locator('[data-favorite-id=json]').click();close_tool();expect(p.locator('#pinned-tools [data-tool-id=json]')).to_be_visible();category=p.locator('[data-tool-card][data-tool-id=raid]').get_attribute('data-category');p.locator('.tool-category-filters button').filter(has_text=category).click();expect(p.locator('[data-tool-card][data-tool-id=json]')).to_be_hidden();expect(p.locator('[data-tool-card][data-tool-id=raid]')).to_be_visible();p.locator('.tool-category-filters [data-filter=all]').click();print('PASS favorite and category filters',flush=True)
        ctx.close()
    width=int(os.environ.get('UX_WIDTH','390')); height=900 if width>=761 else 844
    ctx=browser.new_context(viewport={'width':width,'height':height},locale='tr-TR',color_scheme='dark');p=ctx.new_page();render(p,'/tools/',width)
    for id in (os.environ['UX_IDS'].split(',') if os.environ.get('UX_IDS') else p.locator('[data-tool-card]').evaluate_all('(els)=>els.map(e=>e.dataset.toolId)')):
        open_tool(id)
        primary=p.locator('#calculate,#format').first
        if primary.count():
            box=primary.bounding_box();assert box and 0<=box['y'] and box['y']+box['height']<=height,(id,box)
            if width<=760:
                if primary.is_enabled():primary.click()
                else:p.locator('.tool-view-tabs [data-view=result]').click()
                expect(p.locator('.tool-view-tabs [data-view=result]')).to_have_attribute('aria-pressed','true');expect(p.locator('.tool-layout > .panel:last-child')).to_be_visible();p.locator('.tool-view-tabs [data-view=input]').click();expect(p.locator('.tool-layout > .panel:first-child')).to_be_visible()
        elif width<=760:p.locator('.tool-view-tabs [data-view=result]').click();expect(p.locator('.tool-layout > .panel:last-child')).to_be_visible()
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        check_layout(p,id,width)
        if id in ['service','journal','json','raid','cron','chmod']:p.screenshot(path=str(PREV/f'v13-{id}-{width}.png'),animations='disabled')
        close_tool();print('PASS '+str(width)+' '+id,flush=True)
    ctx.close();browser.close()
