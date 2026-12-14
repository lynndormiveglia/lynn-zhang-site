(() => {
  const DURATION_MS = 780;
  const REDUCED_MS = 120;
  // Matches site --ease: cubic-bezier(0.22, 1, 0.36, 1)
  const EASE = [0.22, 1, 0.36, 1];
  const WHEEL_INTENT = 72;
  const HALF = 0.5;

  const reduceMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const reveal = () => {
    document.querySelectorAll("[data-reveal]").forEach((el) => {
      el.classList.add("is-in");
    });
  };

  /** Cubic-bezier unit easing (x1,y1,x2,y2) → ease(t) in [0,1] */
  const cubicBezier = (x1, y1, x2, y2) => {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;

    const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
    const sampleY = (t) => ((ay * t + by) * t + cy) * t;
    const sampleDX = (t) => (3 * ax * t + 2 * bx) * t + cx;

    const solveT = (x) => {
      let t = x;
      for (let i = 0; i < 8; i += 1) {
        const xEst = sampleX(t) - x;
        const d = sampleDX(t);
        if (Math.abs(xEst) < 1e-6 || Math.abs(d) < 1e-6) break;
        t -= xEst / d;
      }
      return t;
    };

    return (t) => {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      return sampleY(solveT(t));
    };
  };

  const ease = cubicBezier(...EASE);

  const initSnap = () => {
    const panels = Array.from(document.querySelectorAll(".snap-panel"));
    if (panels.length < 2) return;

    let locked = false;
    let animating = false;
    let wheelAcc = 0;
    let wheelResetTimer = 0;
    let raf = 0;

    const panelTop = (el) =>
      Math.round(el.getBoundingClientRect().top + window.scrollY);

    const nearestIndex = () => {
      const y = window.scrollY;
      let best = 0;
      let bestDist = Infinity;
      panels.forEach((el, i) => {
        const d = Math.abs(panelTop(el) - y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      return best;
    };

    const lock = () => {
      locked = true;
      document.documentElement.classList.add("snap-locked");
    };

    const unlock = () => {
      locked = false;
      document.documentElement.classList.remove("snap-locked");
    };

    const animateTo = (index) => {
      const target = panels[Math.max(0, Math.min(panels.length - 1, index))];
      if (!target) return;

      const startY = window.scrollY;
      const endY = panelTop(target);
      const dist = endY - startY;
      if (Math.abs(dist) < 2) {
        unlock();
        animating = false;
        return;
      }

      if (raf) cancelAnimationFrame(raf);
      animating = true;
      lock();
      wheelAcc = 0;

      const duration = reduceMotion() ? REDUCED_MS : DURATION_MS;
      const t0 = performance.now();

      const tick = (now) => {
        const raw = Math.min(1, (now - t0) / duration);
        const p = reduceMotion() ? raw : ease(raw);
        window.scrollTo(0, startY + dist * p);
        if (raw < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          window.scrollTo(0, endY);
          raf = 0;
          animating = false;
          unlock();
        }
      };

      raf = requestAnimationFrame(tick);
    };

    const go = (dir) => {
      if (animating || locked) return;
      const i = nearestIndex();
      const next = i + dir;
      if (next < 0 || next >= panels.length) return;
      animateTo(next);
    };

    /* Homepage ≤820 scrolls naturally. Other pages are unchanged. */
    const skipSnap = () =>
      document.body.classList.contains("page-home") &&
      window.matchMedia("(max-width: 820px)").matches;

    const onWheel = (e) => {
      if (skipSnap()) return;
      if (animating || locked) {
        e.preventDefault();
        return;
      }

      // Only intercept while near the two fold panels
      const y = window.scrollY;
      const tops = panels.map(panelTop);
      const lastTop = tops[tops.length - 1];
      if (y > lastTop + window.innerHeight * 0.15) return;

      const dy = e.deltaY;
      if (Math.abs(dy) < 1) return;

      e.preventDefault();
      wheelAcc += dy;
      window.clearTimeout(wheelResetTimer);
      wheelResetTimer = window.setTimeout(() => {
        wheelAcc = 0;
      }, 180);

      const i = nearestIndex();
      const cur = tops[i];
      const midNext =
        i < tops.length - 1 ? (cur + tops[i + 1]) / 2 : cur + window.innerHeight;
      const midPrev = i > 0 ? (tops[i - 1] + cur) / 2 : cur;

      const pastHalfDown = dy > 0 && y - cur > (midNext - cur) * HALF;
      const pastHalfUp = dy < 0 && cur - y > (cur - midPrev) * HALF;
      const intentDown = wheelAcc > WHEEL_INTENT;
      const intentUp = wheelAcc < -WHEEL_INTENT;

      if ((intentDown || pastHalfDown) && i < panels.length - 1) {
        animateTo(i + 1);
      } else if ((intentUp || pastHalfUp) && i > 0) {
        animateTo(i - 1);
      }
    };

    const onKey = (e) => {
      if (skipSnap()) return;
      if (animating || locked) {
        if (
          ["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Spacebar"].includes(
            e.key
          )
        ) {
          e.preventDefault();
        }
        return;
      }

      const tag = (e.target && e.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;

      if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === "Home") {
        e.preventDefault();
        animateTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        animateTo(panels.length - 1);
      }
    };

    // Nav / in-page links → snap panels (hero / work / about)
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.addEventListener("click", (e) => {
        if (skipSnap()) return;
        const href = a.getAttribute("href");
        if (!href || href === "#") return;

        let idx = -1;
        if (href === "#top") {
          idx = 0;
        } else {
          const target = document.querySelector(href);
          if (!target) return;
          // Contact lives in the about snap panel (same viewport as About me)
          const panel = target.classList.contains("snap-panel")
            ? target
            : target.closest(".snap-panel");
          if (!panel) return;
          idx = panels.indexOf(panel);
        }
        if (idx < 0) return;
        e.preventDefault();
        animateTo(idx);
      });
    });

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey, { passive: false });
  };

  const initBlogCarousel = () => {
    document.querySelectorAll("[data-blog-carousel]").forEach((root) => {
      const viewport = root.querySelector(".blog-carousel-viewport");
      const track = root.querySelector(".blog-carousel-track");
      const slides = Array.from(root.querySelectorAll(".blog-carousel-slide"));
      const prev = root.querySelector("[data-carousel-prev]");
      const next = root.querySelector("[data-carousel-next]");
      if (!track || slides.length < 2) return;

      let index = 0;

      const syncFrameToActive = () => {
        if (!viewport) return;
        const active = slides[index];
        const img = active?.querySelector("img");
        const width = viewport.clientWidth || root.clientWidth;
        if (!width) return;

        if (img) {
          const apply = () => {
            if (img.naturalWidth > 0) {
              viewport.style.height = `${(width * img.naturalHeight) / img.naturalWidth}px`;
            } else {
              viewport.style.height = `${img.offsetHeight || width}px`;
            }
          };
          if (img.complete && img.naturalWidth > 0) apply();
          else img.addEventListener("load", apply, { once: true });
          return;
        }

        // Placeholder slide: square frame
        viewport.style.height = `${width}px`;
      };

      const go = (i) => {
        index = (i + slides.length) % slides.length;
        track.style.transform = `translateX(-${index * 100}%)`;
        slides.forEach((s, n) => {
          s.classList.toggle("is-active", n === index);
        });
        syncFrameToActive();
      };

      prev?.addEventListener("click", () => go(index - 1));
      next?.addEventListener("click", () => go(index + 1));
      window.addEventListener("resize", syncFrameToActive);
      go(0);
    });
  };

  /**
   * Pin .focus-lines so:
   * - left edge = nav “work” link left edge
   * - bottom edge = Curiosity ⨯ Commercial Thinking bottom
   */
  const alignFocusLinesToWork = () => {
    const lines = document.querySelector(".focus-lines");
    const work = document.querySelector('.hanging-nav nav a[href*="work"]');
    const valueInner = document.querySelector(".value-inner");
    const curiosity = document.querySelector(".pillar-roll--longest");
    if (!lines || !work || !valueInner) return;

    if (window.matchMedia("(max-width: 820px)").matches) {
      lines.classList.remove("is-pinned");
      lines.style.removeProperty("--focus-left");
      lines.style.removeProperty("--focus-bottom");
      return;
    }

    const workBox = work.getBoundingClientRect();
    const innerBox = valueInner.getBoundingClientRect();
    const anchor = curiosity || document.querySelector(".pillars");
    const anchorBox = anchor
      ? anchor.getBoundingClientRect()
      : innerBox;

    const left = Math.round(workBox.left - innerBox.left);
    const bottom = Math.round(innerBox.bottom - anchorBox.bottom);

    lines.classList.add("is-pinned");
    lines.style.setProperty("--focus-left", `${left}px`);
    lines.style.setProperty("--focus-bottom", `${bottom}px`);
  };

  const initMobileNav = () => {
    const header = document.querySelector(".hanging-nav");
    const toggle = document.querySelector(".nav-toggle");
    const nav = header?.querySelector("nav");
    if (!header || !toggle || !nav) return;

    const setOpen = (open) => {
      header.classList.toggle("is-nav-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    };

    toggle.addEventListener("click", () => {
      setOpen(!header.classList.contains("is-nav-open"));
    });

    nav.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => setOpen(false));
    });

    const mq = window.matchMedia("(max-width: 560px)");
    const onBreak = () => {
      if (!mq.matches) setOpen(false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onBreak);
    else mq.addListener(onBreak);
  };

  /** Pillars: desktop CSS hover fade; touch tap toggle; keyboard Enter/Space; one open at a time. */
  const initPillarRollTap = () => {
    const rolls = Array.from(document.querySelectorAll(".pillar-roll"));
    if (!rolls.length) return;

    const canHoverMq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const mobileHome = () =>
      document.body.classList.contains("page-home") &&
      window.matchMedia("(max-width: 820px)").matches;
    const setExpanded = (roll, open) => {
      roll.classList.toggle("is-open", open);
      roll.setAttribute("aria-expanded", open ? "true" : "false");
      const desc = roll.querySelector(".pillar-roll-desc");
      if (desc) desc.setAttribute("aria-hidden", open ? "false" : "true");
    };
    const closeAll = () => rolls.forEach((roll) => setExpanded(roll, false));

    rolls.forEach((roll) => {
      if (!roll.hasAttribute("role")) roll.setAttribute("role", "button");
      setExpanded(roll, false);

      roll.addEventListener("click", (e) => {
        if (canHoverMq.matches && !mobileHome()) return; /* desktop uses hover */
        e.preventDefault();
        e.stopPropagation();
        const wasOpen = roll.classList.contains("is-open");
        closeAll();
        if (!wasOpen) setExpanded(roll, true);
      });

      roll.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        const wasOpen = roll.classList.contains("is-open");
        closeAll();
        if (!wasOpen) setExpanded(roll, true);
      });

      /* Desktop: hovering a block clears any keyboard-held open on siblings */
      roll.addEventListener("mouseenter", () => {
        if (!canHoverMq.matches || mobileHome()) return;
        rolls.forEach((other) => {
          if (other !== roll) setExpanded(other, false);
        });
      });

      roll.addEventListener("mouseleave", () => {
        if (!canHoverMq.matches || mobileHome()) return;
        setExpanded(roll, false);
      });
    });

    document.addEventListener("click", (e) => {
      if (canHoverMq.matches && !mobileHome()) return;
      if (e.target.closest(".pillar-roll")) return;
      closeAll();
    });

    const onHoverCapability = () => {
      if (canHoverMq.matches) closeAll();
    };
    if (canHoverMq.addEventListener) {
      canHoverMq.addEventListener("change", onHoverCapability);
    } else if (canHoverMq.addListener) {
      canHoverMq.addListener(onHoverCapability);
    }
  };

  /** Homepage only: dismissible “Best viewed on desktop” for touch / narrow. */
  const initDesktopViewNote = () => {
    const note = document.getElementById("desktop-view-note");
    if (!note) return;

    const KEY = "lynn-desktop-view-note-dismissed";
    const touchOrNarrow = () =>
      window.matchMedia("(hover: none), (pointer: coarse), (max-width: 820px)")
        .matches;

    const sync = () => {
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(KEY) === "1";
      } catch (_) {
        /* private mode */
      }
      note.classList.toggle("is-visible", touchOrNarrow() && !dismissed);
      note.hidden = !note.classList.contains("is-visible");
    };

    const dismissBtn = note.querySelector(".desktop-view-note-dismiss");
    dismissBtn?.addEventListener("click", () => {
      try {
        localStorage.setItem(KEY, "1");
      } catch (_) {
        /* ignore */
      }
      note.classList.remove("is-visible");
      note.hidden = true;
    });

    sync();
    window.addEventListener("resize", sync, { passive: true });
  };

  /**
   * Phone hero height is the resting screen, not the viewport after the
   * browser bar hides. Width changes (rotation) relock it. Height-only
   * changes during scroll do not, so the gap above Art × Science stays put.
   */
  let heroLockWidth = 0;
  const lockHeroScreen = () => {
    if (!document.body.classList.contains("page-home")) return;
    const narrow = window.matchMedia("(max-width: 820px)").matches;
    if (!narrow) {
      document.body.style.removeProperty("--hero-screen");
      document.body.style.removeProperty("--hero-shift");
      document.body.style.removeProperty("--hero-value-pad");
      heroLockWidth = 0;
      return;
    }
    const width = window.innerWidth;
    if (heroLockWidth && Math.abs(width - heroLockWidth) < 40) return;
    heroLockWidth = width;

    const media = document.querySelector(".hero-media");
    const valueInner = document.querySelector(".value-inner");
    if (media) {
      document.body.style.removeProperty("--hero-shift");
      document.body.style.setProperty("--hero-shift", getComputedStyle(media).marginTop);
    }
    if (valueInner) {
      document.body.style.removeProperty("--hero-value-pad");
      document.body.style.setProperty(
        "--hero-value-pad",
        getComputedStyle(valueInner).paddingBottom
      );
    }
    document.body.style.setProperty("--hero-screen", `${Math.round(window.innerHeight)}px`);
  };

  /** Fixed nav height so the phone hero can fill one screen under the bar. */
  const syncHomeHeaderHeight = () => {
    if (!document.body.classList.contains("page-home")) return;
    if (!window.matchMedia("(max-width: 820px)").matches) {
      document.body.style.removeProperty("--header-height");
      return;
    }
    const header = document.querySelector(".hanging-nav");
    if (!header || header.classList.contains("is-nav-open")) return;
    const h = Math.round(header.getBoundingClientRect().height);
    if (h > 0) document.body.style.setProperty("--header-height", `${h}px`);
  };

  const boot = () => {
    reveal();
    syncHomeHeaderHeight();
    lockHeroScreen();
    initSnap();
    initBlogCarousel();
    initMobileNav();
    initPillarRollTap();
    initDesktopViewNote();
    // Hobby hover photos live in js/about-hobbies.js (shared hover-revert)

    const runAlign = () => alignFocusLinesToWork();
    runAlign();
    requestAnimationFrame(() => {
      runAlign();
      requestAnimationFrame(runAlign);
    });
    window.addEventListener("resize", runAlign);
    window.addEventListener("resize", syncHomeHeaderHeight, { passive: true });
    window.addEventListener("resize", lockHeroScreen, { passive: true });
    if (document.fonts?.ready) document.fonts.ready.then(runAlign);

    const valueInner = document.querySelector(".value-inner");
    if (valueInner) {
      valueInner.addEventListener("transitionend", runAlign);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      requestAnimationFrame(boot);
    });
  } else {
    requestAnimationFrame(boot);
  }
})();
