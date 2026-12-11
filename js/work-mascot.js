/**
 * Work Mini Lynn — fixed bottom-right, seated chin-rest loop.
 * Hover: Curious_Look_Around; leave restores chin-rest immediately (hover-revert).
 * Click/tap: Hop_with_Arms_Raised once, then back to sit (plays through leave).
 * Yaw -45. Does not change the homepage hero walk.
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
    sit: "Sitting_with_Chin_Resting_on_Hand",
    look: "Curious_Look_Around",
    hop: "Hop_with_Arms_Raised",
    allowed: [
      "Sitting_with_Chin_Resting_on_Hand",
      "Curious_Look_Around",
      "Hop_with_Arms_Raised",
    ],
  },
  faceViewerYawDeg: -45,
  sitPlayback: 1,
  lookPlayback: 1,
  hopPlayback: 1,
  sitCrossfade: HOVER_CROSSFADE_SEC,
  lookCrossfade: 0.22,
  hopCrossfade: 0.2,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  /** Shared 152×192 canvas with about.html; hop uses extra pad inside it */
  cameraPad: 1.12,
  hopCameraPad: 1.28,
  cameraElevationDeg: 8,
  seatBiasY: 0.02,
};

const host = document.getElementById("work-mascot");
const canvas = document.getElementById("work-mascot-canvas");
const hit = document.getElementById("work-mascot-hit");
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

  const lookHover = createHoverController({ crossfade: CONFIG.sitCrossfade });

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
  let phase = "sit"; // sit | look | hop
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
    const pad = activePad;
    const viewH = Math.max(_size.y * pad, 0.4);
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
    const biasY = phase === "sit" ? CONFIG.seatBiasY : 0;
    camera.position.set(
      _center.x,
      _center.y + Math.sin(elev) * dist * 0.35 + biasY,
      _center.z + Math.cos(elev) * dist
    );
    camera.lookAt(_center.x, _center.y + _size.y * 0.05 + biasY, _center.z);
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
      console.warn("[work-mascot] missing clip", name);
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

  function startSit(fade) {
    phase = "sit";
    activePad = CONFIG.cameraPad;
    clearReturnTimer();
    const sit = getAction(CONFIG.clips.sit);
    if (sit) {
      sit.reset();
      sit.setEffectiveWeight(1);
      sit.enabled = true;
    }
    playClip(
      CONFIG.clips.sit,
      fade == null ? CONFIG.sitCrossfade : fade,
      CONFIG.sitPlayback,
      false
    );
    requestAnimationFrame(frameCameraToModel);
  }

  function returnToSit(fade) {
    if (phase === "hop") return; // hop owns the stage until it finishes
    if (phase === "sit" && currentName === CONFIG.clips.sit) {
      const sit = getAction(CONFIG.clips.sit);
      if (sit && (!sit.isRunning() || sit.paused)) startSit(fade);
      return;
    }
    startSit(fade == null ? CONFIG.sitCrossfade : fade);
  }

  function playLookFromHover() {
    if (reduceMotion || phase === "look" || phase === "hop") return;
    const look = getAction(CONFIG.clips.look);
    if (!look) return;
    phase = "look";
    activePad = CONFIG.cameraPad;
    clearReturnTimer();
    playClip(CONFIG.clips.look, CONFIG.lookCrossfade, CONFIG.lookPlayback, true);
    requestAnimationFrame(frameCameraToModel);

    const dur =
      look.getClip().duration / Math.max(0.01, CONFIG.lookPlayback);
    const finishLook = () => {
      if (phase !== "look") return;
      clearReturnTimer();
      returnToSit(CONFIG.sitCrossfade);
    };
    returnTimer = window.setTimeout(finishLook, Math.ceil(dur * 1000) + 80);
    const onFinished = (e) => {
      if (e.action !== look) return;
      mixer.removeEventListener("finished", onFinished);
      finishLook();
    };
    mixer.addEventListener("finished", onFinished);
  }

  /** Click/tap — not a hover; plays through even if the pointer leaves. */
  function playHop() {
    if (reduceMotion) return;
    if (phase === "hop") return;
    const hop = getAction(CONFIG.clips.hop);
    if (!hop) return;
    lookHover.clear();
    phase = "hop";
    activePad = CONFIG.hopCameraPad;
    clearReturnTimer();
    playClip(CONFIG.clips.hop, CONFIG.hopCrossfade, CONFIG.hopPlayback, true);
    requestAnimationFrame(frameCameraToModel);

    const dur =
      hop.getClip().duration / Math.max(0.01, CONFIG.hopPlayback);
    const finishHop = () => {
      if (phase !== "hop") return;
      clearReturnTimer();
      activePad = CONFIG.cameraPad;
      startSit(CONFIG.sitCrossfade);
    };
    returnTimer = window.setTimeout(finishHop, Math.ceil(dur * 1000) + 80);
    const onFinished = (e) => {
      if (e.action !== hop) return;
      mixer.removeEventListener("finished", onFinished);
      finishHop();
    };
    mixer.addEventListener("finished", onFinished);
  }

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(CONFIG.modelUrl);
    root = gltf.scene;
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
      CONFIG.clips.sit,
      CONFIG.clips.look,
      CONFIG.clips.hop,
    ]) {
      if (!actions.has(need)) throw new Error(`Missing clip ${need}`);
    }

    const sit = getAction(CONFIG.clips.sit);
    if (sit) {
      sit.reset();
      sit.play();
      mixer.update(0.08);
      sit.stop();
      fitModel(root);
    } else {
      fitModel(root);
    }

    if (reduceMotion) {
      if (sit) {
        sit.reset();
        sit.timeScale = 0;
        sit.play();
        currentAction = sit;
        currentName = CONFIG.clips.sit;
        phase = "sit";
      }
    } else {
      startSit(0);
    }

    modelReady = true;
    revealWhenSized();
  } catch (err) {
    console.error("[work-mascot]", err);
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
    playHop();
  });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      playHop();
    }
  });

  bindHoverAction(hit, {
    enabled: canHover && !reduceMotion,
    onEnter: () => {
      lookHover.begin(
        () => ({ clip: CONFIG.clips.sit }),
        () => {
          if (phase === "hop") {
            lookHover.clear();
            return;
          }
          playLookFromHover();
        }
      );
    },
    onLeave: () => {
      lookHover.end((_snap, fade) => {
        // Only cancel look — hop plays through
        if (phase === "look") returnToSit(fade);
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
    if (phase === "look" || phase === "hop") frameCameraToModel();
    if (modelReady) renderer.render(scene, camera);
    else {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
    }
  }
  requestAnimationFrame(frame);

  window.__workMascot = {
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
    look: playLookFromHover,
    hop: playHop,
    sit: () => {
      if (phase !== "hop") returnToSit(CONFIG.sitCrossfade);
    },
  };
}
