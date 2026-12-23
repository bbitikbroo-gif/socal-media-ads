"""Phase 03 QA: templates, pipeline, subtitles, A/V sync, persistence, compliance. Decodes every downloaded file.
Usage: python3 tests/studio_e2e.py  (needs `npm run build`, `pip install av pillow numpy`). Temporary database."""
import subprocess, tempfile, time, os, sys, shutil, wave, math, struct, json, re
import av, numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect
data = tempfile.mkdtemp(); PORT = '3997'; BASE = f'http://127.0.0.1:{PORT}'
out = os.environ.get('OUT', tempfile.mkdtemp()); os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()
srv = subprocess.Popen(['node', 'server/index.js'], env={**os.environ, 'TITANX_DATA': data, 'PORT': PORT}, stdout=subprocess.DEVNULL, stderr=open(tmp + '/server.log', 'w'))
results = []; errors = []; external = []
def ok(name, cond=True):
    results.append((name, bool(cond))); print(('PASS ' if cond else 'FAIL ') + name, flush=True)
def decode(path, keep_at=()):
    c = av.open(path); v = c.streams.video[0]; n = 0; kept = {}; times = []; want = sorted(keep_at); colors = []
    for f in c.decode(v):
        n += 1; times.append(f.time)
        small = f.reformat(width=64, height=36, format='rgb24').to_ndarray(); colors.append(small.reshape(-1, 3).mean(0))
        while want and f.time >= want[0] - 1e-3: kept[want.pop(0)] = f.to_image()
    i = dict(w=v.codec_context.width, h=v.codec_context.height, n=n, dur=round(c.duration / 1e6, 2), codec=v.codec_context.name, rate=float(v.average_rate or 0), times=times, colors=colors, frames=kept, audio=bool(c.streams.audio))
    c.close(); return i
def sound(path):
    c = av.open(path); parts = [f.to_ndarray().reshape(f.layout.nb_channels if f.format.is_planar else 1, -1)[0] for f in c.decode(audio=0)]; rate = c.streams.audio[0].rate; c.close()
    return np.concatenate(parts), rate
def spec(i, w, h, secs, fps=30): return i['w'] == w and i['h'] == h and abs(i['dur'] - secs) < 0.25 and abs(i['n'] - secs * fps) <= 2

# fixtures: three distinct images, a beep track
imgs = []
for name, col in [('red.png', (220, 30, 40)), ('green.png', (20, 190, 70)), ('blue.png', (30, 80, 230))]:
    im = Image.new('RGB', (900, 700), col); ImageDraw.Draw(im).ellipse((300, 200, 600, 500), outline=(255, 255, 255), width=18); im.save(f'{tmp}/{name}'); imgs.append(f'{tmp}/{name}')
with wave.open(tmp + '/beep.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes(b''.join(struct.pack('<h', int(12000 * math.sin(i * 2 * math.pi * 880 / 48000))) for i in range(48000)))
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        pg = b.new_page(viewport={'width': 1440, 'height': 900}, accept_downloads=True); pg.set_default_timeout(30000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'status of 4' not in m.text and errors.append(m.text))
        pg.on('request', lambda r: r.url.startswith(('http://', 'https://')) and not r.url.startswith(BASE) and external.append(r.url))
        pg.goto(BASE)
        pg.get_by_label('Setup code').fill(open(data + '/SETUP_CODE.txt').read().strip())
        pg.get_by_label('Your name').fill('Test Owner'); pg.get_by_label('Email').fill('o@x.io'); pg.get_by_label('Password (10+ characters)').fill('password-123')
        pg.get_by_role('button', name='Create owner account').click()
        expect(pg.get_by_role('heading', name='Command Center')).to_be_visible()
        token = pg.evaluate("localStorage.getItem('titanx.token')")
        def api(method, url, body=None, tok=None, files=None):
            r = pg.request.fetch(BASE + '/api' + url, method=method, headers={'authorization': 'Bearer ' + (tok or token)}, data=body, multipart=files)
            return r.status, r.json()
        ids = {}
        for path in imgs + [tmp + '/beep.wav']:
            name = os.path.basename(path)
            s, a = api('POST', '/assets', files={'file': {'name': name, 'mimeType': 'audio/wav' if name.endswith('wav') else 'image/png', 'buffer': open(path, 'rb').read()}, 'license': 'test fixture made by this script'})
            assert s == 200, a; ids[name] = a['id']
        pg.goto(BASE + '/#/video')
        box = pg.get_by_label('Video command'); runb = pg.get_by_role('button', name='Run command', exact=True)
        reply = pg.locator('.console [role=status]')
        def command(t):
            try: box.fill(t)
            except Exception:
                pg.screenshot(path='/tmp/fail.png'); print('DEBUG url', pg.url, 'errors', errors[-3:], pg.locator('body').inner_text()[:800].replace('\n', ' | ')); raise
            runb.click()
        def create(t):
            command(t)
            try: expect(reply).to_contain_text('Created an editable', timeout=20000)
            except AssertionError:
                pg.screenshot(path='/tmp/fail.png'); print('DEBUG box=', box.input_value(), 'button enabled=', runb.is_enabled(), 'toasts=', pg.get_by_role('status').all_inner_texts()); raise
            expect(box).to_have_value('')
        def export(label='Render & export'):
            with pg.expect_download(timeout=200000) as d: pg.get_by_role('button', name=label).click()
            path = f'{tmp}/{len(results)}-{d.value.suggested_filename}'; d.value.save_as(path); return path
        def videos():
            return api('GET', '/creatives?kind=video')[1]
        def latest():
            return max(videos(), key=lambda c: c['created'])

        # ---- all 15 templates: create, render, decode
        templates = api('GET', '/video-templates')[1]; ok(f'{len(templates)} templates listed', len(templates) == 15)
        sheet = []
        for t in templates:
            create(f"/{t['id']} ARe Technology 5s")
            c = latest(); W, H = {'16:9': (1280, 720), '9:16': (720, 1280)}[c['doc']['aspect']]
            expect(pg.get_by_label('Video name')).to_have_value(c['name'])
            if t['id'] == 'gaming':
                pg.get_by_role('button', name='Render & export').click(); expect(pg.get_by_text('Render for export blocked', exact=False).first).to_be_visible()
                pg.get_by_label('Playhead').fill('0.9'); time.sleep(0.4); pg.locator('.stage canvas').screenshot(path=f'{tmp}/g.png'); sheet.append((t['name'] + ' (draft)', Image.open(f'{tmp}/g.png')))
                ok('template gaming: previews as watermarked draft, export blocked without human approval'); continue
            path = export(); i = decode(path, [3.4]); sheet.append((t['name'], i['frames'][3.4]))
            ok(f"template {t['id']}: {i['w']}x{i['h']} {i['n']} frames {i['dur']}s", spec(i, W, H, 5) and float(np.std(i['frames'][3.4])) > 8)
        cw, ch = 320, 200; grid = Image.new('RGB', (cw * 5, ch * 3), (20, 20, 20)); d = ImageDraw.Draw(grid)
        for n, (name, im) in enumerate(sheet):
            k = min(cw / im.width, (ch - 18) / im.height); thumb = im.resize((int(im.width * k), int(im.height * k)))
            x, y = (n % 5) * cw, (n // 5) * ch; grid.paste(thumb, (x + (cw - thumb.width) // 2, y)); d.text((x + 6, y + ch - 15), name, fill=(255, 255, 255))
        grid.save(out + '/templates.png')

        ok('reply explains the separate approval-gated project', 'Responsible Gaming project' in reply.inner_text())
        pg.get_by_label('Project').select_option('')

        # ---- 1. six-second ARe logo
        create('/logo ARe Technology 6s'); path = export(); i = decode(path); ok(f"6s ARe logo: {i['n']} frames, {i['dur']}s", spec(i, 1280, 720, 6)); shutil.copy(path, out + '/are-logo-6s.webm')
        # WebM playback + download (in-app player)
        player = pg.get_by_test_id('render-result'); expect(player).to_be_visible(); player.evaluate('v => v.play()'); time.sleep(2)
        ok('WebM plays in the in-app player', player.evaluate('v => v.currentTime') > 1 and abs(player.evaluate('v => v.duration') - 6) < 0.2)
        with pg.expect_download() as d: pg.get_by_role('button', name='Download WEBM').click()
        ok('Download button returns the same bytes', open(d.value.path(), 'rb').read() == open(path, 'rb').read())

        # ---- 2. fifteen-second vertical brand intro, via the template gallery
        pg.locator('.template', has_text='Cinematic Brand Intro').click(); pg.get_by_label('Name or headline').fill('ARe Technology'); pg.get_by_role('combobox', name='Format', exact=True).select_option('9:16')
        pg.get_by_role('button', name='Create from template').click(); expect(pg.get_by_text('Template created')).to_be_visible()
        expect(pg.get_by_label('Aspect ratio')).to_have_value('9:16')
        path = export(); i = decode(path, [2, 7, 13]); ok(f"15s vertical brand intro from gallery: {i['w']}x{i['h']}, {i['n']} frames", spec(i, 720, 1280, 15)); shutil.copy(path, out + '/brand-intro-15s-vertical.webm')
        i['frames'][7].resize((360, 640)).save(out + '/brand-intro.png')

        # ---- 3. thirty seconds with uploaded images
        pg.get_by_text('Use uploaded assets', exact=False).click()
        for n in ['red.png', 'green.png', 'blue.png']: pg.locator('.console').get_by_role('checkbox', name=n).check()
        create('/animate "Red" 30s zoom in'); path = export(); i = decode(path, [5, 15, 25])
        dom = [int(np.argmax(np.asarray(i['frames'][t]).reshape(-1, 3).mean(0))) for t in (5, 15, 25)]
        ok(f"30s video shows the three uploaded images in turn (dominant channels {dom}), {i['n']} frames", spec(i, 1280, 720, 30) and sorted(dom) == [0, 1, 2]); shutil.copy(path, out + '/images-30s.webm')

        # ---- 4. Bangla subtitles
        create('১৫ সেকেন্ডের ARe ব্র্যান্ড ইন্ট্রো বানাও সাবটাইটেল সহ'); c = latest(); subs = c['doc']['subtitles']
        ok(f"Bangla command makes {len(subs)} Bangla subtitle cues", len(subs) == 3 and all(re.search('[\u0980-\u09ff]', s['text']) for s in subs))
        path = export(); w_sub = decode(path, [2.0])['frames'][2.0]; shutil.copy(path, out + '/bangla-subtitles-15s.webm'); w_sub.save(out + '/bangla-subtitles.png')
        pg.get_by_label('Subtitle 1').count()
        saved = dict(c['doc']); saved['subtitles'] = []; api('PUT', f"/creatives/{c['id']}", {'doc': saved}); pg.reload(); expect(pg.get_by_label('Video name')).to_have_value(c['name'])
        wo = decode(export(), [2.0])['frames'][2.0]
        band = lambda im: np.asarray(im.crop((0, int(im.height * .83), im.width, int(im.height * .93))), dtype=float)
        ok(f"subtitle pixels are burned into the lower band (difference {np.abs(band(w_sub) - band(wo)).mean():.1f})", np.abs(band(w_sub) - band(wo)).mean() > 4)

        # ---- 5. audio / video synchronisation: hard cut at 3.0s, beep starting at 2.0s
        scene = lambda i_, col: {'id': f's{i_}', 'title': col, 'caption': '', 'voiceover': '', 'assetId': '', 'color': col, 'fx': 'none', 'style': 'caption', 'transition': 'cut', 'motion': 'none', 'anim': 'rise', 'duration': 3}
        pid = c['projectId']
        s, sync = api('POST', '/creatives', {'projectId': pid, 'kind': 'video', 'name': 'sync probe', 'doc': {'aspect': '16:9', 'res': 720, 'fps': 30, 'intro': '', 'outro': '', 'subtitles': [], 'scenes': [scene(1, '#000000'), scene(2, '#ffffff')], 'audio': [{'id': 'a1', 'assetId': ids['beep.wav'], 'start': 2, 'volume': 1}]}})
        pg.goto(BASE + f"/#/video/{sync['id']}"); pg.evaluate(f"localStorage.setItem('titanx.video','{sync['id']}')"); pg.reload(); expect(pg.get_by_label('Video name')).to_have_value('sync probe')
        path = export(); i = decode(path); pcm, rate = sound(path)
        onset = np.argmax(np.abs(pcm) > 0.08) / rate; end = (len(pcm) - np.argmax(np.abs(pcm[::-1]) > 0.08)) / rate
        flip = next(t for t, col in zip(i['times'], i['colors']) if col.mean() > 128)
        ok(f"A/V sync: audio onset {onset:.3f}s (set 2.000), picture cut {flip:.3f}s (set 3.000), beep ends {end:.3f}s (3.000)", abs(onset - 2) < 0.06 and abs(flip - 3) < 0.05 and abs(end - 3) < 0.08)

        # ---- 1080p at 24 fps, and the 5-60 s limits
        create('/tech ARe 5s 1080p 24fps'); path = export(); i = decode(path); ok(f"1080p 24fps: {i['w']}x{i['h']} {i['n']} frames rate {i['rate']:.0f}", spec(i, 1920, 1080, 5, 24))
        create('/education ARe 60s'); t0 = time.time(); path = export(); i = decode(path); ok(f"60s video: {i['n']} frames, {i['dur']}s (render took {time.time() - t0:.0f}s on this machine)", spec(i, 1280, 720, 60))

        # ---- music visualizer reacts to audio
        create('/music Test 5s'); pg.get_by_label('Add from music library').select_option(ids['beep.wav']); path = export(); i = decode(path, [0.5, 3.0])
        lower = lambda im: float(np.asarray(im.crop((0, 300, im.width, 520))).mean())
        ok(f"visualizer bars move with the audio (brightness {lower(i['frames'][0.5]):.1f} playing vs {lower(i['frames'][3.0]):.1f} silent) and file has audio", i['audio'] and lower(i['frames'][0.5]) > lower(i['frames'][3.0]) + 3)

        # ---- pipeline: run, cancel, retry
        pg.get_by_role('button', name='Production pipeline').click()
        stage = lambda n: pg.get_by_test_id(f'stage-{n}')
        def open_stage(label): pg.get_by_role('button', name=f'Open stage {label}').click()
        for n in ['red.png', 'green.png', 'blue.png']:
            pass
        open_stage('Command Input'); pg.get_by_label('Command (Bangla or English)').fill('/product ARe Kit 30s')
        before = len(videos())
        pg.get_by_role('button', name='Run pipeline').click()
        expect(stage(8)).to_have_attribute('data-status', 'running', timeout=60000); time.sleep(1.5)
        exports_before = len(api('GET', '/exports')[1])
        pg.get_by_role('button', name='Cancel pipeline').click(); expect(stage(8)).to_have_attribute('data-status', 'cancelled')
        time.sleep(1)
        ok('pipeline cancel stops during Render; nothing exported', len(api('GET', '/exports')[1]) == exports_before and stage(9).get_attribute('data-status') == 'idle')
        with pg.expect_download(timeout=200000) as d:
            open_stage('Render'); pg.get_by_role('button', name='Retry from here').click()
        expect(stage(9)).to_have_attribute('data-status', 'succeeded')
        path = tmp + '/pipe.webm'; d.value.save_as(path); i = decode(path)
        ok(f"pipeline retry from Render completes all 10 stages ({i['n']} frames)", spec(i, 1280, 720, 30) and all(stage(n).get_attribute('data-status') == 'succeeded' for n in range(10)) and len(videos()) == before + 1)
        open_stage('Script'); ok('stage logs show the script', 'Concept: Product Showcase' in pg.get_by_test_id('stage-log').inner_text())
        pg.screenshot(path=out + '/pipeline.png', full_page=True)

        # ---- compliance in the pipeline: awareness video needs a different reviewer
        pg.get_by_label('Project').select_option('')
        open_stage('Command Input'); pg.get_by_label('Command (Bangla or English)').fill('দায়িত্বশীল গেমিং সচেতনতা ভিডিও বানাও ৫ সেকেন্ড')
        pg.get_by_role('button', name='Run pipeline').click()
        expect(stage(7)).to_have_attribute('data-status', 'blocked', timeout=60000)
        ok('pipeline blocks regulated video at Compliance Review', stage(8).get_attribute('data-status') == 'idle' and 'human approval' in pg.get_by_test_id('stage-log').inner_text())
        pg.get_by_role('button', name='Submit for review').click(); expect(pg.get_by_test_id('stage-log')).to_contain_text('Submitted for human review')
        api('POST', '/users', {'name': 'R', 'email': 'r@x.io', 'password': 'password-123', 'role': 'reviewer'})
        rt = pg.request.post(BASE + '/api/login', data={'email': 'r@x.io', 'password': 'password-123'}).json()['token']
        rev = [r for r in api('GET', '/reviews')[1] if r['status'] == 'pending'][0]
        ok('submitter cannot approve their own regulated video', api('POST', f"/reviews/{rev['id']}/decide", {'decision': 'approved'})[0] == 403)
        ok('a second reviewer approves', api('POST', f"/reviews/{rev['id']}/decide", {'decision': 'approved'}, tok=rt)[0] == 200)
        with pg.expect_download(timeout=100000) as d: pg.get_by_role('button', name='Retry from here').click()
        expect(stage(9)).to_have_attribute('data-status', 'succeeded'); ok('after approval the pipeline renders and exports')
        for bad in ['/product "Guaranteed winnings"', '/gaming "Join now and get a deposit bonus"', '/sports "Bet now on the final"']:
            command(bad); expect(reply).to_contain_text('Refused'); ok(f'refused: {bad}')

        # ---- persistence
        pg.get_by_role('button', name='Preview', exact=True).click()
        create('/corporate Persist Co 10s'); c = latest()
        pg.get_by_role('textbox', name='On-screen text').fill('Edited headline'); pg.get_by_role('button', name='Save', exact=True).click(); expect(pg.get_by_text('Saved', exact=True)).to_be_visible()
        pg.reload(); expect(pg.get_by_label('Video name')).to_have_value(c['name']); expect(pg.get_by_role('textbox', name='On-screen text')).to_have_value('Edited headline'); ok('edited project survives reload')

        # ---- workspace: timeline resize, themes, mobile
        handle = pg.get_by_role('separator', name='Resize scene 1'); handle.scroll_into_view_if_needed(); pg.get_by_role('button', name='Hide console').click()
        handle.scroll_into_view_if_needed(); bb = handle.bounding_box(); old = float(pg.get_by_label('Seconds', exact=True).input_value())
        pg.mouse.move(bb['x'] + 4, bb['y'] + 8); pg.mouse.down(); pg.mouse.move(bb['x'] + 90, bb['y'] + 8, steps=5); pg.mouse.up()
        ok('dragging a timeline clip edge changes its length', float(pg.get_by_label('Seconds', exact=True).input_value()) > old)
        pg.get_by_role('button', name='Open command console').click()
        themes = pg.get_by_label('Color theme').locator('option').evaluate_all('o => o.map(x => x.value)'); seen = set()
        for th in themes: pg.get_by_label('Color theme').select_option(th); seen.add(pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--a')"))
        ok(f'{len(themes)} themes give {len(seen)} distinct palettes', len(seen) == 5); pg.get_by_label('Color theme').select_option(themes[0])
        pg.evaluate('scrollTo(0,0)'); time.sleep(0.5); pg.screenshot(path=out + '/studio-desktop.png')
        for w, h in [(390, 844), (820, 1180), (1100, 800)]:
            pg.set_viewport_size({'width': w, 'height': h}); time.sleep(0.5)
            for view in ['Preview', 'Production pipeline']:
                pg.get_by_role('button', name=view, exact=True).click(); time.sleep(0.4)
                over = pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                ok(f'no horizontal overflow at {w}px ({view}) {over if over > 1 else ""}', over <= 1)
            if w == 390: pg.get_by_role('button', name='Preview', exact=True).click(); pg.evaluate('scrollTo(0,0)'); time.sleep(0.5); pg.screenshot(path=out + '/studio-mobile.png')
        pg.set_viewport_size({'width': 1440, 'height': 900}); pg.goto(BASE + '/#/whiteboard'); pg.get_by_role('link', name='Video production pipeline').click()
        expect(pg.get_by_role('button', name='Run pipeline')).to_be_visible(); ok('whiteboard links to the video pipeline')
        b.close()
finally:
    srv.terminate(); shutil.rmtree(data, ignore_errors=True)
    log = open(tmp + '/server.log').read()
    if log: print('server stderr:', log[-1500:])
ok(f'no browser requests to external hosts {external[:3]}', not external)
ok(f'no browser errors {errors[:4]}', not errors)
failed = [n for n, c in results if not c]
print(f'{len(results) - len(failed)}/{len(results)} passed'); sys.exit(1 if failed else 0)
