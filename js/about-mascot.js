/**
 * About Mini Lynn — fixed companion.
 * Idle: Idle_3 ↔ Idle_15. Hover: Curious_Look_Around once.
 * Homepage click / Contact link hover|focus: Gentlemans_Bow (no restart mid-bow;
 *   skip if she's off-screen for link triggers).
 * about.html click/tap: Hip_Hop_Dance once (wins over look).
 * Does not touch the hero walk.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const isAboutPage = document.body.classList.contains("page-about");

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    idleA: "Idle_3",
    idleB: "Idle_15",
    look: "Curious_Look_Around",
    bow: "Gentlemans_Bow",
    dance: "Hip_Hop_Dance",
    allowed: [
      "Idle_3",
      "Idle_15",
      "Curious_Look_Around",
      "Gentlemans_Bow",
      "Hip_Hop_Dance",
    ],
  },
  faceViewerYawDeg: 0,
  idlePlayback: 1,
  lookPlayback: 1,
  bowPlayback: 1,
  dancePlayback: 1,
  idleCrossfade: 0.35,
  idleSwitchMinSec: 6,
  idleSwitchMaxSec: 10,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  // Extra pad on about.html so Hip_Hop_Dance arms/feet stay in frame
  cameraPad: isAboutPage ? 1.22 : 1.08,
  cameraElevationDeg: 8,
};

const host = document.getElementById("about-mascot");
const canvas = document.getElementById("about-mascot-canvas");
const hit = document.getElementById("about-mascot-hit");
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
  let phase = "idle"; // idle | look | bow | dance
  let idleIndex = 0;
  let idleStartedAt = 0;
  let idleSwitchAt = 0;
  let hoverLookPlayed = false;
  let returnTimer = 0;
  let visible = true;

  function idleName() {
    return idleIndex === 0 ? CONFIG.clips.idleA : CONFIG.clips.idleB;
  }

  function nextIdleSwitchDelay(clipDur) {
    const loopSec = clipDur / Math.max(0.01, CONFIG.idlePlayback);
    return THREE.MathUtils.clamp(
      loopSec,
      CONFIG.idleSwitchMinSec,
      CONFIG.idleSwitchMaxSec
    );
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    frameCameraToModel();
  }

  function frameCameraToModel() {
    if (!root) return;
    _box.setFromObject(root);
    _box.getSize(_size);
    _box.getCenter(_center);
    const viewH = Math.max(_size.y * CONFIG.cameraPad, 0.4);
    const aspect = Math.max(
      0.01,
      canvas.clientWidth / Math.max(1, canvas.clientHeight)
    );
    const viewW = viewH * aspect;
    camera.left = -viewW / 2;
    camera.right = viewW / 2;
    camera.top = viewH / 2;
    camera.bottom = -viewH / 2;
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

  function playClip(name, fade, speed, loopOnce) {
    const next = getAction(name);
    if (!next) {
      console.warn("[about-mascot] missing clip", name);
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

  function armIdleSwitch() {
    const act = getAction(idleName());
    const dur = act ? act.getClip().duration : 8;
    idleStartedAt = performance.now();
    idleSwitchAt = idleStartedAt + nextIdleSwitchDelay(dur) * 1000;
  }

  function startIdle(crossfade) {
    phase = "idle";
    clearReturnTimer();
    const fade = crossfade == null ? CONFIG.idleCrossfade : crossfade;
    playClip(idleName(), fade, CONFIG.idlePlayback, false);
    armIdleSwitch();
  }

  function flipIdle() {
    if (phase !== "idle" || reduceMotion) return;
    idleIndex = idleIndex === 0 ? 1 : 0;
    startIdle(CONFIG.idleCrossfade);
  }

  function playLook() {
    if (reduceMotion) return;
    if (phase === "bow" || phase === "dance" || phase === "look") return;
    if (hoverLookPlayed) return;
    const look = getAction(CONFIG.clips.look);
    if (!look) return;
    hoverLookPlayed = true;
    phase = "look";
    clearReturnTimer();
    playClip(CONFIG.clips.look, 0.2, CONFIG.lookPlayback, true);
    const dur =
      look.getClip().duration / Math.max(0.01, CONFIG.lookPlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase === "look") startIdle(0.25);
    }, Math.ceil(dur * 1000) + 80);
  }

  /**
   * @param {{ requireVisible?: boolean }} [opts]
   * requireVisible: homepage Contact link triggers skip when she's off-screen.
   */
  function playBow(opts) {
    if (reduceMotion) return;
    if (phase === "bow") return; // don't restart mid-bow
    if (opts && opts.requireVisible && !visible) return;
    const bow = getAction(CONFIG.clips.bow);
    if (!bow) return;
    phase = "bow";
    clearReturnTimer();
    playClip(CONFIG.clips.bow, 0.15, CONFIG.bowPlayback, true);
    const dur =
      bow.getClip().duration / Math.max(0.01, CONFIG.bowPlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase === "bow") startIdle(0.25);
    }, Math.ceil(dur * 1000) + 80);
  }

  function playDance() {
    if (reduceMotion) return;
    if (phase === "dance") return;
    const dance = getAction(CONFIG.clips.dance);
    if (!dance) return;
    // Dance wins over look-around
    phase = "dance";
    clearReturnTimer();
    playClip(CONFIG.clips.dance, 0.18, CONFIG.dancePlayback, true);
    // Reframe once the dance pose expands limbs
    requestAnimationFrame(() => {
      frameCameraToModel();
      requestAnimationFrame(frameCameraToModel);
    });
    const dur =
      dance.getClip().duration / Math.max(0.01, CONFIG.dancePlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase === "dance") startIdle(0.25);
    }, Math.ceil(dur * 1000) + 80);
  }

  function playClickAction() {
    if (isAboutPage) playDance();
    else playBow();
  }

  function updateVisibility() {
    const aboutPanel = document.querySelector("section.about");
    const wasVisible = visible;
    if (!aboutPanel) {
      visible = true;
      host.hidden = false;
      host.setAttribute("aria-hidden", "false");
      if (!wasVisible) requestAnimationFrame(resize);
      return;
    }
    const rect = aboutPanel.getBoundingClientRect();
    const onscreen =
      rect.bottom > 80 && rect.top < window.innerHeight - 40;
    visible = onscreen;
    host.hidden = !onscreen;
    host.setAttribute("aria-hidden", onscreen ? "false" : "true");
    if (onscreen && !wasVisible) requestAnimationFrame(resize);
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

    const required = [
      CONFIG.clips.idleA,
      CONFIG.clips.idleB,
      CONFIG.clips.look,
      CONFIG.clips.bow,
      CONFIG.clips.dance,
    ];
    for (const need of required) {
      if (!actions.has(need)) throw new Error(`Missing clip ${need}`);
    }

    if (reduceMotion) {
      const idle = getAction(CONFIG.clips.idleA);
      if (idle) {
        idle.reset();
        idle.timeScale = 0;
        idle.play();
        currentAction = idle;
        currentName = CONFIG.clips.idleA;
        phase = "idle";
      }
    } else {
      startIdle(0);
    }

    resize();
    updateVisibility();
  } catch (err) {
    console.error("[about-mascot]", err);
    host.hidden = true;
    return;
  }

  hit.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    playClickAction();
  });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      playClickAction();
    }
  });

  if (canHover && !reduceMotion) {
    hit.addEventListener("pointerenter", () => {
      playLook();
    });
    hit.addEventListener("pointerleave", () => {
      hoverLookPlayed = false;
      // Stop look-around immediately; dance/bow still finish to the end
      if (phase === "look") startIdle(0.25);
    });
  }

  // Homepage: Resume / LinkedIn / Email → bow (no restart mid-bow; skip if off-screen)
  if (!isAboutPage && !reduceMotion) {
    const contactLinks = document.querySelectorAll(
      ".site-footer-link, a[href^='mailto:'], a[href*='linkedin.com'], a.site-footer-link--resume, a[href$='resume.pdf']"
    );
    const onLinkActivate = () => playBow({ requireVisible: true });
    contactLinks.forEach((el) => {
      el.addEventListener("pointerenter", onLinkActivate);
      el.addEventListener("mouseenter", onLinkActivate);
      el.addEventListener("focus", onLinkActivate);
    });
  }

  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("scroll", updateVisibility, { passive: true });
  document.addEventListener("scroll", updateVisibility, {
    passive: true,
    capture: true,
  });

  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    if (mixer && visible && !reduceMotion) {
      mixer.update(dt);
      if (phase === "idle" && performance.now() >= idleSwitchAt) {
        flipIdle();
      }
      // Keep dance limbs framed as the clip moves
      if (phase === "dance") frameCameraToModel();
    } else if (mixer && visible && reduceMotion) {
      mixer.update(0);
    }
    if (visible) renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.__aboutMascot = {
    get playing() {
      return currentName;
    },
    get phase() {
      return phase;
    },
    get status() {
      return root && mixer ? "Playing" : "Loading";
    },
    get visible() {
      return visible;
    },
    get isAboutPage() {
      return isAboutPage;
    },
    config: CONFIG,
    bow: playBow,
    dance: playDance,
    look: playLook,
  };
}
