// Real-browser tests (headless Chromium via Playwright). Run: node tests/browser.test.mjs
// Three.js core is served from the plugin's bundled r160 copy because the sandbox cannot reach the CDN; the addons (GLTFLoader, OrbitControls)
// are blocked, which also proves the app degrades gracefully without them. Those two addons are therefore NOT exercised here.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import os from 'node:os'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), APP = path.join(ROOT, 'dreadrules-renderer');
const THREE = fs.readFileSync(path.join(ROOT, 'skills/2d-horror-animation/kit/web/three.module.js'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => { const f = path.join(APP, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise((r) => server.listen(0, '127.0.0.1', r)); const URL_ = `http://127.0.0.1:${server.address().port}/`;

let pass = 0, fail = 0; const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  -> ' + extra : ''}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
async function newCtx() {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1500, height: 900 } });
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.js/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: THREE }));
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/examples/, (r) => r.abort());
  return ctx;
}
const errors = [];
async function open(ctx) {
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(URL_); await page.waitForFunction(() => window.__dread && window.__dread.S.plan && window.__dread.renderer.set, null, { timeout: 20000 }); return page;
}
import zlib from 'node:zlib';
function makePng(w, h) { // valid RGBA PNG: green-ish bush blob on transparent
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(4 + b.length + 4); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o; };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 4 + 1) + 1 + x * 4, d = Math.hypot(x - w / 2, y - h / 2) < w / 2.5; raw[i] = 30; raw[i + 1] = 120; raw[i + 2] = 60; raw[i + 3] = d ? 255 : 0; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const png = makePng(32, 32);

try {
  // ------------------------------------------------------------------ boot, composition
  const ctx = await newCtx(), page = await open(ctx);
  check('app boots with no page errors (gradientMap TDZ fixed, import map resolves "three")', errors.length === 0, errors.join(' | '));
  const comp = await page.evaluate(() => { const { renderer: R, S } = window.__dread; let toon = 0, basic = 0, cards = 0; R.set.group.traverse((c) => { if (c.isMesh) { if (c.material?.isMeshToonMaterial) toon++; else if (c.userData.card) cards++; else basic++; } }); return { toon, cards, ruleObjects: R.set.ruleObjects.length, users: R.users.size, sceneOnly: S.plan.sceneOnly, overlay: S.plan.overlayText, canvas: [R.canvas.width, R.canvas.height] }; });
  check('scene is 3D toon geometry + 2D cards + rule objects, scene-only', comp.toon > 40 && comp.cards >= 8 && comp.ruleObjects >= 1 && comp.sceneOnly && !comp.overlay && comp.canvas[0] > 100, JSON.stringify(comp));
  const px = await page.evaluate(() => { const c = document.getElementById('renderCanvas'), o = new OffscreenCanvas(64, 36), g = o.getContext('2d'); window.__dread.renderer.renderAt(12); g.drawImage(c, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; s += v; s2 += v * v; n++; } return Math.sqrt(s2 / n - (s / n) ** 2); });
  check('canvas actually shows a lit scene (pixel variance > 10)', px > 10, 'stddev=' + px.toFixed(1));

  // ------------------------------------------------------------------ rule text only on in-world objects
  const dom = await page.evaluate(() => { const { S } = window.__dread; return { overlay: !!document.querySelector('.rule-card'), leaked: S.plan.rules.filter((r) => document.body.innerText.includes(r.text)).length }; });
  check('no floating rule overlay in the DOM', !dom.overlay && dom.leaked === 0, JSON.stringify(dom));
  const onObj = await page.evaluate(() => { const { renderer: R, S } = window.__dread, ro = R.set.ruleObjects[0], r1 = S.plan.rules[0], h = () => { const c = ro.root.userData.cv; return c.toDataURL().length + ':' + c.toDataURL().slice(-80); }; R.evaluate(0.5); const before = h(); R.evaluate(r1.start + r1.typeSeconds + 0.2); const after = h(); return { changed: before !== after, kind: ro.kind }; });
  check('rule text is painted on the 3D rule object texture when its rule starts', onObj.changed, onObj.kind);

  // ------------------------------------------------------------------ absolute-time determinism: seek / play / pixels
  const det = await page.evaluate(() => { const R = window.__dread.renderer, hash = () => { const s = R.canvas.toDataURL('image/png'); let h = 2166136261; for (let i = 0; i < s.length; i += 7) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }; const out = {}; R.renderAt(9); out.a = hash(); out.da = JSON.stringify(R.evaluate(9)); R.renderAt(20.5); out.b = hash(); R.renderAt(1); R.renderAt(29.9); R.renderAt(9); out.a2 = hash(); out.da2 = JSON.stringify(R.evaluate(9)); return out; });
  check('seeking around returns the exact same scene state AND pixels for the same time', det.da === det.da2 && det.a === det.a2 && det.a !== det.b, JSON.stringify(det));
  await page.click('#playButton'); await page.waitForTimeout(700); const tPlay = await page.evaluate(() => window.__dread.S.time); await page.click('#playButton');
  check('playback advances the single timeline clock', tPlay > 0.3 && tPlay < 1.6, 't=' + tPlay.toFixed(2));
  const viaUI = await page.evaluate(async () => { const { S, renderer: R } = window.__dread, ref = JSON.stringify(R.evaluate(9)), sl = document.getElementById('timelineInput'); sl.value = '9'; sl.dispatchEvent(new Event('input')); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return { t: S.time, same: JSON.stringify(R.evaluate(S.time)) === ref }; });
  check('scrubbing the timeline slider to t gives the same state as evaluate(t) (play == seek == export path)', viaUI.t === 9 && viaUI.same);

  // ------------------------------------------------------------------ multi-rule timeline UI
  const ui = await page.evaluate(() => { const { S } = window.__dread; return { segs: document.querySelectorAll('.rule-seg').length, opts: document.getElementById('ruleSelect').options.length, rules: S.plan.rules.length, validation: document.querySelectorAll('#validationList li').length }; });
  check('timeline track and rule selector show every rule and beat; validation list rendered', ui.opts === ui.rules && ui.segs > ui.rules && ui.validation >= 1, JSON.stringify(ui));
  await page.selectOption('#ruleModeInput', 'full2d'); await page.fill('#ruleTextInput', 'If the lights hum, do not blink.'); await page.press('#ruleTextInput', 'Tab');
  const edit = await page.evaluate(() => { const { S, renderer: R } = window.__dread, r = S.plan.rules.find((x) => x.number === S.selectedRule); R.evaluate(r.start + 0.5); let flat = 0; R.set.group.traverse((c) => { if (c.isMesh && c.material?.isMeshBasicMaterial && c.userData.preFlat) flat++; }); const mode = R.evaluate(r.start + 0.5).mode; R.evaluate(0.5); return { text: r.text, mode: r.renderMode, flat, evalMode: mode }; });
  check('editing a rule updates plan; full-2D render mode flattens the room for that rule only', edit.text === 'If the lights hum, do not blink.' && edit.mode === 'full2d' && edit.flat > 20 && edit.evalMode === 'full2d', JSON.stringify(edit));

  // ------------------------------------------------------------------ IndexedDB storage
  const idb = await page.evaluate(async () => {
    const S = await import('/src/renderer3d/projectStore.js'), name = 'dreadrules-test-' + Math.random().toString(36).slice(2), db = await S.openStore(indexedDB, name);
    const bytes = new Uint8Array(400000).map((_, i) => (i * 13 + 5) & 255), assets = new Map([['m1', { name: 'big.glb', type: 'model', blob: new Blob([bytes]) }]]);
    await S.saveProject(db, { id: 'p1', name: 'First', doc: { hello: 'world' } }, assets); await S.saveProject(db, { id: 'p2', name: 'Second', doc: {} }, new Map());
    const got = await S.loadProject(db, 'p1'), back = new Uint8Array(await got.assets.get('m1').blob.arrayBuffer()), list = (await S.listProjects(db)).map((p) => p.id);
    const ok = back.length === bytes.length && back.every((v, i) => v === bytes[i]); const last = await S.lastProjectId(db);
    await S.saveProject(db, { id: 'p1', name: 'First', doc: {} }, new Map()); const pruned = (await S.loadProject(db, 'p1')).assets.size;
    await S.deleteProject(db, 'p1'); const gone = await S.loadProject(db, 'p1'); db.close(); indexedDB.deleteDatabase(name);
    return { ok, doc: got.doc.hello, list, last, pruned, gone: gone === null };
  });
  check('IndexedDB: save/load project + 400 KB binary asset round-trips; prune, list, delete work', idb.ok && idb.doc === 'world' && idb.list.length === 2 && idb.last === 'p2' && idb.pruned === 0 && idb.gone, JSON.stringify(idb));

  await page.setInputFiles('#imageInput', { name: 'bush.png', mimeType: 'image/png', buffer: png }); await page.waitForFunction(() => window.__dread.renderer.users.size === 3);
  await page.fill('#projectName', 'Persist Test'); await page.click('#saveProjectButton'); await page.waitForSelector('#messageDialog[open]'); await page.click('#messageDialog button');
  const ls = await page.evaluate(() => ({ ls: localStorage.length }));
  check('app project data is NOT in localStorage', ls.ls === 0, JSON.stringify(ls));
  await page.reload(); await page.waitForFunction(() => window.__dread && window.__dread.renderer.users.size === 3 && window.__dread.S.plan, null, { timeout: 20000 });
  const rest = await page.evaluate(() => { const { S, renderer: R } = window.__dread; const img = [...R.users.values()].find((r) => r.type === 'image'); return { name: document.getElementById('projectName').value, img: !!img, assetBytes: S.assets.get(img.assetId).blob.size, edited: S.plan.rules.some((r) => r.text === 'If the lights hum, do not blink.') }; });
  check('after reload the project, its edited plan and its imported image asset are restored from IndexedDB', rest.name === 'Persist Test' && rest.img && rest.assetBytes === png.length && rest.edited, JSON.stringify(rest));

  // ------------------------------------------------------------------ graceful addon failure
  await page.setInputFiles('#modelInput', { name: 'x.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('glTF0000') });
  await page.waitForSelector('#messageDialog[open]'); const msg = await page.textContent('#messageText'); await page.click('#messageDialog button');
  check('GLB import with the loader unavailable shows an error dialog instead of crashing', /GLB loader unavailable|loader/i.test(msg) && errors.filter((e) => e.startsWith('pageerror')).length === 0, msg.slice(0, 100));

  // ------------------------------------------------------------------ export
  await page.fill('#genDuration', '6'); await page.fill('#genRules', '3'); await page.click('#generateButton'); await page.waitForFunction(() => window.__dread.S.plan.duration === 6);
  await page.evaluate(() => { const R = window.__dread.renderer, orig = R.renderAt.bind(R); window.__calls = []; R.renderAt = (t, o) => { const d = orig(t, o); if (window.__calls.length < 400) window.__calls.push([t, JSON.stringify(d)]); return d; }; });
  await page.selectOption('#formatInput', 'auto'); await page.selectOption('#sizeInput', '1280x720');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#recordButton')]); const file = path.join(os.tmpdir(), 'dread-export-' + dl.suggestedFilename()); await dl.saveAs(file); const buf = fs.readFileSync(file);
  check('export default is a real WebM (EBML header), .webm extension, non-empty', /\.webm$/.test(dl.suggestedFilename()) && buf.length > 2000 && buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), `${dl.suggestedFilename()} ${buf.length} bytes`);
  const frames = await page.evaluate(() => { const R = window.__dread.renderer, c = window.__calls.filter((x) => x[0] > 0.3); const sample = [c[3], c[Math.floor(c.length / 2)], c[c.length - 3]].filter(Boolean); return { n: window.__calls.length, same: sample.every(([t, d]) => JSON.stringify(R.evaluate(t)) === d), ts: sample.map((s) => +s[0].toFixed(2)) }; });
  check('frames recorded during export have exactly the state a seek to that time produces', frames.n > 60 && frames.same, JSON.stringify(frames));
  let ffp = ''; try { const { execFileSync } = await import('node:child_process'); ffp = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', file]).toString().trim().replace(/\n/g, ' '); } catch { ffp = 'ffprobe not available'; }
  console.log('INFO  ffprobe:', ffp);
  const mp4ok = await page.evaluate(() => MediaRecorder.isTypeSupported('video/mp4') || MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2'));
  await page.selectOption('#formatInput', 'mp4');
  if (mp4ok) { const [d2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#recordButton')]); const b2 = fs.readFileSync((await d2.path())); check('MP4 export (browser reports encoder) is a real MP4 (ftyp)', /\.mp4$/.test(d2.suggestedFilename()) && b2.subarray(4, 8).toString() === 'ftyp'); }
  else { let got = false; page.once('download', () => { got = true; }); await page.click('#recordButton'); await page.waitForSelector('#messageDialog[open]'); const m = await page.textContent('#messageText'); await page.click('#messageDialog button'); check('MP4 requested but unsupported -> refuses with a message, no renamed WebM downloaded', /MP4/.test(m) && !got, m.slice(0, 80)); }

  // ------------------------------------------------------------------ service worker: resilient install + offline reload
  const ctx2 = await newCtx(), p2 = await ctx2.newPage(); p2.on('pageerror', (e) => errors.push('sw-page: ' + e.message)); await p2.goto(URL_); await p2.waitForFunction(() => window.__dread && window.__dread.S.plan, null, { timeout: 20000 });
  const sw = await p2.evaluate(async () => { const reg = await navigator.serviceWorker.ready; const shell = await (await caches.open('dreadrules-shell-v2')).keys(), cdn = await (await caches.open('dreadrules-cdn-v1')).keys(); return { active: !!reg.active, shell: shell.length, cdn: cdn.map((r) => r.url.split('/').pop()) }; });
  const expectLocal = (fs.readFileSync(path.join(APP, 'service-worker.js'), 'utf8').match(/'\.\/[^']*'/g) || []).length;
  check('service worker installed even though 3 of 4 CDN files were blocked (local files cached first, CDN per-file)', sw.active && sw.shell >= expectLocal - 2, JSON.stringify(sw) + ' expectedLocal=' + expectLocal);
  await ctx2.setOffline(true); await p2.reload(); await p2.waitForFunction(() => window.__dread && window.__dread.renderer.set, null, { timeout: 20000 }).then(() => check('offline reload works from the cache (app shell + cached three.module.js)', true)).catch((e) => check('offline reload works from the cache (app shell + cached three.module.js)', false, e.message.slice(0, 120)));
  const unexpected = errors.filter((e) => !/GLB loader unavailable/.test(e)); // that one is the deliberate failure injected by the GLB test; the app logs it and shows a dialog
  check('no unexpected page errors across the run', unexpected.length === 0, unexpected.join(' | '));
} catch (e) { fail++; console.log('FAIL  test run crashed ->', e.stack); }
await browser.close(); server.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
