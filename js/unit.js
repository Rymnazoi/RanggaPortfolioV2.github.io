/**
 * Size of one artboard unit (CSS variable --u) in screen pixels.
 * Shared by the drag physics and the VOX static filters.
 */
(function () {
  "use strict";

  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;left:-9999px;top:0;height:0;width:calc(var(--u) * 1)";
  document.body.appendChild(probe);

  window.unitInPixels = () => probe.getBoundingClientRect().width || 1;
})();
