/**
 * Work Mini Lynn — fixed bottom-right, seated chin-rest loop.
 * Hover: Curious_Look_Around; leave restores chin-rest immediately (hover-revert).
 * Never left standing. Does not change the homepage hero walk.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  HOVER_CROSSFADE_SEC,
  createHoverController,
  bindHoverAction,
} from "./hover-revert.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    sit: "Sitting_with_Chin_Resting_on_Hand",
    look: "Curious_Look_Around",
    allowed: ["Sitting_with_Chin_Resting_on_Hand", "Curious_Look_Around"],
  },
  /**
   * Yaw around +Y. Positive = counterclockwise when viewed from above
   * (same sense as the earlier hero facing tweak). 45° faces her more toward
   * the viewer from the seated bind.
   */
  faceViewerYawDeg: -45,
  sitPlayback: 1,
  lookPlayback: 1,
  sitCrossfade: HOVER_CROSSFADE_SEC,
  lookCrossfade: 0.22,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  /**
   * Match about.html standing character height in the shared 152×192 canvas.
   * Slightly tighter than the old 1.38 pad so scale matches; near/far still wide.
   */
  cameraPad: 1.12,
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

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.exposure;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Avoid accidental scissor/crop from CSS size mismatches
  renderer.setScissorTest(false);

  const scene = new THREE.Scene();
  scene.background = null;

  const amb = new THREE.AmbientLight(0xfff2e8, CONFIG.ambient);
  const dir = new THREE.DirectionalLight(0xffe2c8, CONFIG.dirLight);
  dir.position.set(2.2, 4.0, 2.6);
  const fill = new THREE.DirectionalLight(0xfff8f0, 0.35);
  fill.position.set(-2.0, 2.5, 1.5);
  scene.add(amb, dir, fill);

  // Wide near/far so standing look-around never clips in depth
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
  let phase = "sit"; // sit | look
  let returnTimer = 0;
  const lookHover = createHoverController({ crossfade: CONFIG.sitCrossfade });

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
  }

  function frameCameraToModel() {
    if (!root) return;
    _box.setFromObject(root);
    if (_box.isEmpty()) return;
    _box.getSize(_size);
    _box.getCenter(_center);
    const pad = CONFIG.cameraPad;
    const viewH = Math.max(Math.max(_size.y, _size.x * 0.85) * pad, 0.5);
    const aspect = Math.max(
      0.01,
      canvas.clientWidth / Math.max(1, canvas.clientHeight)
    );
    const viewW = Math.max(viewH * aspect, _size.x * pad);
    camera.left = -viewW / 2;
    camera.right = viewW / 2;
    camera.top = viewH / 2;
    camera.bottom = -viewH / 2;
    camera.near = -40;
    camera.far = 80;
    camera.updateProjectionMatrix();
    const elev = THREE.MathUtils.degToRad(CONFIG.cameraElevationDeg);
    const dist = viewH * 1.45;
    const lookY = _center.y + _size.y * CONFIG.seatBiasY;
    camera.position.set(
      _center.x,
      lookY + Math.sin(elev) * dist * 0.28,
      _center.z + Math.cos(elev) * dist
    );
    camera.lookAt(_center.x, lookY, _center.z);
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
        // Ensure skinned meshes aren't frustum-culled mid-dance/look
        child.frustumCulled = false;
      }
    });
  }

  function fitModel(obj) {
    _box.setFromObject(obj);
    _box.getSize(_size);
    _box.getCenter(_center);
    obj.position.sub(_center);
    // Seat near the lower third — leave headroom for standing look-around
    obj.position.y += _size.y * 0.12;
  }

  function getAction(name) {
    return actions.get(name) || null;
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

  function clearReturnTimer() {
    if (returnTimer) {
      window.clearTimeout(returnTimer);
      returnTimer = 0;
    }
  }

  function startSit(fade) {
    phase = "sit";
    clearReturnTimer();
    const sit = getAction(CONFIG.clips.sit);
    if (sit) {
      // Force a clean seated restart so she never freezes mid-stand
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
    if (phase === "sit" && currentName === CONFIG.clips.sit) {
      // Already seated — still ensure sit is looping
      const sit = getAction(CONFIG.clips.sit);
      if (sit && (!sit.isRunning() || sit.paused)) startSit(fade);
      return;
    }
    startSit(fade == null ? CONFIG.sitCrossfade : fade);
  }

  function playLookFromHover() {
    if (reduceMotion || phase === "look") return;
    const look = getAction(CONFIG.clips.look);
    if (!look) return;
    phase = "look";
    clearReturnTimer();
    playClip(CONFIG.clips.look, CONFIG.lookCrossfade, CONFIG.lookPlayback, true);
    requestAnimationFrame(frameCameraToModel);

    const dur =
      look.getClip().duration / Math.max(0.01, CONFIG.lookPlayback);
    const finishLook = () => {
      if (phase !== "look") return;
      clearReturnTimer();
      // Still hovering when the clip ends — settle to sit; leave will clear session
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

    if (!actions.has(CONFIG.clips.sit)) {
      throw new Error(`Missing clip ${CONFIG.clips.sit}`);
    }
    if (!actions.has(CONFIG.clips.look)) {
      throw new Error(`Missing clip ${CONFIG.clips.look}`);
    }

    // Pose into the sit clip once so framing uses the seated bounds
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

    resize();
  } catch (err) {
    console.error("[work-mascot]", err);
    host.hidden = true;
    return;
  }

  bindHoverAction(hit, {
    enabled: canHover && !reduceMotion,
    onEnter: () => {
      lookHover.begin(
        () => ({ clip: CONFIG.clips.sit }),
        () => playLookFromHover()
      );
    },
    onLeave: () => {
      lookHover.end((_snap, fade) => {
        // Immediate sit restore — never let look play out after leave
        returnToSit(fade);
      });
    },
  });

  window.addEventListener("resize", resize, { passive: true });

  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    if (mixer && !reduceMotion) mixer.update(dt);
    else if (mixer && reduceMotion) mixer.update(0);
    // Reframe while looking around so standing limbs stay inside the frustum
    if (phase === "look") frameCameraToModel();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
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
    sit: () => returnToSit(CONFIG.sitCrossfade),
  };
}
