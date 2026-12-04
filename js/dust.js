/* غبار خفيف يطفو في الخلفية: حبيبات صغيرة بألوان اللعبة، تلمع وتتحرك ببطء،
   وتبتعد شوي عن مكان اللمس أو الماوس.
   خفيف على البطارية: عدد قليل، يوقف إذا الصفحة مخفية، وما يشتغل مع «تقليل الحركة». */
(() => {
  const host = document.querySelector(".bg-deco");
  if (!host || !window.requestAnimationFrame) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches) return;

  const cv = document.createElement("canvas");
  cv.className = "dust";
  cv.setAttribute("aria-hidden", "true");
  host.appendChild(cv);
  const ctx = cv.getContext("2d");

  const COLORS = ["143,123,255", "63,224,181", "238,240,247", "76,157,255"]; // بنفسجي، أخضر، أبيض، أزرق
  let w = 0, h = 0, dpr = 1, parts = [];
  const pointer = { x: -9999, y: -9999, until: 0 };

  function make(randomY) {
    const r = Math.random();
    return {
      x: Math.random() * w,
      y: randomY ? Math.random() * h : h + 10,
      size: 0.6 + Math.random() * 1.8,
      // يطفو لفوق ببطء مع ميلان بسيط
      vx: (Math.random() - 0.5) * 0.12,
      vy: -(0.05 + Math.random() * 0.22),
      ox: 0, oy: 0,               // دفّة اللمس (ترجع للصفر شوي شوي)
      tw: Math.random() * Math.PI * 2,
      tws: 0.01 + Math.random() * 0.025,
      alpha: 0.25 + Math.random() * 0.5,
      color: COLORS[r < 0.4 ? 0 : r < 0.7 ? 1 : r < 0.92 ? 2 : 3]
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // العدد حسب حجم الشاشة: جوال ~٣٥، لابتوب ~٧٠
    const target = Math.round(Math.min(80, Math.max(28, (w * h) / 14000)));
    while (parts.length < target) parts.push(make(true));
    parts.length = target;
  }

  let last = 0, raf = 0;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    // ٣٠ إطار بالثانية تكفي لحركة بطيئة كذا، وتوفّر بطارية (الشاشة شغالة طول الجلسة)
    if (t - last < 32) return;
    const dt = Math.min(3, (t - last) / 16.7 || 1); // نفس السرعة مهما كان معدل الشاشة
    last = t;
    ctx.clearRect(0, 0, w, h);
    const push = t < pointer.until;
    for (const p of parts) {
      p.x += (p.vx + p.ox) * dt;
      p.y += (p.vy + p.oy) * dt;
      p.ox *= 0.94; p.oy *= 0.94;
      p.tw += p.tws * dt;
      if (push) {
        const dx = p.x - pointer.x, dy = p.y - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < 14400) { // ١٢٠ بكسل حول اللمسة
          const d = Math.sqrt(d2) || 1, f = (1 - d / 120) * 0.9;
          p.ox += (dx / d) * f; p.oy += (dy / d) * f;
        }
      }
      if (p.y < -10 || p.x < -10 || p.x > w + 10) Object.assign(p, make(false), { x: Math.random() * w });
      const a = p.alpha * (0.55 + 0.45 * Math.sin(p.tw));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.color},${a.toFixed(3)})`;
      ctx.fill();
      // لمعة ناعمة حول الحبيبات الكبيرة
      if (p.size > 1.9) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color},${(a * 0.07).toFixed(3)})`;
        ctx.fill();
      }
    }
  }

  function start() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  const poke = (x, y) => { pointer.x = x; pointer.y = y; pointer.until = performance.now() + 250; };
  window.addEventListener("pointermove", (e) => poke(e.clientX, e.clientY), { passive: true });
  window.addEventListener("pointerdown", (e) => poke(e.clientX, e.clientY), { passive: true });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  reduce.addEventListener && reduce.addEventListener("change", (e) => { if (e.matches) { stop(); cv.remove(); } });

  resize();
  start();
})();
