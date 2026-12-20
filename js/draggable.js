/**
 * Drag, throw and wobble for floating stickers.
 *
 * Position offsets are stored in artboard units (CSS variables --dx / --dy) so
 * a dragged sticker keeps its place when the window is resized. The tilt (--rot,
 * in degrees) is driven by a spring: movement and the spot where the sticker was
 * grabbed set a target angle, and the sticker swings toward it with some
 * overshoot instead of snapping, then settles back to level once it stops.
 */
(function () {
  "use strict";

  // movement
  const FRICTION = 0.93; // velocity kept per 16ms frame while gliding
  const STOP_SPEED = 0.01; // artboard units per ms
  const BOUNCE = 0.5; // speed kept when a sticker hits the screen edge
  const MIN_VISIBLE = 0.25; // share of a sticker that must stay on screen
  const HOLD_DECAY = 120; // ms for held-still pointer speed to fade by 1/e

  // rotation spring (damping ratio is about 0.3: a soft, slightly bouncy swing)
  const STIFFNESS = 140; // per second squared
  const DAMPING = 7; // per second
  const LEAN = 34; // degrees of tilt per unit/ms of horizontal speed
  const SWING = 28; // degrees of extra tilt from dragging by a corner
  const MAX_TILT = 45; // degrees
  const REST_ANGLE = 0.05; // degrees, below this the spring is considered still

  let topZ = 50; // below the dock (1000), above the scene layers

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

  function makeDraggable(el) {
    let dx = 0;
    let dy = 0;
    let vx = 0; // artboard units per ms
    let vy = 0;
    let rot = 0; // degrees
    let rotSpeed = 0; // degrees per second
    let grabX = 0; // grab point, -1..1 from the sticker centre
    let grabY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastTime = 0;
    let frame = 0;
    let frameTime = 0;
    let pointerId = null;

    const render = () => {
      el.style.setProperty("--dx", dx.toFixed(2));
      el.style.setProperty("--dy", dy.toFixed(2));
      el.style.setProperty("--rot", rot.toFixed(2));
    };

    /** If too little of the sticker is on screen, push it back and bounce. */
    function keepOnScreen() {
      const rect = el.getBoundingClientRect();
      const u = window.unitInPixels();
      const minX = rect.width * MIN_VISIBLE;
      const minY = rect.height * MIN_VISIBLE;

      if (rect.right < minX) { dx += (minX - rect.right) / u; vx = Math.abs(vx) * BOUNCE; }
      if (rect.left > window.innerWidth - minX) { dx -= (rect.left - (window.innerWidth - minX)) / u; vx = -Math.abs(vx) * BOUNCE; }
      if (rect.bottom < minY) { dy += (minY - rect.bottom) / u; vy = Math.abs(vy) * BOUNCE; }
      if (rect.top > window.innerHeight - minY) { dy -= (rect.top - (window.innerHeight - minY)) / u; vy = -Math.abs(vy) * BOUNCE; }
    }

    /** The angle the spring is pulling toward, from the current velocity. */
    function targetAngle() {
      const lean = LEAN * vx;
      const swing = SWING * (grabX * vy - grabY * vx);
      return clamp(lean + swing, MAX_TILT);
    }

    /** One animation step: glide the position, then advance the rotation spring. */
    function step(now) {
      const dt = Math.min(now - frameTime, 50); // ms
      frameTime = now;
      const dragging = pointerId !== null;

      if (dragging) {
        // a pointer held still means the sticker is no longer moving
        const decay = Math.exp(-dt / HOLD_DECAY);
        vx *= decay;
        vy *= decay;
      } else {
        dx += vx * dt;
        dy += vy * dt;
        const decay = Math.pow(FRICTION, dt / 16);
        vx *= decay;
        vy *= decay;
        keepOnScreen();
      }

      // semi-implicit Euler in small sub-steps keeps the spring stable
      const seconds = dt / 1000;
      const sub = Math.max(1, Math.ceil(dt / 8));
      const h = seconds / sub;
      const target = prefersReducedMotion.matches ? 0 : targetAngle();
      for (let i = 0; i < sub; i += 1) {
        rotSpeed += (STIFFNESS * (target - rot) - DAMPING * rotSpeed) * h;
        rot += rotSpeed * h;
      }

      render();

      const moving = Math.hypot(vx, vy) > STOP_SPEED;
      const swinging = Math.abs(rot) > REST_ANGLE || Math.abs(rotSpeed) > 0.5;
      if (dragging || moving || swinging) {
        frame = requestAnimationFrame(step);
      } else {
        vx = 0;
        vy = 0;
        rot = 0;
        rotSpeed = 0;
        render();
        frame = 0;
      }
    }

    function run() {
      if (frame) return;
      frameTime = performance.now();
      frame = requestAnimationFrame(step);
    }

    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || pointerId !== null) return;
      pointerId = event.pointerId;
      el.setPointerCapture(pointerId);
      el.classList.add("is-dragging");
      el.style.zIndex = ++topZ;

      const rect = el.getBoundingClientRect();
      grabX = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2), 1);
      grabY = clamp((event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2), 1);

      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = event.timeStamp;
      vx = 0;
      vy = 0;
      run();
    });

    el.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId) return;
      const u = window.unitInPixels();
      const stepX = (event.clientX - lastX) / u;
      const stepY = (event.clientY - lastY) / u;
      const dt = Math.max(event.timeStamp - lastTime, 1);

      dx += stepX;
      dy += stepY;
      // smoothed velocity in artboard units per millisecond
      vx = 0.7 * vx + 0.3 * (stepX / dt);
      vy = 0.7 * vy + 0.3 * (stepY / dt);
      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = event.timeStamp;
      render();
    });

    function release(event) {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      el.classList.remove("is-dragging");
      // a pause before release means the sticker was set down, not thrown
      if (event.timeStamp - lastTime > 80 || prefersReducedMotion.matches) {
        vx = 0;
        vy = 0;
      }
      keepOnScreen();
      run();
    }
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("dragstart", (event) => event.preventDefault());
  }

  window.makeDraggable = makeDraggable;
})();
