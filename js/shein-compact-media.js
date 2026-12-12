/* Accessible on-demand official embeds. No duplicate native Instagram footer in grid. */
(() => {
  const modal = document.getElementById("shein-media-modal");
  if (!modal) return;
  const body = modal.querySelector(".shein-modal__content");
  const ttl = modal.querySelector(".shein-modal__header strong");
  const link = modal.querySelector(".shein-modal__foot a");
  let lastFocus = null;

  function close() {
    modal.hidden = true;
    body.replaceChildren();
    document.documentElement.style.overflow = "";
    lastFocus?.focus();
  }

  function openMedia(btn) {
    lastFocus = btn;
    const kind = btn.dataset.kind;
    const url = btn.dataset.url;
    const title = btn.dataset.title || "Creator content";
    ttl.textContent = title;
    link.href = url;
    body.replaceChildren();
    if (kind === "tiktok") {
      const f = document.createElement("iframe");
      const m = url.match(/\/video\/(\d+)/);
      if (!m) return;
      f.src =
        "https://www.tiktok.com/player/v1/" +
        m[1] +
        "?description=0&music_info=0&controls=1";
      f.allow =
        "autoplay; encrypted-media; fullscreen; picture-in-picture; web-share";
      f.allowFullscreen = true;
      f.title = title;
      body.append(f);
    } else if (kind === "instagram") {
      const b = document.createElement("blockquote");
      b.className = "instagram-media";
      b.dataset.instgrmPermalink = url;
      b.dataset.instgrmVersion = "14";
      const fallback = document.createElement("a");
      fallback.href = url;
      fallback.target = "_blank";
      fallback.rel = "noopener noreferrer";
      fallback.textContent = "Open this post on Instagram";
      b.append(fallback);
      body.append(b);
      const process = () => window.instgrm?.Embeds?.process();
      if (window.instgrm?.Embeds) process();
      else if (!document.querySelector("script[data-shein-instagram-script]")) {
        const s = document.createElement("script");
        s.src = "https://www.instagram.com/embed.js";
        s.async = true;
        s.dataset.sheinInstagramScript = "true";
        s.onload = process;
        document.body.append(s);
      }
    }
    modal.hidden = false;
    document.documentElement.style.overflow = "hidden";
    modal.querySelector(".shein-modal__close").focus();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-shein-play]");
    if (b) {
      e.preventDefault();
      openMedia(b);
    } else if (e.target === modal || e.target.closest("button[data-shein-close]")) {
      close();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "Tab") {
      const focusable = Array.from(
        modal.querySelectorAll("button,a[href]")
      ).filter((x) => x.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
})();
