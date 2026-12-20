/**
 * Shape-shifting clouds.
 *
 * A WebGL shader redraws a cloud-shaped picture every frame with slowly drifting
 * noise bending its pixels. Two motions are mixed, the way real cumulus behaves:
 * a gentle warp (the outline wobbles) and a billow (lobes swell and shrink around
 * the centre of the cloud), so the outline keeps changing without ever repeating.
 * An optional weight picture keeps chosen parts still, such as a photo.
 *
 * If WebGL is not available, or the visitor prefers reduced motion, the plain
 * <img> inside the container stays in place.
 *
 * Usage: startCloudMorph(container, options)
 *   container  an element that holds one <img> (the picture's size is the cloud's size)
 *   options.tex      image URL of the cloud (alpha = its shape)
 *   options.weight   optional greyscale image URL: white = may move, black = stays put
 *   options.amp      warp strength, share of the cloud's width        (default 0.05)
 *   options.billow   swell strength, share of the distance to centre   (default 0.14)
 *   options.freq     how many wobbles fit across the cloud             (default 2.2)
 *   options.speed    how fast the shape changes                        (default 0.1)
 *   options.pad      room around the picture for lobes that swell out, as a share of its size (default 0.08)
 */
(function () {
  "use strict";

  const VERTEX = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const FRAGMENT = `
    precision highp float;
    uniform sampler2D uTex;
    uniform sampler2D uWeight;
    uniform float uHasWeight;
    uniform vec2 uRes;       // canvas size, device px
    uniform vec2 uCanvas;    // canvas size, css px
    uniform vec2 uBox;       // picture size, css px
    uniform vec2 uPad;       // padding on each side, css px
    uniform float uTime;
    uniform float uAmp;
    uniform float uBillow;
    uniform float uFreq;
    uniform float uSeed;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
            mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
            mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z);
    }
    float fbm(vec3 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * noise(p);
        p = p * 2.03 + vec3(11.7, 5.3, 3.1);
        a *= 0.5;
      }
      return v / 0.875;
    }

    void main() {
      vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * uCanvas;
      vec2 p = (css - uPad) / uBox;             // 0..1 across the picture, y down
      float wide = uBox.x / uBox.y;

      float w = 1.0;
      if (uHasWeight > 0.5) {
        vec2 q = clamp(p, 0.0, 1.0);
        w = texture2D(uWeight, q).r;
      }

      vec3 n = vec3(p * vec2(wide, 1.0) * uFreq + uSeed, uTime);
      vec2 warp = vec2(fbm(n), fbm(n + vec3(7.3, 3.1, 1.7))) - 0.5;
      float swell = fbm(n * 0.55 + vec3(13.0, 5.0, 2.0)) - 0.5;

      vec2 c = p - 0.5;
      vec2 sp = p + w * (vec2(warp.x, warp.y * wide) * uAmp * 2.0 + c * swell * uBillow * 2.0);

      vec4 col = vec4(0.0);
      if (sp.x >= 0.0 && sp.x <= 1.0 && sp.y >= 0.0 && sp.y <= 1.0) {
        col = texture2D(uTex, sp);
      }
      gl_FragColor = col; // premultiplied
    }
  `;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  }

  function startCloudMorph(container, options) {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return false;

    const settings = Object.assign({ amp: 0.05, billow: 0.14, freq: 2.2, speed: 0.1, pad: 0.08 }, options);
    const picture = container.querySelector("img");
    if (!picture) return false;

    const canvas = document.createElement("canvas");
    canvas.className = "morph-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return false;

    let program;
    try {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch (error) {
      console.warn("Cloud morph disabled:", error.message);
      return false;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uniform = (name) => gl.getUniformLocation(program, name);
    const loc = {
      res: uniform("uRes"), canvas: uniform("uCanvas"), box: uniform("uBox"), pad: uniform("uPad"),
      time: uniform("uTime"),
    };
    gl.uniform1f(uniform("uAmp"), settings.amp);
    gl.uniform1f(uniform("uBillow"), settings.billow);
    gl.uniform1f(uniform("uFreq"), settings.freq);
    gl.uniform1f(uniform("uSeed"), Math.random() * 50);
    gl.uniform1i(uniform("uTex"), 0);
    gl.uniform1i(uniform("uWeight"), 1);
    gl.uniform1f(uniform("uHasWeight"), settings.weight ? 1 : 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

    let ready = false;
    let paused = false;
    let visible = true;
    let quality = 1;
    let frame = 0;
    let layout = null;
    const startedAt = performance.now() - Math.random() * 20000; // clouds on one page do not move in step

    function measure() {
      const width = container.offsetWidth;
      const height = container.offsetHeight;
      if (!width || !height) return false;
      const padX = width * settings.pad;
      const padY = height * settings.pad;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * quality;
      const cw = width + padX * 2;
      const ch = height + padY * 2;
      canvas.style.left = `${-padX}px`;
      canvas.style.top = `${-padY}px`;
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
      canvas.width = Math.max(1, Math.round(cw * dpr));
      canvas.height = Math.max(1, Math.round(ch * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      layout = { res: [canvas.width, canvas.height], canvas: [cw, ch], box: [width, height], pad: [padX, padY] };
      return true;
    }

    function draw(now) {
      if (!layout) return;
      gl.uniform2fv(loc.res, layout.res);
      gl.uniform2fv(loc.canvas, layout.canvas);
      gl.uniform2fv(loc.box, layout.box);
      gl.uniform2fv(loc.pad, layout.pad);
      gl.uniform1f(loc.time, ((now - startedAt) / 1000) * settings.speed);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    let watchStart = 0;
    let watchFrames = 0;
    function watch(now) {
      if (!watchStart) watchStart = now;
      watchFrames += 1;
      if (now - watchStart < 1500) return;
      const fps = (watchFrames * 1000) / (now - watchStart);
      watchStart = 0;
      watchFrames = 0;
      if (fps < 20 && quality > 0.6) {
        quality *= 0.7;
        measure();
      }
    }

    function tick(now) {
      watch(now);
      draw(now);
      frame = requestAnimationFrame(tick);
    }

    function start() {
      cancelAnimationFrame(frame);
      frame = 0;
      watchStart = 0;
      watchFrames = 0;
      if (ready && visible && !paused && !document.hidden) frame = requestAnimationFrame(tick);
    }

    function upload(unit, image, filter) {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    Promise.all([loadImage(settings.tex), settings.weight ? loadImage(settings.weight) : null])
      .then(([image, weight]) => {
        upload(0, image, gl.LINEAR);
        if (weight) upload(1, weight, gl.LINEAR);
        if (!measure()) {
          // the container has no size yet (still loading): try again when it has
          const wait = new ResizeObserver(() => {
            if (!measure()) return;
            wait.disconnect();
            show();
          });
          wait.observe(container);
          return;
        }
        show();
      })
      .catch(() => {});

    function show() {
      container.appendChild(canvas);
      container.classList.add("is-morph"); // hides the plain picture
      ready = true;
      draw(performance.now());
      start();
    }

    new ResizeObserver(() => {
      if (!ready) return;
      if (measure()) draw(performance.now());
    }).observe(container);

    // no point drawing a cloud that is off screen
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      start();
    }).observe(container);

    document.addEventListener("visibilitychange", start);
    reducedMotion.addEventListener("change", (event) => {
      if (event.matches) {
        container.classList.remove("is-morph");
        canvas.remove();
        ready = false;
        start();
      }
    });

    return {
      pause() { paused = true; start(); },
      resume() { paused = false; start(); },
    };
  }

  window.startCloudMorph = startCloudMorph;
})();
