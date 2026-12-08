/* لوحة البلاغات: تسجيل دخول الأدمن، وعرض البلاغات مجمّعة حسب الكلمة.
   الحماية الحقيقية في قاعدة البيانات (Row Level Security): غير الأدمن ما يوصله شي حتى لو فتح الصفحة. */
(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ar = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  const reasonLabel = (id) => (WB.Reports.REASONS.find((r) => r.id === id) || { label: id }).label;

  const db = window.supabase.createClient(WB.CONFIG.SUPABASE_URL, WB.CONFIG.SUPABASE_ANON_KEY);
  // قسم الرسائل (admin-messages.js) يستخدم نفس الاتصال ونفس تسجيل الدخول
  window.WBAdmin = { db, esc, ar, onLogin: [], onLogout: [] };
  let rows = [];      // كل البلاغات
  let tab = "new";    // new | done

  function ago(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "قبل شوي";
    if (s < 3600) return `قبل ${ar(Math.floor(s / 60))} دقيقة`;
    if (s < 86400) return `قبل ${ar(Math.floor(s / 3600))} ساعة`;
    return `قبل ${ar(Math.floor(s / 86400))} يوم`;
  }

  /* ===== تسجيل الدخول ===== */
  function showLogin() {
    $("#login").hidden = false;
    $("#dash").hidden = true;
    $("#logoutBtn").hidden = true;
    $("#whoami").textContent = "";
    $("#loginEmail").focus();
  }
  function showDash(user) {
    $("#login").hidden = true;
    $("#dash").hidden = false;
    $("#logoutBtn").hidden = false;
    $("#whoami").textContent = user.email;
    load();
    window.WBAdmin.onLogin.forEach((fn) => fn());
  }

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#loginBtn");
    btn.disabled = true;
    $("#loginError").textContent = "";
    const { data, error } = await db.auth.signInWithPassword({
      email: $("#loginEmail").value.trim(),
      password: $("#loginPass").value
    });
    btn.disabled = false;
    $("#loginPass").value = "";
    if (error) { $("#loginError").textContent = "الإيميل أو كلمة السر غلط."; return; }
    showDash(data.user);
  });

  $("#logoutBtn").addEventListener("click", async () => {
    await db.auth.signOut();
    rows = [];
    $("#cards").innerHTML = "";
    window.WBAdmin.onLogout.forEach((fn) => fn());
    showLogin();
  });

  /* ===== البيانات ===== */
  async function load() {
    $("#dashError").textContent = "";
    $("#cards").innerHTML = `<p class="empty">جاري التحميل…</p>`;
    const { data, error } = await db
      .from("word_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) {
      $("#cards").innerHTML = "";
      $("#dashError").textContent = "ما قدرنا نجيب البلاغات. تأكد إن جدول البلاغات مضاف في Supabase.";
      return;
    }
    rows = data || [];
    render();
    // عمود السلة ناقص في قاعدة البيانات: «تم» يشتغل، بس السلة تحتاج تشغيل ملف SQL
    if (rows.length && !("deleted_at" in rows[0])) {
      $("#dashError").textContent = "سلة المحذوفات ما تشتغل للحين: شغّل ملف word_reports_trash.sql في Supabase ← SQL Editor.";
    }
  }

  /** يجمع البلاغات حسب الكلمة، والأكثر بلاغات فوق */
  function groups(list) {
    const map = new Map();
    for (const r of list) {
      if (!map.has(r.word_id)) map.set(r.word_id, { wordId: r.word_id, word: r.word, category: r.category, level: r.level, items: [] });
      map.get(r.word_id).items.push(r);
    }
    return [...map.values()].sort((a, b) => b.items.length - a.items.length || new Date(b.items[0].created_at) - new Date(a.items[0].created_at));
  }

  function render() {
    // اللي في السلة (deleted_at فيه وقت) ما ينحسب مع الجديدة ولا المحلولة
    const live = rows.filter((r) => !r.deleted_at);
    const open = live.filter((r) => !r.resolved);
    const done = live.filter((r) => r.resolved);
    const trash = rows.filter((r) => r.deleted_at);
    $("#statNew").textContent = ar(open.length);
    $("#statWords").textContent = ar(new Set(open.map((r) => r.word_id)).size);
    $("#statDone").textContent = ar(done.length);
    $("#reportsBadge").hidden = !open.length;
    $("#reportsBadge").textContent = ar(open.length);
    $("#trashCount").hidden = !trash.length;
    $("#trashCount").textContent = ar(trash.length);
    $("#emptyTrashBtn").hidden = tab !== "trash" || !trash.length;

    const q = $("#search").value.trim();
    const list = (tab === "new" ? open : tab === "done" ? done : trash).filter((r) => !q || (r.word || "").includes(q));
    const g = groups(list);
    if (!g.length) {
      const emptyText = { new: "ما فيه بلاغات جديدة. كل شي تمام 👌", done: "ما فيه بلاغات محلولة للحين.", trash: "السلة فاضية 🗑️" }[tab];
      $("#cards").innerHTML = `<p class="empty">${q ? "ما فيه نتائج لهالبحث." : emptyText}</p>`;
      return;
    }
    $("#cards").innerHTML = g.map((w) => `
      <article class="word-report">
        <div class="wr-head">
          <div class="wr-title">
            <span class="wr-word">${esc(w.word)}</span>
            <div class="wr-tags">
              ${w.category ? `<span class="wr-tag">${esc(w.category)}</span>` : ""}
              ${w.level ? `<span class="wr-tag">${esc(w.level)}</span>` : ""}
              <span class="wr-tag wr-count">${ar(w.items.length)} ${w.items.length === 1 ? "بلاغ" : "بلاغات"}</span>
            </div>
          </div>
          ${tab === "new"
            ? `<button class="btn btn-soft btn-sm" data-resolve="${esc(w.wordId)}">تم ✓</button>`
            : tab === "done"
              ? `<div class="wr-actions">
                   <button class="btn btn-ghost btn-sm" data-reopen="${esc(w.wordId)}">رجّعها</button>
                   <button class="btn btn-ghost btn-sm btn-delete" data-trash="${esc(w.wordId)}">حذف</button>
                 </div>`
              : `<div class="wr-actions">
                   <button class="btn btn-ghost btn-sm" data-restore="${esc(w.wordId)}">استرجاع</button>
                   <button class="btn btn-ghost btn-sm btn-delete" data-purge="${esc(w.wordId)}" data-word="${esc(w.word)}">حذف نهائي</button>
                 </div>`}
        </div>
        <ul class="wr-list">
          ${w.items.map((r) => `
            <li class="wr-item">
              <span class="wr-reason">${esc(reasonLabel(r.reason))}</span>
              ${r.details ? `<p class="wr-details">${esc(r.details)}</p>` : ""}
              <div class="wr-meta">
                <span>المبلّغ: <b>${esc(r.reporter || "بدون اسم")}</b></span>
                ${r.room_code ? `<span>الغرفة: <b>${esc(r.room_code)}</b></span>` : `<span><b>جهاز واحد</b></span>`}
                <span>الجهاز: <b dir="ltr">${esc((r.device_id || "").slice(0, 6))}</b></span>
                <span>${esc(ago(r.created_at))}</span>
              </div>
            </li>`).join("")}
        </ul>
      </article>`).join("");
  }

  /* ===== سلة المحذوفات =====
     «حذف» من المحلولة ← تروح للسلة (نقدر نسترجعها).
     من السلة: «استرجاع» ← ترجع للمحلولة، و«حذف نهائي» ← تنمسح من قاعدة البيانات. */
  const NEED_SQL = "ما قدرنا ننقلها للسلة. تأكد إنك شغّلت ملف word_reports_trash.sql في Supabase.";

  async function moveToTrash(btn, wordId, back) {
    btn.disabled = true;
    const stamp = back ? null : new Date().toISOString();
    let qy = db.from("word_reports").update({ deleted_at: stamp }).eq("word_id", wordId).eq("resolved", true);
    qy = back ? qy.not("deleted_at", "is", null) : qy.is("deleted_at", null);
    const { error } = await qy;
    if (error) {
      btn.disabled = false;
      // نعرض السبب الحقيقي من Supabase تحت الرسالة، عشان نعرف وش المشكلة بالضبط
      $("#dashError").textContent = (back ? "ما قدرنا نسترجعها، جرّب مرة ثانية." : NEED_SQL) + (error.message ? ` (${error.message})` : "");
      return;
    }
    rows.forEach((r) => { if (r.word_id === wordId && r.resolved && !!r.deleted_at === !!back) r.deleted_at = stamp; });
    render();
  }

  async function purge(ids, label, btn) {
    const count = rows.filter((r) => r.deleted_at && ids.includes(r.word_id)).length;
    if (!count) return;
    if (!window.confirm(`${label} (${ar(count)} ${count === 1 ? "بلاغ" : "بلاغات"}) نهائياً؟\nما تقدر ترجعها بعد الحذف.`)) return;
    btn.disabled = true;
    const { error } = await db.from("word_reports").delete().in("word_id", ids).not("deleted_at", "is", null);
    if (error) { btn.disabled = false; $("#dashError").textContent = "ما قدرنا نحذفها، جرّب مرة ثانية."; return; }
    rows = rows.filter((r) => !(r.deleted_at && ids.includes(r.word_id)));
    render();
  }

  $("#emptyTrashBtn").addEventListener("click", (e) => {
    const ids = [...new Set(rows.filter((r) => r.deleted_at).map((r) => r.word_id))];
    purge(ids, "تفرّغ السلة كاملة", e.currentTarget);
  });

  /* ===== تم / رجّعها / حذف ===== */
  $("#cards").addEventListener("click", async (e) => {
    $("#dashError").textContent = "";
    const toTrash = e.target.closest("[data-trash]");
    if (toTrash) return moveToTrash(toTrash, toTrash.dataset.trash, false);
    const restore = e.target.closest("[data-restore]");
    if (restore) return moveToTrash(restore, restore.dataset.restore, true);
    const p = e.target.closest("[data-purge]");
    if (p) return purge([p.dataset.purge], `تحذف بلاغات «${p.dataset.word}»`, p);
    const res = e.target.closest("[data-resolve]");
    const reo = e.target.closest("[data-reopen]");
    const btn = res || reo;
    if (!btn) return;
    btn.disabled = true;
    const wordId = btn.dataset.resolve || btn.dataset.reopen;
    // ما نلمس اللي في السلة (deleted_at فيه وقت)
    const upd = () => db.from("word_reports").update({ resolved: !!res }).eq("word_id", wordId).eq("resolved", !res);
    let { error } = await upd().is("deleted_at", null);
    // عمود السلة مو موجود في قاعدة البيانات (ملف word_reports_trash.sql ما انشغّل): نحدّث بدونه
    if (error && /deleted_at/.test(error.message || "")) ({ error } = await upd());
    if (error) {
      btn.disabled = false;
      $("#dashError").textContent = "ما قدرنا نحدّث البلاغ، جرّب مرة ثانية." + (error.message ? ` (${error.message})` : "");
      return;
    }
    rows.forEach((r) => { if (r.word_id === wordId && !r.deleted_at) r.resolved = !!res; });
    render();
  });

  $$("[data-tab]").forEach((t) => t.addEventListener("click", () => {
    tab = t.dataset.tab;
    $$("[data-tab]").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    render();
  }));

  /* ===== التبديل بين البلاغات والرسائل ===== */
  $$("[data-view]").forEach((b) => b.addEventListener("click", () => {
    $$("[data-view]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    $("#reportsView").hidden = b.dataset.view !== "reports";
    $("#messagesView").hidden = b.dataset.view !== "messages";
  }));
  $("#search").addEventListener("input", render);
  $("#refreshBtn").addEventListener("click", load);

  /* ===== البداية: إذا مسجّل دخول من قبل ندخله على طول ===== */
  db.auth.getSession().then(({ data }) => {
    if (data.session) showDash(data.session.user);
    else showLogin();
  });
})();
