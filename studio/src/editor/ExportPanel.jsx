// ============================================================
// Horror Animation Studio - Export panel
// Renders every frame with FrameRenderer (same as the preview)
// and streams raw RGBA pixels to FFmpeg in the main process
// through the window.studio bridge (see electron/preload.js).
// ============================================================

import React, { useRef, useState } from "react";
import { FrameRenderer } from "./SceneView.jsx";
import { totalDuration } from "../engine/project.js";

const RESOLUTIONS = [
  { id: "720p", label: "720p (1280 x 720)", width: 1280, height: 720 },
  { id: "1080p", label: "1080p (1920 x 1080)", width: 1920, height: 1080 },
  { id: "1440p", label: "1440p (2560 x 1440)", width: 2560, height: 1440 },
  { id: "vertical", label: "Vertical (1080 x 1920)", width: 1080, height: 1920 }
];

const FPS_OPTIONS = [24, 30, 60];

const QUALITIES = [
  { id: "draft", label: "Draft (fast, bigger file)" },
  { id: "standard", label: "Standard" },
  { id: "high", label: "High (slow, best quality)" }
];

function resolutionId(settings) {
  const match = RESOLUTIONS.find(
    (r) => r.width === settings.width && r.height === settings.height
  );
  return match ? match.id : "1080p";
}

function safeFileName(name) {
  const cleaned = String(name || "horror-animation")
    .replace(/[^a-z0-9\-_ ]/gi, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  return (cleaned || "horror-animation") + ".mp4";
}

// Audio clips with global (whole-video) start times, for FFmpeg mixing.
function gatherAudioClips(project) {
  const clips = [];
  let offset = 0;
  for (const scene of project.scenes) {
    for (const obj of scene.objects) {
      if (obj.type !== "audio" || obj.visible === false) continue;
      if (!obj.props || !obj.props.path) continue;
      const start = obj.start || 0;
      const end = obj.end == null ? scene.duration : Math.min(obj.end, scene.duration);
      if (end - start <= 0.01) continue;
      clips.push({
        path: obj.props.path,
        start: offset + start,
        duration: end - start,
        offset: obj.props.offset || 0,
        volume: obj.props.volume == null ? 1 : obj.props.volume
      });
    }
    offset += scene.duration;
  }
  return clips;
}

function stripCaptions(project) {
  return {
    ...project,
    scenes: project.scenes.map((scene) => ({
      ...scene,
      objects: scene.objects.filter((o) => o.type !== "caption")
    }))
  };
}

const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0));

function formatSeconds(s) {
  if (!Number.isFinite(s) || s < 0) return "--:--";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function ExportPanel({ project, onProjectChange }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [statusKind, setStatusKind] = useState("");
  const [lastOutput, setLastOutput] = useState("");
  const cancelRef = useRef(false);

  const settings = project.settings;
  const total = totalDuration(project);
  const totalFrames = Math.max(1, Math.round(total * settings.fps));
  const inApp = typeof window !== "undefined" && !!window.studio;

  const updateSettings = (patch) => {
    onProjectChange({ ...project, settings: { ...settings, ...patch } });
  };

  const setResolution = (id) => {
    const r = RESOLUTIONS.find((x) => x.id === id) || RESOLUTIONS[1];
    updateSettings({ width: r.width, height: r.height });
  };

  const say = (text, kind = "") => {
    setStatus(text);
    setStatusKind(kind);
  };

  const runExport = async () => {
    if (!inApp) {
      say("Export only works inside the installed app.", "error");
      return;
    }

    const outputPath = await window.studio.pickSavePath(safeFileName(project.name));
    if (!outputPath) return;

    const { width, height, fps, quality, includeAudio, includeCaptions } = settings;
    const exportProject = includeCaptions ? project : stripCaptions(project);
    const frames = Math.max(1, Math.round(totalDuration(exportProject) * fps));

    cancelRef.current = false;
    setBusy(true);
    setProgress(0);
    setLastOutput("");
    say("Starting encoder...");

    const started = await window.studio.exportStart({
      outputPath,
      width,
      height,
      fps,
      quality,
      totalFrames: frames,
      audioClips: includeAudio ? gatherAudioClips(exportProject) : []
    });

    if (!started || !started.ok) {
      say("Could not start encoder: " + (started && started.error ? started.error : "unknown error"), "error");
      setBusy(false);
      return;
    }

    let renderer = null;
    const startedAt = performance.now();

    try {
      renderer = new FrameRenderer(width, height);

      for (let i = 0; i < frames; i++) {
        if (cancelRef.current) {
          await window.studio.exportCancel();
          say("Export cancelled.", "");
          setProgress(0);
          return;
        }

        const t = i / fps;
        const { canvas } = renderer.renderAt(exportProject, t);
        const ctx = canvas.getContext("2d");
        const pixels = ctx.getImageData(0, 0, width, height).data;

        const res = await window.studio.exportFrame(pixels);
        if (!res || !res.ok) {
          throw new Error(res && res.error ? res.error : "Encoder stopped unexpectedly");
        }

        if (i % 2 === 0 || i === frames - 1) {
          const done = i + 1;
          const elapsed = (performance.now() - startedAt) / 1000;
          const rate = done / Math.max(0.001, elapsed);
          const remaining = (frames - done) / Math.max(0.001, rate);
          setProgress(done / frames);
          say(`Rendering frame ${done} of ${frames}  (${rate.toFixed(1)} fps, about ${formatSeconds(remaining)} left)`);
          await yieldToUI();
        }
      }

      say("Finishing MP4 (encoding audio)...");
      const finished = await window.studio.exportFinish();
      if (!finished || !finished.ok) {
        throw new Error(finished && finished.error ? finished.error : "FFmpeg failed to finish");
      }

      setProgress(1);
      setLastOutput(outputPath);
      say(`Done. Saved to ${outputPath}`, "ok");
    } catch (err) {
      try {
        await window.studio.exportCancel();
      } catch (e) {
        /* ignore */
      }
      say("Export failed: " + (err && err.message ? err.message : String(err)), "error");
      setProgress(0);
    } finally {
      if (renderer) renderer.dispose();
      setBusy(false);
    }
  };

  const cancelExport = () => {
    cancelRef.current = true;
    say("Cancelling...");
  };

  return (
    <div className="panel" style={{ flex: "0 0 auto" }}>
      <div className="panel-header">
        <span>Export</span>
        <span className="muted">
          {totalFrames} frames, {total.toFixed(1)}s
        </span>
      </div>

      <div className="panel-body">
        <div className="field">
          <label>Resolution</label>
          <select
            value={resolutionId(settings)}
            disabled={busy}
            onChange={(e) => setResolution(e.target.value)}
          >
            {RESOLUTIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Frame rate</label>
            <select
              value={settings.fps}
              disabled={busy}
              onChange={(e) => updateSettings({ fps: parseInt(e.target.value, 10) })}
            >
              {FPS_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f} fps
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Quality</label>
            <select
              value={settings.quality}
              disabled={busy}
              onChange={(e) => updateSettings({ quality: e.target.value })}
            >
              {QUALITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={settings.includeAudio !== false}
              disabled={busy}
              onChange={(e) => updateSettings({ includeAudio: e.target.checked })}
            />{" "}
            Include audio
          </label>
        </div>

        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={settings.includeCaptions !== false}
              disabled={busy}
              onChange={(e) => updateSettings({ includeCaptions: e.target.checked })}
            />{" "}
            Burn in captions
          </label>
        </div>

        {!busy ? (
          <button className="btn primary" style={{ width: "100%" }} onClick={runExport} disabled={!inApp}>
            Export MP4...
          </button>
        ) : (
          <button className="btn danger" style={{ width: "100%" }} onClick={cancelExport}>
            Cancel export
          </button>
        )}

        {!inApp && (
          <p className="muted" style={{ marginTop: 8 }}>
            Export is available in the installed Windows app.
          </p>
        )}

        <div className="progress">
          <div className="progress-bar" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>

        <div className={`status ${statusKind}`}>{status}</div>

        {lastOutput && !busy && (
          <button
            className="btn small"
            style={{ marginTop: 6 }}
            onClick={() => window.studio.showInFolder(lastOutput)}
          >
            Show in folder
          </button>
        )}
      </div>
    </div>
  );
}
