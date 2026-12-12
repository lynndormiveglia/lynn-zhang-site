/* Load Instagram's one official embed script only when a post approaches the viewport.
   TikTok uses its official player iframe with native loading="lazy". */
(function () {
  const media = Array.from(
    document.querySelectorAll(".page-shein .shein-media-card__player--ig")
  );
  if (!media.length) return;
  let initiated = false;
  function init() {
    if (initiated) return;
    initiated = true;
    if (window.instgrm && window.instgrm.Embeds) {
      window.instgrm.Embeds.process();
      return;
    }
    if (document.querySelector("script[data-shein-instagram-embed]")) return;
    const script = document.createElement("script");
    script.src = "https://www.instagram.com/embed.js";
    script.async = true;
    script.dataset.sheinInstagramEmbed = "true";
    script.onload = function () {
      if (window.instgrm && window.instgrm.Embeds) window.instgrm.Embeds.process();
    };
    document.body.appendChild(script);
  }
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      function (entries) {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          init();
        }
      },
      { rootMargin: "900px 0px" }
    );
    media.forEach((el) => observer.observe(el));
  } else {
    init();
  }
})();
