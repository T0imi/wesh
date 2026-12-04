/* يطبّق ملف مراجعة الكلمات (docs/words-review.md) على بنك الكلمات (js/words.js).
   التشغيل: node tools/apply-word-review.js
   - الجزء ١: تصحيح الإملاء (جدول: الحين | التصحيح | الفئة)
   - الجزء ٢: تغيير مستوى («- كلمة: سهل ← **متوسط**») أو حذف مع بديل
     («- كلمة: **تنحذف** ...، وبدالها «عبارة» في **مستوى**»)
   - الجزء ٣: كلمات جديدة تحت «### الفئة» و«**المستوى**»
   ويرفع BANK_VERSION لأن ترتيب الكلمات تغيّر. */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const WORDS = path.join(ROOT, "js", "words.js");
const REVIEW = path.join(ROOT, "docs", "words-review.md");

// نحمّل البنك الحالي
const store = new Map();
global.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
global.window = global;
global.WB = {};
require(WORDS);
const LV = { "سهل": "easy", "متوسط": "medium", "صعب": "hard" };
const cats = WB.CATEGORIES.map((c) => ({ id: c.id, name: c.name, easy: [...c.easy], medium: [...c.medium], hard: [...c.hard] }));
const byName = new Map(cats.map((c) => [c.name, c]));
const log = [];
const fail = (m) => { console.error("✗ " + m); process.exitCode = 1; };

function find(word, catName) {
  const list = catName ? [byName.get(catName)] : cats;
  for (const c of list) for (const lv of ["easy", "medium", "hard"]) {
    const i = c[lv].indexOf(word);
    if (i !== -1) return { c, lv, i };
  }
  return null;
}

const md = fs.readFileSync(REVIEW, "utf8").replace(/\r\n/g, "\n");
const part = (n) => md.split(`## الجزء ${n}`)[1].split("\n## ")[0];

// ١) الإملاء
for (const m of part("١").matchAll(/^\| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|$/gm)) {
  const [, from, to, catName] = m.map((s) => s && s.trim());
  if (from === "الحين" || /^-+$/.test(from)) continue;
  const f = find(from, catName);
  if (!f) { fail(`إملاء: ما لقيت «${from}» في ${catName}`); continue; }
  f.c[f.lv][f.i] = to;
  log.push(`إملاء: ${from} ← ${to}`);
}

// ٢) المستويات والحذف
let curCat = null;
for (const line of part("٢").split("\n")) {
  const h = line.match(/^### (.+)$/);
  if (h) { curCat = h[1].trim(); continue; }
  const del = line.match(/^- (.+?): \*\*تنحذف\*\*.*?وبدالها «(.+?)» في \*\*(سهل|متوسط|صعب)\*\*/);
  if (del) {
    const f = find(del[1].trim(), curCat);
    if (!f) { fail(`حذف: ما لقيت «${del[1]}»`); continue; }
    f.c[f.lv].splice(f.i, 1);
    byName.get(curCat)[LV[del[3]]].push(del[2].trim());
    log.push(`حذف: ${del[1]} ← بدالها ${del[2]} (${del[3]})`);
    continue;
  }
  const mv = line.match(/^- (.+?): (سهل|متوسط|صعب) ← \*\*(سهل|متوسط|صعب)\*\*/);
  if (mv) {
    const f = find(mv[1].trim(), curCat);
    if (!f) { fail(`مستوى: ما لقيت «${mv[1]}» في ${curCat}`); continue; }
    if (f.lv !== LV[mv[2]]) { fail(`مستوى: «${mv[1]}» مو في ${mv[2]}`); continue; }
    f.c[f.lv].splice(f.i, 1);
    f.c[LV[mv[3]]].push(mv[1].trim());
    log.push(`مستوى: ${mv[1]} ${mv[2]} ← ${mv[3]}`);
  }
}

// ٣) الجديد
curCat = null;
let curLv = null;
let added = 0;
for (const line of part("٣").split("\n")) {
  const h = line.match(/^### (.+)$/);
  if (h) { curCat = h[1].trim(); curLv = null; if (!byName.has(curCat)) fail(`فئة غير معروفة: ${curCat}`); continue; }
  const l = line.match(/^\*\*(سهل|متوسط|صعب)\*\*$/);
  if (l) { curLv = LV[l[1]]; continue; }
  const w = line.match(/^- (.+)$/);
  if (w && curCat && curLv) {
    const word = w[1].trim();
    if (find(word)) { fail(`جديدة بس موجودة أصلاً: «${word}»`); continue; }
    byName.get(curCat)[curLv].push(word);
    added++;
  }
}
log.push(`جديدة: ${added} كلمة`);

// نكتب البنك من جديد
const q = (s) => JSON.stringify(s);
const block = (arr) => {
  const lines = [];
  for (let i = 0; i < arr.length; i += 6) lines.push("      " + arr.slice(i, i + 6).map(q).join(", "));
  return lines.join(",\n");
};
const catsJs = "WB.CATEGORIES = [\n" + cats.map((c) => `  {
    id: ${q(c.id)},
    name: ${q(c.name)},
    easy: [
${block(c.easy)}
    ],
    medium: [
${block(c.medium)}
    ],
    hard: [
${block(c.hard)}
    ]
  }`).join(",\n") + "\n];";

let src = fs.readFileSync(WORDS, "utf8");
const crlf = src.includes("\r\n");
src = src.replace(/\r\n/g, "\n");
const start = src.indexOf("WB.CATEGORIES = [");
const end = src.indexOf("\n];", start) + 3;
if (start < 0 || end < 3) throw new Error("ما لقيت WB.CATEGORIES في words.js");
src = src.slice(0, start) + catsJs + src.slice(end);
// رقم البنك: الترتيب تغيّر، فسجل الكلمات المستخدمة لازم يبدأ من جديد
src = src.replace(/const BANK_VERSION = "(\d+)";/, (_, v) => `const BANK_VERSION = "${Number(v) + 1}";`);

if (process.exitCode) { console.error("\nما كتبت شي بسبب الأخطاء فوق."); process.exit(1); }
fs.writeFileSync(WORDS, crlf ? src.replace(/\n/g, "\r\n") : src);
log.forEach((l) => console.log("✓ " + l));
const total = cats.reduce((n, c) => n + c.easy.length + c.medium.length + c.hard.length, 0);
console.log(`\nالبنك الحين: ${total} كلمة`);
cats.forEach((c) => console.log(`  ${c.name}: ${c.easy.length} / ${c.medium.length} / ${c.hard.length}`));
