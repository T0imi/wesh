/* «نزّلها كتطبيق»: شرح التثبيت حسب الجهاز، وزر تثبيت مباشر لما يسمح المتصفح (أندرويد وكروم الكمبيوتر). */
window.WB = window.WB || {};

WB.Install = (() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let deferred = null; // حدث التثبيت اللي يعطينا إياه المتصفح

  /** اللعبة مفتوحة كتطبيق مثبّت (مو من المتصفح)؟ */
  const installed = () =>
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

  /* اللعبة المثبّتة تتصرّف مثل التطبيق: ما ينفع تكبير الصفحة بالإصبعين ولا بالضغط مرتين،
     ولا يطلع تحديد النص والقائمة لما تضغط مطوّل (الخانات اللي تنكتب تبقى عادي) */
  function appFeel() {
    if (!installed()) return;
    document.documentElement.classList.add("standalone");
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp && !/user-scalable/.test(vp.content)) vp.content += ", maximum-scale=1, user-scalable=no";
    // آيفون: يتجاهل user-scalable، فنوقف حركة التكبير بنفسنا
    ["gesturestart", "gesturechange", "gestureend"].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
    document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    // الضغط مرتين ما يكبّر: يتكفّل فيه touch-action: manipulation في style.css
    // (ما نلغي الضغطة بنفسنا، عشان الأزرار تشتغل لو انضغطت بسرعة ورا بعض)
    // الكمبيوتر: Ctrl + العجلة أو Ctrl + أو - ما يكبّر
    document.addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && ["+", "-", "=", "0"].includes(e.key)) e.preventDefault();
    });
  }
  appFeel();

  function platform() {
    const ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/i.test(ua)) return "android";
    return "desktop";
  }

  function setTab(name) {
    $$("[data-install-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.installTab === name)));
    $$("[data-install-pane]").forEach((p) => (p.hidden = p.dataset.installPane !== name));
  }

  function refresh() {
    const done = installed();
    $("#installBtn").hidden = done;         // ما نعرض زر «نزّلها» وهي مثبتة أصلاً
    $("#installDone").hidden = !done;
    $("#installNow").hidden = done || !deferred;
  }

  async function installNow() {
    if (!deferred) return;
    deferred.prompt();
    try { await deferred.userChoice; } catch { /* تجاهل */ }
    deferred = null;
    refresh();
  }

  function open() {
    setTab(platform());
    refresh();
    WB.UI.show("install");
  }

  function init() {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault(); // نخلي الزر حقنا هو اللي يطلّع نافذة التثبيت
      deferred = e;
      refresh();
    });
    window.addEventListener("appinstalled", () => { deferred = null; refresh(); });
    $("#installNow").addEventListener("click", installNow);
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-install-tab]");
      if (t) setTab(t.dataset.installTab);
    });
    refresh();
  }

  return { init, open, installed };
})();
