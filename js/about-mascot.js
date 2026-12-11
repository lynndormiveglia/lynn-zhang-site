/**
 * About Mini Lynn — fixed companion.
 * Idle: single looping clip (no auto Idle_3 ↔ Idle_15 rotation).
 * Hover look: Curious_Look_Around; leave → current idle immediately (hover-revert).
 * Homepage: Idle_3 loop. Click → Gentlemans_Bow (plays to end).
 * Homepage Contact link hover|focus → bow; leave/blur cancels bow → Idle_3.
 * about.html: starts Idle_3; click/tap toggles Idle_3 ↔ Idle_15 with a short crossfade.
 * Homepage: docks in the footer year slot above © 2026 (no hero walk).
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
  setMascotOnPanel,
} from "./mascot-gl.js";

const isAboutPage = document.body.classList.contains("page-about");

const CONFIG = {
  modelUrl: "models/lynn-mascot-walk.glb",
  clips: {
    idleA: "Idle_3",
    idleB: "Idle_15",
    look: "Curious_Look_Around",
    bow: "Gentlemans_Bow",
    allowed: [
      "Idle_3",
      "Idle_15",
      "Curious_Look_Around",
      "Gentlemans_Bow",
    ],
  },
  faceViewerYawDeg: 0,
  idlePlayback: 1,
  lookPlayback: 1,
  bowPlayback: 1,
  idleCrossfade: HOVER_CROSSFADE_SEC,
  flatShading: true,
  roughness: 1,
  metalness: 0,
  dirLight: 1.45,
  ambient: 0.38,
  exposure: 1.2,
  // Match standing character height across about.html + homepage About panel
  cameraPad: 1.12,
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

  const lookHover = createHoverController();
  const bowHover = createHoverController();

  // Never use display:none — it zeros the canvas and leaves a 1×1 “colored box”
  host.removeAttribute("hidden");
  setMascotReady(host, false);
  setMascotOnPanel(host, false);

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
  let phase = "idle"; // idle | look | bow
  // Homepage stays on Idle_3; about.html click toggles 0 ↔ 1
  let idleIndex = 0;
  let returnTimer = 0;
  // Match off-panel start — avoids resize-while-hidden → 1×1 buffer
  let visible = false;
  let modelReady = false;
  let contextLost = false;

  function idleName() {
    return idleIndex === 0 ? CONFIG.clips.idleA : CONFIG.clips.idleB;
  }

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
      if (resize() && modelReady && visible) setMascotReady(host, true);
    }, 6);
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

  function startIdle(crossfade) {
    phase = "idle";
    clearReturnTimer();
    const fade = crossfade == null ? CONFIG.idleCrossfade : crossfade;
    playClip(idleName(), fade, CONFIG.idlePlayback, false);
  }

  /** about.html only: Idle_3 ↔ Idle_15 (click — not a hover) */
  function toggleAboutIdle() {
    if (reduceMotion) return;
    if (phase === "bow") return;
    lookHover.clear();
    idleIndex = idleIndex === 0 ? 1 : 0;
    startIdle(CONFIG.idleCrossfade);
  }

  function playLookFromHover() {
    if (reduceMotion) return;
    if (phase === "bow") return; // click/hover bow owns the stage
    if (phase === "look") return;
    const look = getAction(CONFIG.clips.look);
    if (!look) return;
    phase = "look";
    clearReturnTimer();
    playClip(CONFIG.clips.look, 0.2, CONFIG.lookPlayback, true);
    // If pointer stays over for the whole clip, settle back to idle while hovering
    const dur =
      look.getClip().duration / Math.max(0.01, CONFIG.lookPlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase === "look" && lookHover.active) {
        // Still hovering — settle to pre-hover idle without ending the session
        startIdle(HOVER_CROSSFADE_SEC);
        phase = "idle";
      } else if (phase === "look") {
        startIdle(HOVER_CROSSFADE_SEC);
      }
    }, Math.ceil(dur * 1000) + 80);
  }

  /**
   * @param {{ requireVisible?: boolean, fromHover?: boolean }} [opts]
   */
  function playBow(opts) {
    if (reduceMotion) return;
    const fromHover = !!(opts && opts.fromHover);
    if (phase === "bow" && !fromHover && !bowHover.active) return; // mid click-bow
    if (phase === "bow" && fromHover && bowHover.active) return; // mid hover-bow
    if (opts && opts.requireVisible && !visible) return;
    const bow = getAction(CONFIG.clips.bow);
    if (!bow) return;

    if (!fromHover) {
      // Click owns the bow — hover leave must not cancel it
      bowHover.clear();
      lookHover.clear();
    }

    phase = "bow";
    clearReturnTimer();
    playClip(CONFIG.clips.bow, 0.15, CONFIG.bowPlayback, true);
    const dur =
      bow.getClip().duration / Math.max(0.01, CONFIG.bowPlayback);
    returnTimer = window.setTimeout(() => {
      returnTimer = 0;
      if (phase !== "bow") return;
      if (fromHover && bowHover.active) {
        // Still over the link when clip ends — settle to Idle_3
        bowHover.clear();
        startIdle(HOVER_CROSSFADE_SEC);
      } else if (!fromHover) {
        startIdle(HOVER_CROSSFADE_SEC);
      } else {
        startIdle(HOVER_CROSSFADE_SEC);
      }
    }, Math.ceil(dur * 1000) + 80);
  }

  function playClickAction() {
    if (isAboutPage) toggleAboutIdle();
    else playBow({ fromHover: false });
  }

  function updateVisibility() {
    const wasVisible = visible;
    // about.html: always on. Homepage: show when the Contact footer is onscreen.
    if (isAboutPage) {
      visible = true;
      setMascotOnPanel(host, true);
      if (!wasVisible) revealWhenSized();
      return;
    }
    const footer =
      document.querySelector("#contact") ||
      document.querySelector(".site-footer");
    if (!footer) {
      visible = true;
      setMascotOnPanel(host, true);
      if (!wasVisible) revealWhenSized();
      return;
    }
    const rect = footer.getBoundingClientRect();
    const onscreen =
      rect.bottom > 40 && rect.top < window.innerHeight - 20;
    visible = onscreen;
    setMascotOnPanel(host, onscreen);
    if (onscreen && (!wasVisible || canvas.width < 2 || canvas.height < 2)) {
      revealWhenSized();
    }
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

    modelReady = true;
    updateVisibility();
    revealWhenSized();
  } catch (err) {
    console.error("[about-mascot]", err);
    setMascotReady(host, false);
    setMascotOnPanel(host, false);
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
    playClickAction();
  });
  hit.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      playClickAction();
    }
  });

  // Hover look — leave restores the exact pre-hover idle
  bindHoverAction(hit, {
    enabled: canHover && !reduceMotion,
    onEnter: () => {
      lookHover.begin(
        () => ({ idleIndex, name: idleName() }),
        () => {
          if (phase === "bow") {
            lookHover.clear();
            return;
          }
          playLookFromHover();
        }
      );
    },
    onLeave: () => {
      lookHover.end((snap, fade) => {
        if (phase === "look" || currentName === CONFIG.clips.look) {
          if (snap && typeof snap.idleIndex === "number") {
            idleIndex = snap.idleIndex;
          }
          startIdle(fade);
        }
      });
    },
  });

  // Homepage Contact links — hover/focus bow; leave/blur cancels immediately
  if (!isAboutPage && !reduceMotion) {
    const contactLinks = document.querySelectorAll(
      ".site-footer-link, a[href^='mailto:'], a[href*='linkedin.com'], a.site-footer-link--resume, a[href$='resume.pdf']"
    );
    bindHoverAction(contactLinks, {
      focus: true,
      onEnter: () => {
        // Cancel look if any; start hover-owned bow
        lookHover.clear();
        bowHover.begin(
          () => ({ idleIndex: 0, name: CONFIG.clips.idleA }),
          () => {
            idleIndex = 0;
            playBow({ requireVisible: true, fromHover: true });
            if (phase !== "bow") bowHover.clear();
          }
        );
      },
      onLeave: () => {
        bowHover.end((snap, fade) => {
          if (phase === "bow" || currentName === CONFIG.clips.bow) {
            idleIndex = 0;
            startIdle(fade);
          } else if (snap) {
            idleIndex = 0;
            if (phase === "idle" && currentName !== CONFIG.clips.idleA) {
              startIdle(fade);
            }
          }
        });
      },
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
    requestAnimationFrame(frame);
    if (contextLost) return;
    const dt = Math.min(0.05, clock.getDelta());
    if (mixer && visible && !reduceMotion) {
      mixer.update(dt);
    } else if (mixer && visible && reduceMotion) {
      mixer.update(0);
    }
    // Keep clearing transparent even off-panel so no stale opaque buffer shows
    if (visible && modelReady) renderer.render(scene, camera);
    else {
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
    }
  }
  requestAnimationFrame(frame);

  window.__aboutMascot = {
    get playing() {
      return currentName;
    },
    get phase() {
      return phase;
    },
    get idle() {
      return idleName();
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
    get lookHoverActive() {
      return lookHover.active;
    },
    get bowHoverActive() {
      return bowHover.active;
    },
    config: CONFIG,
    bow: () => playBow({ fromHover: false }),
    look: playLookFromHover,
    toggleIdle: toggleAboutIdle,
  };
}
