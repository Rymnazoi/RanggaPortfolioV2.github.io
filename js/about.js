/**
 * About page behaviour: the flowing line and the two shape-shifting clouds
 * (the portrait's bubbles and the text cloud).
 */
(function () {
  "use strict";

  // ---- curvy line ----------------------------------------------------------
  const line = document.querySelector(".line");
  const smoke = window.startSmokeLine(line, {
    tile: window.ABOUT_LINE_TILE,
    tileWidth: 1600,
    tileHeight: 361,
    loopSeconds: 18,
    // the pink-red to violet colour axis runs from the top right down to the bottom left
    gradient: { dir: [-427.82, 597.78], from: [908.06, -16.57], to: [480.24, 581.21] },
    colors: ["#f93a53", "#c37ae4"],
  });
  if (!smoke) {
    // no WebGL: slide the plain shape instead
    line.style.setProperty("--line-mask", `url("${window.ABOUT_LINE_TILE}")`);
    line.classList.add("line--css");
  }

  // ---- clouds that change shape -------------------------------------------
  // the portrait itself and the name banner stay still (the weight picture); only the bubbles move
  window.startCloudMorph(document.querySelector(".me"), {
    tex: window.CLOUD_TEX.me,
    weight: window.CLOUD_TEX.meWeight,
    amp: 0.05,
    billow: 0.16,
    freq: 2.4,
    speed: 0.1,
  });
  window.startCloudMorph(document.querySelector(".card"), {
    tex: window.CLOUD_TEX.union,
    amp: 0.035,
    billow: 0.1,
    freq: 2,
    speed: 0.09,
  });
})();
