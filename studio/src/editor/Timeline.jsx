import React, { useMemo, useRef } from "react";
import {
  TRACK_KIND,
  formatTime,
  sceneStartTime,
  totalDuration,
  clamp
} from "../engine/project.js";

const PX_PER_SECOND = 72;
const LABEL_WIDTH = 150;

function kindFor(object) {
  return TRACK_KIND[object.type] || "object";
}

function pointerTime(event, container, sceneOffset = 0) {
  const rect = container.getBoundingClientRect();
  const x = event.clientX - rect.left - LABEL_WIDTH + container.scrollLeft;
  return Math.max(0, x / PX_PER_SECOND - sceneOffset);
}

export default function Timeline({
  project,
  time,
  selectedId,
  selectedSceneId,
  onTimeChange,
  onSelect,
  onSelectScene,
  onProjectChange
}) {
  const scrollRef = useRef(null);
  const fps = project.settings.fps || 30;
  const total = totalDuration(project);

  const rows = useMemo(() => {
    const out = [];
    let offset = 0;

    for (const scene of project.scenes) {
      out.push({
        id: scene.id,
        type: "scene",
        scene,
        offset,
        label: scene.name,
        start: offset,
        end: offset + scene.duration
      });

      for (const obj of scene.objects) {
        out.push({
          id: obj.id,
          type: "object",
          scene,
          object: obj,
          offset,
          label: obj.name,
          start: offset + (obj.start || 0),
          end: offset + (obj.end == null ? scene.duration : obj.end)
        });
      }

      offset += scene.duration;
    }

    return out;
  }, [project]);

  const updateObjectClip = (sceneId, objectId, patch) => {
    onProjectChange({
      ...project,
      scenes: project.scenes.map((scene) => {
        if (scene.id !== sceneId) return scene;
        return {
          ...scene,
          objects: scene.objects.map((object) =>
            object.id === objectId ? { ...object, ...patch } : object
          )
        };
      })
    });
  };

  const beginDragClip = (event, row, mode) => {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const originalStart = row.object.start || 0;
    const originalEnd = row.object.end == null ? row.scene.duration : row.object.end;
    const minLength = 1 / fps;

    const move = (moveEvent) => {
      const dx = (moveEvent.clientX - startX) / PX_PER_SECOND;
      let nextStart = originalStart;
      let nextEnd = originalEnd;

      if (mode === "move") {
        const length = originalEnd - originalStart;
        nextStart = clamp(originalStart + dx, 0, row.scene.duration - length);
        nextEnd = nextStart + length;
      }

      if (mode === "left") {
        nextStart = clamp(originalStart + dx, 0, originalEnd - minLength);
      }

      if (mode === "right") {
        nextEnd = clamp(originalEnd + dx, originalStart + minLength, row.scene.duration);
      }

      updateObjectClip(row.scene.id, row.object.id, {
        start: Math.round(nextStart * fps) / fps,
        end: Math.round(nextEnd * fps) / fps
      });
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const handleRulerDown = (event) => {
    if (!scrollRef.current) return;
    const setFromEvent = (e) => {
      const rect = scrollRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left - LABEL_WIDTH + scrollRef.current.scrollLeft;
      onTimeChange(clamp(x / PX_PER_SECOND, 0, total));
    };

    setFromEvent(event);

    const move = (e) => setFromEvent(e);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const addKeyframeToSelected = () => {
    if (!selectedId) return;

    let foundScene = null;
    let foundObject = null;

    for (const scene of project.scenes) {
      const object = scene.objects.find((o) => o.id === selectedId);
      if (object) {
        foundScene = scene;
        foundObject = object;
        break;
      }
    }

    if (!foundScene || !foundObject) return;

    const localTime = clamp(time - sceneStartTime(project, foundScene.id), 0, foundScene.duration);

    const next = structuredClone(project);
    const scene = next.scenes.find((s) => s.id === foundScene.id);
    const object = scene.objects.find((o) => o.id === selectedId);

    if (!object.keys.position) object.keys.position = [];

    object.keys.position.push({
      t: Math.round(localTime * fps) / fps,
      v: [...object.position],
      ease: "inout"
    });

    object.keys.position.sort((a, b) => a.t - b.t);
    onProjectChange(next);
  };

  return (
    <div className="bottom">
      <div className="panel-header">
        <span>Timeline</span>
        <span className="muted">
          {formatTime(time, fps)} / {formatTime(total, fps)}
        </span>
      </div>

      <div className="timeline">
        <div className="tl-toolbar">
          <button className="btn small" onClick={() => onTimeChange(0)}>
            Start
          </button>
          <button className="btn small" onClick={() => onTimeChange(total)}>
            End
          </button>
          <button className="btn small" disabled={!selectedId} onClick={addKeyframeToSelected}>
            Add Position Key
          </button>
          <span className="muted">Drag clips to move. Drag edges to trim. Click ruler to scrub.</span>
        </div>

        <div className="tl-scroll" ref={scrollRef}>
          <div
            className="tl-ruler"
            style={{ width: Math.max(total * PX_PER_SECOND, 1200) }}
            onPointerDown={handleRulerDown}
          >
            {Array.from({ length: Math.ceil(total) + 1 }).map((_, second) => (
              <div
                key={second}
                className="tl-tick"
                style={{ left: second * PX_PER_SECOND }}
              >
                {second}s
              </div>
            ))}

            <div
              className="tl-playhead"
              style={{
                left: time * PX_PER_SECOND,
                height: rows.length * 28 + 22
              }}
            />
          </div>

          <div style={{ minWidth: Math.max(total * PX_PER_SECOND + LABEL_WIDTH, 1350) }}>
            {rows.map((row) => {
              const isSelected =
                row.type === "scene"
                  ? row.scene.id === selectedSceneId
                  : row.object.id === selectedId;

              const clipLeft = row.start * PX_PER_SECOND;
              const clipWidth = Math.max(8, (row.end - row.start) * PX_PER_SECOND);

              return (
                <div key={row.id} className={`tl-track ${isSelected ? "selected" : ""}`}>
                  <div
                    className="tl-track-label"
                    onClick={() => {
                      if (row.type === "scene") {
                        onSelectScene(row.scene.id);
                        onSelect(null);
                      } else {
                        onSelectScene(row.scene.id);
                        onSelect(row.object.id);
                      }
                    }}
                  >
                    {row.type === "scene" ? "▸ " : "  "}
                    {row.label}
                  </div>

                  <div
                    className="tl-lane"
                    onPointerDown={(event) => {
                      if (row.type === "scene") {
                        const t = pointerTime(event, scrollRef.current, 0);
                        onTimeChange(clamp(t, 0, total));
                      }
                    }}
                  >
                    {row.type === "scene" ? (
                      <div
                        className="tl-clip"
                        style={{
                          left: clipLeft,
                          width: clipWidth,
                          background: "#202026",
                          borderColor: row.scene.id === selectedSceneId ? "#3a7bd5" : "#33333a"
                        }}
                        onClick={() => {
                          onSelectScene(row.scene.id);
                          onSelect(null);
                        }}
                      >
                        {row.scene.name}
                      </div>
                    ) : (
                      <>
                        <div
                          className={`tl-clip ${kindFor(row.object)} ${
                            row.object.id === selectedId ? "selected" : ""
                          }`}
                          style={{ left: clipLeft, width: clipWidth }}
                          onPointerDown={(event) => {
                            onSelectScene(row.scene.id);
                            onSelect(row.object.id);
                            beginDragClip(event, row, "move");
                          }}
                        >
                          <span
                            className="handle l"
                            onPointerDown={(event) => beginDragClip(event, row, "left")}
                          />
                          {row.object.name}
                          <span
                            className="handle r"
                            onPointerDown={(event) => beginDragClip(event, row, "right")}
                          />
                        </div>

                        {Object.entries(row.object.keys || {}).flatMap(([path, keys]) =>
                          keys.map((key, index) => (
                            <div
                              key={`${path}-${index}`}
                              className="tl-key"
                              title={`${path} @ ${formatTime(key.t, fps)}`}
                              style={{
                                left: (row.offset + key.t) * PX_PER_SECOND
                              }}
                              onClick={(event) => {
                                event.stopPropagation();
                                onTimeChange(row.offset + key.t);
                                onSelectScene(row.scene.id);
                                onSelect(row.object.id);
                              }}
                            />
                          ))
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
