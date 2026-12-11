/**
 * Shared WebGL helpers for corner / hero Mini Lynns.
 * Keeps canvases transparent until sized + ready; recovers from context loss;
 * never setSize while the host is display:none / 0×0.
 */

/** @param {HTMLCanvasElement} canvas */
export function bindWebGLLifecycle(canvas, { onLost, onRestored } = {}) {
  const lost = (e) => {
    e.preventDefault(); // allow restored
    if (onLost) onLost(e);
  };
  const restored = (e) => {
    if (onRestored) onRestored(e);
  };
  canvas.addEventListener("webglcontextlost", lost, false);
  canvas.addEventListener("webglcontextrestored", restored, false);
  return () => {
    canvas.removeEventListener("webglcontextlost", lost, false);
    canvas.removeEventListener("webglcontextrestored", restored, false);
  };
}

/**
 * Resize only when the canvas has a real layout size.
 * @returns {boolean} whether setSize ran
 */
export function safeResize(renderer, canvas, onSized) {
  const w = Math.floor(canvas.clientWidth);
  const h = Math.floor(canvas.clientHeight);
  if (w < 2 || h < 2) return false;
  const prevW = canvas.width;
  const prevH = canvas.height;
  renderer.setSize(w, h, false);
  if (onSized) onSized(w, h);
  return canvas.width !== prevW || canvas.height !== prevH || w >= 2;
}

/** Run resize across a few frames after the host becomes visible / restored. */
export function scheduleResize(fn, frames = 4) {
  let i = 0;
  const tick = () => {
    try {
      fn();
    } catch (_) {
      /* ignore */
    }
    if (++i < frames) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Mark mascot ready to fade in (CSS: .is-ready).
 * @param {HTMLElement} host
 * @param {boolean} ready
 */
export function setMascotReady(host, ready) {
  host.classList.toggle("is-ready", !!ready);
  host.setAttribute("data-ready", ready ? "true" : "false");
}

/**
 * Off-panel without display:none (avoids 0×0 canvas + context loss).
 * @param {HTMLElement} host
 * @param {boolean} onPanel
 */
export function setMascotOnPanel(host, onPanel) {
  host.classList.toggle("is-offpanel", !onPanel);
  host.setAttribute("aria-hidden", onPanel ? "false" : "true");
  if (host.hasAttribute("hidden")) host.removeAttribute("hidden");
}
