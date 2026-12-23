"""Command-to-video and manual-import browser test; decodes every downloaded file.
Usage: python3 tests/video_e2e.py  (needs `npm run build` and `pip install av`). Temporary database."""
import subprocess, tempfile, time, os, sys, shutil, re, urllib.request
import av
from playwright.sync_api import sync_playwright, expect
data = tempfile.mkdtemp(); PORT = '3998'; BASE = f'http://127.0.0.1:{PORT}'
out = os.environ.get('OUT', tempfile.mkdtemp()); os.makedirs(out, exist_ok=True)
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL)
results = []; errors = []; external = []
def ok(name, cond=True):
    results.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name, flush=True)
def probe(path):
    c = av.open(path); v = c.streams.video[0]; frames = []; times = []
    for f in c.decode(v):
        times.append(f.time); frames.append(f.to_ndarray(format='rgb24')[::8, ::8].astype('int16'))
    diff = lambda a, b: float(abs(frames[a] - frames[b]).mean())
    info = dict(codec=v.codec_context.name, w=v.codec_context.width, h=v.codec_context.height, n=len(frames), last=round(times[-1], 2),
                header=round(c.duration / 1e6, 2) if c.duration else None, container=c.format.name,
                motion=round(diff(len(frames)//6, len(frames)//2), 2), bright=round(float(frames[-5].max()), 0))
    c.close(); return info
def check(label, path, w, h, secs, keep=None):
    i = probe(path); print('   ', label, i, f'{os.path.getsize(path)//1024} KB')
    ok(f'{label}: decodable {w}x{h}, about {secs}s, moving, header duration set', i['w'] == w and i['h'] == h and abs(i['last'] - secs) < 0.6 and i['header'] and abs(i['header'] - secs) < 0.6 and abs(i['n'] - secs * 30) <= 2 and i['motion'] > 0.3 and i['bright'] > 150)
    if keep: shutil.copy(path, f'{out}/{keep}')
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg.set_default_timeout(20000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'status of 4' not in m.text and errors.append(m.text))
        pg.on('request', lambda r: r.url.startswith(('http://', 'https://')) and not r.url.startswith(BASE) and external.append(r.url))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Test Owner'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click()
        expect(pg.get_by_role('heading', name='Command Center')).to_be_visible()
        pg.goto(BASE + '/#/video')
        box = pg.get_by_label('Video command'); run = pg.get_by_role('button', name='Run command')
        def command(t):
            expect(box).to_be_visible(); box.fill(t); run.click()
        command('/free-status'); expect(pg.get_by_test_id('free-status')).to_contain_text('NOT CONNECTED'); ok('/free-status shows native video NOT CONNECTED')
        print('   ', pg.get_by_test_id('free-status').inner_text().replace('\n', ' | '))

        command('/logo ARe Technology 6s'); expect(pg.get_by_label('Logo tagline')).to_have_value('Technology'); ok('/logo command creates an editable 6s scene')
        pg.get_by_label('Playhead').fill('4.5'); time.sleep(0.5); pg.screenshot(path=out + '/logo-editor.png')
        with pg.expect_download(timeout=40000) as d: command('/export')
        check('command /export (16:9 WebM)', d.value.path(), 1280, 720, 6, 'are-technology-logo-16x9.webm')
        expect(pg.get_by_test_id('render-result')).to_be_visible()
        dur = pg.get_by_test_id('render-result').evaluate('v => new Promise(r => v.readyState ? r(v.duration) : v.onloadedmetadata = () => r(v.duration))')
        ok(f'rendered file plays in the in-app player (duration {dur:.2f}s)', 5.4 < dur < 6.6)
        pg.get_by_test_id('render-result').evaluate('v => v.play()'); time.sleep(1.5)
        ok('in-app playback advances', pg.get_by_test_id('render-result').evaluate('v => v.currentTime') > 0.8)
        pg.screenshot(path=out + '/logo-result.png', full_page=True)

        command('/render'); expect(pg.get_by_text('already rendered', exact=False).first).to_be_visible(); ok('/render on an unchanged video says it is already rendered')
        expect(pg.get_by_role('progressbar').first).to_have_attribute('aria-valuenow', '100')
        pg.get_by_label('Export format').select_option('webm')
        opts = pg.get_by_label('Export format').locator('option').all_inner_texts(); print('    format options:', opts)
        if 'MP4' in opts:
            pg.get_by_label('Export format').select_option('mp4')
            with pg.expect_download(timeout=40000) as d: pg.get_by_role('button', name='Render & export').click()
            check('MP4 (H.264)', d.value.path(), 1280, 720, 6, 'are-technology-logo-16x9.mp4'); pg.get_by_label('Export format').select_option('webm')
        else: print('NOTE MP4 is not offered by this test browser; MP4 path NOT TESTED')

        command('৬ সেকেন্ডের ARe টেকনোলজি লোগো অ্যানিমেশন বানাও ভার্টিক্যাল'); expect(pg.get_by_label('Logo tagline')).to_have_value('টেকনোলজি')
        with pg.expect_download(timeout=40000) as d: command('ডাউনলোড করো')
        check('Bangla command (9:16)', d.value.path(), 720, 1280, 6, 'are-technology-logo-9x16-bn.webm')
        pg.get_by_label('Playhead').fill('5'); time.sleep(0.5); pg.screenshot(path=out + '/bangla.png')

        command('/video "Ideas" "Built well" 6s square slide'); expect(pg.get_by_label('Scene style')).to_have_value('caption')
        with pg.expect_download(timeout=40000) as d: command('/export')
        check('/video two scenes (1:1)', d.value.path(), 720, 720, 6)

        command('/storyboard "One" "Two" 30s'); expect(pg.get_by_role('status').filter(has_text='30s 16:9 storyboard')).to_be_visible(); ok('/storyboard builds 30s scenes')
        pg.get_by_role('button', name='Render & export').click(); time.sleep(1)
        pg.get_by_role('button', name='Cancel render').click(); expect(pg.get_by_text('Render cancelled. Nothing was saved.')).to_be_visible(); ok('cancel stops the render and saves nothing')

        command('/video "Guaranteed winnings" 6s'); expect(pg.get_by_role('status').filter(has_text='Refused')).to_be_visible(); ok('regulated wording refused by command')

        # Manual fallback: import a local file, then render it with the local engine.
        expect(pg.get_by_role('link', name='Open arena.ai/video (manual)')).to_have_attribute('href', 'https://arena.ai/video')
        command('/video "Imported footage" 6s'); expect(pg.get_by_role('textbox', name='On-screen text')).to_have_value('Imported footage')
        pg.get_by_label('Import local video', exact=False).set_input_files(out + '/are-technology-logo-16x9.webm')
        pg.get_by_role('button', name='Import video file').click(); pg.get_by_role('button', name='Confirm').click()
        expect(pg.get_by_text('Video imported')).to_be_visible(); expect(pg.get_by_role('textbox', name='Title', exact=True)).to_have_value('Imported clip'); ok('local video import adds an editable scene')
        total = pg.evaluate("Number(document.querySelector('[aria-label=Playhead]').max)")
        with pg.expect_download(timeout=60000) as d: pg.get_by_role('button', name='Render & export').click()
        check(f'manual import then render ({total:.0f}s)', d.value.path(), 1280, 720, total, 'manual-import-render.webm')
        pg.get_by_label('Playhead').fill('9'); time.sleep(1); pg.screenshot(path=out + '/manual.png', full_page=True)
        # /animate an uploaded image, with an uploaded audio track.
        import wave, math, struct
        from PIL import Image, ImageDraw
        im = Image.new('RGB', (800, 600), (10, 90, 60)); g = ImageDraw.Draw(im); g.ellipse((200, 100, 600, 500), fill=(250, 250, 240)); im.save(out + '/shape.png')
        with wave.open(out + '/tone.wav', 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100); w.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(i * 2 * math.pi * 440 / 44100))) for i in range(44100 * 6)))
        pg.goto(BASE + '/#/assets'); pg.locator('input[type=file]').set_input_files(out + '/shape.png'); expect(pg.get_by_text('Uploaded shape.png')).to_be_visible()
        pg.goto(BASE + '/#/video'); pg.get_by_text('Use uploaded assets', exact=False).click(); pg.get_by_role('checkbox', name='shape.png').check()
        command('/animate "Circle study" 6s zoom in'); expect(pg.get_by_role('status').filter(has_text='16:9 animate')).to_be_visible(); expect(pg.get_by_role('combobox', name='Motion')).to_have_value('zoom-in')
        pg.locator('label', has_text='Upload audio').locator('input').set_input_files(out + '/tone.wav'); pg.get_by_role('button', name='Confirm').click(); expect(pg.get_by_text('tone.wav').first).to_be_attached()
        time.sleep(1); now = pg.get_by_label('Export format').locator('option').all_inner_texts()
        if 'MP4' not in now: print('NOTE MP4 is not offered for videos with audio in this test browser (no AAC encoder); MP4+audio NOT TESTED')
        for fmt in [o.lower() for o in now]:
            pg.get_by_label('Export format').select_option(fmt)
            with pg.expect_download(timeout=60000) as d: pg.get_by_role('button', name='Render & export').click()
            path = d.value.path(); check(f'/animate uploaded image ({fmt})', path, 1280, 720, 6)
            c = av.open(path); a = c.streams.audio; peak = max((abs(f.to_ndarray()).max() for f in c.decode(audio=0)), default=0) if a else 0
            name = a[0].codec_context.name if a else None; c.close(); ok(f'{fmt} has an audible audio track ({name}, peak {peak:.2f})', a and peak > 0.05)
        for leftover in ['shape.png', 'tone.wav']: os.remove(f'{out}/{leftover}')
        pg.set_viewport_size({'width': 390, 'height': 844}); time.sleep(0.5)
        ok('no horizontal overflow at 390px', pg.evaluate('document.documentElement.scrollWidth - window.innerWidth') <= 1)
        b.close()
finally:
    srv.terminate()
ok(f'no browser requests to external hosts {external[:3]}', not external)
ok(f'no browser errors {errors[:4]}', not errors)
print(f'{sum(results)}/{len(results)} passed'); sys.exit(0 if all(results) else 1)
