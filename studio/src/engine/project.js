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

// ---------- which timeline col
