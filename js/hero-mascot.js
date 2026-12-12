/**
 * Homepage hero mascot — signature walk loop (Red_Carpet_Walk only).
 * Starts right→left, then left→right, repeat. No turn clip / idle.
 * Overlay only: pointer-events none; does not block scroll/nav/clicks.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  bindWebGLLifecycle,
  safeResize,
  scheduleResize,
  setMascotReady,
} from "./mascot-gl.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    walk: "Red_Carpet_Walk",
    // No turn / idle on the hero — walk only
    allowed: ["Red_Carpet_Walk"],
  },

  autonomous: true,

  minXPx: -200,
  maxXPx: 0,
  edgeMarginPx: 14,

  /**
   * Horizontal slide locked at 48.6 px/s. Red_Carpet_Walk playback locked at 1.526.
   * Loop: start on the right facing left (R→L), then face right (L→R), repeat.
   *
   * Phone (≤560px): phoneSpeedFactor scales BOTH playback and slide together.
   * Slide is further matched to on-screen stride: desktop 48.6 px/s at walker
   * width desktopWalkerRefPx implies a stride length; at phone walker width the
   * slide is walkSpeedPx * phoneSpeedFactor * (walkerW / desktopWalkerRefPx).
   */
  walkSpeedPx: 48.6,
  stridePx: 95, // legacy; phone slide uses measured walker scale instead
  walkPlaybackSpeed: 1.526, // locked on desktop; phone = this × phoneSpeedFactor
  /** Tunable phone-only multiplier for slide + Red_Carpet_Walk playback. */
  phoneSpeedFactor: 0.6,
  /** Desktop walker CSS width (px). Updated live on desktop; scales phone stride. */
  desktopWalkerRefPx: 166.4,
  idleHoldSec: 0,

  accelSec: 0,
  decelSec: 0,
  leftoverYawSec: 0,
  crossfadeToWalk: 0,

  // Face the way she walks — set only when travelDir flips (no turn clip / spin)
  walkYawLeftDeg: 300, // screen-left while walking right→left
  walkYawRightDeg: 70, // screen-right while walking left→right

  cameraElevationDeg: 15,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  cameraPad: 1.06,
};

const canvas = document.getElementById("hero-mascot-canvas");
const lane = document.querySelector(".hero-mascot-lane");
const walker = document.querySelector(".hero-mascot-walker");
const signature = document.querySelector(".hero-signature");
if (!canvas || !lane || !walker) {
  // Hero markup missing — exit quietly
} else {
  boot();
}

async function boot() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    .matches;

  let pathMin = CONFIG.minXPx;
  let pathMax = CONFIG.maxXPx;

  setMascotReady(walker, false);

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
  let contextLost = false;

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
  let yawFrom = CONFIG.walkYawLeftDeg;
  let yawTo = CONFIG.walkYawLeftDeg;
  let yawT = 1;
  let yawBlend = 0.01;
  let yawLocked = false;
  let forwardSign = 1;
  let playingLabel = "";

  let screenX = 0;
  let travelDir = -1; // start right → left; then flip each end
  let walkClipDuration = 1;
  let cruiseSpeedPx = CONFIG.walkSpeedPx;
  let walkPlayback = CONFIG.walkPlaybackSpeed;
  let loopsPerCrossing = 1;
  let arriving = false;
  let pausedOffscreen = false;
  let resumePhase = "walk";

  function resize() {
    if (contextLost) return false;
    const ok = safeResize(renderer, canvas, () => {
      frameCameraToModel();
      recalcPath();
      calibrateStride();
    });
    if (ok && root) setMascotReady(walker, true);
    return ok;
  }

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

  /** Strip hips X/Z only — keep Y bounce and all rotational sway. */
  function stripHorizontalRoot(clip) {
    const c = clip.clone();
    for (const t of c.tracks) {
      const isRootPos =
        /\.position$/i.test(t.name) && /hips/i.test(t.name.split(".")[0]);
      if (!isRootPos) continue;
      const values = t.values;
      for (let i = 0; i < values.length; i += 3) {
        values[i] = 0;
        values[i + 2] = 0;
      }
    }
    return c;
  }

  function getAction(name) {
    return actions.get(name) || null;
  }

  /**
   * @param {number} [startTime] - optional clip time (sec); avoids restarting at 0
   *   when blending out of a turn into a matching foot/hip pose.
   */
  function playClip(name, fade, speed, loopOnce, startTime) {
    const next = getAction(name);
    if (!next) {
      console.warn("[hero-mascot] missing clip", name);
      return null;
    }
    if (
      currentAction === next &&
      next.isRunning() &&
      !next.paused &&
      currentName === name &&
      startTime == null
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

    const dur = next.getClip().duration;
    let t0 = 0;
    if (speed < 0) {
      // Reverse playback (other-direction walk turn)
      t0 = dur;
    } else if (startTime != null) {
      t0 = ((startTime % dur) + dur) % dur;
    }

    if (currentAction && currentAction !== next && fade > 0) {
      currentAction.enabled = true;
      next.reset();
      next.time = t0;
      next.setEffectiveWeight(1);
      next.play();
      currentAction.crossFadeTo(next, fade, false);
    } else {
      if (currentAction && currentAction !== next) {
        currentAction.fadeOut(fade || 0.01);
      }
      next.reset();
      next.time = t0;
      next.play();
    }

    currentAction = next;
    currentName = name;
    playingLabel = name;
    canvas.dataset.playing = name;
    return next;
  }

  function currentYawDeg() {
    return yawT >= 1
      ? yawTo
      : THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
  }

  function setYawImmediate(deg) {
    yawFrom = deg;
    yawTo = deg;
    yawT = 1;
  }

  function blendYaw(toDeg, duration) {
    if (yawLocked) return; // turn clip owns facing
    yawFrom = currentYawDeg();
    yawTo = toDeg;
    yawT = 0;
    yawBlend = Math.max(0.01, duration);
  }

  function smoothstep(t) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function shortestDeltaDeg(from, to) {
    let d = to - from;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  }

  function normalizeDeg(deg) {
    let d = deg % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function applyYaw(dt) {
    if (!root) return;
    if (!yawLocked && yawT < 1) {
      yawT = Math.min(1, yawT + dt / yawBlend);
    }
    // Face travel direction (300° left / 70° right). Never NaN — walkYawDeg was removed.
    const deg = yawLocked
      ? yawTo
      : THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
    root.rotation.y = THREE.MathUtils.degToRad(deg) * forwardSign;
    root.scale.x = Math.abs(root.scale.y);
  }

  function applyScreenX() {
    walker.style.transform = `translateX(calc(-50% + ${screenX.toFixed(2)}px))`;
  }

  function recalcPath() {
    const walkerW = Math.max(1, walker.getBoundingClientRect().width);
    const halfW = walkerW / 2;
    const phone = isPhoneViewport();
    // Phone: use full signature width for the center path (figure may overhang ends).
    // Desktop: keep inset margins so she stays inside the signature box.
    const margin = phone ? 2 : CONFIG.edgeMarginPx;
    const saved = screenX;

    screenX = 0;
    applyScreenX();
    const rect = walker.getBoundingClientRect();
    const baseCenter = rect.left + rect.width / 2;

    let leftCenter = margin + halfW;
    let rightCenter = window.innerWidth - margin - halfW;
    if (signature) {
      const sig = signature.getBoundingClientRect();
      if (phone) {
        // Center travels the full signature span (~sig width), not sig − 2×halfW.
        leftCenter = sig.left;
        rightCenter = sig.right;
      } else {
        leftCenter = sig.left + margin + halfW;
        rightCenter = sig.right - margin - halfW;
      }
    }
    /* Phone/tablet: keep the full walker inside the viewport (no page overflow). */
    leftCenter = Math.max(leftCenter, halfW + (phone ? 0 : margin));
    rightCenter = Math.min(
      rightCenter,
      window.innerWidth - halfW - (phone ? 0 : margin)
    );
    if (rightCenter < leftCenter + 48) {
      const mid = (leftCenter + rightCenter) / 2;
      leftCenter = mid - 24;
      rightCenter = mid + 24;
    }

    pathMin = leftCenter - baseCenter;
    pathMax = rightCenter - baseCenter;
    CONFIG.minXPx = pathMin;
    CONFIG.maxXPx = pathMax;

    if (!phone) {
      CONFIG.desktopWalkerRefPx = walkerW;
    }

    screenX = THREE.MathUtils.clamp(saved, pathMin, pathMax);
    applyScreenX();
  }

  /**
   * Lock Red_Carpet_Walk playback; set slide so an integer number of walk loops
   * spans the signature path and finishes as she hits each end.
   */
  function calibrateStride() {
    const walk = getAction(CONFIG.clips.walk);
    walkClipDuration = walk ? Math.max(0.01, walk.getClip().duration) : 1;
    syncLegCruise(); // sets walkPlayback + cruiseSpeedPx (phone factor + width scale)
    if (currentAction && currentName === CONFIG.clips.walk) {
      currentAction.setEffectiveTimeScale(walkPlayback);
    }
  }

  function isPhoneViewport() {
    /* Compact lane / path through tablet; desktop framing stays ≥821 */
    return window.matchMedia("(max-width: 820px)").matches;
  }

  function syncLegCruise() {
    const pathDist = Math.max(1, pathMax - pathMin);
    const phone = isPhoneViewport();
    const phoneFactor = phone ? CONFIG.phoneSpeedFactor : 1;

    // Match on-screen stride: desktop 48.6 px/s at desktopWalkerRefPx.
    // Phone walker is smaller → scale slide by walkerW / desktopWalkerRefPx so
    // feet don't skate when playback is phoneSpeedFactor × desktop.
    const walkerW = Math.max(1, walker.getBoundingClientRect().width);
    const strideScale = phone
      ? walkerW / Math.max(1, CONFIG.desktopWalkerRefPx)
      : 1;

    walkPlayback = CONFIG.walkPlaybackSpeed * phoneFactor;
    cruiseSpeedPx = CONFIG.walkSpeedPx * phoneFactor * strideScale;

    const loopDurSec = walkClipDuration / Math.max(0.01, walkPlayback);
    const nominal =
      pathDist / Math.max(0.01, cruiseSpeedPx * loopDurSec);
    loopsPerCrossing = Math.max(1, Math.round(nominal));
  }

  /** True when the walk clip is at (or very near) a loop boundary. */
  function nearWalkLoopEnd(walk) {
    if (!walk) return true;
    const dur = walk.getClip().duration;
    if (dur <= 0) return true;
    const t = ((walk.time % dur) + dur) % dur;
    const window = Math.max(0.04, dur * 0.04);
    return t <= window || t >= dur - window;
  }

  function walkYawForDir(dir) {
    return dir < 0 ? CONFIG.walkYawLeftDeg : CONFIG.walkYawRightDeg;
  }

  function beginSequence() {
    recalcPath();
    calibrateStride();
    travelDir = -1; // right → left first
    screenX = pathMax; // start on the right end of the signature
    arriving = false;
    yawLocked = false;
    pausedOffscreen = false;
    applyScreenX();
    setYawImmediate(walkYawForDir(travelDir)); // face left
    startWalk();
  }

  function startWalk() {
    arriving = false;
    calibrateStride();
    // Keep Red_Carpet_Walk playing; facing already set for travelDir
    playClip(CONFIG.clips.walk, 0, walkPlayback, false, 0);
    phase = "walk";
    phaseAge = 0;
  }

  /**
   * Hit an end → flip travelDir, set facing to the new walk direction only.
   * No turn clip, idle, or extra spin — keep Red_Carpet_Walk.
   */
  function reverseAtEnd() {
    const target = travelDir < 0 ? pathMin : pathMax;
    screenX = target;
    applyScreenX();
    travelDir *= -1;
    setYawImmediate(walkYawForDir(travelDir));
    arriving = false;
    phase = "walk";
    phaseAge = 0;
  }

  function pauseOffscreen() {
    if (pausedOffscreen || reduceMotion) return;
    pausedOffscreen = true;
    resumePhase = "walk";
    if (mixer) mixer.timeScale = 0;
    phase = "paused";
    phaseAge = 0;
  }

  function resumeOnscreen() {
    if (!pausedOffscreen) return;
    pausedOffscreen = false;
    if (mixer) mixer.timeScale = 1;
    if (phase === "paused") phase = "walk";
  }

  function updateSequence(dt) {
    if (reduceMotion || !CONFIG.autonomous) {
      if (mixer) mixer.timeScale = 0;
      applyScreenX();
      return;
    }

    if (pausedOffscreen || phase === "paused") {
      applyScreenX();
      return;
    }

    phaseAge += dt;

    if (phase === "walk") {
      const target = travelDir < 0 ? pathMin : pathMax;
      const remaining = (target - screenX) * travelDir;
      if (remaining > 0.75) {
        screenX += cruiseSpeedPx * dt * travelDir;
        screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
        applyScreenX();
      } else {
        reverseAtEnd();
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

    forwardSign = 1;
    root.updateMatrixWorld(true);

    mixer = new THREE.AnimationMixer(root);

    for (const clip of gltf.animations) {
      if (
        clip.name === CONFIG.clips.walk ||
        CONFIG.clips.allowed.includes(clip.name)
      ) {
        const prepared = stripHorizontalRoot(clip);
        const action = mixer.clipAction(prepared);
        action.enabled = true;
        actions.set(clip.name, action);
      }
    }

    if (!actions.has(CONFIG.clips.walk)) {
      throw new Error(`Missing required clip ${CONFIG.clips.walk}`);
    }

    beginSequence();
    scheduleResize(() => resize(), 6);
  } catch (err) {
    console.error("[hero-mascot]", err);
    setMascotReady(walker, false);
    return;
  }

  bindWebGLLifecycle(canvas, {
    onLost: () => {
      contextLost = true;
      setMascotReady(walker, false);
    },
    onRestored: () => {
      contextLost = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setClearAlpha(0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      scheduleResize(() => resize(), 6);
    },
  });

  const clock = new THREE.Clock();
  let hidden = document.hidden;
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    if (hidden) clock.getDelta();
  });
  window.addEventListener("resize", () => scheduleResize(() => resize(), 3));

  // Stop patrol while the hero is off screen; resume in place when visible
  const heroEl =
    document.querySelector(".hero") ||
    document.querySelector(".hero-media") ||
    lane;
  if (typeof IntersectionObserver !== "undefined" && heroEl) {
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio > 0.05) {
          resumeOnscreen();
        } else {
          pauseOffscreen();
        }
      },
      { threshold: [0, 0.05, 0.15] }
    );
    io.observe(heroEl);
  }

  function frame() {
    requestAnimationFrame(frame);
    if (contextLost) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!hidden) {
      if (mixer) mixer.update(dt);
      updateSequence(dt);
      applyYaw(dt);
    }
    safeResize(renderer, canvas, () => {
      frameCameraToModel();
    });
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
      return currentYawDeg();
    },
    get idleYaw() {
      return currentYawDeg();
    },
    get screenX() {
      return screenX;
    },
    get pathDistPx() {
      return Math.max(0, pathMax - pathMin);
    },
    get cruiseSpeedPx() {
      return cruiseSpeedPx;
    },
    get walkPlayback() {
      return walkPlayback;
    },
    get loopsPerCrossing() {
      return loopsPerCrossing;
    },
    get walkClipDuration() {
      return walkClipDuration;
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
