/* مشاركة اللعبة: رمز QR ورابط مباشر للغرفة */
window.WB = window.WB || {};

WB.Share = (() => {
  // المكتبة محفوظة داخل المشروع (js/vendor) عشان ما نعتمد على سيرفر خارجي ممكن ينحجب
  const LIB = "js/vendor/qrcode.min.js";
  let libPromise = null;

  function loadLib() {
    if (window.qrcode) return Promise.resolve();
    if (!libPromise) {
      libPromise = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = LIB;
        el.onload = resolve;
        el.onerror = () => { libPromise = null; reject(new Error("qr")); };
        document.head.appendChild(el);
      });
    }
    return libPromise;
  }

  /** رابط الموقع بدون أي إضافات */
  function siteUrl() {
    return location.origin + location.pathname;
  }

  /** رابط يفتح اللعبة على شاشة الدخول والرمز معبّى */
  function roomUrl(code) {
    return `${siteUrl()}?room=${encodeURIComponent(code)}`;
  }

  /** يرسم QR داخل العنصر. نرسمه بأنفسنا كـ SVG عشان يكون حاد على كل الشاشات */
  async function renderQR(el, text, label) {
    el.innerHTML = `<span class="qr-loading">جاري تجهيز الرمز…</span>`;
    try {
      // ما ننتظر للأبد: إذا ما تحمّلت المكتبة خلال ٦ ثواني نعرض الرابط بدل الرمز
      await Promise.race([loadLib(), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 6000))]);
    } catch {
      el.innerHTML = `<span class="qr-loading">ما قدرنا نجهز الرمز، استخدموا الرابط:<br><b dir="ltr" class="qr-link">${text}</b></span>`;
      return;
    }
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const m = 2; // هامش أبيض حول الرمز يحتاجه الماسح
    let d = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    }
    const size = n + m * 2;
    el.innerHTML = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}" shape-rendering="crispEdges">
      <rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0f1020"/></svg>`;
  }

  /* صورة اللعبة (نفس صورة الواتساب) كملف مرفق مع المشاركة: كذا تطلع الصورة في أي تطبيق
     (سناب، انستقرام، تيليقرام…)، مو بس اللي يسوّي معاينة للروابط مثل الواتساب.
     نجهّزها من بدري، لأن الجوال يرفض فتح قائمة المشاركة لو تأخرنا بعد الضغطة. */
  const IMAGE_URL = "og-image.png?v=3";
  let imageFile = null;
  let imagePromise = null;
  function prepareImage() {
    if (imagePromise) return imagePromise;
    if (!navigator.share || !navigator.canShare || typeof File !== "function") return Promise.resolve();
    imagePromise = fetch(IMAGE_URL)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!blob) return;
        const f = new File([blob], "wesh-alkalima.png", { type: "image/png" });
        if (navigator.canShare({ files: [f] })) imageFile = f;
      })
      .catch(() => { imagePromise = null; });
    return imagePromise;
  }

  /** مشاركة عبر قائمة الجوال: الصورة + الكلام + الرابط.
      الكلام والرابط رسالة وحدة (الرابط داخل النص): لو أرسلناهم منفصلين،
      بعض التطبيقات (مثل سناب) تاخذ الرابط بس وتشيل الكلام.
      إذا الجوال ما يدعم المشاركة، ننسخ الرسالة (الكلام + الرابط). */
  async function share(url, text) {
    const message = text ? `${text}\n${url}` : url;
    if (navigator.share) {
      try {
        await navigator.share(imageFile ? { files: [imageFile], text: message } : { text: message });
        return "shared";
      } catch (e) {
        if (e && e.name === "AbortError") return "cancelled";
        // بعض الأجهزة ترفض الملفات: نجرب الكلام والرابط بس
        if (imageFile) {
          try { await navigator.share({ text: message }); return "shared"; }
          catch (e2) { if (e2 && e2.name === "AbortError") return "cancelled"; }
        }
      }
    }
    try { await navigator.clipboard.writeText(message); return "copied"; }
    catch { return "failed"; }
  }

  // نجهّز الصورة بعد ما تفتح اللعبة بشوي (بدون ما نأخّر التحميل)
  setTimeout(prepareImage, 1500);

  /** يقرأ رمز الغرفة من الرابط (?room=XXXXX) ويشيله من العنوان */
  function takeRoomFromUrl() {
    const params = new URLSearchParams(location.search);
    const code = (params.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    if (params.has("room")) {
      params.delete("room");
      const q = params.toString();
      history.replaceState(null, "", location.pathname + (q ? `?${q}` : "") + location.hash);
    }
    return code.length === 5 ? code : "";
  }

  return { siteUrl, roomUrl, renderQR, share, prepareImage, takeRoomFromUrl };
})();
