// ============================================================
// Horror Animation Studio - 3D scene builder (Three.js)
// Builds a scene from project data and rebuilds objects on change.
// Rule-display text is drawn to a canvas and used as a texture.
// ============================================================

import * as THREE from "three";

const DEG = Math.PI / 180;

// ---------- resource cleanup ----------

function disposeMaterial(material) {
  if (!material) return;

  const materials = Array.isArray(material) ? material : [material];

  materials.forEach((item) => {
    if (item.map) item.map.dispose();
    if (item.emissiveMap) item.emissiveMap.dispose();
    if (item.normalMap) item.normalMap.dispose();
    if (item.roughnessMap) item.roughnessMap.dispose();
    if (item.metalnessMap) item.metalnessMap.dispose();
    if (item.alphaMap) item.alphaMap.dispose();
    item.dispose();
  });
}

function disposeObject(root) {
  if (!root) return;

  root.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) disposeMaterial(object.material);
  });
}

// ---------- rule text drawn onto a canvas texture ----------

function makeTextTexture(props, width = 1024, height = 768) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  context.fillStyle = props.bgColor || "#000000";
  context.fillRect(0, 0, width, height);

  const isScreen =
    props.kind === "tv" ||
    props.kind === "monitor" ||
    props.kind === "vhs-card";

  if (isScreen) {
    const gradient = context.createRadialGradient(
      width / 2,
      height / 2,
      height * 0.2,
      width / 2,
      height / 2,
      height * 0.75
    );

    gradient.addColorStop(0, "rgba(255,255,255,0.06)");
    gradient.addColorStop(1, "rgba(0,0,0,0.5)");

    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  const text = String(props.text || "");
  const lines = text.split("\n");
  const fontSize = (props.fontSize || 42) * 1.6;

  context.font = `700 ${fontSize}px "Courier New", monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = props.textColor || "#ffffff";

  const reveal = props.reveal == null ? 1 : props.reveal;
  const visibleLines = Math.ceil(lines.length * reveal);
  const renderedLineCount = Math.min(visibleLines, lines.length);
  const lineHeight = fontSize * 1.25;
  const startY =
    height / 2 - ((Math.max(1, renderedLineCount) - 1) * lineHeight) / 2;

  for (let index = 0; index < renderedLineCount; index += 1) {
    context.fillText(
      lines[index],
      width / 2,
      startY + index * lineHeight
    );
  }

  const glitch = props.glitch || 0;

  if (glitch > 0) {
    context.save();

    context.globalAlpha = 0.15 * glitch;
    context.fillStyle = "#000000";

    for (let y = 0; y < height; y += 4) {
      context.fillRect(0, y, width, 2);
    }

    context.globalAlpha = 0.5 * glitch;

    const sliceCount = Math.ceil(6 * glitch);

    for (let index = 0; index < sliceCount; index += 1) {
      const sourceY = Math.random() * height;
      const sliceHeight = 4 + Math.random() * 14;
      const offsetX = (Math.random() - 0.5) * 30 * glitch;

      context.drawImage(
        canvas,
        0,
        sourceY,
        width,
        sliceHeight,
        offsetX,
        sourceY,
        width,
        sliceHeight
      );
    }

    context.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return texture;
}

// ---------- sets ----------

function buildSet(props) {
  const group = new THREE.Group();
  const kind = props.kind || "room";

  if (kind === "outdoor") {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(
        props.width || 40,
        props.depth || 40
      ),
      new THREE.MeshStandardMaterial({
        color: props.floorColor || "#141a12",
        roughness: 1
      })
    );

    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    group.add(floor);
    return group;
  }

  const width = props.width || 8;
  const height = props.height || 3;
  const depth = props.depth || 8;

  const floorMaterial = new THREE.MeshStandardMaterial({
    color: props.floorColor || "#2a2622",
    roughness: 0.95
  });

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: props.wallColor || "#3a3f38",
    roughness: 1,
    side: THREE.BackSide
  });

  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: props.ceilingColor || "#1e1e1e",
    roughness: 1
  });

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    floorMaterial
  );

  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    ceilingMaterial
  );

  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = height;
  group.add(ceiling);

  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    wallMaterial
  );

  walls.position.y = height / 2;
  walls.receiveShadow = true;
  group.add(walls);

  return group;
}

// ---------- props ----------

function buildProp(props) {
  const group = new THREE.Group();
  const kind = props.kind || "box";

  const defaultMaterial = new THREE.MeshStandardMaterial({
    color: props.color || "#5a4a3a",
    roughness: 0.8
  });

  const addMesh = (
    geometry,
    x = 0,
    y = 0,
    z = 0,
    material = defaultMaterial
  ) => {
    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    group.add(mesh);
    return mesh;
  };

  if (kind === "table") {
    addMesh(
      new THREE.BoxGeometry(1.4, 0.08, 0.8),
      0,
      0.75,
      0
    );

    [
      [-0.6, -0.35],
      [0.6, -0.35],
      [-0.6, 0.35],
      [0.6, 0.35]
    ].forEach(([x, z]) => {
      addMesh(
        new THREE.BoxGeometry(0.08, 0.75, 0.08),
        x,
        0.375,
        z
      );
    });
  } else if (kind === "chair") {
    addMesh(
      new THREE.BoxGeometry(0.45, 0.06, 0.45),
      0,
      0.45,
      0
    );

    addMesh(
      new THREE.BoxGeometry(0.45, 0.5, 0.06),
      0,
      0.72,
      -0.2
    );

    [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18]
    ].forEach(([x, z]) => {
      addMesh(
        new THREE.BoxGeometry(0.05, 0.45, 0.05),
        x,
        0.22,
        z
      );
    });
  } else if (kind === "door") {
    const doorGeometry = new THREE.BoxGeometry(0.9, 2.05, 0.06);

    doorGeometry.translate(0.45, 0, 0);

    const door = addMesh(
      doorGeometry,
      0,
      1.025,
      0
    );

    door.rotation.y = -(props.open || 0) * 100 * DEG;
    door.userData.isDoorPanel = true;

    const knobMaterial = new THREE.MeshStandardMaterial({
      color: "#a98a4c",
      roughness: 0.35,
      metalness: 0.75
    });

    const knob = addMesh(
      new THREE.SphereGeometry(0.045, 12, 12),
      0.73,
      1.02,
      0.055,
      knobMaterial
    );

    knob.userData.isDoorKnob = true;
  } else if (kind === "locker") {
    addMesh(
      new THREE.BoxGeometry(0.5, 1.8, 0.5),
      0,
      0.9,
      0
    );

    const ventMaterial = new THREE.MeshStandardMaterial({
      color: "#20252a",
      roughness: 0.8
    });

    for (let index = 0; index < 4; index += 1) {
      addMesh(
        new THREE.BoxGeometry(0.25, 0.018, 0.012),
        0,
        1.45 - index * 0.06,
        0.256,
        ventMaterial
      );
    }
  } else if (kind === "window") {
    const frameMaterial = new THREE.MeshStandardMaterial({
      color: "#24272c",
      roughness: 0.75
    });

    const glassMaterial = new THREE.MeshStandardMaterial({
      color: props.color || "#0a1420",
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.82
    });

    addMesh(
      new THREE.BoxGeometry(1.5, 1.3, 0.06),
      0,
      1.5,
      0,
      frameMaterial
    );

    addMesh(
      new THREE.PlaneGeometry(1.3, 1.1),
      0,
      1.5,
      0.035,
      glassMaterial
    );

    addMesh(
      new THREE.BoxGeometry(0.04, 1.1, 0.04),
      0,
      1.5,
      0.065,
      frameMaterial
    );

    addMesh(
      new THREE.BoxGeometry(1.3, 0.04, 0.04),
      0,
      1.5,
      0.065,
      frameMaterial
    );
  } else {
    addMesh(
      new THREE.BoxGeometry(0.8, 0.8, 0.8),
      0,
      0.4,
      0
    );
  }

  return group;
}

// ---------- rule displays ----------

function buildRule(props) {
  const group = new THREE.Group();
  const texture = makeTextTexture(props);

  const aspect = 4 / 3;
  const width = 1.6;
  const height = width / aspect;

  const screenMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: props.opacity == null ? 1 : props.opacity,
    side: THREE.DoubleSide
  });

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    screenMaterial
  );

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: "#111111",
    roughness: 0.6
  });

  if (
    props.kind === "tv" ||
    props.kind === "monitor" ||
    props.kind === "vhs-card"
  ) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(
        width + 0.2,
        height + 0.2,
        0.18
      ),
      frameMaterial
    );

    body.position.z = -0.1;
    body.castShadow = true;
    body.receiveShadow = true;

    group.add(body);
    screen.position.z = 0.001;
  } else if (
    props.kind === "clipboard" ||
    props.kind === "door-note" ||
    props.kind === "poster" ||
    props.kind === "chalkboard" ||
    props.kind === "mirror"
  ) {
    const backingMaterial = new THREE.MeshStandardMaterial({
      color:
        props.kind === "chalkboard"
          ? "#2a1d12"
          : props.kind === "mirror"
            ? "#555f64"
            : "#1a1a1a",
      roughness: props.kind === "mirror" ? 0.2 : 1
    });

    const backing = new THREE.Mesh(
      new THREE.PlaneGeometry(
        width + 0.1,
        height + 0.1
      ),
      backingMaterial
    );

    backing.position.z = -0.01;
    backing.receiveShadow = true;

    group.add(backing);
  } else if (props.kind === "intercom") {
    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(
        width + 0.12,
        height + 0.12,
        0.12
      ),
      frameMaterial
    );

    backing.position.z = -0.07;
    backing.castShadow = true;
    backing.receiveShadow = true;

    group.add(backing);
    screen.position.z = 0.001;
  }

  group.add(screen);

  group.userData.ruleTexture = texture;
  group.userData.screenMaterial = screenMaterial;
  group.userData.screenMat = screenMaterial;

  return group;
}

// ---------- characters ----------

function buildCharacter(props) {
  const group = new THREE.Group();
  const height = props.height || 1.75;

  const skinMaterial = new THREE.MeshStandardMaterial({
    color: props.skinColor || "#c9a58a",
    roughness: 0.7
  });

  const shirtMaterial = new THREE.MeshStandardMaterial({
    color: props.shirtColor || "#2f3e55",
    roughness: 0.8
  });

  const pantsMaterial = new THREE.MeshStandardMaterial({
    color: props.pantsColor || "#22222a",
    roughness: 0.8
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(
      0.17,
      height * 0.33,
      4,
      8
    ),
    shirtMaterial
  );

  torso.position.y = height * 0.62;
  torso.castShadow = true;
  group.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.y = height * 0.92;
  headPivot.rotation.y = (props.headTurn || 0) * DEG;
  group.add(headPivot);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 16),
    skinMaterial
  );

  head.castShadow = true;
  headPivot.add(head);

  group.userData.head = headPivot;

  [-0.09, 0.09].forEach((x) => {
    const leg = new THREE.Mesh(
      new THREE.CapsuleGeometry(
        0.07,
        height * 0.4,
        4,
        8
      ),
      pantsMaterial
    );

    leg.position.set(x, height * 0.22, 0);
    leg.castShadow = true;
    group.add(leg);
  });

  return group;
}

// ---------- monsters ----------

function buildMonster(props) {
  const group = new THREE.Group();
  const height = props.height || 2.3;
  const style = props.style || "shadow";

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: props.color || "#030303",
    roughness: 1,
    transparent: true,
    opacity: props.opacity == null ? 1 : props.opacity,
    emissive: new THREE.Color("#000000")
  });

  let body;

  if (style === "tall") {
    body = new THREE.Mesh(
      new THREE.CapsuleGeometry(
        0.14,
        height * 0.7,
        4,
        8
      ),
      bodyMaterial
    );

    body.position.y = height * 0.5;
  } else if (style === "crawler") {
    body = new THREE.Mesh(
      new THREE.CapsuleGeometry(
        0.2,
        height * 1.2,
        4,
        8
      ),
      bodyMaterial
    );

    body.rotation.z = Math.PI / 2;
    body.position.y = height * 0.4;
  } else {
    body = new THREE.Mesh(
      new THREE.CapsuleGeometry(
        0.22,
        height * 0.55,
        4,
        8
      ),
      bodyMaterial
    );

    body.position.y = height * 0.5;
  }

  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 16, 16),
    bodyMaterial
  );

  head.position.y =
    style === "crawler"
      ? height * 0.42
      : height * 0.86;

  head.position.z =
    style === "crawler"
      ? 0.3
      : 0;

  group.add(head);
  group.userData.head = head;

  const eyeMaterial = new THREE.MeshBasicMaterial({
    color: props.eyeColor || "#ff1a1a"
  });

  const eyes = [];

  [-0.06, 0.06].forEach((x) => {
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 8, 8),
      eyeMaterial.clone()
    );

    eye.position.set(
      x,
      head.position.y + 0.02,
      head.position.z + 0.15
    );

    group.add(eye);
    eyes.push(eye);
  });

  group.userData.eyes = eyes;
  group.userData.eyeBaseColor = props.eyeColor || "#ff1a1a";
  group.userData.bodyMaterial = bodyMaterial;
  group.userData.bodyMat = bodyMaterial;

  return group;
}

// ---------- lights ----------

function buildLight(props) {
  const group = new THREE.Group();
  const color = new THREE.Color(props.color || "#ffe2b0");

  let light;

  if (props.kind === "spot") {
    light = new THREE.SpotLight(
      color,
      props.intensity || 20,
      props.distance || 20,
      (props.angle || 35) * DEG,
      0.4,
      1.2
    );

    light.target.position.set(0, -1, 0);
    group.add(light.target);
  } else {
    light = new THREE.PointLight(
      color,
      props.intensity || 6,
      props.distance || 12,
      1.6
    );
  }

  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);

  group.add(light);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color })
  );

  group.add(bulb);

  group.userData.light = light;
  group.userData.baseIntensity = props.intensity || 6;
  group.userData.baseColor = color.clone();

  return group;
}

// ---------- scene manager ----------

export class SceneManager {
  constructor() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      50,
      16 / 9,
      0.05,
      500
    );

    this.camera.position.set(0, 1.6, 5);

    this.ambient = new THREE.AmbientLight(
      "#20222a",
      0.35
    );

    this.scene.add(this.ambient);

    this.objects = new Map();
    this.data = new Map();
    this.sceneData = null;
    this.cameraId = null;
  }

  clearObjects() {
    for (const object of this.objects.values()) {
      this.scene.remove(object);
      disposeObject(object);
    }

    this.objects.clear();
    this.data.clear();
    this.cameraId = null;
  }

  loadScene(sceneData) {
    this.clearObjects();
    this.sceneData = sceneData;

    const fog = sceneData.fog || {
      color: "#050505",
      density: 0.08
    };

    this.scene.fog = new THREE.FogExp2(
      new THREE.Color(fog.color),
      fog.density
    );

    this.scene.background = new THREE.Color(fog.color);

    const ambient = sceneData.ambient || {
      color: "#20222a",
      intensity: 0.35
    };

    this.ambient.color.set(ambient.color);
    this.ambient.intensity = ambient.intensity;

    for (const objectData of sceneData.objects || []) {
      this.addObject(objectData);
    }
  }

  buildMesh(objectData) {
    switch (objectData.type) {
      case "set":
        return buildSet(objectData.props || {});

      case "prop":
        return buildProp(objectData.props || {});

      case "rule":
        return buildRule(objectData.props || {});

      case "character":
        return buildCharacter(objectData.props || {});

      case "monster":
        return buildMonster(objectData.props || {});

      case "light":
        return buildLight(objectData.props || {});

      default:
        return null;
    }
  }

  addObject(objectData) {
    this.data.set(objectData.id, objectData);

    if (objectData.type === "camera") {
      this.cameraId = objectData.id;
      return;
    }

    const mesh = this.buildMesh(objectData);

    if (!mesh) return;

    mesh.userData.id = objectData.id;
    mesh.userData.type = objectData.type;

    this.applyTransform(mesh, objectData);

    this.objects.set(objectData.id, mesh);
    this.scene.add(mesh);
  }

  rebuildObject(objectData) {
    const oldObject = this.objects.get(objectData.id);

    if (oldObject) {
      this.scene.remove(oldObject);
      this.objects.delete(objectData.id);
      disposeObject(oldObject);
    }

    this.data.set(objectData.id, objectData);

    if (objectData.type === "camera") {
      this.cameraId = objectData.id;
      return;
    }

    const mesh = this.buildMesh(objectData);

    if (!mesh) return;

    mesh.userData.id = objectData.id;
    mesh.userData.type = objectData.type;

    this.applyTransform(mesh, objectData);

    this.objects.set(objectData.id, mesh);
    this.scene.add(mesh);
  }

  removeObject(objectId) {
    const object = this.objects.get(objectId);

    if (object) {
      this.scene.remove(object);
      disposeObject(object);
      this.objects.delete(objectId);
    }

    this.data.delete(objectId);

    if (this.cameraId === objectId) {
      this.cameraId = null;
    }
  }

  applyTransform(mesh, objectData) {
    const position = objectData.position || [0, 0, 0];
    const rotation = objectData.rotation || [0, 0, 0];
    const scale =
      objectData.scale == null
        ? 1
        : objectData.scale;

    mesh.position.set(
      position[0],
      position[1],
      position[2]
    );

    mesh.rotation.set(
      rotation[0] * DEG,
      rotation[1] * DEG,
      rotation[2] * DEG
    );

    if (Array.isArray(scale)) {
      mesh.scale.set(
        scale[0] == null ? 1 : scale[0],
        scale[1] == null ? 1 : scale[1],
        scale[2] == null ? 1 : scale[2]
      );
    } else {
      mesh.scale.setScalar(scale);
    }
  }

  getCameraData() {
    if (!this.cameraId) return null;
    return this.data.get(this.cameraId) || null;
  }

  dispose() {
    this.clearObjects();
    this.sceneData = null;
  }
}

export {
  makeTextTexture,
  disposeObject
};
