/**
 * Homepage hero mascot — in-place Idle_3 ↔ Red_Carpet_Walk loop.
 * Overlay only: pointer-events none; does not block scroll/nav/clicks.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb", // replaced with Meshy preview bytes
  clips: {
    idle: "Idle_3",
    idleAlt: "Idle_15",
    walk: "Red_Carpet_Walk",
    // Allowed inventory only — never substitute Walking / Walking_Woman
    allowed: [
      "Idle_3",
      "Idle_15",
      "Red_Carpet_Walk",
      "Walking_Woman",
      "Curious_Look_Around",
    ],
  },
  idleHoldSec: 2.0,
  idleReturnHoldSec: 3.0,
  idleSpeed: 1.0,
  walkSpeed: 0.85,
  horizontalSpeed: 0, // in-place on screen
  crossfadeToWalk: 0.45,
  crossfadeToIdle: 0.6,
  yawBlendSec: 0.45,
  idleYawDeg: 45, // three-quarter (mirrored left via faceLeft)
  walkYawDeg: 65, // side profile (mirrored left via faceLeft)
  faceLeft: true, // mirror so Red_Carpet_Walk reads toward screen-left
  cameraElevationDeg: 15,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  cameraPad: 1.06, // ortho height vs animated bbox — fill the canvas
};

const canvas = document.getElementById("hero-mascot-canvas");
const lane = document.querySelector(".hero-mascot-lane");
if (!canvas || !lane) {
  // Hero markup missing — exit quietly
} else {
  boot();
}

async function boot() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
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

  const scene = new THREE.Scene();
  scene.background = null;

  const amb = new THREE.AmbientLight(0xfff2e8, CONFIG.ambient);
  const dir = new THREE.DirectionalLight(0xffe2c8, CONFIG.dirLight);
  dir.position.set(2.2, 4.0, 2.6);
  const fill = new THREE.DirectionalLight(0xfff8f0, 0.35);
  fill.position.set(-2.0, 2.5, 1.5);
  scene.add(amb, dir, fill);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 40);
  const _box = new THREE.Box3();
  const _size = new THREE.Vector3();
  const _center = new THREE.Vector3();

  let root = null;
  let mixer = null;
  /** @type {Map<string, THREE.AnimationAction>} */
  const actions = new Map();
  let currentName = "";
  let currentAction = null;
  let phase = "boot";
  let phaseAge = 0;
  let walkCycleDuration = 0;
  let yawFrom = CONFIG.idleYawDeg;
  let yawTo = CONFIG.idleYawDeg;
  let yawT = 1;
  let yawBlend = CONFIG.yawBlendSec;
  let forwardSign = 1; // +1 if model faces +Z toward camera when yaw=0
  let playingLabel = "";

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
  }

  /** Keep the full animated figure filling the canvas (fixes empty headroom / tiny look). */
  function frameCameraToModel() {
    if (!root) return;
    root.updateMatrixWorld(true);
    _box.setFromObject(root);
    if (_box.isEmpty()) return;
    _box.getSize(_size);
    _box.getCenter(_center);

    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const aspect = w / h;
    const viewH = Math.max(_size.y * CONFIG.cameraPad, 0.4);
    camera.left = (-viewH * aspect) / 2;
    camera.right = (viewH * aspect) / 2;
    camera.top = viewH / 2;
    camera.bottom = -viewH / 2;

    const elev = THREE.MathUtils.degToRad(CONFIG.cameraElevationDeg);
    const dist = Math.max(viewH * 2.2, 2.5);
    camera.position.set(
      _center.x,
      _center.y + Math.sin(elev) * dist,
      _center.z + Math.cos(elev) * dist
    );
    camera.lookAt(_center.x, _center.y, _center.z);
    camera.updateProjectionMatrix();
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

  function applyMaterials(obj) {
    obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if ("flatShading" in m) {
          m.flatShading = CONFIG.flatShading;
          m.needsUpdate = true;
        }
        if ("roughness" in m) m.roughness = CONFIG.roughness;
        if ("metalness" in m) m.metalness = CONFIG.metalness;
        // Keep base-color map; disable normals / MR for flat hero look
        if ("normalMap" in m) {
          m.userData.origNormal ??= m.normalMap;
          m.normalMap = null;
        }
        if ("metalnessMap" in m) {
          m.userData.origMetal ??= m.metalnessMap;
          m.metalnessMap = null;
        }
        if ("roughnessMap" in m) {
          m.userData.origRough ??= m.roughnessMap;
          m.roughnessMap = null;
        }
      }
    });
  }

  /** Strip horizontal root translation; keep local Y / sway. */
  function stripHorizontalRoot(clip) {
    const c = clip.clone();
    c.tracks = c.tracks.filter((t) => {
      const isRootPos =
        /\.position$/i.test(t.name) && /hips/i.test(t.name.split(".")[0]);
      if (!isRootPos) return true;
      // Convert VectorKeyframeTrack xyz → keep only Y by zeroing X/Z values
      if (t.ValueTypeName === "vector" || t.name.endsWith(".position")) {
        const values = t.values;
        for (let i = 0; i < values.length; i += 3) {
          values[i] = 0; // X
          values[i + 2] = 0; // Z
          // Y kept
        }
      }
      return true;
    });
    return c;
  }

  function getAction(name) {
    return actions.get(name) || null;
  }

  function playClip(name, fade, speed, loopOnce) {
    const next = getAction(name);
    if (!next) {
      console.warn("[hero-mascot] missing clip", name);
      return null;
    }
    // No restart if already the active playing clip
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
      currentAction.enabled = true; // outgoing stays active during fade
      next.reset();
      next.setEffectiveWeight(1);
      next.play();
      currentAction.crossFadeTo(next, fade, false);
    } else {
      if (currentAction && currentAction !== next) {
        currentAction.fadeOut(fade || 0.01);
      }
      next.reset();
      next.play();
    }

    currentAction = next;
    currentName = name;
    playingLabel = name;
    canvas.dataset.playing = name;
    return next;
  }

  function blendYaw(toDeg, duration) {
    const current =
      yawT >= 1
        ? yawTo
        : THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
    yawFrom = current;
    yawTo = toDeg;
    yawT = 0;
    yawBlend = Math.max(0.01, duration);
  }

  function smoothstep(t) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function applyYaw(dt) {
    if (!root) return;
    if (yawT < 1) {
      yawT = Math.min(1, yawT + dt / yawBlend);
    }
    const deg = THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
    // Yaw around Y; forwardSign corrects Mixamo facing so 0° ≈ toward camera
    root.rotation.y = THREE.MathUtils.degToRad(deg) * forwardSign;
    // Mirror across Y so the walk reads toward screen-left without a double flip
    const sx = Math.abs(root.scale.y) * (CONFIG.faceLeft ? -1 : 1);
    root.scale.x = sx;
  }

  function beginSequence() {
    playClip(CONFIG.clips.idle, 0, CONFIG.idleSpeed, false);
    blendYaw(CONFIG.idleYawDeg, 0.001);
    yawT = 1;
    phase = "idle-intro";
    phaseAge = 0;
  }

  function updateSequence(dt) {
    if (reduceMotion) {
      if (currentName !== CONFIG.clips.idle) {
        playClip(CONFIG.clips.idle, 0.2, CONFIG.idleSpeed, false);
        blendYaw(CONFIG.idleYawDeg, 0.2);
      }
      return;
    }

    phaseAge += dt;

    if (phase === "idle-intro") {
      if (phaseAge >= CONFIG.idleHoldSec) {
        blendYaw(CONFIG.walkYawDeg, CONFIG.yawBlendSec);
        const walk = playClip(
          CONFIG.clips.walk,
          CONFIG.crossfadeToWalk,
          CONFIG.walkSpeed,
          true
        );
        if (walk) {
          walkCycleDuration = walk.getClip().duration / CONFIG.walkSpeed;
        }
        phase = "walk";
        phaseAge = 0;
      }
    } else if (phase === "walk") {
      const walk = getAction(CONFIG.clips.walk);
      const clipDur = walk ? walk.getClip().duration : 0;
      const done =
        walk &&
        (!walk.isRunning() ||
          walk.time >= clipDur - 1e-3 ||
          phaseAge >= walkCycleDuration + 0.05);
      if (done) {
        playClip(
          CONFIG.clips.idle,
          CONFIG.crossfadeToIdle,
          CONFIG.idleSpeed,
          false
        );
        blendYaw(CONFIG.idleYawDeg, CONFIG.yawBlendSec);
        phase = "idle-return";
        phaseAge = 0;
      }
    } else if (phase === "idle-return") {
      if (phaseAge >= CONFIG.idleReturnHoldSec) {
        // Repeat: Idle_3 already playing — no restart; open next ~2s intro window
        phase = "idle-intro";
        phaseAge = 0;
      }
    }
  }

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(CONFIG.modelUrl);
    root = gltf.scene;
    fitModel(root);
    applyMaterials(root);
    scene.add(root);

    // Detect forward axis: Mixamo usually faces +Z. With camera on +Z looking at origin,
    // character should face camera at yaw≈0. Sample hips→direction from bind pose.
    const hips = root.getObjectByName("mixamorig:Hips") || root.getObjectByName("Hips");
    // Default: rotation.y positive turns toward screen-right for walk at 65°
    forwardSign = 1;
    // If the character's nose points -Z in bind, flip
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    // Prefer facing camera (+Z): if model extends more on -Z nose, we set forwardSign so
    // idle 45° reads as three-quarter. Empirically Mixamo + yaw works with +1.

    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations) {
      if (!CONFIG.clips.allowed.includes(clip.name) && clip.name !== CONFIG.clips.walk && clip.name !== CONFIG.clips.idle) {
        // Still register allowed set only for actions we may play
      }
      if (
        clip.name === CONFIG.clips.idle ||
        clip.name === CONFIG.clips.idleAlt ||
        clip.name === CONFIG.clips.walk ||
        CONFIG.clips.allowed.includes(clip.name)
      ) {
        const prepared = stripHorizontalRoot(clip);
        const action = mixer.clipAction(prepared);
        action.enabled = true;
        actions.set(clip.name, action);
      }
    }

    if (!actions.has(CONFIG.clips.idle)) {
      throw new Error(`Missing required clip ${CONFIG.clips.idle}`);
    }
    if (!actions.has(CONFIG.clips.walk)) {
      throw new Error(`Missing required clip ${CONFIG.clips.walk}`);
    }

    // Sync foot contact: align walk clip time so first frame near plant if markers absent —
    // without authored events, start at t=0 (clip authored plant).
    beginSequence();
    resize();
  } catch (err) {
    console.error("[hero-mascot]", err);
    return;
  }

  const clock = new THREE.Clock();
  let hidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    if (hidden) clock.getDelta();
  });
  window.addEventListener("resize", resize);

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!hidden) {
      if (mixer) mixer.update(dt);
      updateSequence(dt);
      applyYaw(dt);
      // horizontalSpeed explicitly 0 — never translate root on screen
      if (root && CONFIG.horizontalSpeed !== 0) {
        root.position.x += CONFIG.horizontalSpeed * dt;
      }
    }
    resize();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  // Expose for debugging / screenshot reports
  window.__heroMascot = {
    get playing() {
      return playingLabel || currentName;
    },
    get phase() {
      return phase;
    },
    get walkYaw() {
      return CONFIG.walkYawDeg;
    },
    get idleYaw() {
      return CONFIG.idleYawDeg;
    },
    get faceLeft() {
      return !!CONFIG.faceLeft;
    },
    get scaleX() {
      return root ? root.scale.x : null;
    },
    get status() {
      return root && mixer ? "Playing" : "Loading";
    },
    config: CONFIG,
  };
  // Alias used by earlier screenshot harnesses
  window.__heroMascotStatus = window.__heroMascot;
}
