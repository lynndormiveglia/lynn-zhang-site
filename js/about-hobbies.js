/**
 * Homepage About me — hobby word underlines show activity photos.
 * Hover/focus uses the shared hover-revert contract: leave/blur hides immediately.
 * Desktop (>820px): stage sits just right of the paragraph (viewport-scaled gap).
 * Phone and tablet (≤820px): tap toggles a photo in the space to the right of
 * the portrait. Its height never exceeds the portrait (ResizeObserver).
 * Mini Lynn may overlap on desktop — only shrink a photo if it would leave the viewport.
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
  const photo = document.querySelector(".about-photo");
  const row = document.querySelector(".about-body");
  const fineHoverMq = window.matchMedia("(hover: hover) and (pointer: fine)");
  const compactMq = window.matchMedia("(max-width: 820px)");
  const desktopHover = () => fineHoverMq.matches && !compactMq.matches;
  let active = "";

  /**
   * Desktop: center anchor = paragraph right edge + ~169px gap @1024
   * (scales with viewport; 30% above the prior ~130px gap). Stage uses
   * translate(-50%, -50%) so photos of different widths share that center.
   * Cap half-width so the photo doesn’t leave the viewport.
   * Compact widths leave placement to CSS (right of the portrait).
   */
  const placeStage = () => {
    if (compactMq.matches || !copy || !inner) {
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

  /** Floor so a hobby image is never taller than the portrait box. */
  const measurePortrait = () => {
    if (!photo || !row) return;
    const h = photo.getBoundingClientRect().height;
    if (h > 0) {
      const px = `${Math.floor(h)}px`;
      row.style.setProperty("--about-portrait-h", px);
      stage.style.setProperty("--about-portrait-h", px);
    }
  };

  const show = (id) => {
    if (!id) return;
    active = id;
    measurePortrait();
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
  measurePortrait();
  window.addEventListener("resize", placeStage, { passive: true });
  window.addEventListener("resize", measurePortrait, { passive: true });
  window.addEventListener("scroll", placeStage, { passive: true });
  if (photo) {
    photo.addEventListener("load", measurePortrait);
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measurePortrait);
      ro.observe(photo);
    }
  }
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      placeStage();
      measurePortrait();
    });
  }

  let wasDesktop = desktopHover();
  const onMode = () => {
    const now = desktopHover();
    if (now !== wasDesktop) {
      hide();
      wasDesktop = now;
    }
    placeStage();
    measurePortrait();
  };
  if (compactMq.addEventListener) compactMq.addEventListener("change", onMode);
  else if (compactMq.addListener) compactMq.addListener(onMode);
  if (fineHoverMq.addEventListener) {
    fineHoverMq.addEventListener("change", onMode);
  } else if (fineHoverMq.addListener) {
    fineHoverMq.addListener(onMode);
  }

  words.forEach((word) => {
    const id = word.dataset.hobby;
    if (!id) return;
    const hover = createHoverController();
    bindHoverAction(word, {
      focus: true,
      onEnter: () => {
        if (!desktopHover()) return;
        hover.begin(
          () => ({ id }),
          () => show(id)
        );
      },
      onLeave: () => {
        if (!desktopHover()) return;
        hover.end(() => {
          if (active === id) hide();
        });
      },
    });
    word.addEventListener("click", (e) => {
      if (desktopHover()) return;
      e.preventDefault();
      e.stopPropagation();
      if (active === id) hide();
      else show(id);
    });
  });

  document.addEventListener("click", (e) => {
    if (desktopHover() || !active) return;
    if (e.target.closest(".about-hobby")) return;
    if (e.target.closest(".about-hobby-stage")) return;
    hide();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAboutHobbies);
} else {
  initAboutHobbies();
}
