document.querySelectorAll("[data-draggable]").forEach(window.makeDraggable);
window.startVoxStatic(document.querySelector(".vox-defs"));

window.startSmokeLine(document.querySelector(".line"), {
  tile: window.CURVY_LINE_TILE,
  tileWidth: 1600,
  tileHeight: 360,
  loopSeconds: 16,
  // the yellow-to-orange colour axis: 135deg, running from x 593.5 to x 1526.7
  gradient: { dir: [1, 1], from: [593.5, 0], to: [1526.7, 0] },
  colors: ["#f4f08b", "#f27419"],
});

// the drifting clouds keep changing shape as they go
["a", "b", "c"].forEach((name) => {
  window.startCloudMorph(document.querySelector(`.cloud--${name}`), {
    tex: window.HOME_CLOUD_TEX[name],
    amp: 0.04,
    billow: 0.12,
    freq: 2,
    speed: 0.12,
  });
});
