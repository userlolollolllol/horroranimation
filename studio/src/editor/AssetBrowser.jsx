// ============================================================
// Horror Animation Studio - Asset Browser and scene list
// All visuals are generated procedurally by the engine.
// ============================================================

import React, { useMemo, useState } from "react";
import {
  ASSET_CATALOG,
  ASSET_CATEGORIES,
  createObject,
  createScene,
  sceneStartTime
} from "../engine/project.js";

export default function AssetBrowser({
  project,
  selectedSceneId,
  selectedId,
  onProjectChange,
  onSelectScene,
  onSelect,
  onTimeChange
}) {
  const [search, setSearch] = useState("");

  const selectedScene =
    project.scenes.find((scene) => scene.id === selectedSceneId) ||
    project.scenes[0];

  const filteredAssets = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return ASSET_CATALOG;

    return ASSET_CATALOG.filter((asset) => {
      return (
        asset.label.toLowerCase().includes(query) ||
        asset.category.toLowerCase().includes(query) ||
        asset.type.toLowerCase().includes(query)
      );
    });
  }, [search]);

  const addObject = async (asset) => {
    if (!selectedScene) return;

    if (
      asset.type === "camera" &&
      selectedScene.objects.some((object) => object.type === "camera")
    ) {
      const addAnother = window.confirm(
        "This scene already has a camera. Add another camera anyway?"
      );

      if (!addAnother) return;
    }

    const object = createObject(asset.id, {
      start: 0,
      end: selectedScene.duration
    });

    if (
      asset.type === "audio" &&
      window.studio &&
      window.studio.pickAudio
    ) {
      const file = await window.studio.pickAudio();

      if (!file) return;

      object.props.path = file.path;
      object.props.fileName = file.fileName;
      object.name = file.fileName;

      if (file.duration > 0) {
        object.end = Math.min(
          selectedScene.duration,
          file.duration
        );
      }
    }

    const next = structuredClone(project);
    const scene = next.scenes.find(
      (item) => item.id === selectedScene.id
    );

    scene.objects.push(object);

    onProjectChange(next);
    onSelectScene(scene.id);
    onSelect(object.id);
    onTimeChange(sceneStartTime(next, scene.id) + object.start);
  };

  const addScene = () => {
    const next = structuredClone(project);
    const number = next.scenes.length + 1;
    const scene = createScene(`Scene ${number}`, 10);

    next.scenes.push(scene);

    onProjectChange(next);
    onSelectScene(scene.id);
    onSelect(null);
    onTimeChange(sceneStartTime(next, scene.id));
  };

  const duplicateScene = () => {
    if (!selectedScene) return;

    const next = structuredClone(project);
    const sourceIndex = next.scenes.findIndex(
      (scene) => scene.id === selectedScene.id
    );

    const copy = structuredClone(next.scenes[sourceIndex]);
    const suffix = Date.now().toString(36);

    copy.id = `scene_${suffix}`;
    copy.name = `${copy.name} copy`;

    copy.objects = copy.objects.map((object, index) => ({
      ...object,
      id: `${object.type}_${suffix}_${index}`
    }));

    next.scenes.splice(sourceIndex + 1, 0, copy);

    onProjectChange(next);
    onSelectScene(copy.id);
    onSelect(null);
    onTimeChange(sceneStartTime(next, copy.id));
  };

  const moveScene = (direction) => {
    if (!selectedScene) return;

    const next = structuredClone(project);
    const index = next.scenes.findIndex(
      (scene) => scene.id === selectedScene.id
    );

    const newIndex = index + direction;

    if (
      newIndex < 0 ||
      newIndex >= next.scenes.length
    ) {
      return;
    }

    const [scene] = next.scenes.splice(index, 1);
    next.scenes.splice(newIndex, 0, scene);

    onProjectChange(next);
    onTimeChange(sceneStartTime(next, selectedScene.id));
  };

  return (
    <div className="left">
      <div className="panel" style={{ flex: "0 0 38%" }}>
        <div className="panel-header">
          <span>Scenes</span>

          <button
            className="btn small"
            onClick={addScene}
            title="Add scene"
          >
            + Scene
          </button>
        </div>

        <div className="panel-body">
          {project.scenes.map((scene, index) => {
            const selected = scene.id === selectedScene?.id;

            return (
              <div
                key={scene.id}
                className={`list-item ${
                  selected ? "selected" : ""
                }`}
                onClick={() => {
                  onSelectScene(scene.id);
                  onSelect(null);
                  onTimeChange(
                    sceneStartTime(project, scene.id)
                  );
                }}
              >
                <span>{index + 1}.</span>
                <span>{scene.name}</span>
                <span className="tag">
                  {scene.duration.toFixed(1)}s
                </span>
              </div>
            );
          })}

          <div
            className="field-row"
            style={{ marginTop: 10 }}
          >
            <button
              className="btn small"
              disabled={!selectedScene}
              onClick={() => moveScene(-1)}
              title="Move scene earlier"
            >
              Move up
            </button>

            <button
              className="btn small"
              disabled={!selectedScene}
              onClick={() => moveScene(1)}
              title="Move scene later"
            >
              Move down
            </button>
          </div>

          <button
            className="btn small"
            style={{ width: "100%", marginTop: 6 }}
            disabled={!selectedScene}
            onClick={duplicateScene}
          >
            Duplicate scene
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span>Assets</span>
          <span className="muted">
            {filteredAssets.length}
          </span>
        </div>

        <div className="panel-body">
          <div className="field">
            <input
              type="search"
              placeholder="Search assets..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          {!selectedScene && (
            <p className="empty">
              Create or select a scene before adding assets.
            </p>
          )}

          {ASSET_CATEGORIES.map((category) => {
            const assets = filteredAssets.filter(
              (asset) => asset.category === category
            );

            if (assets.length === 0) return null;

            return (
              <div key={category}>
                <div className="asset-group-title">
                  {category}
                </div>

                <div className="asset-grid">
                  {assets.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="asset-item"
                      disabled={!selectedScene}
                      title={`Add ${asset.label} to ${selectedScene?.name || "the scene"}`}
                      onClick={() => addObject(asset)}
                    >
                      {asset.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {filteredAssets.length === 0 && (
            <p className="empty">
              No assets match “{search}”.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
