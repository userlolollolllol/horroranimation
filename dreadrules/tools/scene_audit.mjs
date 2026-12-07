// DETAIL AUDIT for the 3D sets.  node tools/scene_audit.mjs [frames|--all] [--save dir] [--strict] [--json]
//   (no args)  one frame near the middle of every shot      --all  every 20th frame      "120,400"  explicit frames
// Renders each frame WITHOUT characters and measures what the camera sees: visible meshes, distinct prop kinds, decals,
// lights, flat untextured areas, black voids. Each shot's `tier` (wide|mid|close|insert) sets the minimums.
// Exit code 1 if any frame fails: fix the set, re-run, only then render the video.  SWIFTSHADER=1 forces the CPU renderer.
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const args = process.argv.slice(2), flag = (n) => args.includes(n), val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const root = path.resolve('web'), saveDir = val('--save'), strict = flag('--strict');
const { W, H } = await import(pathToFileURL(path.join(root, 'config.js')).href);
// minimums per tier (strict = x1.25). flat/void are MAXIMUM shares of the frame.
const TIERS = {
  wide:   { meshes: 150, kinds: 14, decals: 14, materials: 14, lights: 3, flat: 0.20, void: 0.50 },
  mid:    { meshes: 90,  kinds: 9,  decals: 8,  materials: 10, lights: 2, flat: 0.24, void: 0.55 },
  close:  { meshes: 50,  kinds: 6,  decals: 4,  materials: 8,  lights: 1, flat: 0.28, void: 0.60 },
  insert: { meshes: 30,  kinds: 4,  decals: 2,  materials: 6,  lights: 1, flat: 0.33, void: 0.62 },
};
const HINT = {
  meshes: 'too few objects in view: build out the area the camera sees (furniture, shelves, trim, clutter via dress.scatter)',
  kinds: 'too few DIFFERENT props in view: add other prop types (see props.js) so no two things look alike',
  decals: 'surfaces look clean: dirtyWall / dirtyFloor / dirtyCeiling / edgeGrime on every surface in frame, add notices and scuffs',
  materials: 'too few materials: use more of surface(...) kinds (wallpaper, carpet, wood, metal, fabric, tile) instead of plain colours',
  lights: 'no visible light source: add a ceilingLight / lamp / neon / window glow that this shot can see, with a rig light',
  flat: 'big flat untextured areas: texture them (surface), add posters/notices/pipes/vents/trim, break up the wall with wainscot or a door',
  void: 'too much of the frame is near-black: raise ambient/fill, add light pools or practical lights, dress the dark areas (negative space is fine, a void is not)',
};
const types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
const b = await chromium.launch({ args: process.env.SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist', '--enable-gpu'] });
const pg = await b.newPage({ viewport: { width: W, height: H } });
pg.on('pageerror', (e) => { console.log('PAGEERR', e.message); process.exit(2); });
await pg.goto(`http://localhost:${srv.address().port}/index.html${[process.env.MODE && "mode=" + process.env.MODE, process.env.STORY && "story=" + process.env.STORY].filter(Boolean).map((x, i) => (i ? "&" : "?") + x).join("")}`);
await pg.waitForFunction('window.ready', null, { timeout: 180000 });
const shots = await pg.evaluate(() => window.SHOTS);
let frames;
const pos = args.find((a) => /^[0-9,]+$/.test(a));
if (pos) frames = pos.split(',').map(Number);
else if (flag('--all')) { frames = []; for (const s of shots) for (let f = s.a + 10; f < s.b; f += 20) frames.push(f); }
else frames = shots.map((s) => Math.round(s.a + (s.b - s.a) * 0.6));
if (saveDir) fs.mkdirSync(saveDir, { recursive: true });
let fails = 0; const rows = [];
for (const f of frames) {
  const r = await pg.evaluate((f) => { const st = window.sceneStats(f); st.shot = window.SHOTS.find((s) => f >= s.a && f < s.b) || window.SHOTS.at(-1); st.img = document.querySelector('canvas').toDataURL('image/jpeg', 0.8); return st; }, f);
  const tier = TIERS[r.shot.tier || 'mid'], k = strict ? 1.25 : 1, bad = [];
  for (const key of ['meshes', 'kinds', 'decals', 'materials', 'lights']) if (r[key] < Math.round(tier[key] * k)) bad.push(`${key} ${r[key]} < ${Math.round(tier[key] * k)}  -> ${HINT[key]}`);
  for (const key of ['flat', 'void']) if (r[key] > tier[key] / k) bad.push(`${key} ${(r[key] * 100).toFixed(0)}% > ${(tier[key] / k * 100).toFixed(0)}%  -> ${HINT[key]}`);
  if (saveDir) fs.writeFileSync(path.join(saveDir, `world_f${String(f).padStart(4, '0')}.jpg`), Buffer.from(r.img.split(',')[1], 'base64'));
  delete r.img; rows.push({ f, shot: r.shot.name, tier: r.shot.tier, ...r, shot_: undefined, pass: !bad.length, bad });
  if (bad.length) fails++;
  if (!flag('--json')) { console.log(`${bad.length ? 'FAIL' : 'pass'}  f${String(f).padStart(4)} ${r.shot.name.padEnd(10)} [${r.shot.tier}] meshes ${r.meshes} kinds ${r.kinds} decals ${r.decals} mats ${r.materials} lights ${r.lights} flat ${(r.flat * 100).toFixed(0)}% void ${(r.void * 100).toFixed(0)}% tris ${r.tris}`); for (const m of bad) console.log('        - ' + m); }
}
if (flag('--json')) console.log(JSON.stringify(rows));
else console.log(fails ? `\n${fails}/${frames.length} frames FAILED the detail audit. Fix the set, re-run.` : `\nAll ${frames.length} frames pass the detail audit.`);
await b.close(); srv.close(); process.exit(fails ? 1 : 0);
