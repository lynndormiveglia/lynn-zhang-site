/**
 * Homepage About me — hobby word underlines show activity photos.
 * Hover/focus uses the shared hover-revert contract: leave/blur hides immediately.
 * Desktop: stage sits just right of the paragraph (viewport-scaled gap), clear of Mini Lynn.
 * Phone tap toggles (not a hover).
 */
import {
  createHoverController,
  bindHoverAction,
} from "./hover-revert.js";

function initAboutHobbies() {
  const stage = document.querySelector(".about-hobby-stage");
  const words = Array.from(document.querySelectorAll(".about-hobby"));
  if (!stage || !words.length) return;

  const photos = Array.from(stage.querySelectorAll(".about-hobby-photo"));
  const copy = document.querySelector(".about-copy");
  const inner = document.querySelector(".about-inner");
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)")
    .matches;
  const phoneMq = window.matchMedia("(max-width: 560px)");
  let active = "";

  /**
   * Desktop: left = paragraph right edge + ~40–60px gap (scales with viewport).
   * Cap width so the photo stays clear of Mini Lynn.
   */
  const placeStage = () => {
    if (phoneMq.matches || !copy || !inner) {
      stage.style.removeProperty("left");
      stage.style.removeProperty("right");
      stage.style.removeProperty("--hobby-photo-max-w");
      return;
    }

    const copyR = copy.getBoundingClientRect();
    const innerR = inner.getBoundingClientRect();
    const mascot = document.getElementById("about-mascot");

    // ~12.7% of viewport → ~120–140px at 1024px; scales with viewport
    const gap = Math.round(
      Math.min(180, Math.max(100, window.innerWidth * 0.127))
    );
    let left = copyR.right - innerR.left + gap;

    let maxRight = innerR.width - 8;
    if (mascot && !mascot.hidden) {
      const m = mascot.getBoundingClientRect();
      // Keep a small clear lane before Mini Lynn
      maxRight = Math.min(maxRight, m.left - innerR.left - 16);
    }

    const maxW = Math.max(72, maxRight - left);
    stage.style.left = `${Math.round(left)}px`;
    stage.style.right = "auto";
    stage.style.setProperty("--hobby-photo-max-w", `${Math.round(maxW)}px`);
  };

  const show = (id) => {
    if (!id) return;
    active = id;
    placeStage();
    stage.classList.add("is-on");
    stage.setAttribute("aria-hidden", "false");
    words.forEach((w) =>
      w.classList.toggle("is-active", w.dataset.hobby === id)
    );
    photos.forEach((img) =>
      img.classList.toggle("is-on", img.dataset.hobby === id)
    );
  };

  const hide = () => {
    active = "";
    stage.classList.remove("is-on");
    stage.setAttribute("aria-hidden", "true");
    words.forEach((w) => w.classList.remove("is-active"));
    photos.forEach((img) => img.classList.remove("is-on"));
  };

  placeStage();
  window.addEventListener("resize", placeStage, { passive: true });
  window.addEventListener("scroll", placeStage, { passive: true });
  if (phoneMq.addEventListener) {
    phoneMq.addEventListener("change", placeStage);
  } else if (phoneMq.addListener) {
    phoneMq.addListener(placeStage);
  }
  if (document.fonts?.ready) document.fonts.ready.then(placeStage);

  if (canHover) {
    words.forEach((word) => {
      const id = word.dataset.hobby;
      if (!id) return;
      const hover = createHoverController();
      bindHoverAction(word, {
        focus: true,
        onEnter: () => {
          hover.begin(
            () => ({ id }),
            () => show(id)
          );
        },
        onLeave: () => {
          hover.end(() => {
            if (active === id) hide();
          });
        },
      });
    });
  } else {
    words.forEach((word) => {
      const id = word.dataset.hobby;
      if (!id) return;
      word.addEventListener("click", (e) => {
        e.preventDefault();
        if (active === id) hide();
        else show(id);
      });
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAboutHobbies);
} else {
  initAboutHobbies();
}
