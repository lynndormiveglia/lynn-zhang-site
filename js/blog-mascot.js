/**
 * Blog Mini Lynn — fixed bottom-right companion on blog index + posts.
 * Idle_3 loop only. Hover: Curious_Look_Around (hover-revert on leave).
 * Click/tap: Punch_Pose once → Idle_3 (plays through leave; wins over look).
 * Same canvas / scale / yaw as About corner. Transparent until ready.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  HOVER_CROSSFADE_SEC,
  createHoverController,
  bindHoverAction,
} from "./hover-revert.js";
import {
  bindWebGLLifecycle,
  safeResize,
  scheduleResize,
  setMascotReady,
} from "./mascot-gl.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    idle: "Idle_3",
    look: "Curious_Look_Around",
    punch: "Punch_Pose",
    allowed: ["Idle_3", "Curious_Look_Around", "Punch_Pose"],
  },
  // Resting pose: 45° CCW around Y (from above). Hover/punch return to this yaw.
  faceViewerYawDeg: 45,
  idlePlayback: 1,
  lookPlayback: 1,
  punchPlayback: 1,
  idleCrossfade: HOVER_CROSSFADE_SEC,
  lookCrossfade: 0.2,
  punchCrossfade: 0.18,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  cameraPad: 1.12,
  punchCameraPad: 1.22,
  cameraElevationDeg: 8,
};

const host = document.getElementById("blog-mascot");
const canvas = document.getElementById("blog-mascot-canvas");
const hit = document.getElementById("blog-mascot-hit");
if (!host || !canvas || !hit) {
  // Markup missing — exit quietly
} else {
  boot();
}

async function boot() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    .matches;
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)")
    .matches;

  host.removeAttribute("hidden");
  setMascotReady(host, false);

  const lookHover = createHoverController();

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setClearAlpha(0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setScissorTest(false);

  const scene = new THREE.Scene();
  scene.background = null;

  const amb = new THREE.AmbientLight(0xfff2e8, CONFIG.ambient);
  const dir = new THREE.DirectionalLight(0xffe2c8, CONFIG.dirLight);
  dir.position.set(2.2, 4.0, 2.6);
  const fill = new THREE.DirectionalLight(0xfff8f0, 0.35);
  fill.position.set(-2.0, 2.5, 1.5);
  scene.add(amb, dir, fill);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -40, 80);
  const _box = new THREE.Box3();
  const _size = new THREE.Vector3();
  const _center = new THREE.Vector3();

  let root = null;
  let mixer = null;
  /** @type {Map<string, THREE.AnimationAction>} */
  const actions = new Map();
  let currentName = "";
  let currentAction = null;
  let phase = "idle"; // idle | look | punch
  let returnTimer = 0;
  let modelReady = false;
  let contextLost = false;
  let activePad = CONFIG.cameraPad;

  function resize() {
    if (contextLost) return false;
    const ok = safeResize(renderer, canvas, () => frameCameraToModel());
    if (ok && modelReady) {
      renderer.render(scene, camera);
      setMascotReady(host, true);
    }
    return ok;
  }

  function revealWhenSized() {
    scheduleResize(() => {
      if (resize() && modelReady) setMascotReady(host, true);
    }, 6);
  }

  function frameCameraToModel() {
    if (!root) return;
    _box.setFromObject(root);
    _box.getSize(_size);
    _box.getCenter(_center);
    const viewH = Math.max(_size.y * activePad, 0.4);
    const aspect = Math.max(
      0.01,
      canvas.clientWidth / Math.max(1, canvas.clientHeight)
    );
    const viewW = viewH * aspect;
    camera.left = -viewW / 2;
    camera.right = viewW / 2;
    camera.top = viewH / 2;
    camera.bottom = -viewH / 2;
    camera.near = -40;
    camera.far = 80;
    camera.updateProjectionMatrix();
    const elev = THREE.MathUtils.degToRad(CONFIG.cameraElevationDeg);
    const dist = viewH * 1.35;
    camera.position.set(
      _center.x,
      _center.y + Math.sin(elev) * dist * 0.35,
      _center.z + Math.cos(elev) * dist
    );
    camera.lookAt(_center.x, _center.y + _size.y * 0.05, _center.z);
  }

  function applyMaterials(obj) {
    obj.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const m of mats) {
        if (!m) continue;
        if ("flatShading" in m) {
          m.flatShading = CONFIG.flatShading;
          m.needsUpdate = true;
        }
        if ("roughness" in m) m.roughness = CONFIG.roughness;
        if ("metalness" in m) m.metalness = CONFIG.metalness;
        child.frustumCulled = false;
      }
    });
  }

  function fitModel(obj) {
    _box.setFromObject(obj);
    _box.getSize(_size);
    _box.getCenter(_center);
    obj.position.sub(_center);
    obj.position.y += _size.y / 2;
  }

  function getAction(name) {
    return actions.get(name) || null;
  }

  function clearReturnTimer() {
    if (returnTimer) {
      window.clearTimeout(returnTimer);
      returnTimer = 0;
    }
  }

  function playClip(name, fade, speed, loopOnce) {
    const next = getAction(name);
    if (!next) {
      console.warn("[blog-mascot] missing clip", name);
      return null;
    }
    if (
      currentAction === next &&
      next.isRunning() &&
      !next.paused &&
      currentName === name
    ) {
      next.timeScale = speed;
      return next;
    }

    next.enabled = true;
    next.setEffectiveWeight(1);
    next.timeScale = speed;
    next.setLoop(
      loopOnce ? THREE.LoopOnce : THREE.LoopRepeat,
      loopOnce ? 1 : Infinity
    );
    next.clampWhenFinished = !!loopOnce;

    if (currentAction && currentAction !== next && fade > 0) {
      currentAction.enabled = true;
      next.reset().fadeIn(fade).play();
      currentAction.crossFadeTo(next, fade, false);
    } else {
      if (currentAction && currentAction !== next) {
        currentAction.fadeOut(fade || 0.01);
      }
      next.reset().play();
    }

    currentAction = next;
    currentName = name;
    canvas.dataset.playing = name;
    return next;
  }

  function startIdle(crossfade) {
    phase = "idle";
    activePad = CONFIG.cameraPad;
    clearReturnTimer();
    const fade = crossfade == null ? CONFIG.idleCrossfade : crossfade;
    playClip(CONFIG.clips.idle, fade, CONFIG.idlePlayback, false);
    requestAnimationFrame(frameCameraToModel);
  }

  function playLookFromHover() {
    if (reduceMotion || phase === "look" || phase === "punch") return;
    const look = getAction(CONFIG.clips.look);
    if (!look) return;
    phase = "look";
    activePad = CONFIG.cameraPad;
    clearReturnTimer();
    playClip(CONFIG.clips.look, CONFIG.lookCrossfade, CONFIG.lookPlayback, true);
    requestAnimationFrame(frameCameraToModel);
    const dur =
      look.getClip().duration / Math.max(0.01, CONFIG.lookPlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase === "look") startIdle(HOVER_CROSSFADE_SEC);
    }, Math.ceil(dur * 1000) + 80);
  }

  function playPunch() {
    if (reduceMotion) return;
    if (phase === "punch") return;
    const punch = getAction(CONFIG.clips.punch);
    if (!punch) return;
    lookHover.clear();
    phase = "punch";
    activePad = CONFIG.punchCameraPad;
    clearReturnTimer();
    playClip(
      CONFIG.clips.punch,
      CONFIG.punchCrossfade,
      CONFIG.punchPlayback,
      true
    );
    requestAnimationFrame(frameCameraToModel);
    const dur =
      punch.getClip().duration / Math.max(0.01, CONFIG.punchPlayback);
    const finish = () => {
      if (phase !== "punch") return;
      clearReturnTimer();
      startIdle(HOVER_CROSSFADE_SEC);
    };
    returnTimer = window.setTimeout(finish, Math.ceil(dur * 1000) + 80);
    const onFinished = (e) => {
      if (e.action !== punch) return;
      mixer.removeEventListener("finished", onFinished);
      finish();
    };
    mixer.addEventListener("finished", onFinished);
  }

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(CONFIG.modelUrl);
    root = gltf.scene;
    fitModel(root);
    applyMaterials(root);
    root.rotation.y = THREE.MathUtils.degToRad(CONFIG.faceViewerYawDeg);
    scene.add(root);

    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations || []) {
      if (CONFIG.clips.allowed.includes(clip.name)) {
        actions.set(clip.name, mixer.clipAction(clip));
      }
    }

    for (const need of [
      CONFIG.clips.idle,
      CONFIG.clips.look,
      CONFIG.clips.punch,
    ]) {
      if (!actions.has(need)) throw new Error(`Missing clip ${need}`);
    }

    if (reduceMotion) {
      const idle = getAction(CONFIG.clips.idle);
      if (idle) {
        idle.reset();
        idle.timeScale = 0;
        idle.play();
        currentAction = idle;
        currentName = CONFIG.clips.idle;
        phase = "idle";
      }
    } else {
      startIdle(0);
    }

    modelReady = true;
    revealWhenSized();
  } catch (err) {
    console.error("[blog-mascot]", err);
    setMascotReady(host, false);
    return;
  }

  bindWebGLLifecycle(canvas, {
    onLost: () => {
      contextLost = true;
      setMascotReady(host, false);
    },
    onRestored: () => {
      contextLost = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setClearAlpha(0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      revealWhenSized();
    },
  });

  hit.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    playPunch();
  });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      playPunch();
    }
  });

  bindHoverAction(hit, {
    enabled: canHover && !reduceMotion,
    focus: true,
    onEnter: () => {
      lookHover.begin(
        () => ({ clip: CONFIG.clips.idle }),
        () => {
          if (phase === "punch") {
            lookHover.clear();
            return;
          }
          playLookFromHover();
        }
      );
    },
    onLeave: () => {
      lookHover.end((_snap, fade) => {
        if (phase === "look") startIdle(fade);
      });
    },
  });

  window.addEventListener("resize", () => revealWhenSized(), { passive: true });

  const clock = new THREE.Clock();
  function frame() {
    requestAnimationFrame(frame);
    if (contextLost) return;
    const dt = Math.min(0.05, clock.getDelta());
    if (mixer && !reduceMotion) mixer.update(dt);
    else if (mixer && reduceMotion) mixer.update(0);
    if (phase === "look" || phase === "punch") frameCameraToModel();
    if (modelReady) renderer.render(scene, camera);
    else {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
    }
  }
  requestAnimationFrame(frame);

  window.__blogMascot = {
    get playing() {
      return currentName;
    },
    get phase() {
      return phase;
    },
    get status() {
      return root && mixer ? "Playing" : "Loading";
    },
    config: CONFIG,
    punch: playPunch,
    look: playLookFromHover,
  };
}
