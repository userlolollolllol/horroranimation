// ============================================================
// Horror Animation Studio - 3D scene builder (Three.js)
// Builds a scene from project data and rebuilds objects on change.
// Rule-display text is drawn to a canvas and used as a texture.
// ============================================================

import * as THREE from "three";
import { getPath } from "./project.js";

const DEG = Math.PI / 180;

// ---------- rule / caption text drawn onto a canvas texture ----------

function makeTextTexture(props, w = 1024, h = 768) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = props.bgColor || "#000000";
  ctx.fillRect(0, 0, w, h);

  // subtle screen vignette for TV / monitor
  if (props.kind === "tv" || props.kind === "monitor" || props.kind === "vhs-card") {
    const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.75);
    grad.addColorStop(0, "rgba(255,255,255,0.06)");
    grad.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  const text = String(props.text || "");
  const lines = text.split("\n");
  const fontSize = (props.fontSize || 42) * 1.6;
  ctx.font = `700 ${fontSize}px "Courier New", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = props.textColor || "#ffffff";

  const reveal = props.reveal == null ? 1 : props.reveal;
  const visibleLines = Math.ceil(lines.length * reveal);
  const lineH = fontSize * 1.25;
  const startY = h / 2 - ((Math.min(visibleLines, lines.length) - 1) * lineH) / 2;

  for (let i = 0; i < Math.min(visibleLines, lines.length); i++) {
    ctx.fillText(lines[i], w / 2, startY + i * lineH);
  }

  // glitch scanlines
  const glitch = props.glitch || 0;
  if (glitch > 0) {
    ctx.globalAlpha = 0.15 * glitch;
    ctx.fillStyle = "#000";
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 2);
    ctx.globalAlpha = 0.5 * glitch;
    for (let n = 0; n < 6 * glitch; n++) {
      const yy = Math.random() * h;
      const hh = 4 + Math.random() * 14;
      ctx.drawImage(canvas, 0, yy, w, hh, (Math.random() - 0.5) * 30 * glitch, yy, w, hh);
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------- individual object builders ----------

function buildSet(props) {
  const g = new THREE.Group();
  const kind = props.kind || "room";

  if (kind === "outdoor") {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(props.width || 40, props.depth || 40),
      new THREE.MeshStandardMaterial({ color: props.floorColor || "#141a12", roughness: 1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);
    return g;
  }

  const W = props.width || 8;
  const H = props.height || 3;
  const D = props.depth || 8;

  const floorMat = new THREE.MeshStandardMaterial({ color: props.floorColor || "#2a2622", roughness: 0.95 });
  const wallMat = new THREE.MeshStandardMaterial({ color: props.wallColor || "#3a3f38", roughness: 1, side: THREE.BackSide });
  const ceilMat = new THREE.MeshStandardMaterial({ color: props.ceilingColor || "#1e1e1e", roughness: 1 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  g.add(ceil);

  // walls via an inverted box (BackSide) so we see the inside
  const walls = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  walls.position.y = H / 2;
  walls.receiveShadow = true;
  g.add(walls);

  return g;
}

function buildProp(props) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: props.color || "#5a4a3a", roughness: 0.8 });
  const kind = props.kind || "box";

  const add = (geo, x = 0, y = 0, z = 0, m = mat) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  if (kind === "table") {
    add(new THREE.BoxGeometry(1.4, 0.08, 0.8), 0, 0.75);
    [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]].forEach(([x, z]) =>
      add(new THREE.BoxGeometry(0.08, 0.75, 0.08), x, 0.375, z)
    );
  } else if (kind === "chair") {
    add(new THREE.BoxGeometry(0.45, 0.06, 0.45), 0, 0.45);
    add(new THREE.BoxGeometry(0.45, 0.5, 0.06), 0, 0.72, -0.2);
    [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([x, z]) =>
      add(new THREE.BoxGeometry(0.05, 0.45, 0.05), x, 0.22, z)
    );
  } else if (kind === "door") {
    const door = add(new THREE.BoxGeometry(0.9, 2.05, 0.06), 0.45, 1.02);
    door.geometry.translate(-0.45, 0, 0);
    door.position.set(0.45, 1.02, 0);
    door.rotation.y = -(props.open || 0) * 100 * DEG;
  } else if (kind === "locker") {
    add(new THREE.BoxGeometry(0.5, 1.8, 0.5), 0, 0.9);
  } else if (kind === "window") {
    add(new THREE.BoxGeometry(1.4, 1.2, 0.05), 0, 1.5,
      new THREE.MeshStandardMaterial({ color: props.color || "#0a1420", roughness: 0.2, metalness: 0.1 }));
  } else {
    add(new THREE.BoxGeometry(0.8, 0.8, 0.8), 0, 0.4);
  }
  return g;
}

function buildRule(props) {
  const g = new THREE.Group();
  const tex = makeTextTexture(props);
  const aspect = 4 / 3;
  const width = 1.6;
  const height = width / aspect;

  const screenMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: props.opacity == null ? 1 : props.opacity
  });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), screenMat);

  // frame / body depends on the display kind
  const frameMat = new THREE.MeshStandardMaterial({ color: "#111", roughness: 0.6 });
  if (["tv", "monitor", "vhs-card"].includes(props.kind)) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, height + 0.2, 0.18), frameMat);
    body.position.z = -0.1;
    g.add(body);
    screen.position.z = 0.001;
  } else if (["clipboard", "door-note", "poster", "chalkboard"].includes(props.kind)) {
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.1, height + 0.1),
      new THREE.MeshStandardMaterial({ color: props.kind === "chalkboard" ? "#2a1d12" : "#1a1a1a", roughness: 1 })
    );
    back.position.z = -0.01;
    g.add(back);
  }

  g.add(screen);
  g.userData.ruleTexture = tex;
  g.userData.screenMat = screenMat;
  return g;
}

function buildCharacter(props) {
  const g = new THREE.Group();
  const h = props.height || 1.75;
  const skin = new THREE.MeshStandardMaterial({ color: props.skinColor || "#c9a58a", roughness: 0.7 });
  const shirt = new THREE.MeshStandardMaterial({ color: props.shirtColor || "#2f3e55", roughness: 0.8 });
  const pants = new THREE.MeshStandardMaterial({ color: props.pantsColor || "#22222a", roughness: 0.8 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, h * 0.33, 4, 8), shirt);
  torso.position.y = h * 0.62;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), skin);
  head.position.y = h * 0.92;
  head.castShadow = true;
  head.rotation.y = (props.headTurn || 0) * DEG;
  g.add(head);
  g.userData.head = head;

  [-0.09, 0.09].forEach((x) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, h * 0.4, 4, 8), pants);
    leg.position.set(x, h * 0.22, 0);
    leg.castShadow = true;
    g.add(leg);
  });

  return g;
}

function buildMonster(props) {
  const g = new THREE.Group();
  const h = props.height || 2.3;
  const style = props.style || "shadow";

  const bodyMat = new THREE.MeshStandardMaterial({
    color: props.color || "#030303",
    roughness: 1,
    transparent: true,
    opacity: props.opacity == null ? 1 : props.opacity,
    emissive: new THREE.Color("#000000")
  });

  let body;
  if (style === "tall") {
    body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, h * 0.7, 4, 8), bodyMat);
    body.position.y = h * 0.5;
  } else if (style === "crawler") {
    body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, h * 1.2, 4, 8), bodyMat);
    body.rotation.z = Math.PI / 2;
    body.position.y = h * 0.4;
  } else {
    body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, h * 0.55, 4, 8), bodyMat);
    body.position.y = h * 0.5;
  }
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), bodyMat);
  head.position.y = style === "crawler" ? h * 0.42 : h * 0.86;
  head.position.z = style === "crawler" ? 0.3 : 0;
  g.add(head);
  g.userData.head = head;

  const eyeMat = new THREE.MeshBasicMaterial({ color: props.eyeColor || "#ff1a1a" });
  const eyes = [];
  [-0.06, 0.06].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMat.clone());
    eye.position.set(x, head.position.y + 0.02, head.position.z + 0.15);
    g.add(eye);
    eyes.push(eye);
  });
  g.userData.eyes = eyes;
  g.userData.eyeBaseColor = props.eyeColor || "#ff1a1a";
  g.userData.bodyMat = bodyMat;

  return g;
}

function buildLight(props) {
  const g = new THREE.Group();
  const color = new THREE.Color(props.color || "#ffe2b0");
  let light;
  if (props.kind === "spot") {
    light = new THREE.SpotLight(color, props.intensity || 20, props.distance || 20, (props.angle || 35) * DEG, 0.4, 1.2);
    light.target.position.set(0, 0, 0);
    g.add(light.target);
  } else {
    light = new THREE.PointLight(color, props.intensity || 6, props.distance || 12, 1.6);
  }
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  g.add(light);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color })
  );
  g.add(bulb);

  g.userData.light = light;
  g.userData.baseIntensity = props.intensity || 6;
  g.userData.baseColor = color.clone();
  return g;
}

// ---------- the scene manager ----------

export class SceneManager {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 500);
    this.ambient = new THREE.AmbientLight("#20222a", 0.35);
    this.scene.add(this.ambient);
    this.objects = new Map(); // id -> THREE.Object3D
    this.data = new Map(); // id -> object data
    this.sceneData = null;
  }

  // (Re)build the whole scene for one scene's data.
  loadScene(sceneData) {
    this.sceneData = sceneData;
    // clear
    for (const obj of this.objects.values()) this.scene.remove(obj);
    this.objects.clear();
    this.data.clear();

    const fog = sceneData.fog || { color: "#050505", density: 0.08 };
    this.scene.fog = new THREE.FogExp2(new THREE.Color(fog.color), fog.density);
    this.scene.background = new THREE.Color(fog.color);

    const amb = sceneData.ambient || { color: "#20222a", intensity: 0.35 };
    this.ambient.color = new THREE.Color(amb.color);
    this.ambient.intensity = amb.intensity;

    for (const objData of sceneData.objects) this.addObject(objData);
  }

  buildMesh(objData) {
    switch (objData.type) {
      case "set": return buildSet(objData.props);
      case "prop": return buildProp(objData.props);
      case "rule": return buildRule(objData.props);
      case "character": return buildCharacter(objData.props);
      case "monster": return buildMonster(objData.props);
      case "light": return buildLight(objData.props);
      default: return null; // camera, caption, effect, audio are not meshes
    }
  }

  addObject(objData) {
    this.data.set(objData.id, objData);
    if (objData.type === "camera") {
      this.cameraId = objData.id;
      return;
    }
    const mesh = this.buildMesh(objData);
    if (!mesh) return;
    mesh.userData.id = objData.id;
    mesh.userData.type = objData.type;
    this.applyTransform(mesh, objData);
    this.objects.set(objData.id, mesh);
    this.scene.add(mesh);
  }

  // Rebuild one object after its props change (text, colour, kind...).
  rebuildObject(objData) {
    const old = this.objects.get(objData.id);
    if (old) {
      this.scene.remove(old);
      this.objects.delete(objData.id);
    }
    this.data.set(objData.id, objData);
    if (objData.type === "camera") return;
    const mesh = this.buildMesh(objData);
    if (!mesh) return;
    mesh.userData.id = objData.id;
    mesh.userData.type = objData.type;
    this.applyTransform(mesh, objData);
    this.objects.set(objData.id, mesh);
    this.scene.add(mesh);
  }

  applyTransform(mesh, objData) {
    const p = objData.position || [0, 0, 0];
    const r = objData.rotation || [0, 0, 0];
    const s = objData.scale == null ? 1 : objData.scale;
    mesh.position.set(p[0], p[1], p[2]);
    mesh.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
    mesh.scale.setScalar(s);
  }

  getCameraData() {
    return this.data.get(this.cameraId);
  }

  // Dispose GPU resources.
  dispose() {
    this.scene.traverse((o) => {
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
}

export { makeTextTexture };
