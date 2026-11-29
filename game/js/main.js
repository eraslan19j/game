/* EMİR DRIVE - entry point */
(function (G) {
  'use strict';
  function start() {
    // keep the viewport honest on phones
    function fit() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (G.instance && G.instance.resize) G.instance.resize(vw, vh);
    }
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 250));
    if (G.boot) G.boot();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
  // go fullscreen on the first touch (Android WebView / Chrome)
  document.addEventListener('pointerdown', function once() {
    const el = document.documentElement;
    if (el && el.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen().catch(function () {});
    }
    document.removeEventListener('pointerdown', once);
  });
})(window.G = window.G || {});
