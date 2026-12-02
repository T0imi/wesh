/* «تواصل معنا» و«مراجعاتي»:
   - الرسالة تنرسل لجدول contact_messages في Supabase، وتطلع للأدمن في لوحة الإدارة.
   - كل رسالة لها رقم سري يتحفظ في هالجهاز بس. فيه يشوف المرسل حالة رسائله ورد الأدمن،
     وما أحد غيره يقدر يشوفها (ما فيه تسجيل دخول). */
window.WB = window.WB || {};

WB.Contact = (() => {
  const EMAIL = "wesh.word1@gmail.com";
  const LAST_KEY = "wb.contactLast";  // وقت آخر رسالة من هالجهاز
  const MINE_KEY = "wb.myMessages";   // رسائلي: [{token, topic, message, at}]
  const SEEN_KEY = "wb.seenReplies";  // الردود اللي شافها (عشان نقطة «رد جديد»)
  const COOLDOWN_MS = 60 * 1000;      // رسالة وحدة كل دقيقة، عشان ما أحد يغرّق اللوحة
  const MAX = 1000;

  const TOPICS = [
    { id: "question", label: "سؤال أو استفسار" },
    { id: "problem", label: "مشكلة تقنية" },
    { id: "suggestion", label: "اقتراح أو فكرة" },
    { id: "words", label: "اقتراح كلمات" },
    { id: "other", label: "غير ذلك" }
  ];
  const STATUSES = {
    new: "وصلت",
    review: "قيد المراجعة",
    replied: "تم الرد",
    closed: "مغلقة"
  };
  const ar = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  /** «قبل دقيقة / دقيقتين / ٣ دقايق / ١١ دقيقة» */
  function unit(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    return `${ar(n)} ${n <= 10 ? few : many}`;
  }
  function ago(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "قبل شوي";
    if (s < 3600) return `قبل ${unit(Math.floor(s / 60), "دقيقة", "دقيقتين", "دقايق", "دقيقة")}`;
    if (s < 86400) return `قبل ${unit(Math.floor(s / 3600), "ساعة", "ساعتين", "ساعات", "ساعة")}`;
    return `قبل ${unit(Math.floor(s / 86400), "يوم", "يومين", "أيام", "يوم")}`;
  }

  const topicLabel = (id) => (TOPICS.find((t) => t.id === id) || TOPICS[TOPICS.length - 1]).label;
  const statusLabel = (id) => STATUSES[id] || STATUSES.new;

  const cut = (v, n) => {
    const s = v == null ? "" : String(v).trim();
    return s ? s.slice(0, n) : null;
  };
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* تجاهل */ }
  }

  /** رقم سري عشوائي (٣٢ حرف) */
  function newToken() {
    const b = new Uint8Array(16);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => (b[i] = Math.random() * 256));
    return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  function waitLeft() {
    const last = Number(read(LAST_KEY, 0)) || 0;
    return Math.max(0, COOLDOWN_MS - (Date.now() - last));
  }

  const mine = () => read(MINE_KEY, []);

  async function supabaseInsert(row) {
    const { error } = await (await WB.Reports.getClient()).from("contact_messages").insert(row);
    if (error) throw error;
  }
  async function supabaseMine(tokens) {
    const { data, error } = await (await WB.Reports.getClient()).rpc("my_contact_messages", { tokens });
    if (error) throw error;
    return data || [];
  }
  let insert = supabaseInsert;
  let fetchMine = supabaseMine;

  /** يتأكد من الرسالة قبل الإرسال. يرجّع نص الخطأ، أو "" إذا كل شي تمام */
  function validate({ message, contact }) {
    const m = (message || "").trim();
    if (m.length < 5) return "اكتب رسالتك (٥ أحرف على الأقل).";
    if (m.length > MAX) return "الرسالة طويلة، خلّها أقل من ١٠٠٠ حرف.";
    const c = (contact || "").trim();
    if (c && !isEmail(c)) return "الإيميل مكتوب غلط. صحّحه أو خلّه فاضي.";
    return "";
  }

  /** يرسل رسالة. يرجّع {ok, error} */
  async function send({ topic, message, name, contact, trap }) {
    // trap: خانة مخفية ما يعبّيها إلا البرامج الآلية
    if (trap) return { ok: true };
    const err = validate({ message, contact });
    if (err) return { ok: false, error: err };
    if (waitLeft() > 0) return { ok: false, error: "أرسلت رسالة قبل شوي. انتظر دقيقة وجرّب مرة ثانية." };
    const row = {
      token: newToken(),
      topic: TOPICS.some((t) => t.id === topic) ? topic : "other",
      message: cut(message, MAX),
      name: cut(name, 40),
      contact: cut(contact, 120),
      device_id: WB.Reports.deviceId()
    };
    try {
      await insert(row);
      write(LAST_KEY, Date.now());
      // نحفظ الرسالة عندنا عشان تطلع في «مراجعاتي» حتى قبل ما نجيب حالتها
      write(MINE_KEY, [{ token: row.token, topic: row.topic, message: row.message, at: new Date().toISOString() }, ...mine()].slice(0, 30));
      return { ok: true };
    } catch {
      return { ok: false, error: `ما قدرنا نرسل الرسالة. تأكد من النت، أو راسلنا على ${EMAIL}` };
    }
  }

  /** «مراجعاتي»: رسائل هالجهاز مع حالتها ورد الأدمن.
      يرجّع {items, offline}. إذا ما فيه نت نعرض النسخة المحفوظة بحالة «وصلت». */
  async function loadMine() {
    const local = mine();
    if (!local.length) return { items: [], offline: false };
    let remote = null;
    try { remote = await fetchMine(local.map((m) => m.token)); } catch { remote = null; }
    const byToken = new Map((remote || []).map((r) => [r.token, r]));
    const items = local.map((m) => {
      const r = byToken.get(m.token);
      return {
        token: m.token,
        topic: r ? r.topic : m.topic,
        message: r ? r.message : m.message,
        status: r ? r.status : "new",
        reply: r ? r.reply : null,
        repliedAt: r ? r.replied_at : null,
        createdAt: r ? r.created_at : m.at
      };
    });
    return { items, offline: remote === null };
  }

  /* نقطة «رد جديد»: الرد ينحسب جديد لين يفتح «مراجعاتي» */
  const replyKey = (it) => `${it.token}:${it.repliedAt || ""}`;
  const isUnread = (it) => !!it.reply && !read(SEEN_KEY, []).includes(replyKey(it));
  function markSeen(items) {
    const seen = new Set(read(SEEN_KEY, []));
    items.filter((it) => it.reply).forEach((it) => seen.add(replyKey(it)));
    write(SEEN_KEY, [...seen].slice(-60));
  }

  return {
    EMAIL, TOPICS, MAX, topicLabel, statusLabel, validate, send, waitLeft, ago,
    mine, loadMine, isUnread, markSeen,
    _setInsert: (fn) => { insert = fn; },   // للاختبارات بس
    _setFetchMine: (fn) => { fetchMine = fn; }
  };
})();
