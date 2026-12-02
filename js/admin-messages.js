/* لوحة الإدارة — قسم الرسائل: رسائل «تواصل معنا»، والرد عليها.
   الرد يطلع للمرسل في «مراجعاتي». الحماية في قاعدة البيانات (Row Level Security). */
(() => {
  const { db, esc, ar } = window.WBAdmin;
  const C = WB.Contact;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  let rows = [];
  let mtab = "open"; // open = جديدة + قيد المراجعة، done = تم الرد + مغلقة
  const isOpen = (r) => r.status === "new" || r.status === "review";
  // نفس حالات «مراجعاتي»، بس «جديدة» بدل «وصلت» لأنها من جهة الأدمن
  const statusLabel = (s) => (s === "new" ? "جديدة" : C.statusLabel(s));

  const ago = C.ago;

  $("#mTopic").innerHTML += C.TOPICS.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join("");

  async function load() {
    $("#mError").textContent = "";
    $("#mCards").innerHTML = `<p class="empty">جاري التحميل…</p>`;
    const { data, error } = await db
      .from("contact_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) {
      $("#mCards").innerHTML = "";
      $("#mError").textContent = "ما قدرنا نجيب الرسائل. تأكد إن جدول الرسائل (contact_messages.sql) مضاف في Supabase.";
      return;
    }
    rows = data || [];
    render();
  }

  function render() {
    const open = rows.filter(isOpen);
    $("#mStatNew").textContent = ar(rows.filter((r) => r.status === "new").length);
    $("#mStatReview").textContent = ar(rows.filter((r) => r.status === "review").length);
    $("#mStatDone").textContent = ar(rows.length - open.length);
    const fresh = rows.filter((r) => r.status === "new").length;
    $("#msgBadge").hidden = !fresh;
    $("#msgBadge").textContent = ar(fresh);

    const q = $("#mSearch").value.trim();
    const topic = $("#mTopic").value;
    const list = (mtab === "open" ? open : rows.filter((r) => !isOpen(r)))
      .filter((r) => !topic || r.topic === topic)
      .filter((r) => !q || [r.message, r.name, r.contact, r.reply].some((v) => (v || "").includes(q)));

    if (!list.length) {
      $("#mCards").innerHTML = `<p class="empty">${q || topic ? "ما فيه نتائج." : mtab === "open" ? "ما فيه رسائل جديدة. كل شي تمام 👌" : "ما فيه رسائل منتهية للحين."}</p>`;
      return;
    }
    $("#mCards").innerHTML = list.map((r) => `
      <article class="msg s-${esc(r.status)}" data-id="${r.id}">
        <div class="msg-head">
          <div class="wr-tags">
            <span class="wr-tag msg-topic">${esc(C.topicLabel(r.topic))}</span>
            <span class="wr-tag msg-status">${esc(statusLabel(r.status))}</span>
          </div>
          <span class="msg-date">${esc(ago(r.created_at))}</span>
        </div>
        <p class="msg-text">${esc(r.message)}</p>
        <div class="wr-meta">
          <span>المرسل: <b>${esc(r.name || "بدون اسم")}</b></span>
          ${r.contact ? `<span>الإيميل: <a dir="ltr" href="mailto:${esc(r.contact)}">${esc(r.contact)}</a></span>` : ""}
          <span>الجهاز: <b dir="ltr">${esc((r.device_id || "").slice(0, 6))}</b></span>
        </div>
        ${r.reply ? `<div class="msg-reply"><b>ردّك${r.replied_at ? ` · ${esc(ago(r.replied_at))}` : ""}</b><p>${esc(r.reply)}</p></div>` : ""}
        <div class="msg-actions">
          <textarea class="msg-input" maxlength="1000" rows="2" placeholder="${r.reply ? "عدّل ردّك…" : "اكتب ردّك… (يطلع للمرسل في «مراجعاتي»)"}"></textarea>
          <div class="msg-btns">
            <button class="btn btn-primary btn-sm" data-m="reply">${r.reply ? "حدّث الرد" : "أرسل الرد"}</button>
            ${r.status === "new" ? `<button class="btn btn-soft btn-sm" data-m="review">قيد المراجعة</button>` : ""}
            ${isOpen(r) ? `<button class="btn btn-ghost btn-sm" data-m="close">إغلاق بدون رد</button>` : `<button class="btn btn-ghost btn-sm" data-m="reopen">رجّعها مفتوحة</button>`}
          </div>
        </div>
      </article>`).join("");
  }

  async function update(id, patch, btn) {
    btn.disabled = true;
    $("#mError").textContent = "";
    const { error } = await db.from("contact_messages").update(patch).eq("id", id);
    if (error) {
      btn.disabled = false;
      $("#mError").textContent = "ما قدرنا نحدّث الرسالة، جرّب مرة ثانية.";
      return;
    }
    Object.assign(rows.find((r) => r.id === id) || {}, patch);
    render();
  }

  $("#mCards").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-m]");
    if (!btn) return;
    const card = btn.closest("[data-id]");
    const id = Number(card.dataset.id);
    const act = btn.dataset.m;
    if (act === "reply") {
      const text = card.querySelector(".msg-input").value.trim();
      if (!text) { $("#mError").textContent = "اكتب الرد أول."; card.querySelector(".msg-input").focus(); return; }
      update(id, { reply: text.slice(0, 1000), status: "replied", replied_at: new Date().toISOString() }, btn);
    } else if (act === "review") update(id, { status: "review" }, btn);
    else if (act === "close") update(id, { status: "closed" }, btn);
    else if (act === "reopen") update(id, { status: "review" }, btn);
  });

  $$("[data-mtab]").forEach((t) => t.addEventListener("click", () => {
    mtab = t.dataset.mtab;
    $$("[data-mtab]").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    render();
  }));
  $("#mSearch").addEventListener("input", render);
  $("#mTopic").addEventListener("change", render);
  $("#mRefreshBtn").addEventListener("click", load);

  window.WBAdmin.onLogin.push(load);
  // إذا كان مسجّل دخول من قبل، ممكن اللوحة انفتحت قبل ما يحمّل هالملف
  if (!$("#dash").hidden) load();
  window.WBAdmin.onLogout.push(() => { rows = []; $("#mCards").innerHTML = ""; });
})();
