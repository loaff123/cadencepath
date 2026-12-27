"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def check_layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not page.evaluate("""[...document.querySelectorAll('button,select,input,textarea')].some(
        e=>e.offsetWidth>0 && !(e.textContent.trim() || e.labels?.length || e.getAttribute('aria-label')))""")
        assert not page.evaluate("""[...document.querySelectorAll('input,select,button')].some(
        e=>e.offsetWidth && !e.closest(".scroll") && e.getBoundingClientRect().right > innerWidth+0.5)""")

    def ready():
        expect(L('#studio')).to_be_visible(timeout=15000)
        expect(L('#export')).to_be_enabled()
        check_layout()

    def download(id):
        with page.expect_download() as d:
            click(id)
        return d.value.path().read_bytes()

    example=json.loads(get('evidence/ridge.json'))
    page.goto(url,wait_until='networkidle')
    ready()
    expect(L('#stage')).to_have_text('Stage 8 / 18')
    assert '9.536' in L('#selectors').inner_text()
    assert len(L('#card tbody tr').all())==18
    page.screenshot(path=out/f'en-{w}.png',full_page=True)
    assert json.loads(download('export'))==example
    assert download('csv')==get('examples/ridge.csv')
    assert download('sheet')==subprocess.check_output(['node',str(ROOT/'cli.mjs'),'card',str(ROOT/'examples/ridge.csv')])
    L('[data-method=greedy]').press('Enter')
    expect(L('[data-method=greedy]')).to_be_focused()
    assert 'Greedy' in L('#sheet').inner_text()
    expect(L('#mode')).to_have_text('Greedy')
    assert [[int(v) for v in line.split(',')[4:6]] for line in download('sheet').decode().splitlines()[1:]]==example['greedy']['path']
    L('[data-method=midpoint]').click()
    expect(L('#mode')).to_have_text('Midpoint')
    assert [[int(v) for v in line.split(',')[4:6]] for line in download('sheet').decode().splitlines()[1:]]==example['midpoint']['path']
    L('[data-method=plan]').click()
    click('worst')
    expect(L('#stage')).to_have_text('Stage 10 / 18')
    expect(L('#slider')).to_be_focused()
    page.keyboard.press('ArrowRight')
    expect(L('#stage')).to_have_text('Stage 11 / 18')
    click('prev')
    click('next')
    L('#entry').select_option('open')
    L('[data-budget="0"]').click()
    expect(L('#cap')).to_have_value('0')
    L('#cap').select_option('6')
    check_layout()
    expect(L('#curve button')).to_have_count(7)
    assert L('#curve button').evaluate_all('bs=>bs.every(b=>b.scrollWidth<=b.clientWidth)')
    L('#cap').select_option('2')
    L('#entry').select_option('hold')
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    expect(L('#help')).to_be_focused()
    L('button[data-i="7"]').click()
    click('lang')
    assert '区间规划' in L('#mode').inner_text()
    check_layout()
    page.screenshot(path=out/f'zh-{w}.png',full_page=True)
    click('edit')
    check_layout()
    L('#rings').fill('50,34')
    expect(L('#apply')).to_be_disabled()
    click('reset')
    L('#text').fill('33,30,hold')
    expect(L('#apply')).to_be_disabled()
    L('#file').set_input_files(dict(name='large.csv',mimeType='text/csv',buffer=b'A'*500001))
    expect(L('#apply')).to_be_disabled()
    route=get('examples/ridge.csv').replace(b'2105',b'2080').replace(b'\n',b'\r\n')
    L('#file').set_input_files(dict(name='test.csv',mimeType='text/csv',buffer=route))
    expect(L('#wheel')).to_have_value('2080')
    click('apply')
    ready()
    with tempfile.TemporaryDirectory() as folder:
        source=Path(folder)/'route.csv'
        source.write_bytes(route)
        blob=Path(folder)/'result.json'
        blob.write_bytes(download('export'))
        subprocess.check_output(['node',str(ROOT/'cli.mjs'),'verify',str(source),str(blob)])
    click('edit')
    L('#text').fill('20,22,rear')
    click('apply')
    expect(L('#entry')).to_be_hidden()
    expect(L('#next')).to_be_disabled()
    click('lang')
    if w == 390:
        click('edit')
        def paste(n):
            assert L('#text').evaluate('''(el,n)=>{
                el.select()
                const dt=new DataTransfer()
                dt.setData('text/plain','20,22,open\\r\\n'.repeat(n))
                return !el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,cancelable:true}))
            }''',n)
        paste(50000)
        expect(L('#apply')).to_be_disabled()
        paste(10000)
        expect(L('#message')).to_have_text('10000 stages ready')
        click('apply')
        expect(L('#stage')).to_have_text('Stage 1 / 10000')
        click('edit')
        click('reset')
        data=b'\n'.join(route.splitlines()[:4])+b'\n'+b'20,22,open\n'*10000
        L('#file').set_input_files(dict(name='long.csv',mimeType='text/csv',buffer=data))
        expect(L('#message')).to_have_text('10000 stages ready')
        click('apply')
        L('#slider').press('End')
        expect(L('#stage')).to_have_text('Stage 10000 / 10000')
        expect(L('#card tbody tr')).to_have_count(40)
        check_layout()
        assert len(download('sheet').splitlines())==10001
        click('earlier')
        expect(L('#card button').first).to_have_text('9921')
        click('later')
        expect(L('#card button').first).to_have_text('9961')
    page.reload(wait_until='networkidle')
    ready()
    assert json.loads(download('export'))==example
    assert all(u.startswith(url) for u in seen),seen
    assert {url+x for x in ('chart.mjs','app.mjs','solve.mjs','style.css','examples/ridge.csv')}<=seen
    assert not errors,errors
    print('PASS',w,h,'EN ZH, keyboard, stage, restrictions, CSV, downloads, CLI, reload, console',flush=True)
    page.close()


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/cadencepath/'
        else:
            stage=Path(temp)/'cadencepath'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/cadencepath/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/ridge.csv',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator('#retry')).to_be_visible()
            p.unroute('**/examples/ridge.csv')
            p.locator('#retry').click()
            expect(p.locator('#stage')).to_have_text('Stage 8 / 18')
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
