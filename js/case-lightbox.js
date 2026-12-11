/**
 * Shared case-study image lightbox.
 * Tiles: button.case-lightbox-tile[data-lightbox-src][data-lightbox-caption][data-lightbox-alt]
 * Grouped by nearest [data-lightbox-gallery] ancestor (or document).
 */
(function initCaseLightbox() {
  const tiles = Array.from(
    document.querySelectorAll("button.case-lightbox-tile[data-lightbox-src]")
  );
  if (!tiles.length) return;

  const groups = new Map();
  tiles.forEach((tile) => {
    const root = tile.closest("[data-lightbox-gallery]") || document.body;
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(tile);
  });

  const overlay = document.createElement("div");
  overlay.className = "case-lightbox";
  overlay.setAttribute("hidden", "");
  overlay.innerHTML = `
    <button type="button" class="case-lightbox-close" aria-label="Close image">×</button>
    <button type="button" class="case-lightbox-prev" aria-label="Previous image">‹</button>
    <button type="button" class="case-lightbox-next" aria-label="Next image">›</button>
    <div class="case-lightbox-dialog" role="dialog" aria-modal="true" aria-labelledby="case-lightbox-caption" tabindex="-1">
      <figure class="case-lightbox-figure">
        <img class="case-lightbox-img" alt="" />
        <figcaption id="case-lightbox-caption" class="case-lightbox-caption"></figcaption>
      </figure>
    </div>
  `;
  document.body.appendChild(overlay);

  const dialog = overlay.querySelector(".case-lightbox-dialog");
  const img = overlay.querySelector(".case-lightbox-img");
  const caption = overlay.querySelector(".case-lightbox-caption");
  const btnClose = overlay.querySelector(".case-lightbox-close");
  const btnPrev = overlay.querySelector(".case-lightbox-prev");
  const btnNext = overlay.querySelector(".case-lightbox-next");

  let activeGroup = [];
  let index = 0;
  let lastFocus = null;
  let open = false;

  const focusables = () =>
    [btnClose, btnPrev, btnNext, dialog].filter(
      (el) => el && !el.hasAttribute("disabled")
    );

  function show(i) {
    index = (i + activeGroup.length) % activeGroup.length;
    const tile = activeGroup[index];
    const src = tile.getAttribute("data-lightbox-src");
    const alt = tile.getAttribute("data-lightbox-alt") || "";
    const label =
      tile.getAttribute("data-lightbox-caption") ||
      (tile.querySelector(".case-study-shot-caption") || {}).textContent ||
      "";
    img.src = src;
    img.alt = alt;
    caption.textContent = (label || "").trim();
  }

  function trapFocus(e) {
    if (!open || e.key !== "Tab") return;
    const nodes = focusables();
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function close() {
    if (!open) return;
    open = false;
    overlay.classList.remove("is-open");
    overlay.setAttribute("hidden", "");
    document.body.classList.remove("case-lightbox-open");
    document.removeEventListener("keydown", onKey);
    if (lastFocus && typeof lastFocus.focus === "function") {
      lastFocus.focus();
    }
    lastFocus = null;
  }

  function onKey(e) {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      show(index - 1);
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      show(index + 1);
      return;
    }
    trapFocus(e);
  }

  function openAt(tile) {
    const root = tile.closest("[data-lightbox-gallery]") || document.body;
    activeGroup = groups.get(root) || [tile];
    const i = activeGroup.indexOf(tile);
    lastFocus = tile;
    open = true;
    show(i < 0 ? 0 : i);
    overlay.removeAttribute("hidden");
    overlay.classList.add("is-open");
    document.body.classList.add("case-lightbox-open");
    document.addEventListener("keydown", onKey);
    btnClose.focus();
  }

  tiles.forEach((tile) => {
    tile.addEventListener("click", () => openAt(tile));
  });

  btnClose.addEventListener("click", close);
  btnPrev.addEventListener("click", () => show(index - 1));
  btnNext.addEventListener("click", () => show(index + 1));
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
})();
