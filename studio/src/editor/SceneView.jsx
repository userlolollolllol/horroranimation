// ============================================================
// Horror Animation Studio - Scene preview + shared frame renderer
// FrameRenderer is also used by the MP4 exporter, so preview and
// export always produce the same image for the same time.
// ============================================================

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { SceneManager } from "../engine/scene.js";
import { TimelineRuntime, drawOverlays, collectAudio } from "../engine/timeline.js";
import { locateTime, sceneStartTime, totalDuration, formatTime } from "../engine/project.js";

function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}

export function fileUrl(path) {
  if (!path) return "";
  if (path.startsWith("file:")) return path;
  return encodeURI("file:///" + path.replace(/\\/g, "/")).replace(/#/g, "%23");
}

// ---------- shared renderer: 3D render + 2D overlays ----------

export class FrameRenderer {
  constructor(width, height) {
    this.width = width;
    this.height = height;

    this.glCanvas = document.createElement("canvas");
    this.glCanvas.width = width;
    this.glCanvas.height = height;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      antialias: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.output = document.createElement("canvas");
    this.output.width = width;
    this.output.height = height;
    this.ctx = this.output.getContext("2d");

    this.sm = new SceneManager();
    this.sm.camera.aspect = width / height;
    this.sm.camera.updateProjectionMatrix();
    this.runtime = new TimelineRuntime(this.sm);
    this.helper = null;
  }

  // Rebuild meshes when the scene data object changes (every edit creates a new one).
  loadIfNeeded(sceneData) {
    if (this.sm.sceneData === sceneData) return;
    for (const o of this.sm.objects.values()) disposeObject(o);
    this.sm.loadScene(sceneData);
    this.runtime.lastRuleText.clear();
  }

  // Render the project at a global time. Returns the composited 2D canvas.
  renderAt(project, globalTime, opts = {}) {
    const { scene, localTime } = locateTime(project, globalTime);
    this.loadIfNeeded(scene);

    const frame = this.runtime.apply(localTime);

    // selection outline (preview only)
    if (this.helper) {
      this.sm.scene.remove(this.helper);
      this.helper.geometry.dispose();
      this.helper = null;
    }
    if (opts.selectedId) {
      const mesh = this.sm.objects.get(opts.selectedId);
      if (mesh && mesh.visible && mesh.userData.type !== "set") {
        this.helper = new THREE.BoxHelper(mesh, 0x3a7bd5);
        this.sm.scene.add(this.helper);
      }
    }

    this.renderer.render(this.sm.scene, this.sm.camera);

    this.ctx.globalAlpha = 1;
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.drawImage(this.glCanvas, 0, 0, this.width, this.height);
    drawOverlays(this.ctx, this.width, this.height, frame, localTime);

    return { canvas: this.output, frame, scene, localTime };
  }

  // Which object is under a point (0..1 coordinates on the frame).
  pick(nx, ny) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), this.sm.camera);
    const meshes = [...this.sm.objects.values()].filter((m) => m.visible);
    const hits = ray.intersectObjects(meshes, true);
    // prefer anything that is not the room itself
    const sorted = [...hits].sort((a, b) => {
      const ta = this.rootOf(a.object)?.userData.type === "set" ? 1 : 0;
      const tb = this.rootOf(b.object)?.userData.type === "set" ? 1 : 0;
      return ta - tb || a.distance - b.distance;
    });
    for (const h of sorted) {
      const root = this.rootOf(h.object);
      if (root) return root.userData.id;
    }
    return null;
  }

  rootOf(obj) {
    let cur = obj;
    while (cur && !cur.userData.id) cur = cur.parent;
    return cur || null;
  }

  dispose() {
    for (const o of this.sm.objects.values()) disposeObject(o);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

// ---------- preview component ----------

const PREVIEW_WIDTH = 960;

export default function SceneView({
  project,
  time,
  playing,
  onTimeChange,
  onTogglePlay,
  onStop,
  selectedId,
  onSelect
}) {
  const canvasRef = useRef(null);
  const rendererRef = useRef(null);
  const timeRef = useRef(time);
  const audioRef = useRef(new Map()); // id -> HTMLAudioElement

  const fps = project.settings.fps || 30;
  const total = totalDuration(project);
  const aspect = project.settings.width / project.settings.height;
  const pw = PREVIEW_WIDTH;
  const ph = Math.round(PREVIEW_WIDTH / aspect);

  timeRef.current = time;

  // create / recreate the renderer when the preview size changes
  useEffect(() => {
    const r = new FrameRenderer(pw, ph);
    rendererRef.current = r;
    return () => {
      r.dispose();
      rendererRef.current = null;
    };
  }, [pw, ph]);

  // draw a frame whenever the project, time or selection changes
  useEffect(() => {
    const r = rendererRef.current;
    const canvas = canvasRef.current;
    if (!r || !canvas) return;
    const { canvas: out } = r.renderAt(project, time, { selectedId: playing ? null : selectedId });
    const ctx = canvas.getContext("2d");
    ctx.drawImage(out, 0, 0, canvas.width, canvas.height);
  }, [project, time, selectedId, playing, pw, ph]);

  // playback loop
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    const startWall = performance.now();
    const startT = timeRef.current >= total ? 0 : timeRef.current;
    const tick = (now) => {
      const t = startT + (now - startWall) / 1000;
      if (t >= total) {
        onTimeChange(total);
        onStop();
        return;
      }
      onTimeChange(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // audio preview, kept in sync with the playhead
  useEffect(() => {
    const players = audioRef.current;
    if (!playing || !project.settings.includeAudio) {
      players.forEach((a) => a.pause());
      return;
    }
    const { scene, localTime } = locateTime(project, time);
    const active = collectAudio(scene, localTime);
    const activeIds = new Set(active.map((a) => a.id));

    players.forEach((a, id) => {
      if (!activeIds.has(id)) a.pause();
    });

    for (const clip of active) {
      let a = players.get(clip.id);
      const url = fileUrl(clip.path);
      if (!a || a.dataset.src !== url) {
        if (a) a.pause();
        a = new Audio(url);
        a.dataset.src = url;
        players.set(clip.id, a);
      }
      a.volume = Math.max(0, Math.min(1, clip.volume));
      const want = localTime - clip.start + clip.offset;
      if (Math.abs(a.currentTime - want) > 0.3) {
        try {
          a.currentTime = Math.max(0, want);
        } catch (e) {
          /* not loaded yet */
        }
      }
      if (a.paused) a.play().catch(() => {});
    }
  }, [playing, time, project]);

  // stop all audio when the view closes
  useEffect(() => {
    const players = audioRef.current;
    return () => players.forEach((a) => a.pause());
  }, []);

  const handleClick = (e) => {
    if (playing || !rendererRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    onSelect(rendererRef.current.pick(nx, ny));
  };

  const frameStep = 1 / fps;
  const { scene: currentScene } = locateTime(project, time);
  const sceneStart = sceneStartTime(project, currentScene.id);

  return (
    <div className="center">
      <div className="sceneview">
        <canvas ref={canvasRef} width={pw} height={ph} onClick={handleClick} />
      </div>
      <div className="transport">
        <button className="btn icon" title="Go to start" onClick={() => onTimeChange(0)}>
          ⏮
        </button>
        <button
          className="btn icon"
          title="Previous frame"
          onClick={() => onTimeChange(Math.max(0, time - frameStep))}
        >
          ◀
        </button>
        <button className="btn primary" style={{ minWidth: 70 }} onClick={onTogglePlay}>
          {playing ? "Pause" : "Play"}
        </button>
        <button
          className="btn icon"
          title="Next frame"
          onClick={() => onTimeChange(Math.min(total, time + frameStep))}
        >
          ▶
        </button>
        <button className="btn icon" title="Go to end" onClick={() => onTimeChange(total)}>
          ⏭
        </button>
        <span className="timecode">
          {formatTime(time, fps)} / {formatTime(total, fps)}
        </span>
        <span className="muted">
          {currentScene.name} (scene time {formatTime(time - sceneStart, fps)})
        </span>
      </div>
    </div>
  );
}
