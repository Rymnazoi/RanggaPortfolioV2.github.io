/**
 * VOX static: re-rolls the seed of the noise filters marked data-animated a few times a second so
 * edges boil like analog static. All filters
 * (animated or fixed) have their strength scale with the artboard
 * unit so the effect looks the same on every screen size.
 */
(function () {
  "use strict";

  const FRAME_MS = 100; // about 10 noise frames per second

  function startVoxStatic(root) {
    const noises = Array.from(root.querySelectorAll("feTurbulence[data-freq]"));
    const animated = noises.filter((noise) => noise.hasAttribute("data-animated"));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;

    /** Keep the noise grain and displacement proportional to the artboard. */
    function applyScale() {
      const u = window.unitInPixels();
      noises.forEach((noise) => {
        const displace = noise.nextElementSibling;
        noise.setAttribute("baseFrequency", (Number(noise.dataset.freq) / u).toFixed(4));
        displace.setAttribute("scale", (Number(displace.dataset.scale) * u).toFixed(2));
      });
    }

    function reroll() {
      const seed = String(1 + Math.floor(Math.random() * 999));
      animated.forEach((noise) => noise.setAttribute("seed", seed));
    }

    function start() {
      window.clearInterval(timer);
      if (reducedMotion.matches || document.hidden) return;
      timer = window.setInterval(reroll, FRAME_MS);
    }

    applyScale();
    start();
    window.addEventListener("resize", applyScale);
    document.addEventListener("visibilitychange", start);
    reducedMotion.addEventListener("change", start);
  }

  window.startVoxStatic = startVoxStatic;
})();
