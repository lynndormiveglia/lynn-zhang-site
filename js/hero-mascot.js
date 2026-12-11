/**
 * Homepage hero mascot — signature patrol with turn clips + foot-locked walk.
 * Overlay only: pointer-events none; does not block scroll/nav/clicks.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    walk: "Red_Carpet_Walk",
    // Only walk-turn on patrol — no Idle_3 / Idle_15 / Idle_Turn_*
    // Same forward Walk_Turn_Right_Female for both ends; clip owns the turn
    turn: "Walk_Turn_Right_Female", // clip only; no post-turn yaw/bake/snap
    allowed: ["Red_Carpet_Walk", "Walk_Turn_Right_Female"],
  },

  autonomous: true,

  minXPx: -200,
  maxXPx: 0,
  edgeMarginPx: 14,

  /**
   * Horizontal slide only doubled (24.3 → 48.6). Red_Carpet_Walk playback stays
   * locked at the prior calibrated rate — never retuned with slide speed.
   * Each crossing is timed to an integer walk-loop count, then the turn starts.
   */
  walkSpeedPx: 48.6,
  stridePx: 95, // reference only; slide sync uses locked playback + path length
  walkPlaybackSpeed: 1.526, // locked (was calibrated at 24.3); do not change with slide
  turnPlaybackSpeed: 1.4, // Walk_Turn_Right_Female ~3.67s → ~2.6s
  idleHoldSec: 0, // no idle between walks

  accelSec: 0, // constant slide so loop timing lands on the ends
  decelSec: 0,
  leftoverYawSec: 0.2, // unused on patrol; never during turn clip
  crossfadeToWalk: 0, // hard cut — no laggy hold between turn and walk
  crossfadeToTurn: 0,

  // Walk facing by travel direction (constant for the whole crossing).
  walkYawLeftDeg: 300, // screen-left
  walkYawRightDeg: 70, // screen-right
  // Measured hips: turn end −178.71°, walk start −8.025°.
  // Turn root = walk root + (walkHipStart − turnHipEnd) so turn-end world
  // facing matches Red_Carpet_Walk start; then swap root→walk yaw with no visual spin.
  walkHipStartDeg: -8.025,
  turnHipEndDeg: -178.71,
  turnYawOffsetDeg: 170.685, // walkHipStart − turnHipEnd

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
  let yawFrom = CONFIG.walkYawLeftDeg;
  let yawTo = CONFIG.walkYawLeftDeg;
  let yawT = 1;
  let yawBlend = CONFIG.leftoverYawSec;
  let yawLocked = false; // true while a turn clip owns facing
  let forwardSign = 1;
  let playingLabel = "";
  let pendingTurnClip = null;
  let pendingTurnDelta = 0;
  let pendingTurnPlayback = 1;

  let screenX = 0;
  let travelDir = -1;
  let walkClipDuration = 1;
  let cruiseSpeedPx = CONFIG.walkSpeedPx;
  let walkPlayback = CONFIG.walkPlaybackSpeed;
  let loopsPerCrossing = 1;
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
   * Lock Red_Carpet_Walk playback; set slide so an integer number of walk loops
   * spans the signature path and finishes as she hits each end.
   */
  function calibrateStride() {
    const walk = getAction(CONFIG.clips.walk);
    walkClipDuration = walk ? Math.max(0.01, walk.getClip().duration) : 1;
    walkPlayback = CONFIG.walkPlaybackSpeed; // locked — slide speed must not retune it
    syncLegCruise();
  }

  function syncLegCruise() {
    const pathDist = Math.max(1, pathMax - pathMin);
    const loopDurSec = walkClipDuration / Math.max(0.01, walkPlayback);
    const nominal =
      pathDist / Math.max(0.01, CONFIG.walkSpeedPx * loopDurSec);
    loopsPerCrossing = Math.max(1, Math.round(nominal));
    // Exact px/s so N loops finish at the far signature end (~CONFIG.walkSpeedPx)
    cruiseSpeedPx = pathDist / (loopsPerCrossing * loopDurSec);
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

  /** Root yaw during the turn so end hips match the upcoming walk start. */
  function turnYawForDir(dir) {
    return normalizeDeg(walkYawForDir(dir) + CONFIG.turnYawOffsetDeg);
  }

  /** Always the same forward Walk_Turn_Right_Female — clip turns her both ways. */
  function pickTurn() {
    return {
      clip: CONFIG.clips.turn,
      playback: CONFIG.turnPlaybackSpeed,
    };
  }

  function beginSequence() {
    recalcPath();
    calibrateStride();
    screenX = pathMax; // start at signature right
    travelDir = -1; // walk left first → turn → walk right → …
    arriving = false;
    yawLocked = false;
    pausedOffscreen = false;
    applyScreenX();
    // Continuous patrol: no idle between legs — start walking immediately
    startWalk(false);
  }

  function startTurnTowardDestination() {
    // Turn facing already set so end hip matches walk start. Freeze through the clip.
    const pick = pickTurn();
    pendingTurnClip = pick.clip;
    pendingTurnDelta = 0;
    pendingTurnPlayback = pick.playback;
    yawLocked = true;
    playClip(
      pendingTurnClip,
      CONFIG.crossfadeToTurn,
      pendingTurnPlayback,
      true
    );
    phase = "turn";
    phaseAge = 0;
  }

  function onTurnFinished() {
    if (phase !== "turn") return;
    // Paired handoff: root → walk yaw as hips jump to walk start (cancels; no extra spin)
    yawLocked = false;
    setYawImmediate(walkYawForDir(travelDir));
    startWalk(/* fromTurn */ true);
  }

  function startWalk(fromTurn) {
    arriving = false;
    calibrateStride();
    // Walk facing by travel direction (constant for this crossing)
    if (!fromTurn) {
      setYawImmediate(walkYawForDir(travelDir));
    }
    // Start at loop t=0 so N whole loops land exactly on the signature end
    playClip(
      CONFIG.clips.walk,
      fromTurn ? CONFIG.crossfadeToWalk : 0,
      walkPlayback,
      false,
      0
    );
    phase = "walk";
    phaseAge = 0;
  }

  function beginArrive() {
    if (arriving) return;
    arriving = true;
  }

  /** Arrive → next travelDir → turn yaw (seamless) → turn clip → walk yaw. */
  function finishArrive() {
    const target = travelDir < 0 ? pathMin : pathMax;
    screenX = target;
    applyScreenX();
    arriving = false;
    travelDir *= -1;
    // Facing for the turn: end hip will match Red_Carpet_Walk start for this dir
    setYawImmediate(turnYawForDir(travelDir));
    startTurnTowardDestination();
  }

  function pauseOffscreen() {
    if (pausedOffscreen || reduceMotion) return;
    pausedOffscreen = true;
    resumePhase = phase === "turn" ? "turn" : "walk";
    // Freeze in place — no Idle_* on patrol
    if (mixer) mixer.timeScale = 0;
    phase = "paused";
    phaseAge = 0;
  }

  function resumeOnscreen() {
    if (!pausedOffscreen) return;
    pausedOffscreen = false;
    if (mixer) mixer.timeScale = 1;
    if (resumePhase === "turn") {
      startTurnTowardDestination();
    } else {
      startWalk(false);
    }
  }

  function updateSequence(dt) {
    if (reduceMotion || !CONFIG.autonomous) {
      // Freeze — still no Idle_* on the hero
      if (mixer) mixer.timeScale = 0;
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
      const rate = Math.abs(pendingTurnPlayback) || CONFIG.turnPlaybackSpeed;
      const dur = turn ? turn.getClip().duration / rate : 2;
      const clipDur = turn ? turn.getClip().duration : 0;
      const atEnd =
        turn &&
        (pendingTurnPlayback < 0
          ? turn.time <= 1e-3
          : turn.time >= clipDur - 1e-3);
      const done =
        turn && (!turn.isRunning() || atEnd || phaseAge >= dur + 0.08);
      if (done) onTurnFinished();
    } else if (phase === "walk") {
      const target = travelDir < 0 ? pathMin : pathMax;
      const remaining = (target - screenX) * travelDir;

      if (remaining > 0.75) {
        screenX += cruiseSpeedPx * dt * travelDir;
        screenX = THREE.MathUtils.clamp(screenX, pathMin, pathMax);
        applyScreenX();
      } else {
        // Path timed so a walk loop ends here — confirm loop boundary, then turn
        screenX = target;
        applyScreenX();
        const walk = getAction(CONFIG.clips.walk);
        if (nearWalkLoopEnd(walk) || arriving) {
          finishArrive();
        } else {
          beginArrive();
          phase = "loop-wait";
          phaseAge = 0;
        }
      }
    } else if (phase === "loop-wait") {
      if (phaseAge > 0.2 || nearWalkLoopEnd(getAction(CONFIG.clips.walk))) {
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
        e.action === getAction(CONFIG.clips.turn)
      ) {
        onTurnFinished();
      }
    });

    for (const clip of gltf.animations) {
      if (
        clip.name === CONFIG.clips.walk ||
        clip.name === CONFIG.clips.turn ||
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
    if (!actions.has(CONFIG.clips.turn)) {
      throw new Error("Missing Walk_Turn_Right_Female");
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
    get turnPlayback() {
      return pendingTurnPlayback || CONFIG.turnPlaybackSpeed;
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
