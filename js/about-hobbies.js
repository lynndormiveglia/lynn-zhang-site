/**
 * Homepage About me — hobby word underlines show activity photos.
 * Hover/focus uses the shared hover-revert contract: leave/blur hides immediately.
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
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)")
    .matches;
  let active = "";

  const show = (id) => {
    if (!id) return;
    active = id;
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
