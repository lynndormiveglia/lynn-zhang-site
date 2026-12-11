/**
 * Homepage hero mascot — patrol the Amalfi signature edges with turn clips.
 * Overlay only: pointer-events none; does not block scroll/nav/clicks.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    idle: "Idle_3",
    idleAlt: "Idle_15",
    walk: "Red_Carpet_Walk",
    turnLeft: "Idle_Turn_Left", // hips Δyaw ≈ +119°
    turnRight: "Idle_Turn_Right", // hips Δyaw ≈ −104°
    // Walk_Turn_Right_Female ≈ +177° — skipped (too close to a half-spin)
    allowed: [
      "Idle_3",
      "Idle_15",
      "Red_Carpet_Walk",
      "Idle_Turn_Left",
      "Idle_Turn_Right",
      "Walking_Woman",
      "Curious_Look_Around",
    ],
  },

  autonomous: true,

  /** Filled by recalcPath() from the Amalfi signature edges. */
  minXPx: -200,
  maxXPx: 0,
  edgeMarginPx: 14,

  /** Keep horizontal cruise; playback calibrated separately. */
  walkSpeedPx: 100,
  stridePx: 70,
  walkPlaybackSpeed: 0.65,
  turnPlaybackSpeed: 0.75,
  idleSpeed: 1.0,

  idleHoldSec: 6.5, // 5–8s at each end

  accelSec: 0.45,
  decelSec: 0.65,
  subtleYawSec: 0.28, // finish facing after a turn clip — not a full spin
  crossfadeToWalk: 0.45,
  crossfadeToIdle: 0.6,
  crossfadeToTurn: 0.35,

  idleYawDeg: 20,
  walkYawRightDeg: 55,
  walkYawLeftDeg: 325,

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
  let yawBlend = CONFIG.subtleYawSec;
  let forwardSign = 1;
  let playingLabel = "";
  let pendingTurnClip = null;

  let screenX = 0;
  let travelDir = -1; // -1 screen-left, +1 screen-right
  let walkClipDuration = 1;
  let cruiseSpeedPx = CONFIG.walkSpeedPx;
  let walkPlayback = CONFIG.walkPlaybackSpeed;
  let arriving = false;

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
    recalcPath();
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

  /** Strip hips X/Z root motion; screen X is applied via CSS. */
  function stripHorizontalRoot(clip) {
    const c = clip.clone();
    c.tracks = c.tracks.filter((t) => {
      const isRootPos =
        /\.position$/i.test(t.name) && /hips/i.test(t.name.split(".")[0]);
      if (!isRootPos) return true;
      if (t.ValueTypeName === "vector" || t.name.endsWith(".position")) {
        const values = t.values;
        for (let i = 0; i < values.length; i += 3) {
          values[i] = 0;
          values[i + 2] = 0;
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

  function currentYawDeg() {
    return yawT >= 1
      ? yawTo
      : THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
  }

  function blendYaw(toDeg, duration) {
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

  function applyYaw(dt) {
    if (!root) return;
    if (yawT < 1) {
      yawT = Math.min(1, yawT + dt / yawBlend);
    }
    const deg = THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
    root.rotation.y = THREE.MathUtils.degToRad(deg) * forwardSign;
    root.scale.x = Math.abs(root.scale.y); // never mirror-flip
  }

  function applyScreenX() {
    walker.style.transform = `translateX(calc(-50% + ${screenX.toFixed(2)}px))`;
  }

  function travelYawForDir(dir) {
    return dir < 0 ? CONFIG.walkYawLeftDeg : CONFIG.walkYawRightDeg;
  }

  /** Signature left/right edges + margin; character fully on screen. */
  function recalcPath() {
    const halfW = Math.max(1, walker.getBoundingClientRect().width / 2);
    const margin = CONFIG.edgeMarginPx;
    const saved = screenX;

    screenX = 0;
    applyScreenX();
    const baseCenter =
      walker.getBoundingClientRect().left +
      walker.getBoundingClientRect().width / 2;

    let leftCenter = margin + halfW;
    let rightCenter = window.innerWidth - margin - halfW;

    if (signature) {
      const sig = signature.getBoundingClientRect();
      leftCenter = sig.left + margin + halfW;
      rightCenter = sig.right - margin - halfW;
    }

    // Keep the whole figure in the viewport
    leftCenter = Math.max(leftCenter, margin + halfW);
    rightCenter = Math.min(rightCenter, window.innerWidth - margin - halfW);

    if (rightCenter < leftCenter + 48) {
      const mid = (leftCenter + rightCenter) / 2;
      leftCenter = mid - 24;
      rightCenter = mid + 24;
    }

    pathMin = leftCenter - baseCenter;
    pathMax = rightCenter - baseCenter;
    CONFIG.minXPx = pathMin;
    CONFIG.maxXPx = pathMax;

    screenX = THREE.MathUtils.clamp(saved, pathMin, pathMax);
    applyScreenX();
  }

  function syncStridePlayback() {
    const walk = getAction(CONFIG.clips.walk);
    walkClipDuration = walk ? Math.max(0.01, walk.getClip().duration) : 1;
    cruiseSpeedPx = Math.max(1, CONFIG.walkSpeedPx);
    // Target ~0.65x; tiny stride nudge only (±0.05) to limit foot slide
    let rate = CONFIG.walkPlaybackSpeed;
    if (CONFIG.stridePx > 0) {
      const idealCycleSec = CONFIG.stridePx / cruiseSpeedPx;
      const idealPlayback = walkClipDuration / Math.max(0.01, idealCycleSec);
      const blended = rate * 0.75 + idealPlayback * 0.25;
      rate = THREE.MathUtils.clamp(
        blended,
        CONFIG.walkPlaybackSpeed - 0.05,
        CONFIG.walkPlaybackSpeed + 0.05
      );
    }
    walkPlayback = THREE.MathUtils.clamp(rate, 0.6, 0.7);
  }

  function pickTurnClip(fromYaw, toYaw) {
    const d = shortestDeltaDeg(fromYaw, toYaw);
    // Idle_Turn_Left ≈ +119° CCW; Idle_Turn_Right ≈ −104° CW
    return d >= 0 ? CONFIG.clips.turnLeft : CONFIG.clips.turnRight;
  }

  function beginSequence() {
    recalcPath();
    screenX = pathMax; // start at signature right edge
    travelDir = -1;
    arriving = false;
    applyScreenX();
    playClip(CONFIG.clips.idle, 0, CONFIG.idleSpeed, false);
    blendYaw(CONFIG.idleYawDeg, 0.001);
    yawT = 1;
    phase = "idle";
    phaseAge = 0;
  }

  function startTurnTowardDestination() {
    const targetYaw = travelYawForDir(travelDir);
    const fromYaw = currentYawDeg();
    pendingTurnClip = pickTurnClip(fromYaw, targetYaw);
    // Hold root yaw during the clip — hips carry the turn (no double rotation)
    blendYaw(fromYaw, 0.001);
    yawT = 1;
    playClip(
      pendingTurnClip,
      CONFIG.crossfadeToTurn,
      CONFIG.turnPlaybackSpeed,
      true
    );
    phase = "turn";
    phaseAge = 0;
  }

  function startWalk() {
    arriving = false;
    syncStridePlayback();
    // Subtle yaw only — settle on travel facing the turn clip ended near
    blendYaw(travelYawForDir(travelDir), CONFIG.subtleYawSec);
    playClip(
      CONFIG.clips.walk,
      CONFIG.crossfadeToWalk,
      walkPlayback,
      false
    );
    phase = "walk";
    phaseAge = 0;
  }

  function onTurnFinished() {
    if (phase !== "turn") return;
    // Finish facing with a short yaw ease, then walk
    blendYaw(travelYawForDir(travelDir), CONFIG.subtleYawSec);
    startWalk();
  }

  function beginArriveToIdle(target) {
    if (arriving) return;
    arriving = true;
    screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
    // Ease into idle while still covering the last pixels — no walk-in-place
    playClip(
      CONFIG.clips.idle,
      CONFIG.crossfadeToIdle,
      CONFIG.idleSpeed,
      false
    );
    blendYaw(CONFIG.idleYawDeg, CONFIG.subtleYawSec);
  }

  function finishArrive() {
    const target = travelDir < 0 ? pathMin : pathMax;
    screenX = target;
    applyScreenX();
    arriving = false;
    travelDir *= -1;
    if (currentName !== CONFIG.clips.idle) {
      playClip(CONFIG.clips.idle, 0.2, CONFIG.idleSpeed, false);
    }
    blendYaw(CONFIG.idleYawDeg, CONFIG.subtleYawSec);
    phase = "idle";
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
        startTurnTowardDestination();
      }
    } else if (phase === "turn") {
      const turn = pendingTurnClip ? getAction(pendingTurnClip) : null;
      const dur = turn ? turn.getClip().duration / CONFIG.turnPlaybackSpeed : 1;
      const done =
        turn &&
        (!turn.isRunning() ||
          turn.time >= turn.getClip().duration - 1e-3 ||
          phaseAge >= dur + 0.05);
      if (done) onTurnFinished();
    } else if (phase === "walk") {
      const target = travelDir < 0 ? pathMin : pathMax;
      const remaining = (target - screenX) * travelDir;
      const accel = CONFIG.accelSec;
      const decel = CONFIG.decelSec;
      const stopDist = Math.max(12, cruiseSpeedPx * decel * 0.6);

      if (remaining < stopDist) {
        beginArriveToIdle(target);
      }

      let speedScale = 1;
      if (!arriving && phaseAge < accel) {
        speedScale = smoothstep(phaseAge / accel);
      }
      if (remaining < stopDist) {
        speedScale = Math.min(
          speedScale,
          smoothstep(Math.max(0, remaining) / stopDist)
        );
      }

      // Only advance while still short of the end — never walk in place
      if (remaining > 0.5) {
        screenX += cruiseSpeedPx * speedScale * dt * travelDir;
        screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
        applyScreenX();
      } else {
        finishArrive();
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
    mixer.addEventListener("finished", (e) => {
      if (
        phase === "turn" &&
        e.action &&
        (e.action === getAction(CONFIG.clips.turnLeft) ||
          e.action === getAction(CONFIG.clips.turnRight))
      ) {
        onTurnFinished();
      }
    });

    for (const clip of gltf.animations) {
      if (
        clip.name === CONFIG.clips.idle ||
        clip.name === CONFIG.clips.idleAlt ||
        clip.name === CONFIG.clips.walk ||
        clip.name === CONFIG.clips.turnLeft ||
        clip.name === CONFIG.clips.turnRight ||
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
    if (!actions.has(CONFIG.clips.turnLeft) || !actions.has(CONFIG.clips.turnRight)) {
      throw new Error("Missing Idle_Turn_Left / Idle_Turn_Right");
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
    // Camera only — path recalc is on resize to avoid jitter
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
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
      return Math.max(0, pathMax - pathMin);
    },
    get pathMin() {
      return pathMin;
    },
    get pathMax() {
      return pathMax;
    },
    get cruiseSpeedPx() {
      return cruiseSpeedPx;
    },
    get walkPlayback() {
      return walkPlayback;
    },
    get turnClip() {
      return pendingTurnClip;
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
