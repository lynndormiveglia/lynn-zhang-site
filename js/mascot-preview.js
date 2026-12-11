/**
 * Simplified website-walk preview for Mini Lynn.
 * Preview-only GLB: models/lynn-mascot-preview.glb
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = "models/lynn-mascot-preview.glb";
const MAX_PIXEL_RATIO = 1.75;
const STORAGE_KEY = "lynn-mascot-walk-preview-v2";

const WALK_CANDIDATES = [
  "Walking",
  "Walking_Woman",
  "Red_Carpet_Walk",
  "Casual_Walk",
  "Running",
];

const state = {
  x: 72,
  y: 78,
  height: 110,
  speed: 40,
  facing: 1,
  pad: 24,
  ledge: 14,
  sit: 18,
  click: true,
  drag: true,
  walkClip: "Walking",
  playback: 1,
  loop: true,
  zoom: 1,
  flat: true,
};

let clips = [];
let hasSit = false;
let reduceMotion = false;
let pageHidden = false;

let renderer, scene, camera, mixer, root, action;
let clock = new THREE.Clock();
let petTarget = null;
let petDragging = false;
let dragOffset = { x: 0, y: 0 };
let dirLight, ambLight;

const $ = (s) => document.querySelector(s);

function setStatus(msg) {
  const el = $("#status-line");
  if (el) el.textContent = msg;
}

function pickDefaultWalk(names) {
  for (const c of WALK_CANDIDATES) {
    if (names.includes(c)) return c;
  }
  return names.find((n) => /walk/i.test(n)) || names[0] || null;
}

function SkeletonUtilsCompatibleClone(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone(true);
  const walk = (a, b) => {
    sourceLookup.set(a, b);
    cloneLookup.set(b, a);
    for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]);
  };
  walk(source, clone);
  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const src = cloneLookup.get(node);
    if (!src) return;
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

function fitModel(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = 1.7 / Math.max(size.y, 0.001);
  obj.scale.setScalar(scale);
  obj.position.sub(center.multiplyScalar(scale));
  obj.position.y -= box.min.y * scale;
}

function applyLook() {
  if (!root) return;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if ("flatShading" in m) {
        m.flatShading = state.flat;
        m.needsUpdate = true;
      }
      if ("roughness" in m) m.roughness = 1;
      if ("metalness" in m) m.metalness = 0;
      if ("normalMap" in m) {
        m.userData.origNormal ??= m.normalMap;
        m.normalMap = null;
      }
    }
  });
}

function playWalk(name) {
  if (!mixer || !name) return;
  const clip = clips.find((c) => c.name === name);
  if (!clip) {
    setStatus(`Missing clip: ${name}`);
    return;
  }
  if (action) action.fadeOut(0.2);
  action = mixer.clipAction(clip);
  action.reset();
  action.setLoop(state.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  action.clampWhenFinished = !state.loop;
  action.timeScale = state.playback;
  action.fadeIn(0.2).play();
  state.walkClip = name;
  setStatus(`Playing ${name}`);
  persistSoon();
}

function placePet() {
  const hit = $("#pet-hit");
  const pad = state.pad;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const height = state.height;
  const width = height * 0.72;
  hit.style.width = `${width}px`;
  hit.style.height = `${height}px`;
  const x = THREE.MathUtils.clamp(
    (state.x / 100) * w - width / 2,
    pad,
    Math.max(pad, w - width - pad)
  );
  const y = THREE.MathUtils.clamp(
    (state.y / 100) * h - height,
    pad,
    Math.max(pad, h - height - pad)
  );
  hit.style.left = `${x}px`;
  hit.style.top = `${y}px`;
  document.documentElement.style.setProperty("--ledge-h", `${state.ledge}px`);
  const ledge = $("#sim-ledge");
  if (ledge) ledge.style.height = `${state.ledge}px`;
}

function renderPet() {
  const hit = $("#pet-hit");
  const rect = hit.getBoundingClientRect();
  const pr = renderer.getPixelRatio();
  const x = Math.floor(rect.left * pr);
  const y = Math.floor((window.innerHeight - rect.bottom) * pr);
  const w = Math.max(1, Math.floor(rect.width * pr));
  const h = Math.max(1, Math.floor(rect.height * pr));

  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setScissorTest(true);
  renderer.setScissor(x, y, w, h);
  renderer.setViewport(x, y, w, h);

  const viewH = 1.95 / state.zoom;
  const aspect = rect.width / Math.max(rect.height, 1);
  camera.left = (-viewH * aspect) / 2;
  camera.right = (viewH * aspect) / 2;
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.position.set(0.12 * state.facing, 0.95, 2.6);
  camera.lookAt(0, 0.9, 0);
  camera.updateProjectionMatrix();

  if (root) {
    const s = Math.abs(root.scale.y);
    root.scale.x = s * state.facing;
  }

  renderer.render(scene, camera);
  renderer.setScissorTest(false);
}

function updateMove(dt) {
  if (petDragging || !petTarget) return;
  const hit = $("#pet-hit");
  const rect = hit.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.bottom;
  const dx = petTarget.x - cx;
  const dy = petTarget.y - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    petTarget = null;
    return;
  }
  const step = state.speed * dt;
  const nx = cx + (dx / dist) * Math.min(step, dist);
  const ny = cy + (dy / dist) * Math.min(step, dist);
  state.x = (nx / window.innerWidth) * 100;
  state.y = (ny / window.innerHeight) * 100;
  state.facing = dx >= 0 ? 1 : -1;
  $("#pet-x").value = state.x;
  $("#pet-y").value = state.y;
  $("#pet-face").value = state.facing;
  $("#pet-x-val").textContent = state.x.toFixed(0);
  $("#pet-y-val").textContent = state.y.toFixed(0);
  $("#pet-face-val").textContent = String(state.facing);
  placePet();
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!pageHidden && !reduceMotion) {
    if (mixer) mixer.update(dt);
    updateMove(dt);
  } else if (!pageHidden && reduceMotion) {
    // still allow drag placement; skip auto-move
  }
  placePet();
  renderPet();
  requestAnimationFrame(tick);
}

function resize() {
  const pr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  placePet();
}

async function load() {
  setStatus("Loading GLB…");
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(MODEL_URL);
  clips = gltf.animations || [];
  const names = clips.map((c) => c.name);

  root = SkeletonUtilsCompatibleClone(gltf.scene);
  fitModel(root);
  scene.add(root);
  applyLook();

  mixer = new THREE.AnimationMixer(root);
  state.walkClip = pickDefaultWalk(names) || state.walkClip;

  hasSit = names.some(
    (n) => /sit/i.test(n) && !/stand/i.test(n)
  );
  $("#sit-controls").hidden = !hasSit;

  const walkNames = names.filter(
    (n) => /walk|run/i.test(n) && !/sit|stand/i.test(n)
  );
  const sel = $("#walk-clip");
  sel.innerHTML = (walkNames.length ? walkNames : names)
    .map(
      (n) =>
        `<option value="${n}" ${n === state.walkClip ? "selected" : ""}>${n}</option>`
    )
    .join("");

  $("#clip-list").textContent = names
    .map((n) => {
      const c = clips.find((x) => x.name === n);
      return `${n}  (${(c?.duration || 0).toFixed(2)}s)`;
    })
    .join("\n");

  const notes = [];
  if (!names.includes("Casual_Walk"))
    notes.push("No Casual_Walk in this file — defaulting to a Walking clip.");
  if (!hasSit) notes.push("No sit clip — sit offset hidden.");
  $("#clip-notes").textContent = notes.join(" ");

  $("#model-label").textContent = `${MODEL_URL} · ${names.length} clips`;
  playWalk(state.walkClip);
  setStatus("Ready");
}

function bindUI() {
  const bindRange = (id, key, labelId, fmt = (v) => v) => {
    const el = $(id);
    el.addEventListener("input", () => {
      const v = Number(el.value);
      state[key] = v;
      if (labelId) $(labelId).textContent = fmt(v);
      if (key === "playback" && action) action.timeScale = v;
      if (key === "zoom" || key === "height" || key === "x" || key === "y" || key === "pad" || key === "ledge" || key === "facing" || key === "sit")
        placePet();
      persistSoon();
    });
  };

  bindRange("#pet-x", "x", "#pet-x-val", (v) => v.toFixed(0));
  bindRange("#pet-y", "y", "#pet-y-val", (v) => v.toFixed(0));
  bindRange("#pet-h", "height", "#pet-h-val", (v) => String(v));
  bindRange("#pet-face", "facing", "#pet-face-val", (v) => String(v));
  bindRange("#pet-speed", "speed", "#pet-speed-val", (v) => String(v));
  bindRange("#anim-speed", "playback", "#anim-speed-val", (v) => v.toFixed(2));
  bindRange("#pet-pad", "pad", "#pet-pad-val", (v) => String(v));
  bindRange("#pet-ledge", "ledge", "#pet-ledge-val", (v) => String(v));
  bindRange("#pet-sit", "sit", "#pet-sit-val", (v) => String(v));
  bindRange("#cam-zoom", "zoom", "#cam-zoom-val", (v) => v.toFixed(2));

  $("#walk-clip").addEventListener("change", (e) => playWalk(e.target.value));
  $("#anim-loop").addEventListener("change", (e) => {
    state.loop = e.target.checked;
    if (action) {
      action.setLoop(state.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = !state.loop;
    }
    persistSoon();
  });
  $("#pet-click").addEventListener("change", (e) => {
    state.click = e.target.checked;
    persistSoon();
  });
  $("#pet-drag").addEventListener("change", (e) => {
    state.drag = e.target.checked;
    persistSoon();
  });
  $("#mat-flat").addEventListener("change", (e) => {
    state.flat = e.target.checked;
    applyLook();
    persistSoon();
  });

  const hit = $("#pet-hit");
  hit.addEventListener("pointerdown", (e) => {
    if (!state.drag) return;
    petDragging = true;
    hit.setPointerCapture(e.pointerId);
    const r = hit.getBoundingClientRect();
    dragOffset.x = e.clientX - r.left;
    dragOffset.y = e.clientY - r.top;
  });
  hit.addEventListener("pointermove", (e) => {
    if (!petDragging) return;
    const width = hit.offsetWidth;
    const height = hit.offsetHeight;
    const x = e.clientX - dragOffset.x + width / 2;
    const y = e.clientY - dragOffset.y + height;
    state.x = (x / window.innerWidth) * 100;
    state.y = (y / window.innerHeight) * 100;
    $("#pet-x").value = state.x;
    $("#pet-y").value = state.y;
    $("#pet-x-val").textContent = state.x.toFixed(0);
    $("#pet-y-val").textContent = state.y.toFixed(0);
    placePet();
  });
  hit.addEventListener("pointerup", () => {
    petDragging = false;
    persistSoon();
  });

  window.addEventListener("click", (e) => {
    if (!state.click || petDragging) return;
    if (e.target.closest("#pet-hit") || e.target.closest(".controls")) return;
    petTarget = { x: e.clientX, y: e.clientY };
  });

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    pageHidden = document.hidden;
    if (pageHidden) clock.getDelta();
  });
}

function syncForm() {
  $("#pet-x").value = state.x;
  $("#pet-y").value = state.y;
  $("#pet-h").value = state.height;
  $("#pet-face").value = state.facing;
  $("#pet-speed").value = state.speed;
  $("#anim-speed").value = state.playback;
  $("#pet-pad").value = state.pad;
  $("#pet-ledge").value = state.ledge;
  $("#pet-sit").value = state.sit;
  $("#cam-zoom").value = state.zoom;
  $("#anim-loop").checked = state.loop;
  $("#pet-click").checked = state.click;
  $("#pet-drag").checked = state.drag;
  $("#mat-flat").checked = state.flat;
  $("#pet-x-val").textContent = state.x.toFixed(0);
  $("#pet-y-val").textContent = state.y.toFixed(0);
  $("#pet-h-val").textContent = String(state.height);
  $("#pet-face-val").textContent = String(state.facing);
  $("#pet-speed-val").textContent = String(state.speed);
  $("#anim-speed-val").textContent = state.playback.toFixed(2);
  $("#pet-pad-val").textContent = String(state.pad);
  $("#pet-ledge-val").textContent = String(state.ledge);
  $("#pet-sit-val").textContent = String(state.sit);
  $("#cam-zoom-val").textContent = state.zoom.toFixed(2);
}

let persistTimer = 0;
function persistSoon() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      /* ignore */
    }
  }, 200);
}

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    Object.assign(state, JSON.parse(raw));
  } catch (_) {
    /* ignore */
  }
}

async function main() {
  reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  restore();
  syncForm();

  renderer = new THREE.WebGLRenderer({
    canvas: $("#pet-canvas"),
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  scene = new THREE.Scene();
  scene.background = null;
  ambLight = new THREE.AmbientLight(0xfff2e8, 0.22);
  dirLight = new THREE.DirectionalLight(0xffe2c8, 1.15);
  dirLight.position.set(2.4, 4.2, 2.8);
  scene.add(ambLight, dirLight);

  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);

  bindUI();
  resize();
  try {
    await load();
    // Re-apply saved walk clip if still valid
    if (clips.some((c) => c.name === state.walkClip)) {
      $("#walk-clip").value = state.walkClip;
      playWalk(state.walkClip);
    }
  } catch (err) {
    console.error(err);
    setStatus(`Load failed: ${err.message}`);
    $("#model-label").textContent = String(err);
  }
  clock.start();
  requestAnimationFrame(tick);
}

main();
