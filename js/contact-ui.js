/* شاشة «تواصل معنا» و«مراجعاتي» */
window.WB = window.WB || {};

WB.ContactPage = (() => {
  const C = WB.Contact;
  const UI = WB.UI;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ar = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

  let topic = "question";
  let sending = false;

  const ago = C.ago;

  function renderTopics() {
    $("#contactTopics").innerHTML = C.TOPICS.map((t) => `
      <button type="button" class="chip" role="radio" data-topic="${t.id}" aria-checked="${t.id === topic}" aria-pressed="${t.id === topic}">${esc(t.label)}</button>`).join("");
  }

  function setTab(name) {
    $$("[data-contact-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.contactTab === name)));
    $("#contactSend").hidden = name !== "send";
    $("#contactMine").hidden = name !== "mine";
    if (name === "mine") renderMine();
  }

  function setDots(on) {
    $("#mineDot").hidden = !on;
    $("#homeDot").hidden = !on;
  }

  const HINTS = {
    new: "وصلتنا رسالتك، وبنراجعها قريب.",
    review: "نراجع رسالتك الحين.",
    replied: "",
    closed: "انقفلت هالرسالة. إذا عندك شي ثاني راسلنا من جديد."
  };

  async function renderMine() {
    const box = $("#mineList");
    if (!C.mine().length) {
      box.innerHTML = `
        <div class="mine-empty">
          <span class="mail-ic"><svg><use href="#i-mail"/></svg></span>
          <p>ما أرسلت رسائل من هالجهاز للحين.</p>
          <button type="button" class="btn btn-soft btn-sm" data-contact-tab="send">أرسل رسالة</button>
        </div>`;
      return;
    }
    box.innerHTML = `<p class="muted center">جاري التحميل <span class="dots"><i></i><i></i><i></i></span></p>`;
    const { items, offline } = await C.loadMine();
    if ($("#contactMine").hidden) return; // طلع من التبويب وهو يحمّل
    box.innerHTML = `
      ${offline ? `<p class="banner">ما قدرنا نجيب آخر التحديثات. تأكد من النت وارجع لهالتبويب.</p>` : ""}
      ${items.map((it, i) => `
        <article class="mine-item s-${esc(it.status)}" style="--i:${i}">
          <div class="mi-head">
            <span class="mi-topic">${esc(C.topicLabel(it.topic))}</span>
            <span class="mi-status">${C.isUnread(it) ? `<i class="new-dot"></i>` : ""}${esc(C.statusLabel(it.status))}</span>
          </div>
          <p class="mi-msg">${esc(it.message)}</p>
          <span class="mi-date">${esc(ago(it.createdAt))}</span>
          ${it.reply
            ? `<div class="mi-reply">
                 <b>رد فريق «وش الكلمة؟»</b>
                 <p>${esc(it.reply)}</p>
                 ${it.repliedAt ? `<span class="mi-date">${esc(ago(it.repliedAt))}</span>` : ""}
               </div>`
            : `<p class="mi-hint">${esc(HINTS[it.status] || HINTS.new)}</p>`}
        </article>`).join("")}
      <p class="muted small center mine-note">رسائلك محفوظة على هالجهاز بس. إذا مسحت بيانات المتصفح ما تقدر تشوفها هنا.</p>`;
    if (!offline) { C.markSeen(items); setDots(false); }
  }

  /** نقطة «رد جديد» على زر تواصل معنا (نشيّك بالخلفية وقت فتح اللعبة) */
  async function checkReplies() {
    if (!C.mine().length) return;
    const { items, offline } = await C.loadMine();
    if (!offline) setDots(items.some((it) => C.isUnread(it)));
  }

  async function submit(e) {
    e.preventDefault();
    if (sending) return;
    const err = $("#contactError");
    const btn = $("#contactSendBtn");
    err.textContent = "";
    sending = true;
    btn.disabled = true;
    btn.textContent = "جاري الإرسال…";
    const r = await C.send({
      topic,
      message: $("#contactMsg").value,
      name: $("#contactName").value,
      contact: $("#contactEmail").value,
      trap: $("#contactTrap").value
    });
    sending = false;
    btn.disabled = false;
    btn.textContent = "إرسال";
    if (!r.ok) { err.textContent = r.error; return; }
    $("#contactForm").reset();
    $("#contactCount").textContent = `٠ / ${ar(C.MAX)}`;
    UI.toast("وصلتنا رسالتك، شكراً! تقدر تتابعها في «مراجعاتي»");
    setTab("mine");
  }

  function init() {
    renderTopics();
    $("#contactForm").addEventListener("submit", submit);
    $("#contactMsg").addEventListener("input", (e) => {
      $("#contactCount").textContent = `${ar(e.target.value.length)} / ${ar(C.MAX)}`;
    });
    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-topic]");
      if (t) { topic = t.dataset.topic; renderTopics(); $(`[data-topic="${topic}"]`).focus(); return; }
      const tab = e.target.closest("[data-contact-tab]");
      if (tab) setTab(tab.dataset.contactTab);
    });
    checkReplies();
  }

  function open(tab = "send") {
    UI.show("contact");
    setTab(tab);
  }

  return { init, open };
})();
