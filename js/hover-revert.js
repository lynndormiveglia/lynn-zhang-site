/**
 * Site-wide hover contract.
 *
 * Every hover-triggered action MUST revert immediately when the hover ends
 * (pointer leave, or blur for keyboard focus), restoring the exact pre-hover
 * state with a short crossfade (~HOVER_CROSSFADE_SEC). Never let a hover clip
 * or effect play out after leave.
 *
 * Click-triggered actions are NOT hovers — do not route them through this helper.
 *
 * Usage:
 *   const hover = createHoverController();
 *   bindHoverAction(el, {
 *     onEnter: () => hover.begin(() => snapshot, startEffect),
 *     onLeave: () => hover.end((snap, fade) => restore(snap, fade)),
 *     focus: true, // also blur → leave
 *   });
 */

export const HOVER_CROSSFADE_SEC = 0.25;

/**
 * Tracks one hover-owned effect and its pre-hover snapshot.
 * @param {{ crossfade?: number }} [opts]
 */
export function createHoverController(opts) {
  const crossfade =
    opts && opts.crossfade != null ? opts.crossfade : HOVER_CROSSFADE_SEC;
  let active = false;
  let snapshot = null;

  return {
    get active() {
      return active;
    },
    get snapshot() {
      return snapshot;
    },
    get crossfade() {
      return crossfade;
    },
    /**
     * Capture pre-hover state and start the effect.
     * @param {(() => any)|any} capture
     * @param {(snapshot: any) => void} [start]
     * @returns {boolean} false if a hover effect is already active
     */
    begin(capture, start) {
      if (active) return false;
      snapshot = typeof capture === "function" ? capture() : capture;
      active = true;
      if (typeof start === "function") start(snapshot);
      return true;
    },
    /**
     * End immediately and restore. No-ops if this controller is not active
     * (e.g. a click took ownership).
     * @param {(snapshot: any, crossfade: number) => void} [restore]
     * @returns {boolean}
     */
    end(restore) {
      if (!active) return false;
      const snap = snapshot;
      active = false;
      snapshot = null;
      if (typeof restore === "function") restore(snap, crossfade);
      return true;
    },
    /** Drop ownership without restoring (click / other owner took over). */
    clear() {
      active = false;
      snapshot = null;
    },
  };
}

/**
 * Bind pointer enter/leave (+ optional focus/blur) so leave always fires.
 * @param {Element|Element[]|NodeList|null|undefined} targets
 * @param {{
 *   onEnter?: (e: Event) => void,
 *   onLeave?: (e: Event) => void,
 *   focus?: boolean,
 *   enabled?: boolean,
 * }} [opts]
 * @returns {() => void} unbind
 */
export function bindHoverAction(targets, opts) {
  const {
    onEnter,
    onLeave,
    focus = false,
    enabled = true,
  } = opts || {};
  if (!enabled) return () => {};

  const els = (
    Array.isArray(targets) || (targets && typeof targets.length === "number")
      ? Array.from(targets)
      : [targets]
  ).filter(Boolean);

  const enter = (e) => {
    if (onEnter) onEnter(e);
  };
  const leave = (e) => {
    if (onLeave) onLeave(e);
  };

  for (const el of els) {
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("mouseenter", enter);
    el.addEventListener("mouseleave", leave);
    if (focus) {
      el.addEventListener("focus", enter);
      el.addEventListener("blur", leave);
    }
  }

  return () => {
    for (const el of els) {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("mouseenter", enter);
      el.removeEventListener("mouseleave", leave);
      if (focus) {
        el.removeEventListener("focus", enter);
        el.removeEventListener("blur", leave);
      }
    }
  };
}

const api = {
  HOVER_CROSSFADE_SEC,
  createHoverController,
  bindHoverAction,
};

if (typeof window !== "undefined") {
  window.LynnHover = api;
}

export default api;
