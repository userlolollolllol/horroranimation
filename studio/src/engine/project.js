// ============================================================
// Horror Animation Studio - project format (.dreadrules)
// Units: metres, Y is up. Rotations are in degrees.
// All times inside a scene are in seconds from the scene start.
// ============================================================

export const FORMAT_ID = "dreadrules-studio";
export const FORMAT_VERSION = 1;

// ---------- ids ----------

let idCounter = 0;
export function uid(prefix = "obj") {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function clone(value) {
  return structuredClone(value);
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

// ---------- which timeline colour each object type uses ----------

export const TRACK_KIND = {
  camera: "camera",
  rule: "text",
  caption: "caption",
  audio: "audio",
  effect: "effect",
  set: "object",
  prop: "object",
  character: "object",
  monster: "object",
  light: "object"
};

// ---------- asset catalogue (what the Asset Browser shows) ----------

export const ASSET_CATALOG = [
  // Sets
  { id: "set-room", category: "Sets", label: "Room", type: "set",
    props: { kind: "room", width: 8, height: 3, depth: 8, wallColor: "#3a3f38", floorColor: "#2a2622", ceilingColor: "#1e1e1e" } },
  { id: "set-corridor", category: "Sets", label: "Corridor", type: "set",
    props: { kind: "corridor", width: 3, height: 3, depth: 24, wallColor: "#4a4a42", floorColor: "#24231f", ceilingColor: "#1a1a1a" } },
  { id: "set-outdoor", category: "Sets", label: "Outdoor Night", type: "set",
    props: { kind: "outdoor", width: 40, height: 0, depth: 40, wallColor: "#0b0f0b", floorColor: "#141a12", ceilingColor: "#000000" } },

  // Props
  { id: "prop-box", category: "Props", label: "Box", type: "prop", props: { kind: "box", color: "#5a4a3a" } },
  { id: "prop-table", category: "Props", label: "Table", type: "prop", props: { kind: "table", color: "#4a3a2c" } },
  { id: "prop-chair", category: "Props", label: "Chair", type: "prop", props: { kind: "chair", color: "#3c3c44" } },
  { id: "prop-door", category: "Props", label: "Door", type: "prop", props: { kind: "door", color: "#5b4632", open: 0 } },
  { id: "prop-locker", category: "Props", label: "Locker", type: "prop", props: { kind: "locker", color: "#4c5a63" } },
  { id: "prop-window", category: "Props", label: "Window", type: "prop", props: { kind: "window", color: "#0a1420" } },

  // Rule displays (in-world text)
  ...[
    ["tv", "TV Screen", "#0a0f0a", "#b8ffb8"],
    ["monitor", "Computer Monitor", "#05080c", "#7fd4ff"],
    ["clipboard", "Clipboard", "#e9e4d4", "#1a1a1a"],
    ["chalkboard", "Chalkboard", "#1f2b22", "#e8e8e0"],
    ["door-note", "Door Note", "#f2edd8", "#2a0a0a"],
    ["mirror", "Bathroom Mirror", "#8a9aa0", "#7a0000"],
    ["poster", "Wall Poster", "#d8cfb0", "#3a0a0a"],
    ["intercom", "Intercom Speaker", "#2a2a2a", "#ff4040"],
    ["vhs-card", "VHS Title Card", "#000010", "#e6e6ff"]
  ].map(([kind, label, bgColor, textColor]) => ({
    id: `rule-${kind}`, category: "Rule Displays", label, type: "rule",
    props: {
      kind, label,
      text: "RULE 1:\nDo not look at the\nwindow after 3 AM.",
      bgColor, textColor, fontSize: 42,
      glitch: kind === "tv" || kind === "vhs-card" ? 0.3 : 0,
      opacity: 1, reveal: 1
    }
  })),

  // Characters and monsters
  { id: "char-person", category: "Characters", label: "Person", type: "character",
    props: { pose: "idle", skinColor: "#c9a58a", shirtColor: "#2f3e55", pantsColor: "#22222a", height: 1.75, headTurn: 0 } },
  { id: "monster-shadow", category: "Monsters", label: "Shadow Figure", type: "monster",
    props: { style: "shadow", color: "#030303", eyeColor: "#ff1a1a", eyeGlow: 1, height: 2.3, opacity: 1, twitch: 0.2 } },
  { id: "monster-tall", category: "Monsters", label: "Tall Thin Man", type: "monster",
    props: { style: "tall", color: "#0d0d0d", eyeColor: "#ffffff", eyeGlow: 0.6, height: 3.0, opacity: 1, twitch: 0.1 } },
  { id: "monster-crawler", category: "Monsters", label: "Crawler", type: "monster",
    props: { style: "crawler", color: "#1a1412", eyeColor: "#ffcc00", eyeGlow: 0.8, height: 0.9, opacity: 1, twitch: 0.5 } },

  // Lights
  { id: "light-point", category: "Lights", label: "Ceiling Light", type: "light",
    props: { kind: "point", color: "#ffe2b0", intensity: 6, distance: 12, flicker: 0 } },
  { id: "light-flicker", category: "Lights", label: "Flickering Light", type: "light",
    props: { kind: "point", color: "#d8f0ff", intensity: 6, distance: 12, flicker: 0.7 } },
  { id: "light-spot", category: "Lights", label: "Spotlight", type: "light",
    props: { kind: "spot", color: "#ffffff", intensity: 20, distance: 20, angle: 35, flicker: 0 } },
  { id: "light-red", category: "Lights", label: "Emergency Red", type: "light",
    props: { kind: "point", color: "#ff2020", intensity: 4, distance: 10, flicker: 0.2 } },

  // Effects (full-screen, timed)
  { id: "fx-flicker", category: "Effects", label: "Flicker", type: "effect", props: { kind: "flicker", intensity: 0.6 } },
  { id: "fx-vhs", category: "Effects", label: "VHS", type: "effect", props: { kind: "vhs", intensity: 0.5 } },
  { id: "fx-blackout", category: "Effects", label: "Blackout", type: "effect", props: { kind: "blackout", intensity: 1 } },
  { id: "fx-shake", category: "Effects", label: "Camera Shake", type: "effect", props: { kind: "shake", intensity: 0.5 } },
  { id: "fx-fade", category: "Effects", label: "Fade From Black", type: "effect", props: { kind: "fade-in", intensity: 1 } },
  { id: "fx-fadeout", category: "Effects", label: "Fade To Black", type: "effect", props: { kind: "fade-out", intensity: 1 } },
  { id: "fx-redflash", category: "Effects", label: "Red Flash", type: "effect", props: { kind: "red-flash", intensity: 0.7 } },
  { id: "fx-grain", category: "Effects", label: "Film Grain", type: "effect", props: { kind: "grain", intensity: 0.4 } },

  // Camera
  { id: "camera", category: "Camera", label: "Camera", type: "camera",
    props: { fov: 50, target: [0, 1.4, 0] } },

  // Captions
  { id: "caption", category: "Captions", label: "Caption", type: "caption",
    props: { text: "I shouldn't have looked.", position: "bottom", fontSize: 44, color: "#ffffff", background: 0.55 } },

  // Audio (path is set when the user picks a file)
  { id: "audio", category: "Audio", label: "Audio File...", type: "audio",
    props: { path: "", fileName: "", volume: 1, offset: 0 } }
];

export const ASSET_CATEGORIES = [...new Set(ASSET_CATALOG.map((a) => a.category))];

export function getAsset(assetId) {
  return ASSET_CATALOG.find((a) => a.id === assetId) || null;
}

// Properties the timeline can keyframe, per object type.
export const ANIMATABLE = {
  set: [],
  prop: ["position", "rotation", "scale", "props.open"],
  rule: ["position", "rotation", "scale", "props.opacity", "props.reveal", "props.glitch"],
  character: ["position", "rotation", "scale", "props.headTurn"],
  monster: ["position", "rotation", "scale", "props.opacity", "props.eyeGlow", "props.twitch"],
  light: ["position", "props.intensity", "props.flicker"],
  effect: ["props.intensity"],
  camera: ["position", "props.target", "props.fov"],
  caption: [],
  audio: ["props.volume"]
};

// Default placement per type so new objects appear somewhere sensible.
const DEFAULT_TRANSFORM = {
  set: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
  prop: { position: [1.5, 0, -1], rotation: [0, 0, 0], scale: 1 },
  rule: { position: [0, 1.5, -3.8], rotation: [0, 0, 0], scale: 1 },
  character: { position: [-1, 0, 0], rotation: [0, 0, 0], scale: 1 },
  monster: { position: [2.5, 0, -3], rotation: [0, -30, 0], scale: 1 },
  light: { position: [0, 2.8, 0], rotation: [0, 0, 0], scale: 1 },
  effect: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
  camera: { position: [0, 1.6, 5], rotation: [0, 0, 0], scale: 1 },
  caption: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
  audio: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }
};

// ---------- object / scene / project creation ----------

export function createObject(assetId, overrides = {}) {
  const asset = getAsset(assetId);
  if (!asset) throw new Error(`Unknown asset: ${assetId}`);
  const t = DEFAULT_TRANSFORM[asset.type];
  const { props: propOverrides, ...rest } = overrides;
  return {
    id: uid(asset.type),
    type: asset.type,
    asset: asset.id,
    name: overrides.name || asset.label,
    start: 0,
    end: 10,
    visible: true,
    position: [...t.position],
    rotation: [...t.rotation],
    scale: t.scale,
    // keys: { "position": [{ t: 0, v: [0,0,0], ease: "inout" }], "props.opacity": [...] }
    keys: {},
    ...rest,
    props: { ...clone(asset.props), ...(propOverrides || {}) }
  };
}

export function createScene(name = "New Scene", duration = 10) {
  const set = createObject("set-room", { name: "Room", end: duration });
  const light = createObject("light-flicker", { name: "Ceiling Light", end: duration });
  const camera = createObject("camera", {
    name: "Camera",
    end: duration,
    keys: {
      position: [
        { t: 0, v: [0, 1.6, 5], ease: "inout" },
        { t: duration, v: [0, 1.5, 3.2], ease: "inout" }
      ]
    }
  });
  const fade = createObject("fx-fade", { name: "Fade From Black", start: 0, end: 1.5 });
  const grain = createObject("fx-grain", { name: "Film Grain", end: duration });

  return {
    id: uid("scene"),
    name,
    duration,
    fog: { color: "#050505", density: 0.08 },
    ambient: { color: "#20222a", intensity: 0.35 },
    objects: [set, light, camera, fade, grain]
  };
}

export function createProject(name = "Untitled Horror") {
  return {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    name,
    createdAt: new Date().toISOString(),
    settings: {
      width: 1920,
      height: 1080,
      fps: 30,
      quality: "standard",
      includeAudio: true,
      includeCaptions: true
    },
    scenes: [createScene("Scene 1", 10)]
  };
}

// ---------- validation / migration ----------

export function validateProject(project) {
  const errors = [];
  if (!project || typeof project !== "object") return ["Project is not an object"];
  if (project.format !== FORMAT_ID) errors.push(`Unknown format "${project.format}"`);
  if (!Array.isArray(project.scenes) || project.scenes.length === 0) errors.push("Project has no scenes");
  (project.scenes || []).forEach((scene, i) => {
    if (!scene.id) errors.push(`Scene ${i + 1} has no id`);
    if (!(scene.duration > 0)) errors.push(`Scene ${i + 1} has no duration`);
    if (!Array.isArray(scene.objects)) errors.push(`Scene ${i + 1} has no objects list`);
    if (!(scene.objects || []).some((o) => o.type === "camera")) errors.push(`Scene "${scene.name}" has no camera`);
  });
  return errors;
}

// Fill in anything missing so older or hand-edited files still open.
export function migrateProject(project) {
  const base = createProject(project.name || "Untitled Horror");
  const out = { ...base, ...project, settings: { ...base.settings, ...(project.settings || {}) } };
  out.format = FORMAT_ID;
  out.version = FORMAT_VERSION;
  out.scenes = (project.scenes || []).map((scene) => ({
    fog: { color: "#050505", density: 0.08 },
    ambient: { color: "#20222a", intensity: 0.35 },
    ...scene,
    id: scene.id || uid("scene"),
    objects: (scene.objects || []).map((o) => {
      const asset = getAsset(o.asset);
      const t = DEFAULT_TRANSFORM[o.type] || DEFAULT_TRANSFORM.prop;
      return {
        start: 0,
        end: scene.duration || 10,
        visible: true,
        position: [...t.position],
        rotation: [...t.rotation],
        scale: t.scale,
        keys: {},
        ...o,
        id: o.id || uid(o.type || "obj"),
        props: { ...(asset ? clone(asset.props) : {}), ...(o.props || {}) }
      };
    })
  }));
  if (out.scenes.length === 0) out.scenes = [createScene("Scene 1", 10)];
  return out;
}

// ---------- serialisation ----------

export function serializeProject(project) {
  return JSON.stringify(project, null, 2);
}

export function parseProject(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error("File is not valid JSON: " + e.message);
  }
  const project = migrateProject(data);
  const errors = validateProject(project);
  if (errors.length) throw new Error("Project problems:\n" + errors.join("\n"));
  return project;
}

// ---------- helpers used by editor and timeline ----------

export function totalDuration(project) {
  return project.scenes.reduce((sum, s) => sum + s.duration, 0);
}

// Converts a global project time to { scene, localTime }.
export function locateTime(project, globalTime) {
  let t = globalTime;
  for (const scene of project.scenes) {
    if (t < scene.duration) return { scene, localTime: Math.max(0, t) };
    t -= scene.duration;
  }
  const last = project.scenes[project.scenes.length - 1];
  return { scene: last, localTime: last.duration };
}

export function sceneStartTime(project, sceneId) {
  let t = 0;
  for (const scene of project.scenes) {
    if (scene.id === sceneId) return t;
    t += scene.duration;
  }
  return 0;
}

export function findObject(scene, objectId) {
  return scene.objects.find((o) => o.id === objectId) || null;
}

// Reads a value by path, e.g. "position" or "props.opacity".
export function getPath(obj, path) {
  return path.split(".").reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
}

export function setPath(obj, path, value) {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

// Adds or replaces a keyframe at time t for a property path.
export function setKey(object, path, t, value, ease = "inout") {
  const keys = object.keys[path] ? [...object.keys[path]] : [];
  const tRounded = Math.round(t * 1000) / 1000;
  const existing = keys.findIndex((k) => Math.abs(k.t - tRounded) < 0.0005);
  const key = { t: tRounded, v: clone(value), ease };
  if (existing >= 0) keys[existing] = key;
  else keys.push(key);
  keys.sort((a, b) => a.t - b.t);
  object.keys[path] = keys;
}

export function removeKey(object, path, t) {
  if (!object.keys[path]) return;
  object.keys[path] = object.keys[path].filter((k) => Math.abs(k.t - t) >= 0.0005);
  if (object.keys[path].length === 0) delete object.keys[path];
}

export function formatTime(seconds, fps = 30) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const f = Math.floor((s - Math.floor(s)) * fps);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}:${String(f).padStart(2, "0")}`;
}
