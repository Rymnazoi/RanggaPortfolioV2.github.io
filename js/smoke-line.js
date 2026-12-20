/**
 * Smoke-flow curvy line.
 *
 * A WebGL fragment shader draws the line from its shape tile and makes it behave
 * like smoke: drifting turbulence bends the whole ribbon, the edges erode and
 * billow, and a faint haze trails around it, while the shape keeps flowing from
 * right to left. If WebGL is not available the CSS mask animation in scene.css
 * stays in place as a fallback.
 *
 * It returns false when WebGL is unavailable, otherwise a handle with pause() and
 * resume() (the page pauses it while something is blurred on top of it). On slow
 * machines the drawing resolution lowers itself until the frame rate recovers.
 *
 * Usage: startSmokeLine(element, options)
 *   tile        image URL of the seamless shape tile (alpha = the line)
 *   tileWidth   tile width in artboard units (one loop of the flow)
 *   tileHeight  tile height in artboard units
 *   loopSeconds seconds for the shape to travel one tile
 *   gradient    { dir: [x, y], from: [x, y], to: [x, y] } the colour axis: dir is the
 *               direction the colour runs in, from / to are the two end points in
 *               tile units (x across the tile, y down from its top edge)
 *   colors      [from, to] gradient colours as hex strings
 */
(function () {
  "use strict";

  const PAD = 48; // artboard units of room around the line for billowing smoke

  const VERTEX = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const FRAGMENT = `
    precision highp float;
    uniform sampler2D uTile;
    uniform vec2 uRes;       // canvas size, device px
    uniform float uDpr;      // device px per css px
    uniform float uU;        // css px per artboard unit
    uniform float uOx;       // css px: where the tile starts on screen
    uniform vec2 uTileSize;  // css px
    uniform float uPad;      // css px of padding above the line box
    uniform float uTime;     // seconds, drives the turbulence
    uniform float uFlow;     // 0..1, how far the shape has travelled along its tile
    uniform vec2 uDir;       // gradient direction (unit vector)
    uniform vec2 uStops;     // gradient end points, css px along that direction
    uniform vec3 uC1;
    uniform vec3 uC2;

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
      float sum = 0.0;
      float amp = 0.5;
      for (int i = 0; i < 3; i++) {
        sum += amp * noise(p);
        p = p * 2.03 + vec3(7.1, 3.7, 1.3);
        amp *= 0.5;
      }
      return sum;
    }

    // alpha of the line shape at a point given in artboard units
    float shape(vec2 pu) {
      vec2 c = vec2((pu.x * uU - uOx) / uTileSize.x + uFlow, pu.y * uU / uTileSize.y);
      if (c.y < 0.0 || c.y > 1.0) return 0.0;
      return texture2D(uTile, vec2(fract(c.x), c.y)).a;
    }
    float soft(vec2 p, float r) {
      float sum = shape(p);
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982;
        sum += shape(p + vec2(cos(a), sin(a)) * r);
      }
      return sum / 9.0;
    }

    void main() {
      vec2 px = gl_FragCoord.xy / uDpr;
      px.y = uRes.y / uDpr - px.y - uPad;      // css px, relative to the line box
      vec2 pu = px / uU;                       // artboard units
      float t = uTime;

      // slow, large swirls bend the whole ribbon, drifting to the left
      vec3 q = vec3(pu.x * 0.0042 + t * 0.05, pu.y * 0.0065, t * 0.13);
      vec2 bend = vec2(fbm(q), fbm(q + vec3(5.2, 1.3, 2.7))) - 0.5;
      vec2 p = pu + bend * vec2(30.0, 44.0);

      // finer, faster curls make the edges billow and thin out
      float wisp = fbm(vec3(pu * 0.017 + vec2(t * 0.22, -t * 0.09), t * 0.45));
      float dens = fbm(vec3(pu * 0.009 + vec2(t * 0.10, 0.0), t * 0.2 + 9.0));

      float body = soft(p, 5.0);
      float haze = soft(p, 22.0);
      float grain = hash(vec3(gl_FragCoord.xy, 3.7)) - 0.5;

      float erode = (wisp - 0.5) * 0.5 + grain * 0.14;
      float core = smoothstep(0.20 + erode, 0.60 + erode, body);
      float vapour = smoothstep(0.04, 0.95, haze) * (0.18 + 0.30 * wisp);

      float alpha = clamp(core * (0.84 + 0.22 * dens) + vapour * (1.0 - core), 0.0, 1.0);

      float s = dot(px, uDir);
      float k = clamp((s - uStops.x) / (uStops.y - uStops.x), 0.0, 1.0);
      vec3 col = mix(uC1, uC2, k);
      col = mix(col, vec3(1.0, 0.96, 0.84), (1.0 - core) * 0.22);   // paler, thinner smoke

      gl_FragColor = vec4(col * alpha, alpha);
    }
  `;

  function hexToRgb(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function startSmokeLine(el, options) {
    const canvas = document.createElement("canvas");
    canvas.className = "smoke";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return false;

    let program;
    try {
      program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    } catch (error) {
      console.warn("Smoke line disabled:", error.message);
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
      res: uniform("uRes"), dpr: uniform("uDpr"), u: uniform("uU"), ox: uniform("uOx"),
      tileSize: uniform("uTileSize"), pad: uniform("uPad"), time: uniform("uTime"),
      flow: uniform("uFlow"), stops: uniform("uStops"), dir: uniform("uDir"),
    };
    gl.uniform3fv(uniform("uC1"), hexToRgb(options.colors[0]));
    gl.uniform3fv(uniform("uC2"), hexToRgb(options.colors[1]));
    gl.uniform1i(uniform("uTile"), 0);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let ready = false;
    let paused = false;
    let quality = 1; // share of the screen resolution the shader draws at
    let frame = 0;
    let layout = null;

    /** Read the current size of the line and where it sits on screen. */
    function measure() {
      const style = getComputedStyle(el);
      const rootStyle = getComputedStyle(document.documentElement);
      const u = window.unitInPixels();
      const scale = parseFloat(style.getPropertyValue("--ls")) || 1;
      const artboardWidth = parseFloat(rootStyle.getPropertyValue("--W"));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * quality;
      const width = window.innerWidth;
      const boxHeight = options.tileHeight * scale * u;
      const pad = PAD * u;
      const height = boxHeight + pad * 2;

      canvas.style.top = `${-pad}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);

      const g = options.gradient;
      const length = Math.hypot(g.dir[0], g.dir[1]);
      const dir = [g.dir[0] / length, g.dir[1] / length];
      const ox = (width - artboardWidth * u) / 2;
      // gradient end points in px, measured from the top-left of the line box
      const along = (point) => (ox + point[0] * scale * u) * dir[0] + point[1] * scale * u * dir[1];

      layout = {
        dpr, u, pad, ox, dir,
        res: [canvas.width, canvas.height],
        tile: [options.tileWidth * scale * u, boxHeight],
        stops: [along(g.from), along(g.to)],
      };
    }

    function draw(now) {
      const seconds = reducedMotion.matches ? 4 : now / 1000;
      gl.uniform2fv(loc.res, layout.res);
      gl.uniform1f(loc.dpr, layout.dpr);
      gl.uniform1f(loc.u, layout.u);
      gl.uniform1f(loc.ox, layout.ox);
      gl.uniform2fv(loc.tileSize, layout.tile);
      gl.uniform1f(loc.pad, layout.pad);
      gl.uniform1f(loc.time, seconds);
      gl.uniform1f(loc.flow, (seconds / options.loopSeconds) % 1);
      gl.uniform2fv(loc.stops, layout.stops);
      gl.uniform2fv(loc.dir, layout.dir);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // frame-rate watch: below ~20 fps the shader draws at a lower resolution
    let watchStart = 0;
    let watchFrames = 0;
    function watch(now) {
      if (!watchStart) watchStart = now;
      watchFrames += 1;
      if (now - watchStart < 1500) return;
      const fps = (watchFrames * 1000) / (now - watchStart);
      watchStart = 0;
      watchFrames = 0;
      if (fps < 20 && quality > 0.4) {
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
      if (!ready) return;
      if (reducedMotion.matches) draw(0);
      else if (!document.hidden && !paused) frame = requestAnimationFrame(tick);
    }

    const image = new Image();
    image.onload = () => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      measure();
      el.appendChild(canvas);
      el.classList.add("is-smoke"); // hides the CSS fallback
      ready = true;
      start();
    };
    image.src = options.tile;

    window.addEventListener("resize", () => {
      if (!ready) return;
      measure();
      start();
    });
    document.addEventListener("visibilitychange", start);
    reducedMotion.addEventListener("change", start);
    return {
      pause() { paused = true; start(); },
      resume() { paused = false; start(); },
    };
  }

  window.startSmokeLine = startSmokeLine;
})();
