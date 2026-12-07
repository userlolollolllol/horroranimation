// ============================================================
// Horror Animation Studio - main application shell
// Project state, undo history, playhead, selection, and the
// draggable panel layout (left, right and timeline splitters).
// ============================================================

import React, { useCallback, useEffect, useRef, useState } from "react";
import SceneView from "./editor/SceneView.jsx";
import Timeline from "./editor/Timeline.jsx";
import Inspector from "./editor/Inspector.jsx";
import AssetBrowser from "./editor/AssetBrowser.jsx";
import ExportPanel from "./editor/ExportPanel.jsx";
import {
  createProject,
  parseProject,
  serializeProject,
  totalDuration,
  clamp
} from "./engine/project.js";

const HISTORY_LIMIT = 60;
const inApp = typeof window !== "undefined" && !!window.studio;

// panel size limits, in pixels
const LIMITS = {
  left: { min: 190, max: 420, def: 252 },
  right: { min: 260, max: 520, def: 310 },
  timeline: { min: 170, max: 420, def: 252 }
};

const LAYOUT_KEY = "has.layout.v1";

function loadLayout() {
  const fallback = {
    left: LIMITS.left.def,
    right: LIMITS.right.def,
    timeline: LIMITS.timeline.def
  };
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "null");
    if (!saved) return fallback;
    return {
      left: clamp(saved.left ?? fallback.left, LIMITS.left.min, LIMITS.left.max),
      right: clamp(saved.right ?? fallback.right, LIMITS.right.min, LIMITS.right.max),
      timeline: clamp(saved.timeline ?? fallback.timeline, LIMITS.timeline.min, LIMITS.timeline.max)
    };
  } catch (e) {
    return fallback;
  }
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export default function App() {
  const [project, setProject] = useState(() => createProject());
  const [projectPath, setProjectPath] = useState(null);
  const [dirty, setDirty] = useState(false);

  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedSceneId, setSelectedSceneId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);

  const [layout, setLayout] = useState(loadLayout);
  const [dragging, setDragging] = useState(null); // "left" | "right" | "timeline" | null

  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const [, bump] = useState(0);

  const projectRef = useRef(project);
  projectRef.current = project;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const pathRef = useRef(projectPath);
  pathRef.current = projectPath;

  const currentSceneId = selectedSceneId || project.scenes[0]?.id;

  // ---------- panel resizing ----------

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch (e) {
      /* storage unavailable, sizes stay for this session only */
    }
  }, [layout]);

  const startResize = (which) => (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const startLeft = layout.left;
    const startRight = layout.right;
    const startTimeline = layout.timeline;

    setDragging(which);
    document.body.style.cursor = which === "timeline" ? "row-resize" : "col-resize";

    const move = (e) => {
      if (which === "left") {
        setLayout((l) => ({
          ...l,
          left: clamp(startLeft + (e.clientX - startX), LIMITS.left.min, LIMITS.left.max)
        }));
      } else if (which === "right") {
        setLayout((l) => ({
          ...l,
          right: clamp(startRight - (e.clientX - startX), LIMITS.right.min, LIMITS.right.max)
        }));
      } else {
        setLayout((l) => ({
          ...l,
          timeline: clamp(startTimeline - (e.clientY - startY), LIMITS.timeline.min, LIMITS.timeline.max)
        }));
      }
    };

    const up = () => {
      setDragging(null);
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const resetLayout = () => {
    setLayout({ left: LIMITS.left.def, right: LIMITS.right.def, timeline: LIMITS.timeline.def });
  };

  // keyboard resizing for accessibility
  const resizeKey = (which) => (event) => {
    const step = event.shiftKey ? 40 : 10;
    const horizontal = which !== "timeline";
    const dec = horizontal ? "ArrowLeft" : "ArrowUp";
    const inc = horizontal ? "ArrowRight" : "ArrowDown";
    if (event.key !== dec && event.key !== inc) return;
    event.preventDefault();
    const dir = event.key === inc ? 1 : -1;
    setLayout((l) => {
      const sign = which === "left" ? dir : -dir;
      return { ...l, [which]: clamp(l[which] + sign * step, LIMITS[which].min, LIMITS[which].max) };
    });
  };

  // ---------- project changes (with undo) ----------

  const onProjectChange = useCallback((next) => {
    undoRef.current.push(projectRef.current);
    if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
    redoRef.current = [];
    setProject(next);
    setDirty(true);
    bump((n) => n + 1);
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(projectRef.current);
    setProject(prev);
    setDirty(true);
    bump((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(projectRef.current);
    setProject(next);
    setDirty(true);
    bump((n) => n + 1);
  }, []);

  const loadProject = useCallback((next, path) => {
    undoRef.current = [];
    redoRef.current = [];
    setProject(next);
    setProjectPath(path || null);
    setDirty(false);
    setTime(0);
    setPlaying(false);
    setSelectedSceneId(next.scenes[0]?.id || null);
    setSelectedId(null);
    bump((n) => n + 1);
  }, []);

  // ---------- file actions ----------

  const confirmDiscard = () => {
    if (!dirtyRef.current) return true;
    return window.confirm("You have unsaved changes. Discard them?");
  };

  const newProject = useCallback(() => {
    if (!confirmDiscard()) return;
    loadProject(createProject(), null);
  }, [loadProject]);

  const openProject = useCallback(async () => {
    if (!confirmDiscard()) return;
    if (!inApp) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".dreadrules,.json";
      input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        try {
          loadProject(parseProject(await file.text()), null);
        } catch (err) {
          alert(err.message);
        }
      };
      input.click();
      return;
    }
    const result = await window.studio.openProject();
    if (!result) return;
    try {
      loadProject(parseProject(result.text), result.path);
    } catch (err) {
      alert("Could not open project:\n" + err.message);
    }
  }, [loadProject]);

  const saveProject = useCallback(async (forceDialog = false) => {
    const text = serializeProject(projectRef.current);
    if (!inApp) {
      const blob = new Blob([text], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (projectRef.current.name || "project") + ".dreadrules";
      a.click();
      setDirty(false);
      return;
    }
    const result = await window.studio.saveProject(
      forceDialog ? null : pathRef.current,
      text,
      (projectRef.current.name || "project") + ".dreadrules"
    );
    if (!result || !result.ok) {
      if (result && result.error) alert("Could not save:\n" + result.error);
      return;
    }
    setProjectPath(result.path);
    setDirty(false);
  }, []);

  // ---------- file opened from Windows ----------

  useEffect(() => {
    if (!inApp || !window.studio.onOpenFile) return undefined;
    return window.studio.onOpenFile((file) => {
      if (!file || !file.text) return;
      if (!confirmDiscard()) return;
      try {
        loadProject(parseProject(file.text), file.path);
      } catch (err) {
        alert("Could not open project:\n" + err.message);
      }
    });
  }, [loadProject]);

  useEffect(() => {
    if (inApp && window.studio.setDirty) window.studio.setDirty(dirty);
    document.title = `${project.name || "Untitled"}${dirty ? " *" : ""} - Horror Animation Studio`;
  }, [dirty, project.name]);

  // ---------- keep playhead and selection valid ----------

  useEffect(() => {
    const total = totalDuration(project);
    if (time > total) setTime(total);
    if (!project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0]?.id || null);
    }
    if (selectedId) {
      const exists = project.scenes.some((s) => s.objects.some((o) => o.id === selectedId));
      if (!exists) setSelectedId(null);
    }
  }, [project, time, selectedSceneId, selectedId]);

  // ---------- keyboard shortcuts ----------

  useEffect(() => {
    const onKey = (e) => {
      const typing = isTypingTarget(document.activeElement);
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveProject(e.shiftKey);
        return;
      }
      if (ctrl && e.key.toLowerCase() === "o") {
        e.preventDefault();
        openProject();
        return;
      }
      if (ctrl && e.key.toLowerCase() === "n") {
        e.preventDefault();
        newProject();
        return;
      }
      if (ctrl && e.key.toLowerCase() === "z" && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === "y" && !typing) {
        e.preventDefault();
        redo();
        return;
      }
      if (typing) return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "Home") {
        setTime(0);
      } else if (e.key === "End") {
        setTime(totalDuration(projectRef.current));
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const fps = projectRef.current.settings.fps || 30;
        const step = (e.shiftKey ? 10 : 1) / fps;
        const dir = e.key === "ArrowLeft" ? -1 : 1;
        setTime((t) => clamp(t + dir * step, 0, totalDuration(projectRef.current)));
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        const p = projectRef.current;
        const scene = p.scenes.find((s) => s.objects.some((o) => o.id === selectedId));
        if (!scene) return;
        const obj = scene.objects.find((o) => o.id === selectedId);
        if (obj.type === "camera" && scene.objects.filter((o) => o.type === "camera").length === 1) return;
        onProjectChange({
          ...p,
          scenes: p.scenes.map((s) =>
            s.id === scene.id ? { ...s, objects: s.objects.filter((o) => o.id !== selectedId) } : s
          )
        });
        setSelectedId(null);
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveProject, openProject, newProject, undo, redo, selectedId, onProjectChange]);

  // ---------- selection helpers ----------

  const handleSelect = useCallback((id) => {
    setSelectedId(id);
    if (!id) return;
    const scene = projectRef.current.scenes.find((s) => s.objects.some((o) => o.id === id));
    if (scene) setSelectedSceneId(scene.id);
  }, []);

  const handleTimeChange = useCallback((t) => {
    setTime(clamp(t, 0, totalDuration(projectRef.current)));
  }, []);

  const renameProject = () => {
    const name = window.prompt("Project name", project.name || "");
    if (name == null) return;
    onProjectChange({ ...project, name: name.trim() || "Untitled Horror" });
  };

  const canUndo = undoRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;

  return (
    <div
      className={`app${dragging ? " resizing" : ""}`}
      style={{
        "--left-w": `${layout.left}px`,
        "--right-w": `${layout.right}px`,
        "--timeline-h": `${layout.timeline}px`
      }}
    >
      <div className="topbar">
        <span className="brand">Horror Animation Studio</span>
        <button className="btn" onClick={newProject} title="Ctrl+N">New</button>
        <button className="btn" onClick={openProject} title="Ctrl+O">Open</button>
        <button className="btn" onClick={() => saveProject(false)} title="Ctrl+S" disabled={!dirty && !!projectPath}>
          Save
        </button>
        <button className="btn" onClick={() => saveProject(true)} title="Ctrl+Shift+S">Save as</button>
        <span style={{ width: 8 }} />
        <button className="btn" onClick={undo} disabled={!canUndo} title="Ctrl+Z">Undo</button>
        <button className="btn" onClick={redo} disabled={!canRedo} title="Ctrl+Y">Redo</button>
        <span className="spacer" />
        <button className="btn" onClick={resetLayout} title="Reset panel sizes">Reset layout</button>
        <span className="project-name" onDoubleClick={renameProject} title="Double-click to rename">
          {project.name}{dirty ? " *" : ""}{projectPath ? `  ${projectPath}` : ""}
        </span>
      </div>

      <AssetBrowser
        project={project}
        selectedSceneId={currentSceneId}
        selectedId={selectedId}
        onProjectChange={onProjectChange}
        onSelectScene={setSelectedSceneId}
        onSelect={handleSelect}
        onTimeChange={handleTimeChange}
      />

      <div
        className={`resizer resizer-v resizer-left${dragging === "left" ? " active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize assets panel"
        tabIndex={0}
        onPointerDown={startResize("left")}
        onKeyDown={resizeKey("left")}
        onDoubleClick={() => setLayout((l) => ({ ...l, left: LIMITS.left.def }))}
      />

      <SceneView
        project={project}
        time={time}
        playing={playing}
        onTimeChange={handleTimeChange}
        onTogglePlay={() => setPlaying((p) => !p)}
        onStop={() => setPlaying(false)}
        selectedId={selectedId}
        onSelect={handleSelect}
      />

      <div
        className={`resizer resizer-v resizer-right${dragging === "right" ? " active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inspector panel"
        tabIndex={0}
        onPointerDown={startResize("right")}
        onKeyDown={resizeKey("right")}
        onDoubleClick={() => setLayout((l) => ({ ...l, right: LIMITS.right.def }))}
      />

      <div className="right">
        <Inspector
          project={project}
          selectedSceneId={currentSceneId}
          selectedId={selectedId}
          time={time}
          onProjectChange={onProjectChange}
          onSelect={handleSelect}
          onTimeChange={handleTimeChange}
        />
        <ExportPanel project={project} onProjectChange={onProjectChange} />
      </div>

      <div
        className={`resizer resizer-h${dragging === "timeline" ? " active" : ""}`}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize timeline"
        tabIndex={0}
        onPointerDown={startResize("timeline")}
        onKeyDown={resizeKey("timeline")}
        onDoubleClick={() => setLayout((l) => ({ ...l, timeline: LIMITS.timeline.def }))}
      />

      <Timeline
        project={project}
        time={time}
        selectedId={selectedId}
        selectedSceneId={currentSceneId}
        onTimeChange={handleTimeChange}
        onSelect={handleSelect}
        onSelectScene={setSelectedSceneId}
        onProjectChange={onProjectChange}
      />
    </div>
  );
}
