(() => {
  const root = document.querySelector(".about-credits");
  const button = root && root.querySelector(".about-credits-btn");
  const panel = document.getElementById("about-credits-panel");
  if (!root || !button || !panel) return;

  const isOpen = () => button.getAttribute("aria-expanded") === "true";

  const compactMq = window.matchMedia("(max-width: 820px)");

  /** Desktop: margin column beside the biography. Phone/tablet: room below it. */
  const fitColumn = () => {
    const bio = document.querySelector(".about-page-intro");
    if (!bio) return;
    if (compactMq.matches) {
      const gap = 12;
      const bioBottom = bio.getBoundingClientRect().bottom;
      const btnTop = button.getBoundingClientRect().top;
      const room = Math.round(btnTop - bioBottom - gap);
      root.style.setProperty("--credits-col", "44px");
      root.style.setProperty("--credits-room", `${Math.max(room, 0)}px`);
      return;
    }
    root.style.removeProperty("--credits-room");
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
  window.addEventListener("scroll", fitColumn, { passive: true });
  if (compactMq.addEventListener) compactMq.addEventListener("change", fitColumn);
  if (document.fonts?.ready) document.fonts.ready.then(fitColumn);
})();
