"""Browser walk-through. Usage: python3 tests/e2e.py  (expects `npm run build`; uses a temporary database)."""
import subprocess, tempfile, time, os, sys, json
from playwright.sync_api import sync_playwright, expect
data = tempfile.mkdtemp(); PORT = '3999'; BASE = f'http://127.0.0.1:{PORT}'
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL)
shots = os.environ.get('SHOTS', tempfile.mkdtemp()); results = []; errors = []
def ok(name, cond=True):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name, flush=True)
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg.set_default_timeout(15000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'status of 4' not in m.text and errors.append(m.text))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Test Owner'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click()
        expect(pg.get_by_role('heading', name='Command Center')).to_be_visible(); ok('owner setup and sign in')
        # project
        pg.goto(BASE + '/#/projects/new')
        pg.get_by_label('Project name').fill('Sylhet Tea Launch'); pg.get_by_label('Brief').fill('Premium black tea for office workers')
        pg.get_by_label('Headline').fill('Fresh from Sylhet'); pg.get_by_label('Body').fill('Hand-picked black tea.'); pg.get_by_label('Call to action').fill('Order today')
        pg.get_by_role('button', name='Save', exact=True).click()
        expect(pg.get_by_text('Eligible for Human Review').first).to_be_visible(); ok('create, save and screen project')
        with pg.expect_download() as d: pg.get_by_role('button', name='Export copy pack').click()
        ok('copy pack export downloads', d.value.suggested_filename.endswith('.json'))
        # image studio
        pg.goto(BASE + '/#/image'); pg.get_by_label('Project').select_option(label='Sylhet Tea Launch')
        pg.get_by_role('button', name='New design').click()
        pg.get_by_role('button', name='Shape').click(); pg.get_by_role('button', name='Text', exact=True).click()
        pg.get_by_label('Canvas preset').select_option('1200x628')
        with pg.expect_download() as d: pg.get_by_role('button', name='Export PNG').click()
        path = d.value.path(); head = open(path, 'rb').read(24)
        ok('image export is a real 1200x628 PNG', head[1:4] == b'PNG' and int.from_bytes(head[16:20], 'big') == 1200 and int.from_bytes(head[20:24], 'big') == 628)
        pg.screenshot(path=shots + '/image.png')
        # video studio
        pg.goto(BASE + '/#/video'); pg.get_by_label('Project').select_option(label='Sylhet Tea Launch')
        pg.get_by_role('button', name='New video').click()
        pg.get_by_role('button', name='Storyboard from copy').click(); pg.get_by_role('button', name='Confirm').click()
        pg.get_by_label('Target length').select_option('6')
        pg.get_by_role('button', name='Generate from scenes').click()
        pg.get_by_role('button', name='Play').click(); time.sleep(1); ok('video preview plays', float(pg.get_by_label('Playhead').input_value()) > 0.3)
        with pg.expect_download(timeout=40000) as d: pg.get_by_role('button', name='Render & export').click()
        size = os.path.getsize(d.value.path()); ok(f'6s video renders and exports ({d.value.suggested_filename.split(".")[-1]}, {size//1024} KB)', size > 10000)
        pg.screenshot(path=shots + '/video.png')
        # whiteboard: approval flow
        pg.goto(BASE + '/#/templates'); pg.get_by_role('button', name='Use template').nth(1).click()
        expect(pg.locator('.react-flow__node')).to_have_count(5); ok('template creates workflow')
        pg.get_by_role('button', name='+ Output').click(); expect(pg.locator('.react-flow__node')).to_have_count(6)
        pg.get_by_role('button', name='Delete node').click(); expect(pg.locator('.react-flow__node')).to_have_count(5); ok('add and delete node')
        pg.get_by_role('button', name='Auto-layout').click(); pg.get_by_role('button', name='Save', exact=False).first.click()
        pg.get_by_label('Project').select_option(label='Sylhet Tea Launch'); pg.get_by_role('button', name='Run workflow').click()
        expect(pg.get_by_role('link', name='Open approval queue')).to_be_visible(); ok('workflow pauses for human approval')
        time.sleep(0.8)
        outside = pg.evaluate("(()=>{const c=document.querySelector('.react-flow').getBoundingClientRect();return [...document.querySelectorAll('.react-flow__node')].filter(n=>{const r=n.getBoundingClientRect();return r.left<c.left-1||r.right>c.right+1||r.top<c.top-1||r.bottom>c.bottom+1}).length})()")
        ok(f'all workflow nodes visible in canvas ({outside} clipped)', outside == 0)
        pg.screenshot(path=shots + '/whiteboard.png')
        pg.goto(BASE + '/#/reviews'); pg.get_by_role('button', name='Open', exact=True).first.click(); pg.get_by_role('button', name='Approve this version').click()
        expect(pg.get_by_text('Marked approved')).to_be_visible(); time.sleep(1)
        pg.goto(BASE + '/#/whiteboard')
        ok('approval recorded')
        # Bangladesh gambling must be blocked
        pg.goto(BASE + '/#/projects/new'); pg.get_by_label('Project name').fill('Blocked bet'); pg.get_by_label('Brief').fill('betting app'); pg.get_by_label('Category').select_option('gambling'); pg.get_by_label('Target country (2-letter code)').fill('BD'); pg.get_by_label('Headline').fill('Guaranteed winnings')
        pg.get_by_role('button', name='Save', exact=True).click()
        expect(pg.get_by_text('Gambling advertising is prohibited in Bangladesh.')).to_be_visible()
        ok('Bangladesh gambling ad is Prohibited and export locked', pg.get_by_role('button', name='Export copy pack').is_disabled())
        pg.screenshot(path=shots + '/blocked.png')
        # other pages
        pg.goto(BASE + '/#/languages'); pg.get_by_label('Project').select_option(label='Sylhet Tea Launch'); pg.get_by_label('headline').fill('সিলেটের তাজা চা'); pg.get_by_role('button', name='Save draft').click(); pg.get_by_role('button', name='Mark reviewed').click(); expect(pg.get_by_text('Marked reviewed')).to_be_visible(); ok('translation save and review')
        pg.goto(BASE + '/#/compliance'); pg.get_by_role('button', name='Licences').click(); pg.get_by_role('button', name='Add', exact=True).click(); pg.get_by_label('Operator legal name').fill('Acme'); pg.get_by_label('Country code').fill('GB'); pg.get_by_role('button', name='Save record').click(); expect(pg.get_by_role('cell', name='Acme GB')).to_be_visible(); ok('licence record added as pending')
        pg.goto(BASE + '/#/rejections'); pg.get_by_label('Rejection notice').fill('Your ad was rejected: misleading claims on the landing page.'); pg.get_by_role('button', name='Analyze').click(); expect(pg.get_by_text('Misleading claims').first).to_be_visible(); ok('rejection analysis')
        pg.goto(BASE + '/#/assets'); pg.locator('input[type=file]').set_input_files(shots + '/image.png'); expect(pg.get_by_text('Uploaded image.png')).to_be_visible(); ok('asset upload')
        pg.goto(BASE + '/#/agents'); pg.locator('section', has_text='Analytics Reporting Agent').first.get_by_role('button', name='Run').click(); expect(pg.get_by_text('No ad-platform performance data')).to_be_visible(); pg.get_by_role('button', name='Close').click(); ok('rules agent runs')
        pg.goto(BASE + '/#/auditor'); pg.get_by_placeholder('https://destination.example').fill('https://example.com/'); pg.get_by_role('button', name='Run audit').click()
        try: expect(pg.get_by_role('cell', name='Secure HTTPS')).to_be_visible(timeout=25000); ok('live landing audit of example.com')
        except Exception: ok('live landing audit of example.com', False)
        pg.goto(BASE + '/#/compliance'); pg.locator('section', has_text='Google Ads').first.get_by_role('button', name='Retrieve').click()
        try: expect(pg.get_by_text('Official page retrieved')).to_be_visible(timeout=25000); ok('official Google Ads policy retrieved')
        except Exception: ok('official Google Ads policy retrieved', False)
        pg.goto(BASE + '/#/integrations'); expect(pg.get_by_text('NOT CONNECTED').first).to_be_visible(); ok('integrations show NOT CONNECTED')
        pg.goto(BASE + '/#/admin'); expect(pg.get_by_text('intact')).to_be_visible(); ok('admin panel and audit chain')
        pg.get_by_role('button', name='AI assistant').click(); pg.get_by_label('Question').fill('what is blocking?'); pg.get_by_role('button', name='Send').click(); expect(pg.get_by_text('Blocked bet: Prohibited').first).to_be_visible(); ok('assistant reports blockers'); pg.get_by_role('button', name='Close assistant').click()
        pg.get_by_label('Color theme').select_option('emerald'); ok('theme switch', pg.evaluate('document.documentElement.dataset.theme') == 'emerald'); pg.get_by_label('Color theme').select_option('electric')
        pg.goto(BASE + '/#/dashboard'); time.sleep(1.2); pg.screenshot(path=shots + '/dashboard.png')
        # responsive: no page-level horizontal overflow
        for w, h in [(390, 844), (820, 1180), (1440, 900)]:
            pg.set_viewport_size({'width': w, 'height': h}); bad = []
            for r in ['dashboard','projects','projects/new','whiteboard','image','video','assets','reviews','compliance','auditor','rejections','languages','agents','integrations','templates','admin']:
                pg.goto(BASE + '/#/' + r); time.sleep(0.35)
                over = pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                if over > 1: bad.append((r, over))
            ok(f'no horizontal overflow at {w}px {bad if bad else ""}', not bad)
            if w == 390: pg.goto(BASE + '/#/dashboard'); time.sleep(1); pg.screenshot(path=shots + '/mobile.png'); pg.get_by_role('button', name='Open menu').click(); ok('mobile menu opens', pg.get_by_role('link', name='Whiteboard').is_visible()); pg.mouse.click(380, 400)
        b.close()
finally:
    srv.terminate()
ok(f'no browser errors {errors[:4] if errors else ""}', not errors)
failed = [n for n, c in results if not c]
print(f'{len(results)-len(failed)}/{len(results)} passed'); sys.exit(1 if failed else 0)
