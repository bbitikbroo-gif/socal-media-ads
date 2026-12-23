"""Bounded UI smoke for Ultra Admin 2.0. Temporary database.
Usage: timeout 90 python3 tests/ultra_smoke.py  (needs `npm run build`)."""
import subprocess, tempfile, time, os, shutil, signal
from playwright.sync_api import sync_playwright, expect
signal.alarm(85)
data = tempfile.mkdtemp(); PORT = '3994'; BASE = f'http://127.0.0.1:{PORT}'
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL)
errors = []
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1600, 'height': 1000}); pg.set_default_timeout(15000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Smoke'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click(); expect(pg.get_by_role('heading', name='Command Center')).to_be_visible()
        pg.goto(BASE + '/#/ultra'); pg.reload()
        expect(pg.get_by_text('ULTRA 2.0')).to_be_visible()
        expect(pg.get_by_text('Total Users')).to_be_visible()
        pg.get_by_role('button', name='User Management').click(); expect(pg.get_by_role('button', name='Suspend', exact=True)).to_be_visible()
        pg.get_by_role('button', name='Audit Logs').click(); expect(pg.get_by_text('chain:')).to_be_visible()
        pg.get_by_role('button', name='Finance & Monetization').click(); expect(pg.get_by_text('NOT CONNECTED')).to_be_visible()
        pg.get_by_role('button', name='Livestream Control').click(); expect(pg.get_by_text('Required to activate')).to_be_visible()
        b.close()
    assert not errors, errors
    print('PASS: Ultra Admin renders, dashboard/users/audit/stubs work, no browser errors')
finally:
    srv.terminate(); shutil.rmtree(data, ignore_errors=True)
