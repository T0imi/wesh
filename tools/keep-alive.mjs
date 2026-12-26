/* بوت يومي: يدخل على Supabase عشان المشروع المجاني ما يتوقف من قلة الاستخدام،
   ويتأكد إن قاعدة البيانات والغرف شغّالة. يشغّله .github/workflows/keep-alive.yml
   وتقدر تشغّله بنفسك:  node tools/keep-alive.mjs
   قراءة بس: ما يكتب ولا يحذف شي. ويستخدم المفتاح العام الموجود أصلاً في js/config.js */
import fs from "node:fs";

const cfg = fs.readFileSync(new URL("../js/config.js", import.meta.url), "utf8");
const url = cfg.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0];
const key = cfg.match(/sb_publishable_[\w-]+|eyJ[\w.-]+/)?.[0];
if (!url || !key) { console.error("ما لقيت رابط أو مفتاح Supabase في js/config.js"); process.exit(1); }

/** قاعدة البيانات: نقرا رسائل برمز وهمي، والمتوقع قائمة فاضية */
async function database() {
  const r = await fetch(`${url}/rest/v1/rpc/my_contact_messages`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ tokens: ["keep-alive"] }),
    signal: AbortSignal.timeout(20000)
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${body.slice(0, 200)}`);
  if (!Array.isArray(JSON.parse(body))) throw new Error(`رد غير متوقع: ${body.slice(0, 200)}`);
}

/** الغرف: ندخل قناة تجربة ونطلع */
function rooms() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${url.replace("https", "wss")}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`);
    const finish = (err) => { clearTimeout(timer); try { ws.close(); } catch { /* تجاهل */ } err ? reject(err) : resolve(); };
    const timer = setTimeout(() => finish(new Error("انتهت المهلة (٢٠ ثانية)")), 20000);
    ws.onopen = () => ws.send(JSON.stringify({
      topic: "realtime:keep-alive", event: "phx_join", ref: "1", join_ref: "1",
      payload: { config: { broadcast: { self: false }, presence: { key: "bot" }, postgres_changes: [] } }
    }));
    ws.onerror = (e) => finish(new Error(e.message || "تعذّر فتح الاتصال"));
    ws.onclose = (e) => finish(new Error(`انقفل الاتصال ${e.code}`));
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.event === "phx_reply" && m.ref === "1") finish(m.payload.status === "ok" ? null : new Error(JSON.stringify(m.payload)));
    };
  });
}

/** ٣ محاولات، عشان تقطيع بسيط بالنت ما يطلّع تنبيه على الفاضي */
async function check(name, fn) {
  for (let i = 1; i <= 3; i++) {
    const t = Date.now();
    try { await fn(); console.log(`✓ ${name} (${Date.now() - t}ms)`); return true; }
    catch (e) {
      console.log(`✗ ${name}، محاولة ${i}: ${e.message}`);
      if (i < 3) await new Promise((r) => setTimeout(r, 5000));
    }
  }
  return false;
}

const results = await Promise.all([check("قاعدة البيانات", database), check("الغرف", rooms)]);
if (results.includes(false)) {
  console.error("فيه جزء ما يرد. افتح لوحة Supabase، وإذا المشروع متوقف اضغط Restore.");
  process.exitCode = 1;
}
