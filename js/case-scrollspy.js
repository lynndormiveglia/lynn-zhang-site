/**
 * Case-study scrollspy rail — builds from .case-study h2 headings.
 * Overlay only; does not alter page layout.
 */
(function initCaseScrollspy() {
  const root = document.querySelector("main.case-study");
  if (!root) return;

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const wideEnough = window.matchMedia("(min-width: 901px)");

  const headings = Array.from(
    root.querySelectorAll("h2.case-study-h2, .case-study-section > h2")
  ).filter((h) => (h.textContent || "").trim().length);

  if (headings.length < 2) return;

  const slugify = (text) =>
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "section";

  const ensureId = (el, used) => {
    let id = el.id;
    if (!id) {
      const section = el.closest("section[id]");
      // Prefer a dedicated heading id when the section already has one
      // that another heading may also live under.
      id = slugify(el.textContent || "section");
      let base = id;
      let n = 2;
      while (used.has(id) || document.getElementById(id)) {
        id = `${base}-${n++}`;
      }
      el.id = id;
    }
    used.add(id);
    return id;
  };

  const used = new Set();
  const entries = headings.map((h) => {
    const id = ensureId(h, used);
    const label = (h.textContent || "").trim().replace(/\s+/g, " ");
    h.style.scrollMarginTop = "5.25rem";
    return { el: h, id, label };
  });

  let nav = null;
  let observer = null;
  let links = [];

  const setActive = (id) => {
    links.forEach((a) => {
      const on = a.dataset.target === id;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  };

  const build = () => {
    if (nav) {
      nav.remove();
      nav = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    links = [];

    if (!finePointer.matches || !wideEnough.matches) return;

    nav = document.createElement("nav");
    nav.className = "case-scrollspy";
    nav.setAttribute("aria-label", "On this page");

    entries.forEach(({ id, label }) => {
      const a = document.createElement("a");
      a.className = "case-scrollspy-item";
      a.href = `#${id}`;
      a.dataset.target = id;
      a.innerHTML =
        `<span class="case-scrollspy-label"></span>` +
        `<span class="case-scrollspy-mark" aria-hidden="true"></span>`;
      a.querySelector(".case-scrollspy-label").textContent = label;
      a.addEventListener("click", (e) => {
        const target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", `#${id}`);
        setActive(id);
      });
      nav.appendChild(a);
      links.push(a);
    });

    document.body.appendChild(nav);

    observer = new IntersectionObserver(
      (changes) => {
        // Pick the intersecting heading closest to the top third of the viewport
        const visible = changes
          .filter((c) => c.isIntersecting)
          .map((c) => ({
            id: c.target.id,
            top: c.boundingClientRect.top,
          }))
          .sort((a, b) => Math.abs(a.top - 120) - Math.abs(b.top - 120));

        if (visible[0]) setActive(visible[0].id);
      },
      {
        root: null,
        rootMargin: "-15% 0px -55% 0px",
        threshold: [0, 0.25, 0.6, 1],
      }
    );

    entries.forEach(({ el }) => observer.observe(el));

    // Initial active from hash or first heading
    const hash = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (hash && entries.some((e) => e.id === hash)) setActive(hash);
    else if (entries[0]) setActive(entries[0].id);
  };

  const onChange = () => build();
  if (finePointer.addEventListener) {
    finePointer.addEventListener("change", onChange);
    wideEnough.addEventListener("change", onChange);
  } else {
    finePointer.addListener(onChange);
    wideEnough.addListener(onChange);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build, { once: true });
  } else {
    build();
  }
})();
