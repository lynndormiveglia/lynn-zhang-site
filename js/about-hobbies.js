/**
 * Homepage About me — hobby word underlines show activity photos.
 * Hover/focus uses the shared hover-revert contract: leave/blur hides immediately.
 * Desktop: stage sits just right of the paragraph (viewport-scaled gap).
 * Mini Lynn may overlap — only shrink a photo if it would leave the viewport.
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
  const canHoverMq = window.matchMedia("(hover: hover) and (pointer: fine)");
  const narrowMq = window.matchMedia("(max-width: 820px)");
  let active = "";

  const useInFlowStage = () => narrowMq.matches || !canHoverMq.matches;

  /**
   * Desktop: center anchor = paragraph right edge + ~169px gap @1024
   * (scales with viewport; 30% above the prior ~130px gap). Stage uses
   * translate(-50%, -50%) so photos of different widths share that center.
   * Cap half-width so the photo doesn’t leave the viewport.
   * Tablet / touch: CSS places the stage in-flow under the copy.
   */
  const placeStage = () => {
    if (useInFlowStage() || !copy || !inner) {
      stage.style.removeProperty("left");
      stage.style.removeProperty("right");
      stage.style.removeProperty("--hobby-photo-max-w");
      return;
    }

    const copyR = copy.getBoundingClientRect();
    const innerR = inner.getBoundingClientRect();

    // ~16.5% of viewport → ~169px at 1024px (30% above the prior ~130px gap)
    const gap = Math.round(
      Math.min(234, Math.max(130, window.innerWidth * 0.165))
    );
    const center = copyR.right - innerR.left + gap;
    const centerViewport = copyR.right + gap;
    // Room on either side of the center (stage is centered with translateX(-50%))
    const maxW = Math.max(
      72,
      Math.min(centerViewport - 8, window.innerWidth - centerViewport - 8) * 2
    );

    stage.style.left = `${Math.round(center)}px`;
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
  const onStageBreak = () => placeStage();
  if (narrowMq.addEventListener) {
    narrowMq.addEventListener("change", onStageBreak);
    canHoverMq.addEventListener("change", onStageBreak);
  } else if (narrowMq.addListener) {
    narrowMq.addListener(onStageBreak);
    canHoverMq.addListener(onStageBreak);
  }
  if (document.fonts?.ready) document.fonts.ready.then(placeStage);

  /* Hover on fine desktop; tap toggle on touch / narrow (including tablet). */
  const bindTap = () => {
    words.forEach((word) => {
      const id = word.dataset.hobby;
      if (!id) return;
      word.addEventListener("click", (e) => {
        if (canHoverMq.matches && !narrowMq.matches) return;
        e.preventDefault();
        e.stopPropagation();
        if (active === id) hide();
        else show(id);
      });
    });

    document.addEventListener("click", (e) => {
      if (canHoverMq.matches && !narrowMq.matches) return;
      if (!active) return;
      if (e.target.closest(".about-hobby")) return;
      if (e.target.closest(".about-hobby-stage")) return;
      hide();
    });
  };

  if (canHoverMq.matches) {
    words.forEach((word) => {
      const id = word.dataset.hobby;
      if (!id) return;
      const hover = createHoverController();
      bindHoverAction(word, {
        focus: true,
        onEnter: () => {
          if (narrowMq.matches) return;
          hover.begin(
            () => ({ id }),
            () => show(id)
          );
        },
        onLeave: () => {
          if (narrowMq.matches) return;
          hover.end(() => {
            if (active === id) hide();
          });
        },
      });
    });
  }
  bindTap();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAboutHobbies);
} else {
  initAboutHobbies();
}
