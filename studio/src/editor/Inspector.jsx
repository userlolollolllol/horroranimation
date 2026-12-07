// ============================================================
// Horror Animation Studio - Inspector panel
// Edits the selected scene or object. Every edit creates a new
// project object (immutable), which triggers a preview redraw.
// ============================================================

import React from "react";
import {
  ANIMATABLE,
  clamp,
  getPath,
  setKey,
  removeKey,
  sceneStartTime,
  formatTime
} from "../engine/project.js";

const SELECT_OPTIONS = {
  "props.kind:set": ["room", "corridor", "outdoor"],
  "props.kind:prop": ["box", "table", "chair", "door", "locker", "window"],
  "props.kind:rule": ["tv", "monitor", "clipboard", "chalkboard", "door-note", "mirror", "poster", "intercom", "vhs-card"],
  "props.kind:light": ["point", "spot"],
  "props.kind:effect": ["flicker", "vhs", "blackout", "shake", "fade-in", "fade-out", "red-flash", "grain"],
  "props.style:monster": ["shadow", "tall", "crawler"],
  "props.pose:character": ["idle"],
  "props.position:caption": ["bottom", "center", "top"]
};

const HIDDEN_PROPS = new Set(["label", "path", "fileName"]);
const NO_TRANSFORM = new Set(["set", "effect", "caption", "audio"]);

const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

// ---------- small field components ----------

function NumberField({ label, value, onChange, step = 0.1, min, max }) {
  return (
    <div className="field">
      <label>{label}</label>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      />
    </div>
  );
}

function VectorField({ label, value, onChange, step = 0.1 }) {
  const v = Array.isArray(value) ? value : [0, 0, 0];
  return (
    <div className="field">
      <label>{label}</label>
      <div className="field-row">
        {["X", "Y", "Z"].map((axis, i) => (
          <input
            key={axis}
            type="number"
            step={step}
            title={axis}
            value={v[i] == null ? 0 : v[i]}
            onChange={(e) => {
              const next = [...v];
              next[i] = parseFloat(e.target.value) || 0;
              onChange(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function ColorField({ label, value, onChange }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="field-row">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );
}

function prettyLabel(key) {
  return key
    .replace(/^props\./, "")
    .replace(/([A-Z])/g, " $1")
    .replace(/[-_]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

// ---------- the panel ----------

export default function Inspector({
  project,
  selectedSceneId,
  selectedId,
  time,
  onProjectChange,
  onSelect,
  onTimeChange
}) {
  const fps = project.settings.fps || 30;
  const scene = project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0];
  const object = scene ? scene.objects.find((o) => o.id === selectedId) : null;
  const localTime = scene ? clamp(time - sceneStartTime(project, scene.id), 0, scene.duration) : 0;

  // ----- mutation helpers -----

  const updateScene = (mutate) => {
    const next = structuredClone(project);
    const s = next.scenes.find((x) => x.id === scene.id);
    mutate(s, next);
    onProjectChange(next);
  };

  const updateObject = (mutate) => {
    updateScene((s) => {
      const o = s.objects.find((x) => x.id === object.id);
      if (o) mutate(o, s);
    });
  };

  const setObjectPath = (path, value) => {
    updateObject((o) => {
      const parts = path.split(".");
      let cur = o;
      for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
      cur[parts[parts.length - 1]] = value;
    });
  };

  const deleteObject = () => {
    if (object.type === "camera" && scene.objects.filter((o) => o.type === "camera").length === 1) {
      alert("A scene needs at least one camera.");
      return;
    }
    updateScene((s) => {
      s.objects = s.objects.filter((o) => o.id !== object.id);
    });
    onSelect(null);
  };

  const duplicateObject = () => {
    updateScene((s) => {
      const copy = structuredClone(object);
      copy.id = `${object.type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      copy.name = object.name + " copy";
      copy.position = [copy.position[0] + 0.5, copy.position[1], copy.position[2]];
      s.objects.push(copy);
    });
  };

  const deleteScene = () => {
    if (project.scenes.length === 1) {
      alert("A project needs at least one scene.");
      return;
    }
    const next = structuredClone(project);
    next.scenes = next.scenes.filter((s) => s.id !== scene.id);
    onProjectChange(next);
    onSelect(null);
  };

  // ----- keyframes -----

  const hasKeyAtTime = (path) =>
    (object.keys?.[path] || []).some((k) => Math.abs(k.t - localTime) < 0.0005);

  const keyAtPlayhead = (path) => {
    updateObject((o) => setKey(o, path, localTime, getPath(o, path)));
  };

  const removeKeyAtPlayhead = (path) => {
    updateObject((o) => removeKey(o, path, localTime));
  };

  const keyButton = (path) => {
    if (!object || !(ANIMATABLE[object.type] || []).includes(path)) return null;
    const has = hasKeyAtTime(path);
    const count = (object.keys?.[path] || []).length;
    return (
      <div className="field-row" style={{ marginTop: -5, marginBottom: 8 }}>
        <button
          className={`btn small ${has ? "danger" : ""}`}
          onClick={() => (has ? removeKeyAtPlayhead(path) : keyAtPlayhead(path))}
          title={`Keyframe ${path} at ${formatTime(localTime, fps)}`}
        >
          {has ? "◆ Remove key" : "◇ Key at playhead"}
        </button>
        <span className="muted" style={{ lineHeight: "22px", flex: 0 }}>
          {count ? `${count} key${count > 1 ? "s" : ""}` : ""}
        </span>
      </div>
    );
  };

  // ----- audio file picker (via Electron bridge) -----

  const pickAudio = async () => {
    if (!window.studio || !window.studio.pickAudio) {
      alert("Audio picking is only available in the installed app.");
      return;
    }
    const file = await window.studio.pickAudio();
    if (!file) return;
    updateObject((o) => {
      o.props.path = file.path;
      o.props.fileName = file.fileName;
      o.name = file.fileName;
      if (file.duration > 0) o.end = Math.min(scene.duration, (o.start || 0) + file.duration);
    });
  };

  // ============================================================
  // Scene inspector (nothing selected)
  // ============================================================

  if (!object) {
    if (!scene) return <div className="panel"><div className="panel-body empty">No scene.</div></div>;
    return (
      <div className="panel">
        <div className="panel-header">
          <span>Scene</span>
          <button className="btn small danger" onClick={deleteScene}>Delete</button>
        </div>
        <div className="panel-body">
          <div className="field">
            <label>Name</label>
            <input value={scene.name} onChange={(e) => updateScene((s) => { s.name = e.target.value; })} />
          </div>
          <NumberField
            label="Duration (seconds)"
            value={scene.duration}
            step={0.5}
            min={0.5}
            onChange={(v) =>
              updateScene((s) => {
                s.duration = Math.max(0.5, v);
                s.objects.forEach((o) => {
                  if (o.end > s.duration) o.end = s.duration;
                  if (o.start > s.duration) o.start = Math.max(0, s.duration - 1);
                });
              })
            }
          />
          <ColorField label="Fog / background colour" value={scene.fog.color}
            onChange={(v) => updateScene((s) => { s.fog.color = v; })} />
          <NumberField label="Fog density" value={scene.fog.density} step={0.01} min={0} max={1}
            onChange={(v) => updateScene((s) => { s.fog.density = clamp(v, 0, 1); })} />
          <ColorField label="Ambient light colour" value={scene.ambient.color}
            onChange={(v) => updateScene((s) => { s.ambient.color = v; })} />
          <NumberField label="Ambient intensity" value={scene.ambient.intensity} step={0.05} min={0} max={3}
            onChange={(v) => updateScene((s) => { s.ambient.intensity = clamp(v, 0, 3); })} />
          <p className="muted">
            Click an object in the preview or timeline to edit it. Add new objects from the Assets panel.
          </p>
        </div>
      </div>
    );
  }

  // ============================================================
  // Object inspector
  // ============================================================

  const propEntries = Object.entries(object.props || {}).filter(([k]) => !HIDDEN_PROPS.has(k));

  return (
    <div className="panel">
      <div className="panel-header">
        <span>{object.type}</span>
        <span>
          <button className="btn small" onClick={duplicateObject} title="Duplicate">Dup</button>{" "}
          <button className="btn small danger" onClick={deleteObject}>Delete</button>
        </span>
      </div>
      <div className="panel-body">
        <div className="field">
          <label>Name</label>
          <input value={object.name} onChange={(e) => setObjectPath("name", e.target.value)} />
        </div>

        <div className="field-row">
          <NumberField label="Start (s)" value={object.start} step={1 / fps} min={0} max={scene.duration}
            onChange={(v) => setObjectPath("start", clamp(v, 0, Math.max(0, object.end - 1 / fps)))} />
          <NumberField label="End (s)" value={object.end} step={1 / fps} min={0} max={scene.duration}
            onChange={(v) => setObjectPath("end", clamp(v, object.start + 1 / fps, scene.duration))} />
        </div>

        <div className="field">
          <label>
            <input type="checkbox" checked={object.visible !== false}
              onChange={(e) => setObjectPath("visible", e.target.checked)} />{" "}
            Enabled
          </label>
        </div>

        {!NO_TRANSFORM.has(object.type) && (
          <>
            <VectorField label="Position" value={object.position}
              onChange={(v) => setObjectPath("position", v)} />
            {keyButton("position")}
            {object.type !== "light" && object.type !== "camera" && (
              <>
                <VectorField label="Rotation (degrees)" value={object.rotation} step={5}
                  onChange={(v) => setObjectPath("rotation", v)} />
                {keyButton("rotation")}
                <NumberField label="Scale" value={object.scale} step={0.05} min={0.01}
                  onChange={(v) => setObjectPath("scale", Math.max(0.01, v))} />
                {keyButton("scale")}
              </>
            )}
          </>
        )}

        {object.type === "audio" && (
          <div className="field">
            <label>Audio file</label>
            <div className="field-row">
              <input readOnly value={object.props.fileName || "(none)"} />
              <button className="btn small" style={{ flex: 0 }} onClick={pickAudio}>Browse</button>
            </div>
          </div>
        )}

        {propEntries.length > 0 && <div className="asset-group-title">Settings</div>}

        {propEntries.map(([key, value]) => {
          const path = `props.${key}`;
          const label = prettyLabel(key);
          const optionKey = `${path}:${object.type}`;

          if (SELECT_OPTIONS[optionKey]) {
            return (
              <div className="field" key={key}>
                <label>{label}</label>
                <select value={value} onChange={(e) => setObjectPath(path, e.target.value)}>
                  {SELECT_OPTIONS[optionKey].map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
            );
          }

          if (key === "text") {
            return (
              <div className="field" key={key}>
                <label>{label}</label>
                <textarea value={value} rows={5} onChange={(e) => setObjectPath(path, e.target.value)} />
              </div>
            );
          }

          if (isColor(value)) {
            return <ColorField key={key} label={label} value={value} onChange={(v) => setObjectPath(path, v)} />;
          }

          if (typeof value === "boolean") {
            return (
              <div className="field" key={key}>
                <label>
                  <input type="checkbox" checked={value} onChange={(e) => setObjectPath(path, e.target.checked)} />{" "}
                  {label}
                </label>
              </div>
            );
          }

          if (Array.isArray(value) && value.length === 3) {
            return (
              <React.Fragment key={key}>
                <VectorField label={label} value={value} onChange={(v) => setObjectPath(path, v)} />
                {keyButton(path)}
              </React.Fragment>
            );
          }

          if (typeof value === "number") {
            const unit = ["opacity", "reveal", "glitch", "eyeGlow", "twitch", "flicker", "open", "background", "volume"].includes(key);
            return (
              <React.Fragment key={key}>
                <NumberField
                  label={label}
                  value={value}
                  step={unit ? 0.05 : key === "fontSize" || key === "fov" || key === "angle" ? 1 : 0.1}
                  min={unit ? 0 : undefined}
                  max={unit ? 1 : undefined}
                  onChange={(v) => setObjectPath(path, unit ? clamp(v, 0, 1) : v)}
                />
                {keyButton(path)}
              </React.Fragment>
            );
          }

          return (
            <div className="field" key={key}>
              <label>{label}</label>
              <input value={value == null ? "" : String(value)} onChange={(e) => setObjectPath(path, e.target.value)} />
            </div>
          );
        })}

        {Object.keys(object.keys || {}).length > 0 && (
          <>
            <div className="asset-group-title">Keyframes</div>
            {Object.entries(object.keys).map(([path, keys]) => (
              <div key={path} className="field">
                <label>{prettyLabel(path)}</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {keys.map((k) => (
                    <button
                      key={k.t}
                      className="btn small"
                      title="Jump to this key"
                      onClick={() => onTimeChange(sceneStartTime(project, scene.id) + k.t)}
                    >
                      {formatTime(k.t, fps)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="muted">Move the playhead to a key and press "Remove key" on that property to delete it.</p>
          </>
        )}
      </div>
    </div>
  );
}
