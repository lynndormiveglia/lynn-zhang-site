/**
 * Homepage hero mascot — signature patrol with turn clips + foot-locked walk.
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
    turnLeft: "Idle_Turn_Left", // Δyaw ≈ +119°, 0.933s → ~1.9s at 0.5x
    turnRight: "Idle_Turn_Right", // Δyaw ≈ −104°, 1.1s → ~2.2s at 0.5x
    // Walk_Turn_Right_Female ≈ +177° / 7.3s at 0.5x — skipped (half-spin)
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

  minXPx: -200,
  maxXPx: 0,
  edgeMarginPx: 14,

  /**
   * Target cruise ≈ prior 13.5 + 20%. Playback is nudged from stride so feet
   * stay planted (fewer cycles per trip at the higher speed).
   */
  walkSpeedPx: 16.2,
  stridePx: 95, // measured foot-travel × pxPerUnit for Red_Carpet_Walk
  walkPlaybackSpeed: 0.85, // seed; calibrateStride nudges with speed
  turnPlaybackSpeed: 0.5, // Idle_Turn_* unchanged
  idleSpeed: 1.0,

  idleHoldSec: 0, // no idle between walks

  accelSec: 0.35,
  decelSec: 0.45,
  leftoverYawSec: 0.2, // footstep-sync only; never during turn clip
  crossfadeToWalk: 0.3, // 0.25–0.35s turn → walk
  crossfadeToIdle: 0.4, // off-screen pause only
  crossfadeToTurn: 0.3,

  // Slightly more side-on to reduce slide; still some face visible
  walkYawRightDeg: 70,
  walkYawLeftDeg: 300,
  // Baked Δyaw from turn clips (hips) — applied to root only when clip ends
  turnLeftDeltaDeg: 119.3,
  turnRightDeltaDeg: -104.1,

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
  let yawFrom = CONFIG.walkYawRightDeg;
  let yawTo = CONFIG.walkYawRightDeg;
  let yawT = 1;
  let yawBlend = CONFIG.leftoverYawSec;
  let yawLocked = false; // true while a turn clip owns facing
  let forwardSign = 1;
  let playingLabel = "";
  let pendingTurnClip = null;
  let pendingTurnDelta = 0;

  let screenX = 0;
  let travelDir = -1;
  let walkClipDuration = 1;
  let cruiseSpeedPx = CONFIG.walkSpeedPx;
  let walkPlayback = CONFIG.walkPlaybackSpeed;
  let arriving = false;
  let pausedOffscreen = false;
  let resumePhase = "walk";

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
    recalcPath();
    calibrateStride();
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
    const t0 =
      startTime != null
        ? ((startTime % dur) + dur) % dur
        : 0;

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
    const deg = yawLocked
      ? yawTo
      : THREE.MathUtils.lerp(yawFrom, yawTo, smoothstep(yawT));
    root.rotation.y = THREE.MathUtils.degToRad(deg) * forwardSign;
    root.scale.x = Math.abs(root.scale.y);
  }

  function applyScreenX() {
    walker.style.transform = `translateX(calc(-50% + ${screenX.toFixed(2)}px))`;
  }

  function travelYawForDir(dir) {
    return dir < 0 ? CONFIG.walkYawLeftDeg : CONFIG.walkYawRightDeg;
  }

  function recalcPath() {
    const halfW = Math.max(1, walker.getBoundingClientRect().width / 2);
    const margin = CONFIG.edgeMarginPx;
    const saved = screenX;

    screenX = 0;
    applyScreenX();
    const rect = walker.getBoundingClientRect();
    const baseCenter = rect.left + rect.width / 2;

    let leftCenter = margin + halfW;
    let rightCenter = window.innerWidth - margin - halfW;
    if (signature) {
      const sig = signature.getBoundingClientRect();
      leftCenter = sig.left + margin + halfW;
      rightCenter = sig.right - margin - halfW;
    }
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

  /**
   * Raise cruise ~20% from the prior ~13.5 px/s, then nudge playback so one
   * stride cycle covers stridePx at that speed (fewer cycles per trip).
   */
  function calibrateStride() {
    const walk = getAction(CONFIG.clips.walk);
    walkClipDuration = walk ? Math.max(0.01, walk.getClip().duration) : 1;
    const stride = CONFIG.stridePx > 0 ? CONFIG.stridePx : 95;
    cruiseSpeedPx = Math.max(1, CONFIG.walkSpeedPx);
    const idealCycleSec = stride / cruiseSpeedPx;
    const idealPlayback = walkClipDuration / Math.max(0.01, idealCycleSec);
    walkPlayback = THREE.MathUtils.clamp(
      idealPlayback,
      Math.max(0.7, CONFIG.walkPlaybackSpeed - 0.05),
      Math.min(1.15, CONFIG.walkPlaybackSpeed + 0.25)
    );
  }

  function nearFootPlant(walk) {
    if (!walk) return true;
    const dur = walk.getClip().duration;
    if (dur <= 0) return true;
    const t = ((walk.time % dur) + dur) % dur;
    const half = dur * 0.5;
    const p0 = dur * 0.12;
    const p1 = half + dur * 0.12;
    const window = Math.max(0.05, dur * 0.07);
    return Math.abs(t - p0) < window || Math.abs(t - p1) < window;
  }

  function pickTurn(fromYaw, toYaw) {
    const need = shortestDeltaDeg(fromYaw, toYaw);
    if (need >= 0) {
      return {
        clip: CONFIG.clips.turnLeft,
        delta: CONFIG.turnLeftDeltaDeg,
        leftover: need - CONFIG.turnLeftDeltaDeg,
      };
    }
    return {
      clip: CONFIG.clips.turnRight,
      delta: CONFIG.turnRightDeltaDeg,
      leftover: need - CONFIG.turnRightDeltaDeg,
    };
  }

  function beginSequence() {
    recalcPath();
    calibrateStride();
    screenX = pathMin; // start at signature left
    travelDir = 1; // walk right → turn → walk left → turn → …
    arriving = false;
    yawLocked = false;
    pausedOffscreen = false;
    applyScreenX();
    setYawImmediate(travelYawForDir(travelDir));
    // Continuous patrol: no idle between legs — start walking immediately
    startWalk(false);
  }

  function startTurnTowardDestination() {
    const targetYaw = travelYawForDir(travelDir);
    const need = shortestDeltaDeg(currentYawDeg(), targetYaw);
    // Already facing travel dir (e.g. first leg) — skip turn, go walk
    if (Math.abs(need) < 18) {
      pendingTurnClip = null;
      pendingTurnDelta = 0;
      yawLocked = false;
      setYawImmediate(targetYaw);
      startWalk();
      return;
    }
    const pick = pickTurn(currentYawDeg(), targetYaw);
    pendingTurnClip = pick.clip;
    pendingTurnDelta = pick.delta;
    // Freeze root yaw — clip owns the turn (weight shift / steps, no pivot yaw)
    yawLocked = true;
    setYawImmediate(currentYawDeg());
    playClip(
      pendingTurnClip,
      CONFIG.crossfadeToTurn,
      CONFIG.turnPlaybackSpeed,
      true
    );
    phase = "turn";
    phaseAge = 0;
  }

  function onTurnFinished() {
    if (phase !== "turn") return;
    // Keep the facing the clip ends on: bake hips Δyaw into root
    const ended = normalizeDeg(currentYawDeg() + pendingTurnDelta);
    yawLocked = false;
    setYawImmediate(ended);

    const target = travelYawForDir(travelDir);
    const leftover = shortestDeltaDeg(ended, target);
    if (Math.abs(leftover) > 2) {
      blendYaw(target, CONFIG.leftoverYawSec);
    } else {
      setYawImmediate(target);
    }
    // Start moving as the turn finishes — blend into walk from a plant frame
    startWalk(/* fromTurn */ true);
  }

  function startWalk(fromTurn) {
    arriving = false;
    calibrateStride();
    if (!yawLocked) {
      const target = travelYawForDir(travelDir);
      if (Math.abs(shortestDeltaDeg(currentYawDeg(), target)) > 1) {
        blendYaw(target, CONFIG.leftoverYawSec);
      }
    }
    // Match foot/hip: enter walk on a plant pose, not clip frame 0
    const walk = getAction(CONFIG.clips.walk);
    const dur = walk ? walk.getClip().duration : 1;
    const plantT = dur * 0.12;
    playClip(
      CONFIG.clips.walk,
      fromTurn ? CONFIG.crossfadeToWalk : 0.2,
      walkPlayback,
      false,
      plantT
    );
    phase = "walk";
    phaseAge = 0;
  }

  function beginArrive() {
    if (arriving) return;
    arriving = true;
  }

  /** Arrive at endpoint → reverse → turn immediately (no idle between walks). */
  function finishArrive() {
    const target = travelDir < 0 ? pathMin : pathMax;
    screenX = target;
    applyScreenX();
    arriving = false;
    travelDir *= -1;
    startTurnTowardDestination();
  }

  function pauseOffscreen() {
    if (pausedOffscreen || reduceMotion) return;
    pausedOffscreen = true;
    resumePhase = phase === "turn" ? "turn" : "walk";
    yawLocked = false;
    // Ease into idle without resetting position
    playClip(
      CONFIG.clips.idle,
      CONFIG.crossfadeToIdle,
      CONFIG.idleSpeed,
      false
    );
    phase = "paused";
    phaseAge = 0;
  }

  function resumeOnscreen() {
    if (!pausedOffscreen) return;
    pausedOffscreen = false;
    // Resume cycle in place — turn toward current travel, then walk
    if (resumePhase === "turn" || phase === "paused") {
      startTurnTowardDestination();
    } else {
      startWalk(false);
    }
  }

  function updateSequence(dt) {
    if (reduceMotion || !CONFIG.autonomous) {
      if (currentName !== CONFIG.clips.idle) {
        playClip(CONFIG.clips.idle, 0.2, CONFIG.idleSpeed, false);
      }
      applyScreenX();
      return;
    }

    if (pausedOffscreen || phase === "paused") {
      applyScreenX();
      return;
    }

    phaseAge += dt;

    if (phase === "turn") {
      const turn = pendingTurnClip ? getAction(pendingTurnClip) : null;
      const dur = turn
        ? turn.getClip().duration / CONFIG.turnPlaybackSpeed
        : 2;
      const done =
        turn &&
        (!turn.isRunning() ||
          turn.time >= turn.getClip().duration - 1e-3 ||
          phaseAge >= dur + 0.08);
      if (done) onTurnFinished();
    } else if (phase === "walk") {
      const target = travelDir < 0 ? pathMin : pathMax;
      const remaining = (target - screenX) * travelDir;
      const stopDist = Math.max(10, cruiseSpeedPx * CONFIG.decelSec * 0.65);

      if (remaining < stopDist) beginArrive();

      let speedScale = 1;
      // Ease in as the turn finishes / walk begins
      if (!arriving && phaseAge < CONFIG.accelSec) {
        speedScale = smoothstep(phaseAge / CONFIG.accelSec);
      }
      if (remaining < stopDist) {
        speedScale = Math.min(
          speedScale,
          smoothstep(Math.max(0, remaining) / stopDist)
        );
      }

      if (remaining > 0.75) {
        screenX += cruiseSpeedPx * speedScale * dt * travelDir;
        screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
        applyScreenX();
      } else {
        const walk = getAction(CONFIG.clips.walk);
        if (nearFootPlant(walk) || arriving) {
          finishArrive();
        } else {
          screenX = target;
          applyScreenX();
          // Hold on plant then turn — do not idle between walks
          phase = "plant-wait";
          phaseAge = 0;
        }
      }
    } else if (phase === "plant-wait") {
      if (phaseAge > 0.12 || nearFootPlant(getAction(CONFIG.clips.walk))) {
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
    if (
      !actions.has(CONFIG.clips.turnLeft) ||
      !actions.has(CONFIG.clips.turnRight)
    ) {
      throw new Error("Missing Idle_Turn_Left / Idle_Turn_Right");
    }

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
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!hidden) {
      if (mixer) mixer.update(dt);
      updateSequence(dt);
      applyYaw(dt);
    }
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
    get turnPlayback() {
      return CONFIG.turnPlaybackSpeed;
    },
    get turnClip() {
      return pendingTurnClip;
    },
    get idleHoldSec() {
      return CONFIG.idleHoldSec;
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
