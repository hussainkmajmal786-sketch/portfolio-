/* Pixel theme — tiny 8-bit click burst. Skipped for reduced-motion users. */
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var colors = ['#ff5a1f', '#ffd166', '#2a3eff', '#ef476f', '#1f6b3a'];
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') return;
    for (var i = 0; i < 8; i++) {
      var p = document.createElement('span');
      var a = (Math.PI * 2 * i) / 8;
      var d = 28 + (i % 2) * 14;
      p.className = 'px-burst';
      p.style.left = e.clientX - 4 + 'px';
      p.style.top = e.clientY - 4 + 'px';
      p.style.background = colors[i % colors.length];
      // snap travel to a 4px grid so it stays "pixel"
      p.style.setProperty('--dx', Math.round((Math.cos(a) * d) / 4) * 4 + 'px');
      p.style.setProperty('--dy', Math.round((Math.sin(a) * d) / 4) * 4 + 'px');
      document.body.appendChild(p);
      p.addEventListener('animationend', p.remove.bind(p));
    }
  }, { passive: true });
})();
