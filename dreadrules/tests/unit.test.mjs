// Node unit tests (no browser): engine->render-plan bridge, validation, absolute-time timeline, audio planning, exporter MIME logic, project bundles.
// Run: node --test tests/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), APP = path.join(ROOT, 'dreadrules-renderer');
const imp = (p) => import(path.join(APP, p));
const engine = await imp('src/engine/dreadcore.js');
const bridge = await imp('src/engine/toRenderPlan.js');
const T = await imp('src/renderer3d/timeline.js');
const { computeLayout } = await imp('src/renderer3d/layout.js');
const A = await imp('src/renderer3d/DreadAudioEngine.js');
const V = await imp('src/renderer3d/VideoExporter.js');
const S = await imp('src/renderer3d/projectStore.js');
const mk = (o = {}) => bridge.buildRenderPlan({ preset: 'haunted-school-tv', durationSeconds: 30, ...o });
const read = (p) => fs.readFileSync(path.join(APP, p), 'utf8');

// ------------------------------------------------------------------------------------------------------------------ engine copy
test('engine copy is byte-identical to kit/web/dreadcore.js (sync guard)', () => {
  const h = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  assert.equal(h(path.join(APP, 'src/engine/dreadcore.js')), h(path.join(ROOT, 'skills/2d-horror-animation/kit/web/dreadcore.js')));
});

// ------------------------------------------------------------------------------------------------------------------ engine -> render plan
test('buildRenderPlan defaults to sceneOnly and never enables floating overlay text', () => {
  const p = mk(); assert.equal(p.sceneOnly, true); assert.equal(p.overlayText, false); assert.equal(p.schema, bridge.SCHEMA);
  const vhs = mk({ cameraMode: 'vhs' }); assert.equal(vhs.engineOverlayText, true, 'engine flag is recorded'); assert.equal(vhs.overlayText, false, 'but never rendered');
});
test('toThreeRenderPlan mirrors runDreadRules output (rules, beats, cues, scares, blacks)', () => {
  const out = engine.runDreadRules({ sceneOnly: true, preset: 'haunted-school-tv', durationSeconds: 30 }), p = bridge.toThreeRenderPlan(out), tl = engine.compile(out);
  assert.equal(p.rules.length, out.rules.length); assert.equal(p.beats.length, out.beats.length); assert.equal(p.duration, out.durationSeconds);
  p.rules.forEach((r, i) => { assert.equal(r.text, out.rules[i].text); assert.equal(r.kind, out.rules[i].kind); assert.equal(r.fear, out.rules[i].scareLevel); assert.ok(r.end > r.start); assert.ok(['hybrid', 'full2d'].includes(r.renderMode)); assert.ok(['wide', 'mid', 'closeup'].includes(r.camera.shot)); assert.ok(Math.abs(r.start * p.fps - tl.rules[i].at) <= 1, 'start within one frame of engine compile()'); });
  assert.equal(p.rules.at(-1).end, p.duration); assert.deepEqual(p.soundCues, out.soundCues);
  assert.deepEqual(p.scares.map((s) => [s.id, s.type]), tl.scares.map((s) => [s.id, s.type]));
  assert.equal(p.blacks.length, tl.blacks.length);
  p.blacks.forEach(([a, b], i) => { assert.ok(Math.abs(a * p.fps - tl.blacks[i][0]) < 1e-6 && Math.abs(b * p.fps - tl.blacks[i][1]) < 1e-6); });
  assert.equal(p.rules.at(-1).corrupt, 1); assert.equal(p.rules.at(-1).fear, 10);
});
test('toThreeRenderPlan rejects anything that is not an engine output', () => { assert.throws(() => bridge.toThreeRenderPlan({}), /DreadRulesOutput/); assert.throws(() => bridge.toThreeRenderPlan(null)); });
test('user-supplied rules go through the engine path (last rule corrupted)', () => {
  const p = bridge.buildRenderPlan({ setting: 'office', durationSeconds: 24, rules: ['Do not answer the phone.', 'Do not look at the window.', 'Do not read this rule.'] });
  assert.equal(p.rules.length, 3); assert.equal(p.rules[0].text, 'Do not answer the phone.'); assert.equal(p.rules[2].corrupt, 1);
});

// ------------------------------------------------------------------------------------------------------------------ validation
test('engine validation passes for every preset and setting through the bridge', () => {
  for (const preset of Object.keys(engine.PRESETS)) { const p = bridge.buildRenderPlan({ preset }); assert.equal(p.validation.ok, true, `${preset}: ${p.validation.errors}`); }
  for (const setting of engine.SETTINGS) { const p = bridge.buildRenderPlan({ setting, durationSeconds: 40 }); assert.equal(p.validation.ok, true, `${setting}: ${p.validation.errors}`); }
});
test('refreshDerived (engine validate on the rebuilt plan) agrees with the engine on an untouched plan', () => {
  const p = mk(), before = JSON.stringify(p.validation), cues = JSON.stringify(p.soundCues); bridge.refreshDerived(p);
  assert.equal(JSON.stringify(p.validation), before); assert.equal(JSON.stringify(p.soundCues), cues);
});
test('validation catches edits that break the rules (fear going down is clamped; bad timing is flagged)', () => {
  const p = mk(); bridge.applyRuleEdit(p, 4, { fear: 1 });
  assert.ok(p.rules[3].fear >= p.rules[2].fear, 'fear cannot drop below the previous rule'); assert.equal(p.validation.ok, true);
  const q = mk(); q.rules[q.rules.length - 1].corrupt = 0; q.rules[q.rules.length - 1].fear = 6; q.beats.find((b) => b.id === 'final').fear = 6; bridge.refreshDerived(q);
  assert.equal(q.validation.ok, false); assert.match(q.validation.errors.join('|'), /Final rule must be corrupted/);
});
test('applyRuleEdit moves a rule start while keeping beats contiguous, and clamps to neighbours', () => {
  const p = mk(), b = p.beats.find((x) => x.id === 'rule_3'), i = p.beats.indexOf(b), orig = b.start;
  bridge.applyRuleEdit(p, 3, { start: orig + 0.5 }); assert.ok(Math.abs(p.beats[i].start - (orig + 0.5)) < 1e-9); assert.equal(p.beats[i - 1].end, p.beats[i].start); assert.equal(p.rules[2].start, p.beats[i].start); assert.equal(p.rules[1].end, p.rules[2].start);
  bridge.applyRuleEdit(p, 3, { start: -50 }); assert.ok(p.beats[i].start > p.beats[i - 1].start, 'cannot cross the previous beat');
  for (let k = 1; k < p.beats.length; k++) assert.ok(Math.abs(p.beats[k].start - p.beats[k - 1].end) < 1e-9);
});
test('applyRuleEdit: text, kind, shot, render mode', () => {
  const p = mk(); bridge.applyRuleEdit(p, 2, { text: 'Do not blink.', kind: 'clipboard', shot: 'closeup', renderMode: 'full2d' });
  const r = p.rules[1]; assert.equal(r.text, 'Do not blink.'); assert.equal(r.kind, 'clipboard'); assert.ok(p.objects.includes('clipboard')); assert.equal(p.beats.find((b) => b.id === 'rule_2').shot, 'closeup'); assert.equal(r.renderMode, 'full2d');
  assert.throws(() => bridge.applyRuleEdit(p, 99, {}), /No rule 99/);
});

// ------------------------------------------------------------------------------------------------------------------ absolute timeline
test('timeline functions are pure: same (plan,t) -> same value in any evaluation order', () => {
  const p = mk(), lay = computeLayout(p), times = [0, 0.4, 4.3, 4.5, 9.9, 17.25, 26.3, 29.99, 30], snap = (t) => JSON.stringify([T.cameraAt(p, t, lay), T.environmentAt(p, t), T.ruleObjectState(p, p.objects[0], t), T.fearAt(p, t), T.blackAt(p, t), T.flashAt(p, t)]);
  const fwd = times.map(snap), shuffled = [...times].reverse().map(snap).reverse(), again = times.map(snap);
  assert.deepEqual(fwd, shuffled); assert.deepEqual(fwd, again);
  const seeked = []; for (const t of [30, 0, 17.25, 4.3, 29.99]) snap(t); times.forEach((t) => seeked.push(snap(t))); assert.deepEqual(fwd, seeked, 'seeking around never changes the state at t');
});
test('fearAt follows the engine fearAt() (within one-frame rounding), is >= 1 and never decreases after the intro', () => {
  const out = engine.runDreadRules({ sceneOnly: true, preset: 'haunted-school-tv', durationSeconds: 30 }), p = bridge.toThreeRenderPlan(out), tl = engine.compile(out); let prev = 0;
  for (let f = 0; f < tl.N; f += 7) { const t = f / tl.fps, mine = T.fearAt(p, t), ref = engine.fearAt(tl, f); assert.ok(Math.abs(mine - ref) < 0.5, `f${f}: ${mine} vs ${ref}`); assert.ok(mine >= 1); }
  for (let t = 0; t <= 30; t += 0.05) { const v = T.fearAt(p, t); assert.ok(v >= prev - 1e-9, `fear dropped at ${t}`); prev = v; }
});
test('rule text is only produced for in-world objects: object state carries it, plan has no overlay', () => {
  const p = mk(), kind = p.objects[0], r1 = p.rules[0];
  assert.equal(T.ruleObjectState(p, kind, r1.start - 0.5).text, ''); assert.equal(T.ruleObjectState(p, kind, r1.start - 0.5).off, true);
  const mid = T.ruleObjectState(p, kind, r1.start + r1.typeSeconds / 2); assert.equal(mid.text, r1.text); assert.ok(mid.typed > 0.3 && mid.typed < 0.7);
  assert.equal(T.ruleObjectState(p, kind, r1.start + r1.typeSeconds + 0.1).typed, 1); assert.equal(p.overlayText, false);
});
test('damage is persistent (never heals) and final rule fully corrupts', () => {
  const p = mk(), kind = p.objects[0]; let prev = 0; for (let t = p.beats[1].end; t <= p.duration; t += 0.1) { const d = T.ruleObjectState(p, kind, t).dmg; assert.ok(d >= prev - 1e-9); prev = d; }
  const last = p.rules.at(-1); assert.equal(T.ruleObjectState(p, last.kind, last.start + last.typeSeconds * 2).corrupt, 1);
});
test('camera: hard cut at beat boundaries, closeups land on the rule object, security cam locks to the corner', () => {
  const p = mk(), lay = computeLayout(p), r = p.rules.find((x) => x.camera.shot === 'closeup'), b = p.beats.find((x) => x.ruleNumber === r.number), a = lay.anchors[r.kind], c = T.cameraAt(p, b.start + 0.05, lay);
  const d = Math.hypot(c.pos[0] - a.center[0], c.pos[1] - a.center[1], c.pos[2] - a.center[2]); assert.ok(d < 2, `closeup distance ${d}`); assert.ok(c.fov < 40);
  const before = T.cameraAt(p, b.start - 0.01, lay); assert.ok(Math.hypot(...c.pos.map((v, i) => v - before.pos[i])) > 0.5, 'a cut, not a glide');
  const sec = mk({ cameraMode: 'security_cam' }), wide = sec.beats.find((x) => x.shot === 'wide'), cw = T.cameraAt(sec, wide.start + 0.1, computeLayout(sec)); assert.ok(cw.pos[1] > 3, 'ceiling corner');
});
test('lighting darkens and flickers more with fear; flicker is a function of time only', () => {
  const p = mk(), lo = T.environmentAt(p, 1), hi = T.environmentAt(p, 29); assert.ok(hi.ambient < lo.ambient); assert.ok(hi.doorOpen > lo.doorOpen); assert.equal(JSON.stringify(T.environmentAt(p, 12.34)), JSON.stringify(T.environmentAt(p, 12.34)));
});
test('layout gives every rule object an anchor, wall objects face into the room', () => {
  for (const preset of Object.keys(engine.PRESETS)) { const p = bridge.buildRenderPlan({ preset }), lay = computeLayout(p); for (const k of p.objects) { assert.ok(lay.anchors[k], `${preset}:${k}`); assert.equal(lay.anchors[k].normal.length, 3); } }
});

// ------------------------------------------------------------------------------------------------------------------ audio plan
test('audio events: silence ducks before every scare sting; beds never stack; classification', () => {
  const p = mk(), ev = A.planAudioEvents(p), beds = ev.filter((e) => e.type === 'hum' && e.layer === 'bed');
  for (let i = 1; i < beds.length; i++) assert.ok(beds[i - 1].start + beds[i - 1].dur <= beds[i].start + 0.26);
  for (const s of p.soundCues.filter((c) => c.layer === 'sting' && /impact/.test(c.cue))) assert.ok(ev.some((e) => e.type === 'duck' && e.start < s.time && e.start + e.dur >= s.time - 0.01), `duck before sting at ${s.time}`);
  assert.equal(A.classifyCue('cut all audio'), 'duck'); assert.equal(A.classifyCue('slow heartbeat'), 'heartbeat'); assert.equal(A.classifyCue('distorted static impact'), 'impact'); assert.equal(A.classifyCue('school bell, then silence'), 'bell'); assert.equal(A.classifyCue('zzz'), 'generic');
  assert.ok(ev.every((e) => e.dur > 0 && e.gain >= 0)); assert.deepEqual(ev.map((e) => e.start), [...ev.map((e) => e.start)].sort((a, b) => a - b));
});

// ------------------------------------------------------------------------------------------------------------------ export format logic
test('pickMime: WebM by default, MP4 only when supported, extension from the real mime, never a rename', () => {
  const all = () => true, onlyWebm = (m) => m.startsWith('video/webm'), onlyMp4 = (m) => m.startsWith('video/mp4'), none = () => false;
  assert.equal(V.pickMime('auto', all).ext, 'webm'); assert.equal(V.pickMime('webm', all).ext, 'webm'); assert.equal(V.pickMime('mp4', all).ext, 'mp4');
  assert.equal(V.pickMime('mp4', onlyWebm), null, 'asking for MP4 where unsupported does NOT fall back to a renamed WebM'); assert.equal(V.pickMime('auto', onlyMp4).ext, 'mp4'); assert.equal(V.pickMime('auto', none), null);
  assert.equal(V.pickMime('webm', () => { throw new Error('boom'); }), null);
  assert.equal(V.extFromMime('video/webm;codecs=vp9,opus'), 'webm'); assert.equal(V.extFromMime('video/mp4;codecs=avc1'), 'mp4');
});
test('sniffContainer tells WebM from MP4 by magic bytes', async () => {
  assert.equal(await V.sniffContainer(new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])])), 'webm');
  assert.equal(await V.sniffContainer(new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])])), 'mp4'); assert.equal(await V.sniffContainer(new Blob(['hello world 12345'])), 'unknown');
  assert.equal(V.safeFilename('My Scene: #1!'), 'my-scene-1'); assert.equal(V.safeFilename('   '), 'dreadrules-render');
});

// ------------------------------------------------------------------------------------------------------------------ project bundle (pure part of storage)
test('.dreadrules bundle round-trips documents and binary assets losslessly', async () => {
  const bytes = new Uint8Array(70000).map((_, i) => (i * 31 + 7) & 255), doc = { schema: 'dreadrules.project/2', name: 'x', plan: mk() }, assets = new Map([['a1', { name: 'm.glb', type: 'model', blob: new Blob([bytes], { type: 'model/gltf-binary' }) }]]);
  const text = await S.exportBundle(doc, assets), back = S.importBundle(text), got = new Uint8Array(await back.assets.get('a1').blob.arrayBuffer());
  assert.deepEqual(back.doc, doc); assert.equal(got.length, bytes.length); assert.ok(got.every((v, i) => v === bytes[i])); assert.equal(back.assets.get('a1').blob.type, 'model/gltf-binary');
  assert.throws(() => S.importBundle('{"schema":"nope"}'), /Not a DreadRules/);
});

// ------------------------------------------------------------------------------------------------------------------ static rules from the brief
test('static checks: no localStorage, no require(), no floating rule overlay, no character/sprite imports, importmap present', () => {
  const files = ['app.js', 'index.html', 'service-worker.js', ...fs.readdirSync(path.join(APP, 'src/renderer3d')).map((f) => 'src/renderer3d/' + f), 'src/engine/toRenderPlan.js'];
  for (const f of files) { const s = read(f); assert.ok(!/localStorage/.test(s), `${f} uses localStorage`); assert.ok(!/\brequire\(/.test(s), `${f} uses require()`); assert.ok(!/(sprites|cast|creature|lanky|beast|hair|bestiary|dress)\.js/.test(s), `${f} imports a character/sprite module`); }
  assert.ok(!/rule-card/.test(read('index.html') + read('styles.css')), 'floating rule card must be gone'); assert.match(read('index.html'), /type="importmap"/); assert.match(read('index.html'), /"three\/addons\/"/);
  assert.match(read('src/renderer3d/toon.js'), /import \{[^}]*EdgesGeometry[^}]*\} from 'three'/);
  const sw = read('service-worker.js'); assert.ok(!/addAll\(\[[^\]]*cdn/i.test(sw) && /Promise\.allSettled\(CDN_FILES/.test(sw), 'CDN files are cached one by one');
  const toon = read('src/renderer3d/toon.js'); assert.ok(toon.indexOf('export const gradientMap = createGradientMap()') < toon.indexOf('export function toonMaterial'), 'gradientMap before toonMaterial');
});
