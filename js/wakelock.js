/* الشاشة ما تطفي أثناء اللعب.
   الشارح يأشّر بيده وما يلمس جواله، فالشاشة كانت تطفي من نفسها وتنقطع اللعبة عنه.
   نستخدم Screen Wake Lock (أندرويد، والآيفون من iOS 16.4). المتصفح يفكّه إذا طلعت
   من الصفحة، فنرجع نطلبه أول ما ترجع. */
window.WB = window.WB || {};

WB.Awake = (() => {
  let wanted = false;   // نبي الشاشة تبقى شغالة؟
  let lock = null;      // القفل الحالي من المتصفح
  const supported = () => "wakeLock" in navigator;

  async function acquire() {
    if (!wanted || lock || !supported() || document.visibilityState !== "visible") return;
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
      if (!wanted) release(); // طلبنا نوقفه وهو يحمّل
    } catch {
      lock = null; // مثلاً: وضع توفير البطارية. ما نقدر نسوي شي، واللعبة تكمل عادي
    }
  }

  function release() {
    if (lock) { lock.release().catch(() => {}); lock = null; }
  }

  /** on = الشاشة تبقى شغالة، off = ترجع طبيعية */
  function set(on) {
    wanted = !!on;
    if (wanted) acquire(); else release();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") acquire();
  });

  return { set, supported, active: () => !!lock };
})();
