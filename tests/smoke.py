"""Bounded smoke test: one 6s 720p /logo command, real WebM download, full decode. Temporary database.
Usage: timeout 90 python3 tests/smoke.py  (needs `npm run build` and `pip install av`)."""
import subprocess, tempfile, time, os, shutil, sys, signal
import av
from playwright.sync_api import sync_playwright, expect
signal.alarm(85)
data = tempfile.mkdtemp(); PORT = '3996'; BASE = f'http://127.0.0.1:{PORT}'
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL)
errors = []
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg.set_default_timeout(20000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Smoke'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click(); expect(pg.get_by_role('heading', name='Command Center')).to_be_visible()
        print('step: signed in', flush=True)
        pg.goto(BASE + '/#/video')
        pg.get_by_label('Video command').fill('/logo ARe Technology 6s 720p'); pg.get_by_role('button', name='Run command', exact=True).click()
        expect(pg.get_by_label('Logo tagline')).to_have_value('Technology')
        print('step: command created the video', flush=True)
        with pg.expect_download(timeout=50000) as d: pg.get_by_role('button', name='Render & export').click()
        os.makedirs('samples', exist_ok=True); path = 'samples/smoke-are-logo-6s-720p.webm'; d.value.save_as(path)
        print('step: downloaded', flush=True)
        b.close()
    c = av.open(path); v = c.streams.video[0]; frames = sum(1 for _ in c.decode(v))
    w, h, dur, codec = v.codec_context.width, v.codec_context.height, c.duration / 1e6, v.codec_context.name; c.close()
    ok = (w, h) == (1280, 720) and abs(dur - 6) < 0.25 and abs(frames - 180) <= 2 and not errors
    print(f"{'PASS' if ok else 'FAIL'} {path}: {codec} {w}x{h}, {dur:.2f}s, {frames} frames, {os.path.getsize(path)} bytes, browser errors: {errors}")
    sys.exit(0 if ok else 1)
finally:
    srv.terminate(); shutil.rmtree(data, ignore_errors=True)
