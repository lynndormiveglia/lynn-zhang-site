(() => {
  const lane = document.querySelector(".hero-mascot-lane");
  const viewer = document.querySelector("model-viewer.hero-mascot");
  if (!lane || !viewer) return;

  const reduceMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const applyMotionPreference = () => {
    if (reduceMotion()) {
      lane.classList.add("is-reduced-motion");
      // Prefer a calm idle clip when walking should not run
      if (viewer.availableAnimations?.includes("Idle_15")) {
        viewer.animationName = "Idle_15";
      } else if (viewer.availableAnimations?.includes("Idle_3")) {
        viewer.animationName = "Idle_3";
      }
      if (typeof viewer.pause === "function") {
        // Keep a still frame if the viewer supports pause after load
        viewer.addEventListener(
          "load",
          () => {
            try {
              viewer.pause();
            } catch (_) {
              /* ignore */
            }
          },
          { once: true }
        );
      }
    } else {
      lane.classList.remove("is-reduced-motion");
      viewer.animationName = "Casual_Walk";
      if (typeof viewer.play === "function") {
        try {
          viewer.play();
        } catch (_) {
          /* ignore */
        }
      }
    }
  };

  if (viewer.loaded) {
    applyMotionPreference();
  } else {
    viewer.addEventListener("load", applyMotionPreference, { once: true });
  }

  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onChange = () => applyMotionPreference();
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", onChange);
  } else if (typeof mq.addListener === "function") {
    mq.addListener(onChange);
  }
})();
