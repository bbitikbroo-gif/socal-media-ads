"""Bounded UI smoke for local agent tools and draft subtitle naming. Temporary database.
Usage: timeout 90 python3 tests/agents_smoke.py  (needs `npm run build`)."""
import subprocess, tempfile, time, os, shutil, signal
from playwright.sync_api import sync_playwright, expect
signal.alarm(85)
data = tempfile.mkdtemp(); PORT = '3995'; BASE = f'http://127.0.0.1:{PORT}'
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL)
errors = []
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg.set_default_timeout(15000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Smoke'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click(); expect(pg.get_by_role('heading', name='Command Center')).to_be_visible()
        pid = pg.evaluate("""async () => { const t = Object.values(localStorage).concat(Object.values(sessionStorage)).find(v => /^[\\w.-]{20,}$/.test(v));
          const r = await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify({ name: 'Tea', brief: 'Loose leaf tea.', category: 'general', country: 'BD', copy: { headline: 'Fresh tea' } }) }); return (await r.json()).id }""")
        assert pid, 'project not created'
        pg.goto(BASE + '/#/agents'); pg.reload()
        expect(pg.get_by_role('button', name='Run Security Monitoring Agent')).to_be_enabled()
        assert pg.get_by_role('button', name='Run ').count() == 20
        pg.get_by_role('button', name='Run Security Monitoring Agent').click()
        expect(pg.get_by_text('audit chain: intact')).to_be_visible()
        with pg.expect_download() as d: pg.get_by_role('button', name='Download').click()
        assert 'LOCAL DETERMINISTIC' in open(d.value.path()).read()
        print('step: agents ok', flush=True)
        pg.goto(BASE + '/#/languages'); pg.get_by_label('Project', exact=True).select_option(pid)
        pg.get_by_label('headline').fill('চা'); pg.get_by_role('button', name='Insert disclosure draft').click()
        with pg.expect_download() as d: pg.get_by_role('button', name='Subtitles (SRT)').click()
        assert d.value.suggested_filename.endswith('-DRAFT-unreviewed.srt'), d.value.suggested_filename
        expect(pg.get_by_text('AI translation: NOT CONNECTED')).to_be_visible()
        b.close()
    assert not errors, errors
    print('PASS: 20 agent Run buttons, local run + download, draft SRT label, no browser errors')
finally:
    srv.terminate(); shutil.rmtree(data, ignore_errors=True)
