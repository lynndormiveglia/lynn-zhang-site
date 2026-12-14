(() => {
  const root = document.querySelector(".about-credits");
  const button = root && root.querySelector(".about-credits-btn");
  const panel = document.getElementById("about-credits-panel");
  if (!root || !button || !panel) return;

  const setOpen = (open) => {
    button.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open;
  };

  const isOpen = () => button.getAttribute("aria-expanded") === "true";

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
})();
