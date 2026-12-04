/* اختبار اختيار الكلمات: ما تتكرر لين يخلص البنك، والكلمات الممنوعة ما تطلع.
   التشغيل: node tests/words.test.js */
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};
global.window = global;
global.WB = {};
require("../js/words.js");
const W = WB.Words;
const cats = WB.CATEGORIES.map((c) => c.id);
const total = W.count();

let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? "✓ " : "✗ ") + msg); };

// ١) دورة كاملة بدون ولا تكرار
const seen = new Set();
let firstRepeatAt = null;
for (let i = 0; i < total; i++) {
  const w = W.pick(cats);
  if (seen.has(w.id) && firstRepeatAt === null) firstRepeatAt = i;
  seen.add(w.id);
  W.markUsed(w.id);
}
ok(firstRepeatAt === null, `${total} كلمة بدون ولا تكرار (أول تكرار: ${firstRepeatAt})`);
ok(seen.size === total, "كل كلمات البنك طلعت في الدورة");

// ٢) بعد ما يخلص البنك تبدأ دورة جديدة عادي
const after = W.pick(cats);
ok(!!after && !!after.id, "بعد ما يخلص البنك: دورة جديدة");

// ٣) الكلمات الممنوعة (معرّف أو بصمة) ما تطلع أبداً
W.reset();
const banId = W.pick(cats).id;
const banHash = W.hash(W.pick(cats).id);
let leaked = false;
for (let i = 0; i < 400; i++) {
  const w = W.pick(cats, [banId, banHash]);
  if (w.id === banId || W.hash(w.id) === banHash) leaked = true;
  W.markUsed(w.id);
}
ok(!leaked, "الكلمة الممنوعة والكلمة المحروقة (البصمة) ما طلعت");

// ٤) تاريخ الشلة: الكلمات المسجّلة من جهاز ثاني ما تطلع
W.reset();
const history = [];
for (let i = 0; i < 50; i++) { const w = W.pick(cats); history.push(w.id); W.markUsed(w.id); }
W.reset();
W.markUsedMany(history);
let fromHistory = 0;
for (let i = 0; i < total - 50; i++) { const w = W.pick(cats); if (history.includes(w.id)) fromHistory++; W.markUsed(w.id); }
ok(fromHistory === 0, "كلمات تاريخ الشلة ما رجعت قبل ما يخلص الباقي");

// ٥) التنويع: أول ٤٠ كلمة من فئات مختلفة
W.reset();
const catSet = new Set();
for (let i = 0; i < 40; i++) { const w = W.pick(cats); catSet.add(w.cat); W.markUsed(w.id); }
ok(catSet.size >= Math.min(6, cats.length), `التنويع: ${catSet.size} فئات في أول ٤٠ كلمة`);

// ٦) البصمة ثابتة وقصيرة
ok(W.hash("food:easy:1") === W.hash("food:easy:1") && W.hash("food:easy:1") !== W.hash("food:easy:2") && W.hash("x").length <= 16, "البصمة ثابتة وقصيرة");

console.log(fails ? `\n${fails} اختبار فشل` : "\nكل الاختبارات نجحت");
process.exit(fails ? 1 : 0);
