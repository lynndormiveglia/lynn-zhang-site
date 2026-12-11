/**
 * Homepage hero mascot — short screen-space Red_Carpet_Walk between two points.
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

  /** When false, stays idle at the start point (no travel). */
  autonomous: true,

  /** Screen-space path (px). Distance ≈ |maxXPx - minXPx|. */
  minXPx: -200,
  maxXPx: 0,
  walkDistancePx: 200, // target span; applied as maxXPx - minXPx when set

  /** Cruise speed in CSS px/s (authoritative for travel time). */
  walkSpeedPx: 100,
  /** Approx screen px per full walk-cycle; nudges playback to limit foot slide. */
  stridePx: 70,
  walkPlaybackSpeed: 0.9,
  idleSpeed: 1.0,

  /** Idle holds (mostly idle). */
  idleHoldSec: 6.5, // 5–8s at each end

  /** Ease windows — matched to crossfades. */
  accelSec: 0.45,
  decelSec: 0.6,
  turnDurationSec: 0.55,
  crossfadeToWalk: 0.45,
  crossfadeToIdle: 0.6,

  /**
   * Yaws (deg). Smooth blends only — no scale.x mirror flip.
   * Travel keeps a flattering three-quarter so some face stays visible.
   */
  idleYawDeg: 20, // slightly toward viewer at rest
  walkYawRightDeg: 55, // face right while moving right
  walkYawLeftDeg: 325, // face left while moving left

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
const walker = document.querySelector(".hero-mascot-walker");
if (!canvas || !lane || !walker) {
  // Hero markup missing — exit quietly
} else {
  boot();
}

async function boot() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    .matches;

  // Normalize path from distance if provided
  if (CONFIG.walkDistancePx > 0) {
    CONFIG.minXPx = -Math.abs(CONFIG.walkDistancePx);
    CONFIG.maxXPx = 0;
  }
  const pathMin = Math.min(CONFIG.minXPx, CONFIG.maxXPx);
  const pathMax = Math.max(CONFIG.minXPx, CONFIG.maxXPx);
  const pathDist = Math.max(1, pathMax - pathMin);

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
  let yawFrom = CONFIG.idleYawDeg;
  let yawTo = CONFIG.idleYawDeg;
  let yawT = 1;
  let yawBlend = CONFIG.turnDurationSec;
  let forwardSign = 1;
  let playingLabel = "";

  // Screen-space X (px offset from CSS base at the g / max end)
  let screenX = pathMax;
  let travelDir = -1; // -1 = toward min (screen-left), +1 = toward max (screen-right)
  let walkClipDuration = 1;
  let cruiseSpeedPx = CONFIG.walkSpeedPx;
  let walkPlayback = CONFIG.walkPlaybackSpeed;

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
  }

  /** Keep the full animated figure filling the canvas (camera does not travel). */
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

  /** Strip horizontal root translation; keep local Y / sway. Screen X applied via CSS. */
  function stripHorizontalRoot(clip) {
    const c = clip.clone();
    c.tracks = c.tracks.filter((t) => {
      const isRootPos =
        /\.position$/i.test(t.name) && /hips/i.test(t.name.split(".")[0]);
      if (!isRootPos) return true;
      if (t.ValueTypeName === "vector" || t.name.endsWith(".position")) {
        const values = t.values;
        for (let i = 0; i < values.length; i += 3) {
          values[i] = 0; // X
          values[i + 2] = 0; // Z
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
    root.rotation.y = THREE.MathUtils.degToRad(deg) * forwardSign;
    root.scale.x = Math.abs(root.scale.y);
  }

  function applyScreenX() {
    // Keep CSS base centering; offset in px for screen-space travel
    walker.style.transform = `translateX(calc(-50% + ${screenX.toFixed(2)}px))`;
  }

  function travelYawForDir(dir) {
    return dir < 0 ? CONFIG.walkYawLeftDeg : CONFIG.walkYawRightDeg;
  }

  function nearFootPlant(walk) {
    if (!walk) return true;
    const dur = walk.getClip().duration;
    if (dur <= 0) return true;
    const t = ((walk.time % dur) + dur) % dur;
    const half = dur * 0.5;
    // Approximate plants near 12% into each half-cycle
    const p0 = dur * 0.12;
    const p1 = half + dur * 0.12;
    const window = Math.max(0.04, dur * 0.06);
    return Math.abs(t - p0) < window || Math.abs(t - p1) < window;
  }

  function syncStridePlayback() {
    const walk = getAction(CONFIG.clips.walk);
    walkClipDuration = walk ? Math.max(0.01, walk.getClip().duration) : 1;
    // Screen cruise is authoritative; playback is nudged so one cycle ≈ stridePx.
    cruiseSpeedPx = Math.max(1, CONFIG.walkSpeedPx);
    if (CONFIG.stridePx > 0) {
      const idealCycleSec = CONFIG.stridePx / cruiseSpeedPx;
      const idealPlayback = walkClipDuration / Math.max(0.01, idealCycleSec);
      walkPlayback = THREE.MathUtils.clamp(
        idealPlayback,
        Math.min(CONFIG.walkPlaybackSpeed, 0.6),
        Math.max(CONFIG.walkPlaybackSpeed, 1.25)
      );
    } else {
      walkPlayback = CONFIG.walkPlaybackSpeed;
    }
  }

  function beginSequence() {
    screenX = pathMax;
    travelDir = -1;
    applyScreenX();
    playClip(CONFIG.clips.idle, 0, CONFIG.idleSpeed, false);
    blendYaw(CONFIG.idleYawDeg, 0.001);
    yawT = 1;
    phase = "idle";
    phaseAge = 0;
  }

  function startTurnThenWalk() {
    blendYaw(travelYawForDir(travelDir), CONFIG.turnDurationSec);
    phase = "turn-to-walk";
    phaseAge = 0;
  }

  function startWalk() {
    syncStridePlayback();
    playClip(
      CONFIG.clips.walk,
      CONFIG.crossfadeToWalk,
      walkPlayback,
      false // loop while covering the short path
    );
    phase = "walk";
    phaseAge = 0;
  }

  function updateSequence(dt) {
    if (reduceMotion || !CONFIG.autonomous) {
      if (currentName !== CONFIG.clips.idle) {
        playClip(CONFIG.clips.idle, 0.2, CONFIG.idleSpeed, false);
        blendYaw(CONFIG.idleYawDeg, 0.2);
      }
      applyScreenX();
      return;
    }

    phaseAge += dt;

    if (phase === "idle") {
      if (phaseAge >= CONFIG.idleHoldSec) {
        startTurnThenWalk();
      }
    } else if (phase === "turn-to-walk") {
      if (phaseAge >= CONFIG.turnDurationSec * 0.85 || yawT >= 1) {
        startWalk();
      }
    } else if (phase === "walk") {
      const target = travelDir < 0 ? pathMin : pathMax;
      const remaining = (target - screenX) * travelDir; // >0 while approaching
      const accel = CONFIG.accelSec;
      const decel = CONFIG.decelSec;
      // Distance needed to stop from cruise with ease (approx half of decel window)
      const stopDist = Math.max(8, cruiseSpeedPx * decel * 0.55);

      let speedScale = 1;
      if (phaseAge < accel) {
        speedScale = smoothstep(phaseAge / accel);
      }
      if (remaining < stopDist) {
        speedScale = Math.min(
          speedScale,
          smoothstep(Math.max(0, remaining) / stopDist)
        );
      }

      const step = cruiseSpeedPx * speedScale * dt * travelDir;
      screenX += step;

      // Clamp into path / viewport span
      screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
      applyScreenX();

      const arrived =
        (travelDir < 0 && screenX <= pathMin + 0.5) ||
        (travelDir > 0 && screenX >= pathMax - 0.5);

      if (arrived || remaining <= 0.5) {
        screenX = target;
        applyScreenX();
        const walk = getAction(CONFIG.clips.walk);
        // Prefer stopping near a foot plant when possible
        if (!nearFootPlant(walk) && phaseAge < pathDist / Math.max(1, cruiseSpeedPx) + 2) {
          // Nudge: hold at end for a few frames until plant window
          phase = "walk-plant";
          phaseAge = 0;
        } else {
          finishWalkToIdle();
        }
      }
    } else if (phase === "walk-plant") {
      const walk = getAction(CONFIG.clips.walk);
      if (nearFootPlant(walk) || phaseAge > 0.45) {
        finishWalkToIdle();
      }
    } else if (phase === "turn-to-idle") {
      if (phaseAge >= CONFIG.turnDurationSec * 0.5) {
        // Idle already playing from finishWalkToIdle; hold after face-viewer turn
        phase = "idle";
        phaseAge = 0;
      }
    }
  }

  function finishWalkToIdle() {
    playClip(
      CONFIG.clips.idle,
      CONFIG.crossfadeToIdle,
      CONFIG.idleSpeed,
      false
    );
    blendYaw(CONFIG.idleYawDeg, CONFIG.turnDurationSec);
    travelDir *= -1; // reverse for next leg
    phase = "turn-to-idle";
    phaseAge = 0;
  }

  try {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(CONFIG.modelUrl);
    root = gltf.scene;
    fitModel(root);
    applyMaterials(root);
    scene.add(root);

    forwardSign = 1;
    root.updateMatrixWorld(true);

    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations) {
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

    syncStridePlayback();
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
    }
    resize();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  window.__heroMascot = {
    get playing() {
      return playingLabel || currentName;
    },
    get phase() {
      return phase;
    },
    get walkYaw() {
      return travelDir < 0 ? CONFIG.walkYawLeftDeg : CONFIG.walkYawRightDeg;
    },
    get idleYaw() {
      return CONFIG.idleYawDeg;
    },
    get screenX() {
      return screenX;
    },
    get pathDistPx() {
      return pathDist;
    },
    get cruiseSpeedPx() {
      return cruiseSpeedPx;
    },
    get travelDir() {
      return travelDir;
    },
    get scaleX() {
      return root ? root.scale.x : null;
    },
    get status() {
      return root && mixer ? "Playing" : "Loading";
    },
    config: CONFIG,
  };
  window.__heroMascotStatus = window.__heroMascot;
}
