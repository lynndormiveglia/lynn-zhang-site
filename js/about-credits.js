(() => {
  const root = document.querySelector(".about-credits");
  const button = root && root.querySelector(".about-credits-btn");
  const panel = document.getElementById("about-credits-panel");
  if (!root || !button || !panel) return;

  const isOpen = () => button.getAttribute("aria-expanded") === "true";

  /** Keep the panel in the margin column, ending before the biography. */
  const fitColumn = () => {
    const bio = document.querySelector(".about-page-intro");
    if (!bio) return;
    const gap = 16;
    const left = root.getBoundingClientRect().left;
    const limit = bio.getBoundingClientRect().left - gap;
    const beside = Math.max(0, Math.round(limit - left));
    root.style.setProperty("--credits-col", `${Math.max(beside, 44)}px`);
    root.style.setProperty("--credits-panel", `${beside}px`);
  };

  const setOpen = (open) => {
    button.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open;
    fitColumn();
  };

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(!isOpen());
  });

  document.addEventListener("click", (event) => {
    if (!isOpen()) return;
    if (root.contains(event.target)) return;
    setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (!isOpen() || event.key !== "Escape") return;
    setOpen(false);
    button.focus();
  });

  fitColumn();
  window.addEventListener("resize", fitColumn, { passive: true });
  if (document.fonts?.ready) document.fonts.ready.then(fitColumn);
})();
