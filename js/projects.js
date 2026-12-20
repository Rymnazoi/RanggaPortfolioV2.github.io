/**
 * Projects page behaviour.
 *  - starts the smoke-flow line
 *  - a click on a card zooms it to the centre of the screen over a blurred
 *    backdrop; a second click (or the backdrop, or Esc) zooms it back to where it was
 */
(function () {
  "use strict";

  // ---- curvy line ----------------------------------------------------------
  const line = document.querySelector(".line");
  const smoke = window.startSmokeLine(line, {
    tile: window.PROJECTS_LINE_TILE,
    tileWidth: 1600,
    tileHeight: 351,
    loopSeconds: 16,
    // the yellow-to-orange colour axis runs bottom-left to top-right (45deg)
    gradient: { dir: [1, -1], from: [788.64, 371.84], to: [1255.16, -94.67] },
    colors: ["#f4f08b", "#f27419"],
  });
  if (!smoke) {
    // no WebGL: slide the plain shape instead
    line.style.setProperty("--line-mask", `url("${window.PROJECTS_LINE_TILE}")`);
    line.classList.add("line--css");
  }

  // ---- card zoom -----------------------------------------------------------
  const FIT_WIDTH = 0.92; // share of the screen the opened card may fill
  const FIT_HEIGHT = 0.92;

  const cards = Array.from(document.querySelectorAll(".card"));
  const shade = document.querySelector(".shade");
  const outside = document.querySelectorAll(".dock, .back");
  let opened = null;

  /** Work out how far and how much to move the card so it ends up centred and fitted. */
  function place(card) {
    // the box itself is never transformed while closed, so this is its resting rectangle
    const wasOpen = card.classList.contains("is-open");
    card.classList.remove("is-open");
    const saved = card.style.transition;
    card.style.transition = "none";
    const rect = card.getBoundingClientRect();
    const scale = Math.min((innerWidth * FIT_WIDTH) / rect.width, (innerHeight * FIT_HEIGHT) / rect.height);
    card.style.setProperty("--zs", scale.toFixed(4));
    card.style.setProperty("--zx", `${(innerWidth / 2 - (rect.left + rect.width / 2)).toFixed(1)}px`);
    card.style.setProperty("--zy", `${(innerHeight / 2 - (rect.top + rect.height / 2)).toFixed(1)}px`);
    card.getBoundingClientRect(); // commit the unchanged state before re-enabling transitions
    card.style.transition = saved;
    if (wasOpen) card.classList.add("is-open");
  }

  function setBlocked(blocked, except) {
    const targets = [...outside, ...cards.filter((card) => card !== except).map((card) => card.querySelector(".card__toggle"))];
    targets.forEach((el) => (blocked ? el.setAttribute("inert", "") : el.removeAttribute("inert")));
  }

  function setLabel(card, isOpen) {
    const button = card.querySelector(".card__toggle");
    const label = button.querySelector(".visually-hidden");
    const name = label.textContent.replace(/^(Open|Close) /, "");
    label.textContent = `${isOpen ? "Close" : "Open"} ${name}`;
    button.setAttribute("aria-expanded", String(isOpen));
  }

  function open(card) {
    if (opened) close();
    opened = card;
    place(card);
    card.classList.add("is-raised");
    card.getBoundingClientRect();
    card.classList.add("is-open");
    document.body.classList.add("has-open");
    setLabel(card, true);
    setBlocked(true, card);
    if (smoke) smoke.pause(); // nothing to animate behind the blur
  }

  function close() {
    if (!opened) return;
    const card = opened;
    opened = null;
    card.classList.remove("is-open");
    document.body.classList.remove("has-open");
    setLabel(card, false);
    setBlocked(false);
    if (smoke) smoke.resume();
    // stay above the neighbours until the card has landed back in place
    const lower = (event) => {
      if (event && event.propertyName !== "scale") return;
      card.classList.remove("is-raised");
      card.removeEventListener("transitionend", lower);
    };
    card.addEventListener("transitionend", lower);
    setTimeout(lower, 900);
    card.querySelector(".card__toggle").focus({ preventScroll: true });
  }

  cards.forEach((card) => {
    card.querySelector(".card__toggle").addEventListener("click", () => {
      if (opened === card) close();
      else open(card);
    });
  });
  shade.addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  window.addEventListener("resize", () => {
    if (opened) place(opened);
  });
})();
