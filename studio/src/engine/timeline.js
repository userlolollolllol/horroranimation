// ============================================================
// Horror Animation Studio - timeline evaluation
// Poses the scene at any time t (seconds, local to the scene).
// Deterministic: the same t always gives the same frame, so the
// preview and the exported MP4 are identical.
// ============================================================

import * as THREE from "three";
import { getPath, setPath, clamp } from "./project.js";
import { makeTextTexture } from "./scene.js";

const DEG = Math.PI / 180;

// ---------- deterministic pseudo-random (no Math.random in render) ----------

export function noise(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x); // 0..1
}

export function signedNoise(seed) {
  return noise(seed) * 2 - 1; // -1..1
}

// ---------- easing ----------

const EASE = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inout: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  hold: () => 0
};

function easeFn(name) {
  return EASE[name] || EASE.inout;
}

// ---------- value interpolation ----------

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpValue(a, b, t) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.map((v, i) => lerp(v, b[i] == null ? v : b[i], t));
  }
  if (typeof a === "number" && typeof b === "number") return lerp(a, b, t);
  return t < 1 ? a : b; // non-numeric: switch at the end
}

// Value of one keyframed property at time t.
export function evaluateKeys(keys, t) {
  if (!keys || keys.length === 0) return undefined;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1].v;

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const raw = span <= 0 ? 1 : (t - a.t) / span;
      return lerpValue(a.v, b.v, easeFn(a.ease)(raw));
    }
  }
  return keys[keys.length - 1].v;
}

// Full state of one object at time t: base values with keyframes applied.
export function evaluateObject(objData, t) {
  const state = {
    position: [...(objData.position || [0, 0, 0])],
    rotation: [...(objData.rotation || [0, 0, 0])],
    scale: objData.scale == null ? 1 : objData.scale,
    props: { ...objData.props }
  };
  for (const [path, keys] of Object.entries(objData.keys || {})) {
    const v = evaluateKeys(keys, t);
    if (v !== undefined) setPath(state, path, Array.isArray(v) ? [...v] : v);
  }
  return state;
}

export function isActive(objData, t) {
  if (objData.visible === false) return false;
  return t >= (objData.start || 0) - 1e-6 && t <= (objData.end == null ? Infinity : objData.end) + 1e-6;
}

// How far through its own clip an object is, 0..1.
function clipProgress(objData, t) {
  const start = objData.start || 0;
  const end = objData.end == null ? start + 1 : objData.end;
  const span = Math.max(1e-6, end - start);
  return clamp((t - start) / span, 0, 1);
}

// ============================================================
// Screen effects: collected per frame, applied by the renderer
// ============================================================

export function collectEffects(sceneData, t) {
  const result = {
    fadeToBlack: 0, // 0..1 black overlay
    redFlash: 0,
    grain: 0,
    vhs: 0,
    shake: 0,
    exposure: 1
  };

  for (const obj of sceneData.objects) {
    if (obj.type !== "effect" || !isActive(obj, t)) continue;
    const state = evaluateObject(obj, t);
    const intensity = state.props.intensity == null ? 1 : state.props.intensity;
    const p = clipProgress(obj, t);
    const kind = state.props.kind;

    if (kind === "fade-in") {
      result.fadeToBlack = Math.max(result.fadeToBlack, (1 - p) * intensity);
    } else if (kind === "fade-out") {
      result.fadeToBlack = Math.max(result.fadeToBlack, p * intensity);
    } else if (kind === "blackout") {
      result.fadeToBlack = Math.max(result.fadeToBlack, intensity);
    } else if (kind === "red-flash") {
      const pulse = Math.max(0, 1 - p * 2.5);
      result.redFlash = Math.max(result.redFlash, pulse * intensity);
    } else if (kind === "grain") {
      result.grain = Math.max(result.grain, intensity);
    } else if (kind === "vhs") {
      result.vhs = Math.max(result.vhs, intensity);
    } else if (kind === "shake") {
      result.shake = Math.max(result.shake, intensity);
    } else if (kind === "flicker") {
      const f = noise(Math.floor(t * 18) + 7.3);
      const dip = f < 0.22 ? 0.35 + noise(Math.floor(t * 31)) * 0.3 : 1;
      result.exposure = Math.min(result.exposure, lerp(1, dip, intensity));
    }
  }
  return result;
}

// Captions visible at time t.
export function collectCaptions(sceneData, t) {
  return sceneData.objects
    .filter((o) => o.type === "caption" && isActive(o, t))
    .map((o) => {
      const state = evaluateObject(o, t);
      const p = clipProgress(o, t);
      // quick fade in/out at the clip edges
      const fade = Math.min(1, p / 0.12, (1 - p) / 0.12 + 0.0001, 1);
      return { ...state.props, alpha: clamp(fade, 0, 1) };
    });
}

// Audio clips that should be playing at time t.
export function collectAudio(sceneData, t) {
  return sceneData.objects
    .filter((o) => o.type === "audio" && isActive(o, t) && o.props && o.props.path)
    .map((o) => {
      const state = evaluateObject(o, t);
      return {
        id: o.id,
        path: o.props.path,
        fileName: o.props.fileName,
        start: o.start || 0,
        end: o.end,
        offset: state.props.offset || 0,
        volume: state.props.volume == null ? 1 : state.props.volume
      };
    });
}

// ============================================================
// Applying a time to the live Three.js scene
// ============================================================

export class TimelineRuntime {
  constructor(sceneManager) {
    this.sm = sceneManager;
    this.lastRuleText = new Map(); // id -> signature, to avoid rebuilding textures
  }

  // Pose everything for local time t. Returns per-frame effect info.
  apply(t) {
    const sceneData = this.sm.sceneData;
    if (!sceneData) return { effects: {}, captions: [] };

    const effects = collectEffects(sceneData, t);

    for (const objData of sceneData.objects) {
      if (objData.type === "camera") {
        this.applyCamera(objData, t, effects);
        continue;
      }
      const mesh = this.sm.objects.get(objData.id);
      if (!mesh) continue;

      const active = isActive(objData, t);
      mesh.visible = active;
      if (!active) continue;

      const state = evaluateObject(objData, t);

      mesh.position.set(state.position[0], state.position[1], state.position[2]);
      mesh.rotation.set(state.rotation[0] * DEG, state.rotation[1] * DEG, state.rotation[2] * DEG);
      mesh.scale.setScalar(state.scale);

      switch (objData.type) {
        case "rule":
          this.applyRule(mesh, objData, state, t);
          break;
        case "monster":
          this.applyMonster(mesh, objData, state, t);
          break;
        case "character":
          this.applyCharacter(mesh, objData, state, t);
          break;
        case "light":
          this.applyLight(mesh, state, t, effects);
          break;
        case "prop":
          this.applyProp(mesh, state);
          break;
        default:
          break;
      }
    }

    return { effects, captions: collectCaptions(sceneData, t) };
  }

  applyCamera(objData, t, effects) {
    const cam = this.sm.camera;
    const state = evaluateObject(objData, t);
    cam.position.set(state.position[0], state.position[1], state.position[2]);

    const target = state.props.target || [0, 1.4, 0];
    cam.lookAt(target[0], target[1], target[2]);

    if (state.props.fov && cam.fov !== state.props.fov) {
      cam.fov = state.props.fov;
      cam.updateProjectionMatrix();
    }

    // handheld shake, deterministic from t
    if (effects.shake > 0) {
      const amp = effects.shake * 0.05;
      cam.position.x += signedNoise(t * 31.3) * amp;
      cam.position.y += signedNoise(t * 27.7 + 10) * amp;
      cam.rotation.z += signedNoise(t * 19.1 + 20) * amp * 0.4;
    }
  }

  applyRule(mesh, objData, state, t) {
    const mat = mesh.userData.screenMat;
    if (mat) mat.opacity = state.props.opacity == null ? 1 : state.props.opacity;

    // Rebuild the text texture only when something visible changed.
    const glitchStep = state.props.glitch > 0 ? Math.floor(t * 12) : 0;
    const sig = [
      state.props.text,
      state.props.textColor,
      state.props.bgColor,
      state.props.fontSize,
      Math.round((state.props.reveal == null ? 1 : state.props.reveal) * 20),
      Math.round((state.props.glitch || 0) * 10),
      glitchStep
    ].join("|");

    if (this.lastRuleText.get(objData.id) !== sig) {
      this.lastRuleText.set(objData.id, sig);
      const tex = makeTextTexture(state.props);
      if (mat) {
        if (mat.map) mat.map.dispose();
        mat.map = tex;
        mat.needsUpdate = true;
      }
      mesh.userData.ruleTexture = tex;
    }
  }

  applyMonster(mesh, objData, state, t) {
    const bodyMat = mesh.userData.bodyMat;
    if (bodyMat) bodyMat.opacity = state.props.opacity == null ? 1 : state.props.opacity;

    const glow = state.props.eyeGlow == null ? 1 : state.props.eyeGlow;
    (mesh.userData.eyes || []).forEach((eye, i) => {
      const base = new THREE.Color(mesh.userData.eyeBaseColor);
      const pulse = 0.75 + 0.25 * Math.sin(t * 3 + i);
      eye.material.color.copy(base).multiplyScalar(clamp(glow * pulse, 0, 1));
      eye.visible = glow > 0.02;
    });

    const twitch = state.props.twitch || 0;
    if (twitch > 0 && mesh.userData.head) {
      const step = Math.floor(t * 9);
      mesh.userData.head.rotation.y = signedNoise(step + objData.id.length) * twitch * 0.9;
      mesh.userData.head.rotation.z = signedNoise(step + 50) * twitch * 0.25;
    }
  }

  applyCharacter(mesh, objData, state, t) {
    if (mesh.userData.head) {
      mesh.userData.head.rotation.y = (state.props.headTurn || 0) * DEG;
    }
    // subtle breathing
    mesh.position.y += Math.sin(t * 1.6) * 0.006;
  }

  applyLight(mesh, state, t, effects) {
    const light = mesh.userData.light;
    if (!light) return;
    let intensity = state.props.intensity == null ? mesh.userData.baseIntensity : state.props.intensity;

    const flicker = state.props.flicker || 0;
    if (flicker > 0) {
      const step = Math.floor(t * 22);
      const n = noise(step * 1.7);
      const drop = n < 0.18 ? 0.1 + noise(step * 3.1) * 0.35 : 0.85 + noise(step * 5.3) * 0.3;
      intensity *= lerp(1, drop, flicker);
    }
    light.intensity = Math.max(0, intensity * (effects.exposure || 1));
    light.distance = state.props.distance || light.distance;
  }

  applyProp(mesh, state) {
    if (state.props.kind === "door") {
      const door = mesh.children.find((c) => c.isMesh);
      if (door) door.rotation.y = -(state.props.open || 0) * 100 * DEG;
    }
  }
}

// ============================================================
// Drawing overlays (effects + captions) onto a 2D canvas
// Used by both the live preview and the frame exporter.
// ============================================================

export function drawOverlays(ctx, width, height, frame, t) {
  const { effects, captions } = frame;

  // film grain
  if (effects.grain > 0) {
    const cell = 3;
    ctx.save();
    ctx.globalAlpha = 0.07 * effects.grain;
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell * 2) {
        const n = noise(x * 0.07 + y * 0.13 + Math.floor(t * 24) * 7.3);
        if (n > 0.6) {
          ctx.fillStyle = n > 0.82 ? "#ffffff" : "#000000";
          ctx.fillRect(x, y, cell, cell);
        }
      }
    }
    ctx.restore();
  }

  // VHS scanlines + chroma edge
  if (effects.vhs > 0) {
    ctx.save();
    ctx.globalAlpha = 0.16 * effects.vhs;
    ctx.fillStyle = "#000";
    for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, width, 2);

    ctx.globalAlpha = 0.25 * effects.vhs;
    const bandY = (noise(Math.floor(t * 2)) * height) | 0;
    const bandH = 10 + noise(Math.floor(t * 2) + 5) * 40;
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(0, bandY, width, bandH * 0.3);
    ctx.restore();
  }

  // red flash
  if (effects.redFlash > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(effects.redFlash, 0, 1) * 0.65;
    ctx.fillStyle = "#c00010";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // captions
  for (const cap of captions) {
    if (!cap.text || cap.alpha <= 0.01) continue;
    const fontSize = Math.round((cap.fontSize || 44) * (height / 1080));
    ctx.save();
    ctx.globalAlpha = cap.alpha;
    ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const lines = String(cap.text).split("\n");
    const lineH = fontSize * 1.3;
    const blockH = lines.length * lineH;
    const yBase =
      cap.position === "top" ? height * 0.12 + blockH / 2
      : cap.position === "center" ? height / 2
      : height * 0.86 - blockH / 2;

    if (cap.background > 0) {
      const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      ctx.globalAlpha = cap.alpha * cap.background;
      ctx.fillStyle = "#000";
      ctx.fillRect(width / 2 - maxW / 2 - 24, yBase - blockH / 2 - 14, maxW + 48, blockH + 28);
      ctx.globalAlpha = cap.alpha;
    }

    ctx.fillStyle = cap.color || "#ffffff";
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = fontSize * 0.25;
    lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, yBase - blockH / 2 + lineH / 2 + i * lineH);
    });
    ctx.restore();
  }

  // fade to black last, over everything
  if (effects.fadeToBlack > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(effects.fadeToBlack, 0, 1);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
