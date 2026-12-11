/**
 * Standalone Meshy mascot preview studio.
 * New-file only — does not touch the live homepage walker.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const { SkeletonHelper } = THREE;

const MODEL_URL = "models/lynn-mascot-preview.glb";
const MODEL_ALT = "Meshy_AI_Mini_Lynn_Mascot_20261210_animate.glb";
const STORAGE_KEY = "lynn-mascot-preview-v3";
const MAX_PIXEL_RATIO = 1.75;

const CLIP_META = [
  { name: "Running", duration: 0.6333 },
  { name: "Walking", duration: 1.0333 },
  { name: "Curious_Look_Around", duration: 5.9667 },
  { name: "Sitting_with_Chin_Resting_on_Hand", duration: 3.4667 },
  { name: "Gentlemans_Bow", duration: 7.2667 },
  { name: "Hip_Hop_Dance", duration: 3.3333 },
  { name: "Hop_with_Arms_Raised", duration: 2.3333 },
  { name: "Idle_15", duration: 7.0 },
  { name: "Idle_3", duration: 9.9667 },
  { name: "Idle_Turn_Left", duration: 0.9333 },
  { name: "Idle_Turn_Right", duration: 1.1 },
  { name: "Punch_Pose", duration: 4.3 },
  { name: "Red_Carpet_Walk", duration: 5.9667 },
  { name: "Run_to_Walk_Transition_inplace", duration: 2.2667 },
  { name: "Sit_to_Stand_Transition_F", duration: 4.7 },
  { name: "Walk_Turn_Right_Female", duration: 3.6667 },
  { name: "Walk_to_Sit", duration: 8.3333 },
  { name: "Walking_Woman", duration: 0.9667 },
];

const GROUPS = [
  {
    id: "Idle",
    test: (n) => /^Idle/i.test(n) || /Curious_Look/i.test(n),
  },
  {
    id: "Walking",
    test: (n) => /Walk/i.test(n) && !/Sit|Run_to_Walk/i.test(n),
  },
  {
    id: "Running",
    test: (n) => /Run/i.test(n),
  },
  {
    id: "Jumping",
    test: (n) => /Jump/i.test(n),
  },
  {
    id: "Sitting",
    test: (n) => /Sit/i.test(n) && !/Stand/i.test(n),
  },
  {
    id: "Seated leg swinging",
    test: (n) => /Swing|Leg.?Swing/i.test(n),
  },
  {
    id: "Standing up",
    test: (n) => /Stand/i.test(n),
  },
  {
    id: "Gestures",
    test: (n) =>
      /Bow|Talk|Typing|Hand_on_Hip|Gentlemans|Punch/i.test(n) ||
      /Laptop/i.test(n),
  },
  {
    id: "Sports and hobbies",
    test: (n) => /Groove|Sport|Hobby|Dance|Hop|Hip_Hop/i.test(n),
  },
];

const DEFAULTS = {
  mode: "studio",
  camera: {
    azimuth: 45,
    elevation: 15,
    zoom: 1,
    targetY: 0.9,
    yaw: 0,
    projection: "ortho",
  },
  materials: {
    flat: true,
    baseColor: true,
    normal: false,
    pbrMap: false,
    roughness: 1,
    metalness: 0,
  },
  lights: {
    directional: 1.15,
    ambient: 0.22,
    exposure: 1,
    tone: true,
    shadows: false,
    background: "paper",
  },
  animation: {
    loop: true,
    speed: 1,
    fade: 0.25,
    rootMotion: true,
    skeleton: false,
    wireframe: false,
    clip: "Idle_15",
  },
  sequences: {
    fade: 0.35,
    idleTime: 2.5,
    actionFreq: 0.35,
    moveProb: 0.2,
    random: false,
  },
  pet: {
    visible: true,
    x: 42,
    y: 4,
    height: 120,
    speed: 40,
    facing: 1,
    pad: 8,
    ledge: 14,
    sit: 18,
    click: true,
    drag: true,
    random: false,
    cursor: false,
  },
  markers: {
    feet: false,
    hips: false,
    box: false,
    origin: false,
    hit: false,
  },
  scale: 1,
};

const state = structuredClone(DEFAULTS);
let reduceMotion = false;
let pageHidden = false;
let raf = 0;

/** @type {THREE.WebGLRenderer} */
let studioRenderer;
/** @type {THREE.WebGLRenderer} */
let compareRendererA;
/** @type {THREE.WebGLRenderer} */
let compareRendererB;
/** @type {THREE.WebGLRenderer} */
let petRenderer;

let studioScene, compareSceneA, compareSceneB, petScene;
let studioCameraOrtho, studioCameraPersp, activeStudioCamera;
let compareCamA, compareCamB, petCamera;
let dirLight, ambLight, ground;
let mixer, actions = new Map(), currentAction = null, clipByName = new Map();
let rootModel, rootCompareFlat, rootPet;
let skeletonHelper = null;
let clock = new THREE.Clock();
let modelStats = null;
let availableClips = [];
let scrubbing = false;
let sequenceTimer = 0;
let sequenceQueue = [];
let petTarget = null;
let petDragging = false;
let dragOffset = { x: 0, y: 0 };
let cursorPos = { x: 0, y: 0 };
let originalMaterials = [];
let flatMaterials = [];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function setStatus(msg) {
  const el = $("#status-line");
  if (el) el.textContent = msg;
}

function groupClip(name) {
  for (const g of GROUPS) {
    if (g.test(name)) return g.id;
  }
  return "Other";
}

function bgColor(mode) {
  switch (mode) {
    case "studio":
      return new THREE.Color("#d9d2c8");
    case "black":
      return new THREE.Color("#222327");
    case "transparent":
      return null;
    default:
      return new THREE.Color("#f4f1ec");
  }
}

function createRenderer(canvas, alpha = false) {
  const r = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha,
    powerPreference: "high-performance",
  });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1;
  r.shadowMap.enabled = false;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

function makeScene() {
  const scene = new THREE.Scene();
  scene.background = bgColor("paper");
  return scene;
}

function makeLights(scene) {
  const amb = new THREE.AmbientLight(0xfff2e8, 0.22);
  const dir = new THREE.DirectionalLight(0xffe2c8, 1.15);
  dir.position.set(2.4, 4.2, 2.8);
  dir.castShadow = false;
  dir.shadow.mapSize.set(1024, 1024);
  scene.add(amb, dir);
  return { amb, dir };
}

function syncCameraFromState() {
  const { azimuth, elevation, zoom, targetY, projection } = state.camera;
  const az = THREE.MathUtils.degToRad(azimuth);
  const el = THREE.MathUtils.degToRad(elevation);
  const dist = 3.2 / zoom;
  const target = new THREE.Vector3(0, targetY, 0);
  const x = dist * Math.cos(el) * Math.sin(az);
  const y = dist * Math.sin(el) + targetY;
  const z = dist * Math.cos(el) * Math.cos(az);

  activeStudioCamera =
    projection === "ortho" ? studioCameraOrtho : studioCameraPersp;
  activeStudioCamera.position.set(x, y, z);
  activeStudioCamera.lookAt(target);
  if (activeStudioCamera.isOrthographicCamera) {
    const h = 1.7 / zoom;
    const aspect = getStudioAspect();
    activeStudioCamera.left = -h * aspect;
    activeStudioCamera.right = h * aspect;
    activeStudioCamera.top = h;
    activeStudioCamera.bottom = -h;
    activeStudioCamera.near = -20;
    activeStudioCamera.far = 40;
    activeStudioCamera.updateProjectionMatrix();
  } else {
    activeStudioCamera.fov = 32;
    activeStudioCamera.near = 0.05;
    activeStudioCamera.far = 80;
    activeStudioCamera.updateProjectionMatrix();
  }

  // Compare cameras share framing
  for (const cam of [compareCamA, compareCamB]) {
    cam.position.copy(activeStudioCamera.position);
    cam.quaternion.copy(activeStudioCamera.quaternion);
    if (cam.isOrthographicCamera) {
      cam.left = studioCameraOrtho.left;
      cam.right = studioCameraOrtho.right;
      cam.top = studioCameraOrtho.top;
      cam.bottom = studioCameraOrtho.bottom;
      cam.updateProjectionMatrix();
    }
  }

  if (rootModel) rootModel.rotation.y = THREE.MathUtils.degToRad(state.camera.yaw);
  if (rootCompareFlat)
    rootCompareFlat.rotation.y = THREE.MathUtils.degToRad(state.camera.yaw);
}

function getStudioAspect() {
  const canvas = $("#studio-canvas");
  const stage = $("#viewport-stage");
  const w = stage?.clientWidth || canvas?.clientWidth || 1;
  const h = stage?.clientHeight || canvas?.clientHeight || 1;
  return Math.max(w / Math.max(h, 1), 0.2);
}

function applyMaterialsToRoot(root, opts, useFlatClone) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat, idx) => {
      const src = useFlatClone
        ? flatMaterials.find((m) => m.uuid === mat.userData?.flatOf)?.mat || mat
        : mat;
      // Operate on the live material
      const m = mat;
      if ("flatShading" in m) m.flatShading = !!opts.flat;
      if ("roughness" in m) m.roughness = opts.roughness;
      if ("metalness" in m) m.metalness = opts.metalness;
      if ("map" in m) {
        const orig = m.userData.origMap ?? m.map;
        m.userData.origMap = orig;
        m.map = opts.baseColor ? orig : null;
      }
      if ("normalMap" in m) {
        const orig = m.userData.origNormal ?? m.normalMap;
        m.userData.origNormal = orig;
        m.normalMap = opts.normal ? orig : null;
      }
      if ("metalnessMap" in m || "roughnessMap" in m) {
        const origM = m.userData.origMetalMap ?? m.metalnessMap;
        const origR = m.userData.origRoughMap ?? m.roughnessMap;
        m.userData.origMetalMap = origM;
        m.userData.origRoughMap = origR;
        m.metalnessMap = opts.pbrMap ? origM : null;
        m.roughnessMap = opts.pbrMap ? origR : null;
      }
      if ("wireframe" in m) m.wireframe = !!state.animation.wireframe;
      m.needsUpdate = true;
    });
  });
}

function applyLighting() {
  if (!dirLight || !ambLight) return;
  dirLight.intensity = state.lights.directional;
  ambLight.intensity = state.lights.ambient;
  dirLight.castShadow = !!state.lights.shadows;
  if (ground) ground.visible = !!state.lights.shadows;
  for (const r of [studioRenderer, compareRendererA, compareRendererB, petRenderer]) {
    if (!r) continue;
    r.toneMapping = state.lights.tone
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;
    r.toneMappingExposure = state.lights.exposure;
    r.shadowMap.enabled = !!state.lights.shadows;
  }
  const bg = bgColor(state.lights.background);
  if (studioScene) {
    studioScene.background = bg;
    studioRenderer.setClearColor(bg || 0x000000, bg ? 1 : 0);
  }
}

function applyAllLook() {
  applyMaterialsToRoot(rootModel, state.materials, false);
  applyMaterialsToRoot(rootPet, state.materials, false);
  // Compare A keeps closer-to-original (flat off unless toggled separately — use non-flat + maps on)
  if (rootCompareFlat) {
    applyMaterialsToRoot(rootCompareFlat, {
      flat: true,
      baseColor: state.materials.baseColor,
      normal: false,
      pbrMap: false,
      roughness: 1,
      metalness: 0,
    }, false);
  }
  applyLighting();
  syncCameraFromState();
  updateSkeleton();
}

function updateSkeleton() {
  if (skeletonHelper) {
    studioScene.remove(skeletonHelper);
    skeletonHelper = null;
  }
  if (state.animation.skeleton && rootModel) {
    skeletonHelper = new SkeletonHelper(rootModel);
    skeletonHelper.material.depthTest = false;
    studioScene.add(skeletonHelper);
  }
}

function fitModel(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = 1.7 / Math.max(size.y, 0.001);
  root.scale.setScalar(scale * state.scale);
  root.position.sub(center.multiplyScalar(scale * state.scale));
  root.position.y -= box.min.y * scale * state.scale;
}

function cloneForCompare(gltfScene) {
  const clone = SkeletonUtilsCompatibleClone(gltfScene);
  fitModel(clone);
  clone.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const cloned = mats.map((m) => {
          const c = m.clone();
          c.flatShading = true;
          c.normalMap = null;
          if ("metalnessMap" in c) c.metalnessMap = null;
          if ("roughnessMap" in c) c.roughnessMap = null;
          if ("roughness" in c) c.roughness = 1;
          if ("metalness" in c) c.metalness = 0;
          c.needsUpdate = true;
          return c;
        });
        o.material = Array.isArray(o.material) ? cloned : cloned[0];
      }
    }
  });
  return clone;
}

/** Minimal skeleton-aware clone without extra addon dependency issues */
function SkeletonUtilsCompatibleClone(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone(true);
  parallelTraverse(source, clone, (s, c) => {
    sourceLookup.set(s, c);
    cloneLookup.set(c, s);
  });
  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const sourceMesh = cloneLookup.get(node);
    if (!sourceMesh) return;
    node.bind(
      new THREE.Skeleton(
        node.skeleton.bones.map((b) => sourceLookup.get(b) || b),
        node.skeleton.boneInverses.map((m) => m.clone())
      ),
      node.bindMatrix.clone()
    );
  });
  return clone;
}

function parallelTraverse(a, b, cb) {
  cb(a, b);
  for (let i = 0; i < a.children.length; i++) {
    parallelTraverse(a.children[i], b.children[i], cb);
  }
}

function stripRootMotion(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => {
    const isHipsPos =
      /\.position$/.test(t.name) && /hips/i.test(t.name.split(".")[0]);
    return !isHipsPos;
  });
  return c;
}

function buildActions(gltf) {
  actions.clear();
  clipByName.clear();
  availableClips = [];
  mixer = new THREE.AnimationMixer(rootModel);
  for (const clip of gltf.animations) {
    availableClips.push(clip.name);
    clipByName.set(clip.name, clip);
    const use = state.animation.rootMotion ? clip : stripRootMotion(clip);
    const action = mixer.clipAction(use);
    action.enabled = true;
    actions.set(clip.name, action);
  }
  // Rebuild when root motion toggles
}

function rebuildActionsForRootMotion() {
  if (!mixer || !rootModel) return;
  const time = currentAction ? currentAction.time : 0;
  const name = currentAction?._clip?.name || state.animation.clip;
  mixer.stopAllAction();
  actions.clear();
  for (const [n, clip] of clipByName) {
    const use = state.animation.rootMotion ? clip : stripRootMotion(clip);
    const action = mixer.clipAction(use);
    actions.set(n, action);
  }
  if (name && actions.has(name)) playClip(name, 0, true, time);
}

function playClip(name, fade = state.animation.fade, restart = false, atTime = 0) {
  if (!actions.has(name)) {
    setStatus(`Missing clip: ${name}`);
    return;
  }
  const next = actions.get(name);
  next.setLoop(
    state.animation.loop ? THREE.LoopRepeat : THREE.LoopOnce,
    Infinity
  );
  next.clampWhenFinished = !state.animation.loop;
  next.timeScale = state.animation.speed;
  if (restart) next.time = 0;
  else if (atTime) next.time = atTime;
  if (currentAction && currentAction !== next && fade > 0) {
    currentAction.crossFadeTo(next, fade, false);
    next.play();
  } else {
    if (currentAction && currentAction !== next) currentAction.stop();
    next.reset();
    if (atTime) next.time = atTime;
    next.play();
  }
  currentAction = next;
  state.animation.clip = name;
  $("#tl-clip").textContent = name;
  $$(".clip-btn").forEach((b) =>
    b.classList.toggle("is-active", b.dataset.clip === name)
  );
  setStatus(`Playing ${name}`);
  persistSoon();
}

function pauseAnim() {
  if (currentAction) currentAction.paused = true;
}

function resumeAnim() {
  if (currentAction) {
    currentAction.paused = false;
    if (!currentAction.isRunning()) currentAction.play();
  }
}

function renderClipLibrary() {
  const host = $("#clip-groups");
  const grouped = new Map();
  for (const g of GROUPS) grouped.set(g.id, []);
  grouped.set("Other", []);
  for (const name of availableClips) {
    grouped.get(groupClip(name)).push(name);
  }
  host.innerHTML = "";
  const emptyNotes = [];
  for (const [gid, list] of grouped) {
    if (!list.length) {
      emptyNotes.push(gid);
      continue;
    }
    const wrap = document.createElement("div");
    wrap.className = "clip-group";
    wrap.innerHTML = `<h3>${gid}</h3>`;
    const listEl = document.createElement("div");
    listEl.className = "clip-list";
    for (const name of list) {
      const meta = CLIP_META.find((c) => c.name === name);
      const dur = clipByName.get(name)?.duration ?? meta?.duration ?? 0;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "clip-btn";
      btn.dataset.clip = name;
      btn.innerHTML = `<span>${name}</span><span class="dur">${dur.toFixed(2)}s</span>`;
      btn.addEventListener("click", () => playClip(name));
      listEl.appendChild(btn);
    }
    wrap.appendChild(listEl);
    host.appendChild(wrap);
  }
  const issues = [];
  if (emptyNotes.includes("Jumping"))
    issues.push("No Jumping clips in this GLB.");
  if (emptyNotes.includes("Seated leg swinging"))
    issues.push("No seated leg-swing clips.");
  issues.push(
    "Watch for skirt mesh deformation, possible foot slide on walk loops, and sit/stand hip pops."
  );
  $("#anim-issues").textContent = issues.join(" ");

  for (const sel of ["#trans-a", "#trans-b"]) {
    const el = $(sel);
    el.innerHTML = availableClips
      .map((n) => `<option value="${n}">${n}</option>`)
      .join("");
  }
  if (availableClips.includes("Idle_15")) $("#trans-a").value = "Idle_15";
  if (availableClips.includes("Walking")) $("#trans-b").value = "Walking";
  else if (availableClips.includes("Red_Carpet_Walk"))
    $("#trans-b").value = "Red_Carpet_Walk";

  const seqHost = $("#seq-buttons");
  seqHost.innerHTML = "";
  const sequences = [
    {
      id: "idle-walk-idle",
      label: "idle → walk → idle",
      steps: ["Idle_15", "Walking", "Idle_15"],
      need: ["Idle_15", "Walking"],
    },
    {
      id: "sit",
      label: "walk → sit",
      steps: ["Walk_to_Sit", "Sitting_with_Chin_Resting_on_Hand"],
      need: ["Walk_to_Sit", "Sitting_with_Chin_Resting_on_Hand"],
    },
    {
      id: "stand",
      label: "stand up",
      steps: ["Sit_to_Stand_Transition_F", "Idle_15"],
      need: ["Sit_to_Stand_Transition_F", "Idle_15"],
    },
    {
      id: "bow",
      label: "bow",
      steps: ["Gentlemans_Bow", "Idle_15"],
      need: ["Gentlemans_Bow", "Idle_15"],
    },
    {
      id: "dance",
      label: "hip hop",
      steps: ["Hip_Hop_Dance", "Idle_15"],
      need: ["Hip_Hop_Dance", "Idle_15"],
    },
  ];
  for (const seq of sequences) {
    const ok = seq.need.every((n) => availableClips.includes(n));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = seq.label;
    btn.disabled = !ok;
    btn.title = ok
      ? seq.steps.join(" → ")
      : `Missing: ${seq.need.filter((n) => !availableClips.includes(n)).join(", ")}`;
    if (ok) btn.addEventListener("click", () => runSequence(seq.steps));
    seqHost.appendChild(btn);
  }
  const missing = document.createElement("p");
  missing.className = "note warn";
  missing.textContent =
    "No jump or seated-leg-swing sequence — those clips are not in this GLB.";
  seqHost.appendChild(missing);
}

function runSequence(steps) {
  sequenceQueue = [...steps];
  sequenceTimer = 0;
  const first = sequenceQueue.shift();
  if (first) playClip(first, state.sequences.fade, true);
}

function updateSequence(dt) {
  if (!sequenceQueue.length || !currentAction) return;
  const clip = currentAction.getClip();
  const nearEnd =
    currentAction.time >= clip.duration - Math.max(state.sequences.fade, 0.05);
  if (nearEnd || currentAction.time < sequenceTimer) {
    // advance when fade window hits
  }
  if (nearEnd) {
    sequenceTimer = currentAction.time;
    const next = sequenceQueue.shift();
    if (next) playClip(next, state.sequences.fade, true);
  }
}

function fillModelInfo(gltf, fileLabel, bytes, identicalNote) {
  const skin = gltf.parser?.json?.skins?.[0];
  const mat = gltf.parser?.json?.materials?.[0];
  const images = gltf.parser?.json?.images || [];
  const anims = gltf.animations || [];
  modelStats = {
    file: fileLabel,
    bytes,
    clips: anims.map((a) => a.name),
    joints: skin?.joints?.length ?? 0,
    skinName: skin?.name || "Armature",
    materials: 1,
    textures: images.map((im) => im.name || im.mimeType || "image"),
    mesh: "model (skinned)",
  };
  $("#model-info").innerHTML = `
    <dt>Primary file</dt><dd>${fileLabel}</dd>
    <dt>Source Meshy</dt><dd>${MODEL_ALT}</dd>
    <dt>Resolved URL</dt><dd>${identicalNote}</dd>
    <dt>Kind</dt><dd>Full skinned character + embedded clips (not separate anim GLBs)</dd>
    <dt>Skeleton</dt><dd>${modelStats.skinName} · ${modelStats.joints} joints (Mixamo-style)</dd>
    <dt>Mesh</dt><dd>${modelStats.mesh}</dd>
    <dt>Material</dt><dd>material0 · baseColor + normal + metalRough maps</dd>
    <dt>Textures</dt><dd>${modelStats.textures.join(", ")}</dd>
    <dt>Clips</dt><dd>${anims.length} embedded</dd>
    <dt>Bytes</dt><dd>${bytes.toLocaleString()}</dd>
  `;
  $("#model-notes").textContent =
    "Preview-only GLB. Live homepage still uses models/lynn-mascot-walk.glb.";
}

async function loadModel() {
  const resolved = new URL(MODEL_URL, window.location.href).href;
  setStatus(`Loading ${MODEL_URL}…`);
  $("#model-notes").textContent = `Fetching ${resolved}`;

  let buf;
  try {
    const res = await fetch(MODEL_URL, { cache: "no-cache" });
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status} ${res.statusText || ""} while fetching ${MODEL_URL} (resolved ${resolved})`.trim()
      );
    }
    buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 64) {
      throw new Error(
        `GLB response too small (${buf ? buf.byteLength : 0} bytes) from ${resolved}`
      );
    }
    const head = new Uint8Array(buf, 0, 4);
    const magic = String.fromCharCode(...head);
    if (magic !== "glTF") {
      throw new Error(
        `Not a GLB (magic="${magic}") from ${resolved} — check the relative path on GitHub Pages`
      );
    }
  } catch (err) {
    const msg = err?.message || String(err);
    setStatus(`Load failed: ${msg}`);
    $("#model-info").innerHTML = `<dt>Error</dt><dd>${msg}</dd><dt>Path</dt><dd>${MODEL_URL}</dd><dt>Resolved</dt><dd>${resolved}</dd>`;
    $("#model-notes").textContent = msg;
    throw err;
  }

  let gltf;
  try {
    const loader = new GLTFLoader();
    gltf = await new Promise((resolve, reject) => {
      loader.parse(
        buf,
        "",
        (g) => resolve(g),
        (e) =>
          reject(
            e instanceof Error
              ? e
              : new Error(e?.message || String(e) || "GLTFLoader.parse failed")
          )
      );
    });
  } catch (err) {
    const msg = err?.message || String(err);
    setStatus(`Parse failed: ${msg}`);
    $("#model-info").innerHTML = `<dt>Parse error</dt><dd>${msg}</dd><dt>Path</dt><dd>${MODEL_URL}</dd><dt>Resolved</dt><dd>${resolved}</dd><dt>Bytes</dt><dd>${buf.byteLength}</dd>`;
    $("#model-notes").textContent = msg;
    throw err;
  }

  rootModel = gltf.scene;
  fitModel(rootModel);
  rootModel.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      originalMaterials.push(o.material);
    }
  });
  studioScene.add(rootModel);

  const originalClone = SkeletonUtilsCompatibleClone(gltf.scene);
  fitModel(originalClone);
  compareSceneA.add(originalClone);
  rootCompareFlat = cloneForCompare(gltf.scene);
  compareSceneB.add(rootCompareFlat);

  rootPet = SkeletonUtilsCompatibleClone(gltf.scene);
  fitModel(rootPet);
  petScene.add(rootPet);

  buildActions(gltf);
  petMixer = new THREE.AnimationMixer(rootPet);
  petActions = new Map();
  for (const clip of gltf.animations) {
    petActions.set(clip.name, petMixer.clipAction(clip));
  }
  const idle = petActions.get("Idle_15") || [...petActions.values()][0];
  if (idle) {
    idle.play();
    petCurrent = idle;
  }

  fillModelInfo(gltf, MODEL_URL, buf.byteLength, resolved);
  renderClipLibrary();
  applyAllLook();
  const startClip = availableClips.includes(state.animation.clip)
    ? state.animation.clip
    : availableClips.includes("Idle_15")
      ? "Idle_15"
      : availableClips[0];
  if (startClip) playClip(startClip, 0, true);
  setStatus(`Ready · ${availableClips.length} clips · model visible`);
}

let petMixer = null;
let petActions = new Map();
let petCurrent = null;

function playPetClip(name, fade = 0.25) {
  if (!petActions.has(name)) return;
  const next = petActions.get(name);
  next.setLoop(THREE.LoopRepeat, Infinity);
  next.timeScale = state.animation.speed;
  if (petCurrent && petCurrent !== next) {
    petCurrent.crossFadeTo(next, fade, false);
    next.play();
  } else {
    next.reset().play();
  }
  petCurrent = next;
}

function initThree() {
  studioRenderer = createRenderer($("#studio-canvas"), true);
  compareRendererA = createRenderer($("#compare-a"), true);
  compareRendererB = createRenderer($("#compare-b"), true);
  petRenderer = createRenderer($("#sim-mascot-canvas"), true);

  studioScene = makeScene();
  compareSceneA = makeScene();
  compareSceneB = makeScene();
  petScene = makeScene();
  petScene.background = null;

  const L1 = makeLights(studioScene);
  dirLight = L1.dir;
  ambLight = L1.amb;
  makeLights(compareSceneA);
  makeLights(compareSceneB);
  makeLights(petScene);

  ground = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.ShadowMaterial({ opacity: 0.22 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.visible = false;
  studioScene.add(ground);

  studioCameraOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);
  studioCameraPersp = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
  activeStudioCamera = studioCameraOrtho;
  compareCamA = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);
  compareCamB = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);
  petCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);
  petCamera.position.set(0, 1.0, 3.2);
  petCamera.lookAt(0, 0.9, 0);

  syncCameraFromState();
  resizeAll();
}

function resizeAll() {
  const stage = $("#viewport-stage");
  if (!stage) return;
  const w = stage.clientWidth || 1;
  const h = stage.clientHeight || 1;
  const pr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

  studioRenderer.setPixelRatio(pr);
  studioRenderer.setSize(w, h, false);
  compareRendererA.setPixelRatio(pr);
  compareRendererA.setSize(w / 2, h, false);
  compareRendererB.setPixelRatio(pr);
  compareRendererB.setSize(w / 2, h, false);

  resizeSimCanvas();
  syncCameraFromState();
}

function resizeSimCanvas() {
  if (!petRenderer) return;
  const canvas = $("#sim-mascot-canvas");
  const walker = $("#sim-walker");
  if (!canvas || !walker) return;
  const pr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const w = Math.max(1, Math.floor(walker.clientWidth));
  const h = Math.max(1, Math.floor(walker.clientHeight));
  petRenderer.setPixelRatio(pr);
  petRenderer.setSize(w, h, false);
  const viewH = 1.95;
  const aspect = w / h;
  petCamera.left = (-viewH * aspect) / 2;
  petCamera.right = (viewH * aspect) / 2;
  petCamera.top = viewH / 2;
  petCamera.bottom = -viewH / 2;
  petCamera.position.set(0.12 * state.pet.facing, 0.95, 2.6);
  petCamera.lookAt(0, 0.9, 0);
  petCamera.updateProjectionMatrix();
}

function renderFrame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!pageHidden && !(reduceMotion && state.mode === "sim" && !state.sequences.random)) {
    if (mixer) mixer.update(dt);
    if (petMixer) petMixer.update(dt);
    updateSequence(dt);
    updatePet(dt);
    updateRandomBehavior(dt);
  }

  if (currentAction && !scrubbing) {
    const clip = currentAction.getClip();
    const t = currentAction.time % Math.max(clip.duration, 0.0001);
    $("#tl-time").textContent = t.toFixed(2);
    $("#tl-dur").textContent = clip.duration.toFixed(2);
    $("#tl-scrub").value = String(Math.floor((t / clip.duration) * 1000));
  }

  if (state.mode === "compare") {
    compareRendererA.render(compareSceneA, compareCamA);
    compareRendererB.render(compareSceneB, compareCamB);
  } else if (state.mode === "studio") {
    studioRenderer.render(studioScene, activeStudioCamera);
  }

  if (state.mode === "sim" && state.pet.visible) {
    renderSimMascot();
  }

  raf = requestAnimationFrame(renderFrame);
}

function renderSimMascot() {
  const walker = $("#sim-walker");
  if (!walker || !petRenderer || !rootPet) return;
  if (walker.style.display === "none") return;

  resizeSimCanvas();
  if (rootPet) {
    const s = Math.abs(rootPet.scale.y);
    rootPet.scale.x = s * (state.pet.facing >= 0 ? 1 : -1);
  }
  petCamera.position.set(0.12 * (state.pet.facing >= 0 ? 1 : -1), 0.95, 2.6);
  petCamera.lookAt(0, 0.9, 0);
  petRenderer.setClearColor(0x000000, 0);
  petRenderer.clear();
  petRenderer.render(petScene, petCamera);
  updateMarkers(walker.getBoundingClientRect());
}

function updateMarkers(hitRect) {
  const map = {
    feet: $("#mk-el-feet"),
    hips: $("#mk-el-hips"),
    box: $("#mk-el-box"),
    origin: $("#mk-el-origin"),
    hit: $("#mk-el-hit"),
  };
  for (const [k, el] of Object.entries(map)) {
    const on = state.markers[k] && state.mode === "sim";
    el.hidden = !on;
    if (!on) continue;
    if (k === "hit" || k === "box") {
      el.style.left = `${hitRect.left}px`;
      el.style.top = `${hitRect.top}px`;
      el.style.width = `${hitRect.width}px`;
      el.style.height = `${hitRect.height}px`;
      el.style.transform = "none";
    } else if (k === "feet") {
      el.style.left = `${hitRect.left + hitRect.width / 2}px`;
      el.style.top = `${hitRect.bottom - 4}px`;
    } else if (k === "hips") {
      el.style.left = `${hitRect.left + hitRect.width / 2}px`;
      el.style.top = `${hitRect.top + hitRect.height * 0.55}px`;
    } else if (k === "origin") {
      el.style.left = `${hitRect.left + hitRect.width / 2}px`;
      el.style.top = `${hitRect.bottom}px`;
    }
  }
}

function placePet() {
  const walker = $("#sim-walker");
  const lane = $("#sim-mascot-lane");
  if (!walker || !lane) return;

  const show = state.mode === "sim" && state.pet.visible;
  walker.style.display = show ? "block" : "none";
  if (!show) return;

  const height = state.pet.height;
  const width = Math.max(48, height * 0.72);
  walker.style.width = `${width}px`;
  walker.style.height = `${height}px`;

  const laneW = lane.clientWidth || 1;
  const laneH = lane.clientHeight || 1;
  const pad = Math.min(state.pet.pad, laneW / 4);
  const maxLeft = Math.max(0, laneW - width - pad);
  const left = THREE.MathUtils.clamp(
    (state.pet.x / 100) * (laneW - width),
    pad,
    maxLeft
  );
  // Y% lifts the walker from the lane floor (0 = on floor, 100 = top of lane)
  const lift = THREE.MathUtils.clamp(
    (state.pet.y / 100) * Math.max(0, laneH - height),
    0,
    Math.max(0, laneH - height)
  );
  walker.style.left = `${left}px`;
  walker.style.bottom = `${lift + state.pet.ledge * 0.15}px`;
  walker.style.transform = "none";
}

function lanePointToPetPercent(clientX, clientY) {
  const lane = $("#sim-mascot-lane");
  const walker = $("#sim-walker");
  if (!lane) return null;
  const lr = lane.getBoundingClientRect();
  const width = walker ? walker.offsetWidth : state.pet.height * 0.72;
  const height = walker ? walker.offsetHeight : state.pet.height;
  const x = ((clientX - lr.left - width / 2) / Math.max(1, lr.width - width)) * 100;
  const fromBottom = lr.bottom - clientY;
  const y = (fromBottom / Math.max(1, lr.height - height)) * 100;
  return {
    x: THREE.MathUtils.clamp(x, 0, 100),
    y: THREE.MathUtils.clamp(y, 0, 100),
  };
}

function updatePet(dt) {
  if (state.mode !== "sim") return;
  placePet();

  if (petDragging || !petTarget) {
    if (state.pet.cursor && !petDragging) {
      const p = lanePointToPetPercent(cursorPos.x, cursorPos.y);
      if (p) petTarget = p;
    } else {
      return;
    }
  }

  const dx = petTarget.x - state.pet.x;
  const dy = petTarget.y - state.pet.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.6) {
    petTarget = null;
    if (petCurrent && petCurrent.getClip().name !== "Idle_15")
      playPetClip("Idle_15", 0.3);
    return;
  }
  const step = (state.pet.speed / 8) * dt;
  const t = Math.min(1, step / dist);
  state.pet.x += dx * t;
  state.pet.y += dy * t;
  state.pet.facing = dx >= 0 ? 1 : -1;
  $("#pet-x").value = state.pet.x;
  $("#pet-y").value = state.pet.y;
  $("#pet-face").value = state.pet.facing;
  $("#pet-x-val").textContent = state.pet.x.toFixed(0);
  $("#pet-y-val").textContent = state.pet.y.toFixed(0);
  $("#pet-face-val").textContent = String(state.pet.facing);
  if (petCurrent && !/Walk|Run/i.test(petCurrent.getClip().name)) {
    const walkName = petActions.has("Walking")
      ? "Walking"
      : petActions.has("Red_Carpet_Walk")
        ? "Red_Carpet_Walk"
        : null;
    if (walkName) playPetClip(walkName, 0.2);
  }
}

let behaviorAcc = 0;
function updateRandomBehavior(dt) {
  if (state.mode !== "sim" || !state.sequences.random) return;
  behaviorAcc += dt;
  if (behaviorAcc < 1.2) return;
  behaviorAcc = 0;
  // Calm: mostly still
  if (Math.random() > state.sequences.actionFreq * 0.35) return;
  if (Math.random() < state.sequences.moveProb) {
    petTarget = {
      x: 8 + Math.random() * 84,
      y: Math.random() * 18,
    };
  } else {
    const gestures = [
      "Idle_3",
      "Idle_15",
      "Curious_Look_Around",
      "Talk_with_Left_Hand_on_Hip",
    ].filter((n) => petActions.has(n));
    if (gestures.length) {
      playPetClip(gestures[Math.floor(Math.random() * gestures.length)], 0.35);
    }
  }
}

function setMode(mode) {
  state.mode = mode;
  $$(".mode-tabs button").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  const stage = $("#viewport-stage");
  const compare = $("#compare-grid");
  const sim = $("#sim-root");
  const canvas = $("#studio-canvas");
  stage.classList.toggle("is-compare", mode === "compare");
  compare.classList.toggle("is-on", mode === "compare");
  compare.setAttribute("aria-hidden", mode === "compare" ? "false" : "true");
  sim.classList.toggle("is-on", mode === "sim");
  sim.setAttribute("aria-hidden", mode === "sim" ? "false" : "true");
  canvas.classList.toggle("is-hidden", mode !== "studio");
  $("#mode-pill").textContent =
    mode === "studio"
      ? "Model Studio"
      : mode === "compare"
        ? "Comparison View"
        : "Website Simulator";
  placePet();
  resizeAll();
  if (mode === "sim") {
    // Prefer a walk clip so motion is obvious under the signature
    const walkName = petActions.has("Walking")
      ? "Walking"
      : petActions.has("Red_Carpet_Walk")
        ? "Red_Carpet_Walk"
        : null;
    if (walkName) playPetClip(walkName, 0.15);
    resizeSimCanvas();
    setStatus(`Website Simulator · ${MODEL_URL}`);
  }
  persistSoon();
}

function bindUI() {
  $$(".mode-tabs button").forEach((b) =>
    b.addEventListener("click", () => setMode(b.dataset.mode))
  );

  const mapRange = (id, valId, path, transform = (v) => Number(v), suffix = "") => {
    const el = $(id);
    const out = $(valId);
    el.addEventListener("input", () => {
      const v = transform(el.value);
      setPath(path, v);
      out.textContent =
        typeof v === "number" && suffix === "°"
          ? `${v}${suffix}`
          : typeof v === "number"
            ? v.toFixed(2)
            : String(v);
      if (path[0] === "camera") syncCameraFromState();
      if (path[0] === "materials" || path[0] === "lights") applyAllLook();
      if (path[0] === "animation" && path[1] === "speed" && currentAction)
        currentAction.timeScale = v;
      if (path[0] === "pet" || path[0] === "markers") placePet();
      persistSoon();
    });
  };

  function setPath(path, v) {
    let o = state;
    for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
    o[path[path.length - 1]] = v;
  }

  mapRange("#cam-az", "#cam-az-val", ["camera", "azimuth"], Number, "°");
  $("#cam-az").addEventListener("input", () => {
    $("#cam-az-val").textContent = `${$("#cam-az").value}°`;
  });
  mapRange("#cam-el", "#cam-el-val", ["camera", "elevation"], Number, "°");
  $("#cam-el").addEventListener("input", () => {
    $("#cam-el-val").textContent = `${$("#cam-el").value}°`;
  });
  mapRange("#cam-zoom", "#cam-zoom-val", ["camera", "zoom"]);
  mapRange("#cam-ty", "#cam-ty-val", ["camera", "targetY"]);
  mapRange("#cam-yaw", "#cam-yaw-val", ["camera", "yaw"], Number, "°");
  $("#cam-yaw").addEventListener("input", () => {
    $("#cam-yaw-val").textContent = `${$("#cam-yaw").value}°`;
  });

  $("#cam-ortho").addEventListener("change", () => {
    if ($("#cam-ortho").checked) {
      state.camera.projection = "ortho";
      syncCameraFromState();
      persistSoon();
    }
  });
  $("#cam-persp").addEventListener("change", () => {
    if ($("#cam-persp").checked) {
      state.camera.projection = "persp";
      syncCameraFromState();
      persistSoon();
    }
  });

  const camPresets = [
    { id: "front", az: 0, el: 8 },
    { id: "side", az: 90, el: 8 },
    { id: "back", az: 180, el: 8 },
    { id: "three-quarter", az: 45, el: 15 },
    { id: "isometric", az: 45, el: 35 },
  ];
  const host = $("#camera-presets");
  for (const p of camPresets) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p.id;
    b.addEventListener("click", () => {
      state.camera.azimuth = p.az;
      state.camera.elevation = p.el;
      $("#cam-az").value = p.az;
      $("#cam-el").value = p.el;
      $("#cam-az-val").textContent = `${p.az}°`;
      $("#cam-el-val").textContent = `${p.el}°`;
      // Face + side ponytail default: slight yaw 0, three-quarter already good
      syncCameraFromState();
      persistSoon();
    });
    host.appendChild(b);
  }

  const toggles = [
    ["#mat-flat", ["materials", "flat"]],
    ["#mat-base", ["materials", "baseColor"]],
    ["#mat-normal", ["materials", "normal"]],
    ["#mat-pbr", ["materials", "pbrMap"]],
    ["#light-tone", ["lights", "tone"]],
    ["#light-shadow", ["lights", "shadows"]],
    ["#anim-loop", ["animation", "loop"]],
    ["#anim-root", ["animation", "rootMotion"]],
    ["#anim-skeleton", ["animation", "skeleton"]],
    ["#anim-wire", ["animation", "wireframe"]],
    ["#seq-random", ["sequences", "random"]],
    ["#pet-visible", ["pet", "visible"]],
    ["#pet-click", ["pet", "click"]],
    ["#pet-drag", ["pet", "drag"]],
    ["#pet-random", ["pet", "random"]],
    ["#pet-cursor", ["pet", "cursor"]],
    ["#mk-feet", ["markers", "feet"]],
    ["#mk-hips", ["markers", "hips"]],
    ["#mk-box", ["markers", "box"]],
    ["#mk-origin", ["markers", "origin"]],
    ["#mk-hit", ["markers", "hit"]],
  ];
  for (const [id, path] of toggles) {
    $(id).addEventListener("change", (e) => {
      setPath(path, e.target.checked);
      if (path[0] === "animation" && path[1] === "rootMotion")
        rebuildActionsForRootMotion();
      if (path[0] === "animation" && path[1] === "loop" && currentAction) {
        currentAction.setLoop(
          state.animation.loop ? THREE.LoopRepeat : THREE.LoopOnce,
          Infinity
        );
        currentAction.clampWhenFinished = !state.animation.loop;
      }
      if (path[0] === "pet" && path[1] === "random")
        state.sequences.random = e.target.checked;
      applyAllLook();
      placePet();
      persistSoon();
    });
  }

  mapRange("#mat-rough", "#mat-rough-val", ["materials", "roughness"]);
  mapRange("#mat-metal", "#mat-metal-val", ["materials", "metalness"]);
  mapRange("#light-dir", "#light-dir-val", ["lights", "directional"]);
  mapRange("#light-amb", "#light-amb-val", ["lights", "ambient"]);
  mapRange("#light-exp", "#light-exp-val", ["lights", "exposure"]);
  $("#bg-mode").addEventListener("change", () => {
    state.lights.background = $("#bg-mode").value;
    applyLighting();
    persistSoon();
  });

  mapRange("#anim-speed", "#anim-speed-val", ["animation", "speed"]);
  mapRange("#anim-fade", "#anim-fade-val", ["animation", "fade"]);
  mapRange("#seq-fade", "#seq-fade-val", ["sequences", "fade"]);
  mapRange("#seq-idle", "#seq-idle-val", ["sequences", "idleTime"]);
  mapRange("#seq-freq", "#seq-freq-val", ["sequences", "actionFreq"]);
  mapRange("#seq-move", "#seq-move-val", ["sequences", "moveProb"]);

  mapRange("#pet-x", "#pet-x-val", ["pet", "x"], Number);
  $("#pet-x").addEventListener("input", () => {
    $("#pet-x-val").textContent = Number($("#pet-x").value).toFixed(0);
  });
  mapRange("#pet-y", "#pet-y-val", ["pet", "y"], Number);
  $("#pet-y").addEventListener("input", () => {
    $("#pet-y-val").textContent = Number($("#pet-y").value).toFixed(0);
  });
  mapRange("#pet-h", "#pet-h-val", ["pet", "height"], Number);
  $("#pet-h").addEventListener("input", () => {
    $("#pet-h-val").textContent = $("#pet-h").value;
  });
  mapRange("#pet-speed", "#pet-speed-val", ["pet", "speed"], Number);
  $("#pet-speed").addEventListener("input", () => {
    $("#pet-speed-val").textContent = $("#pet-speed").value;
  });
  mapRange("#pet-face", "#pet-face-val", ["pet", "facing"], Number);
  $("#pet-face").addEventListener("input", () => {
    $("#pet-face-val").textContent = $("#pet-face").value;
  });
  mapRange("#pet-pad", "#pet-pad-val", ["pet", "pad"], Number);
  $("#pet-pad").addEventListener("input", () => {
    $("#pet-pad-val").textContent = $("#pet-pad").value;
  });
  mapRange("#pet-ledge", "#pet-ledge-val", ["pet", "ledge"], Number);
  $("#pet-ledge").addEventListener("input", () => {
    $("#pet-ledge-val").textContent = $("#pet-ledge").value;
  });
  mapRange("#pet-sit", "#pet-sit-val", ["pet", "sit"], Number);
  $("#pet-sit").addEventListener("input", () => {
    $("#pet-sit-val").textContent = $("#pet-sit").value;
  });

  $("#anim-play").addEventListener("click", resumeAnim);
  $("#anim-pause").addEventListener("click", pauseAnim);
  $("#anim-restart").addEventListener("click", () =>
    playClip(state.animation.clip, 0, true)
  );
  $("#tl-play").addEventListener("click", resumeAnim);
  $("#tl-pause").addEventListener("click", pauseAnim);
  $("#anim-transition").addEventListener("click", () => {
    const a = $("#trans-a").value;
    const b = $("#trans-b").value;
    playClip(a, 0, true);
    setTimeout(() => playClip(b, state.animation.fade, true), 400);
  });

  const scrub = $("#tl-scrub");
  scrub.addEventListener("pointerdown", () => {
    scrubbing = true;
  });
  scrub.addEventListener("pointerup", () => {
    scrubbing = false;
  });
  scrub.addEventListener("input", () => {
    if (!currentAction) return;
    const clip = currentAction.getClip();
    const t = (Number(scrub.value) / 1000) * clip.duration;
    currentAction.time = t;
    currentAction.paused = true;
    $("#tl-time").textContent = t.toFixed(2);
  });

  $$("[data-reset]").forEach((b) =>
    b.addEventListener("click", () => resetGroup(b.dataset.reset))
  );
  $$("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => applyPreset(b.dataset.preset))
  );

  $("#btn-reset-all").addEventListener("click", () => {
    Object.assign(state, structuredClone(DEFAULTS));
    syncFormFromState();
    applyAllLook();
    placePet();
    playClip(state.animation.clip, 0, true);
    persistSoon();
  });
  $("#btn-export").addEventListener("click", exportJSON);
  $("#btn-copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText(JSON.stringify(serialize(), null, 2));
    setStatus("Copied settings JSON");
  });
  $("#btn-import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    importJSON(text);
  });

  // Pet interaction — within hero mascot lane
  const hit = $("#pet-hit");
  hit.addEventListener("pointerdown", (e) => {
    if (state.mode !== "sim" || !state.pet.drag) return;
    petDragging = true;
    petTarget = null;
    hit.setPointerCapture(e.pointerId);
    const r = hit.getBoundingClientRect();
    dragOffset.x = e.clientX - r.left;
    dragOffset.y = e.clientY - r.top;
  });
  hit.addEventListener("pointermove", (e) => {
    if (!petDragging) return;
    const p = lanePointToPetPercent(
      e.clientX - dragOffset.x + hit.offsetWidth / 2,
      e.clientY - dragOffset.y + hit.offsetHeight
    );
    if (!p) return;
    state.pet.x = p.x;
    state.pet.y = p.y;
    $("#pet-x").value = state.pet.x;
    $("#pet-y").value = state.pet.y;
    $("#pet-x-val").textContent = state.pet.x.toFixed(0);
    $("#pet-y-val").textContent = state.pet.y.toFixed(0);
    placePet();
  });
  hit.addEventListener("pointerup", () => {
    petDragging = false;
    persistSoon();
  });

  window.addEventListener("pointermove", (e) => {
    cursorPos.x = e.clientX;
    cursorPos.y = e.clientY;
  });
  window.addEventListener("click", (e) => {
    if (state.mode !== "sim" || !state.pet.click) return;
    if (e.target.closest("#pet-hit") || e.target.closest(".sim-walker")) return;
    if (e.target.closest(".panel") || e.target.closest(".topbar") || e.target.closest(".timeline"))
      return;
    if (!$("#sim-root").classList.contains("is-on")) return;
    if (!e.target.closest("#sim-root")) return;
    const p = lanePointToPetPercent(e.clientX, e.clientY);
    if (p) petTarget = p;
  });

  window.addEventListener("resize", () => {
    resizeAll();
    placePet();
  });
  document.addEventListener("visibilitychange", () => {
    pageHidden = document.hidden;
    if (pageHidden) clock.getDelta();
  });
}

function syncFormFromState() {
  $("#cam-az").value = state.camera.azimuth;
  $("#cam-el").value = state.camera.elevation;
  $("#cam-zoom").value = state.camera.zoom;
  $("#cam-ty").value = state.camera.targetY;
  $("#cam-yaw").value = state.camera.yaw;
  $("#cam-az-val").textContent = `${state.camera.azimuth}°`;
  $("#cam-el-val").textContent = `${state.camera.elevation}°`;
  $("#cam-zoom-val").textContent = state.camera.zoom.toFixed(2);
  $("#cam-ty-val").textContent = state.camera.targetY.toFixed(2);
  $("#cam-yaw-val").textContent = `${state.camera.yaw}°`;
  $("#cam-ortho").checked = state.camera.projection === "ortho";
  $("#cam-persp").checked = state.camera.projection === "persp";

  $("#mat-flat").checked = state.materials.flat;
  $("#mat-base").checked = state.materials.baseColor;
  $("#mat-normal").checked = state.materials.normal;
  $("#mat-pbr").checked = state.materials.pbrMap;
  $("#mat-rough").value = state.materials.roughness;
  $("#mat-metal").value = state.materials.metalness;
  $("#mat-rough-val").textContent = state.materials.roughness.toFixed(2);
  $("#mat-metal-val").textContent = state.materials.metalness.toFixed(2);

  $("#light-dir").value = state.lights.directional;
  $("#light-amb").value = state.lights.ambient;
  $("#light-exp").value = state.lights.exposure;
  $("#light-dir-val").textContent = state.lights.directional.toFixed(2);
  $("#light-amb-val").textContent = state.lights.ambient.toFixed(2);
  $("#light-exp-val").textContent = state.lights.exposure.toFixed(2);
  $("#light-tone").checked = state.lights.tone;
  $("#light-shadow").checked = state.lights.shadows;
  $("#bg-mode").value = state.lights.background;

  $("#anim-loop").checked = state.animation.loop;
  $("#anim-speed").value = state.animation.speed;
  $("#anim-fade").value = state.animation.fade;
  $("#anim-root").checked = state.animation.rootMotion;
  $("#anim-skeleton").checked = state.animation.skeleton;
  $("#anim-wire").checked = state.animation.wireframe;

  $("#pet-visible").checked = state.pet.visible;
  $("#pet-x").value = state.pet.x;
  $("#pet-y").value = state.pet.y;
  $("#pet-h").value = state.pet.height;
  $("#pet-speed").value = state.pet.speed;
  $("#pet-face").value = state.pet.facing;
  $("#pet-pad").value = state.pet.pad;
  $("#pet-ledge").value = state.pet.ledge;
  $("#pet-sit").value = state.pet.sit;
  $("#pet-click").checked = state.pet.click;
  $("#pet-drag").checked = state.pet.drag;
  $("#pet-random").checked = state.pet.random;
  $("#pet-cursor").checked = state.pet.cursor;
  $("#mk-feet").checked = state.markers.feet;
  $("#mk-hips").checked = state.markers.hips;
  $("#mk-box").checked = state.markers.box;
  $("#mk-origin").checked = state.markers.origin;
  $("#mk-hit").checked = state.markers.hit;
}

function resetGroup(group) {
  if (group === "camera") state.camera = structuredClone(DEFAULTS.camera);
  if (group === "materials")
    state.materials = structuredClone(DEFAULTS.materials);
  if (group === "lights") state.lights = structuredClone(DEFAULTS.lights);
  if (group === "pet") {
    state.pet = structuredClone(DEFAULTS.pet);
    state.markers = structuredClone(DEFAULTS.markers);
  }
  syncFormFromState();
  applyAllLook();
  placePet();
  persistSoon();
}

function applyPreset(id) {
  if (id === "default") Object.assign(state, structuredClone(DEFAULTS));
  if (id === "flat-hero") {
    state.materials = {
      flat: true,
      baseColor: true,
      normal: false,
      pbrMap: false,
      roughness: 1,
      metalness: 0,
    };
    state.lights = {
      ...state.lights,
      directional: 1.2,
      ambient: 0.2,
      exposure: 1,
      tone: true,
      shadows: false,
      background: "paper",
    };
    state.camera = {
      azimuth: 45,
      elevation: 15,
      zoom: 1,
      targetY: 0.9,
      yaw: 0,
      projection: "ortho",
    };
  }
  if (id === "soft-pbr") {
    state.materials = {
      flat: false,
      baseColor: true,
      normal: true,
      pbrMap: true,
      roughness: 0.65,
      metalness: 0.05,
    };
    state.lights.directional = 1.4;
    state.lights.ambient = 0.35;
  }
  if (id === "pet-calm") {
    state.mode = "sim";
    state.sequences.random = true;
    state.sequences.actionFreq = 0.25;
    state.sequences.moveProb = 0.12;
    state.pet.random = true;
    state.animation.clip = "Idle_15";
  }
  syncFormFromState();
  setMode(state.mode);
  applyAllLook();
  placePet();
  if (state.animation.clip) playClip(state.animation.clip, 0, true);
  persistSoon();
}

function serialize() {
  return {
    version: 1,
    camera: state.camera,
    lighting: state.lights,
    materials: state.materials,
    scale: state.scale,
    screenPosition: { x: state.pet.x, y: state.pet.y, height: state.pet.height },
    bounds: { pad: state.pet.pad, ledge: state.pet.ledge, sit: state.pet.sit },
    animationBehavior: {
      clip: state.animation.clip,
      speed: state.animation.speed,
      fade: state.animation.fade,
      loop: state.animation.loop,
      rootMotion: state.animation.rootMotion,
      sequences: state.sequences,
    },
    pet: state.pet,
    markers: state.markers,
    mode: state.mode,
  };
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "mascot-preview-settings.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

function importJSON(text) {
  try {
    const data = JSON.parse(text);
    if (data.camera) Object.assign(state.camera, data.camera);
    if (data.lighting) Object.assign(state.lights, data.lighting);
    if (data.materials) Object.assign(state.materials, data.materials);
    if (typeof data.scale === "number") state.scale = data.scale;
    if (data.screenPosition) {
      state.pet.x = data.screenPosition.x ?? state.pet.x;
      state.pet.y = data.screenPosition.y ?? state.pet.y;
      state.pet.height = data.screenPosition.height ?? state.pet.height;
    }
    if (data.bounds) {
      state.pet.pad = data.bounds.pad ?? state.pet.pad;
      state.pet.ledge = data.bounds.ledge ?? state.pet.ledge;
      state.pet.sit = data.bounds.sit ?? state.pet.sit;
    }
    if (data.animationBehavior) {
      Object.assign(state.animation, {
        clip: data.animationBehavior.clip ?? state.animation.clip,
        speed: data.animationBehavior.speed ?? state.animation.speed,
        fade: data.animationBehavior.fade ?? state.animation.fade,
        loop: data.animationBehavior.loop ?? state.animation.loop,
        rootMotion:
          data.animationBehavior.rootMotion ?? state.animation.rootMotion,
      });
      if (data.animationBehavior.sequences)
        Object.assign(state.sequences, data.animationBehavior.sequences);
    }
    if (data.pet) Object.assign(state.pet, data.pet);
    if (data.markers) Object.assign(state.markers, data.markers);
    if (data.mode) state.mode = data.mode;
    syncFormFromState();
    setMode(state.mode);
    applyAllLook();
    placePet();
    if (state.animation.clip) playClip(state.animation.clip, 0, true);
    setStatus("Imported settings");
    persistSoon();
  } catch (err) {
    setStatus(`Import failed: ${err.message}`);
  }
}

let persistTimer = 0;
function persistSoon() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));
    } catch (_) {
      /* ignore quota */
    }
  }, 200);
}

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    importJSON(raw);
  } catch (_) {
    /* ignore */
  }
}

async function main() {
  reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  initThree();
  bindUI();
  syncFormFromState();
  setMode("studio");
  try {
    await loadModel();
    restore();
    // After restore, ensure clip still exists on the new GLB
    if (state.animation.clip && !availableClips.includes(state.animation.clip)) {
      const fallback = availableClips.includes("Idle_15")
        ? "Idle_15"
        : availableClips[0];
      if (fallback) playClip(fallback, 0, true);
    } else if (state.animation.clip) {
      playClip(state.animation.clip, 0, true);
    }
  } catch (err) {
    console.error(err);
    const msg = err?.message || String(err);
    const resolved = new URL(MODEL_URL, window.location.href).href;
    setStatus(`Load failed: ${msg}`);
    $("#model-notes").textContent = `${msg}\nTried: ${MODEL_URL} → ${resolved}`;
  }
  clock.start();
  raf = requestAnimationFrame(renderFrame);
}

main();
