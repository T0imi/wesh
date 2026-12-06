/* اختبار مود «كل لاعب لحاله»: القرعة العادلة، النقاط، النقص، التصحيح، ونهاية المباراة.
   التشغيل: node tests/solo.test.js */
global.window = global;
global.WB = {};
require("../js/engine.js");
const E = WB.Engine;

let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? "✓ " : "✗ ") + msg); };

const players = (n) => [...Array(n)].map((_, i) => ({ id: "p" + i, name: "P" + i }));
const game = (n = 4, rounds = 2) => {
  const s = E.createSolo(players(n), { roundTime: 60, rounds, categories: ["x"] });
  E.beginTurn(s);
  return s;
};
const word = (i) => ({ id: "w" + i, text: "كلمة" + i, catName: "x" });
const others = (s) => s.players.filter((p) => p.id !== s.explainerId);

// البداية
let s = game(4, 2);
ok(E.isSolo(s) && s.phase === "turn" && s.explainerId, "تبدأ المباراة بشارح بالقرعة");
ok(s.cycle === 1 && s.queue.length === 3, "الجولة الأولى: ٣ باقين بعد أول شارح");
ok(E.soloTurnsLeft(s) === 7, "باقي ٧ أدوار بعد الحالي (٤ لاعبين × جولتين − ١)");

// جابوها: الشارح +١، ومين جابها +١
let ex = s.explainerId;
E.startTimer(s);
E.recordSolo(s, true, word(1));
ok(s.phase === "result" && E.creditPending(s), "جابوها: ننتظر الشارح يختار مين جابها");
ok(s.scores[ex] === 1, "الشارح ياخذ نقطة");
ok(E.creditCandidates(s).length === 3 && E.creditCandidates(s).every((p) => p.id !== ex), "القائمة فيها الكل ما عدا الشارح");
ok(!E.credit(s, ex), "ما ينحسب للشارح نفسه");
let g = others(s)[0].id;
ok(E.credit(s, g) && s.scores[g] === 1 && s.stats[g].guess === 1, "اللي جابها ياخذ نقطة");
ok(!E.credit(s, g), "ما ينحسب مرتين");
ok(s.usedWords.includes("w1"), "الكلمة تنحفظ عشان ما تتكرر");

// محد جابها: الشارح −١ (ونقاطه ما تنزل تحت الصفر)
E.next(s);
let ex2 = s.explainerId;
ok(ex2 !== ex, "الشارح الجاي غير اللي قبله");
const before = s.scores[ex2];
E.startTimer(s);
E.recordSolo(s, false, word(2));
ok(!E.creditPending(s), "محد جابها: ما فيه اختيار");
ok(s.scores[ex2] === Math.max(0, before - 1), "الشارح ينقص نقطة، وما ينزل تحت الصفر");
ok(s.lastResult.penalty === (before > 0 ? 1 : 0), "ينحفظ كم انقص منه");

// الشارح عنده نقاط ثم محد جابها: ينقص فعلاً
s = game(3, 3);
ex = s.explainerId;
s.scores[ex] = 2;
E.recordSolo(s, false, word(3));
ok(s.scores[ex] === 1 && s.lastResult.penalty === 1, "عنده ٢: يصير ١");

// التصحيح: محد جابها ← جابوها
ok(E.reassign(s, 0) && s.scores[ex] === 3 && E.creditPending(s), "التصحيح لجابوها: يرجع اللي انقص +١ للشرح، وننتظر مين جابها");
g = others(s)[1].id;
E.credit(s, g);
ok(s.scores[g] === 1, "اللي جابها ياخذ نقطته بعد التصحيح");
// والعكس: جابوها ← محد جابها
ok(E.reassign(s, null) && s.scores[ex] === 1 && s.scores[g] === 0 && s.stats[g].guess === 0, "التصحيح لمحد جابها: تنشال نقطة اللي جابها وينقص الشارح");
ok(!E.reassign(s, null), "نفس النتيجة: ما يتغير شي");
ok(s.stats[ex].explain === 0 && s.stats[ex].miss === 1, "إحصائيات الشارح صحيحة بعد التصحيحين");

// القرعة العادلة: كل لاعب يشرح مرة بكل جولة، والمباراة تنتهي بعد آخر جولة
s = game(4, 3);
const counts = {};
let turns = 0;
while (s.phase !== "win" && turns < 50) {
  counts[s.explainerId] = (counts[s.explainerId] || 0) + 1;
  E.startTimer(s);
  E.recordSolo(s, turns % 2 === 0, word(100 + turns));
  if (E.creditPending(s)) E.credit(s, others(s)[0].id);
  turns++;
  if (s.phase === "result") E.next(s);
}
ok(turns === 12, `١٢ دور بالضبط (٤ لاعبين × ٣ جولات) — صار ${turns}`);
ok(Object.values(counts).every((c) => c === 3), "كل لاعب شرح ٣ مرات بالضبط");
ok(s.phase === "win", "بعد آخر دور: الفوز");
const top = Math.max(...Object.values(s.scores));
ok(E.soloWinners(s).every((p) => s.scores[p.id] === top) && E.soloWinners(s).length >= 1, "الفايز صاحب أعلى نقاط");
const lb = E.leaderboard(s, "total");
ok(lb[0].total === top && lb.every((r, i) => i === 0 || lb[i - 1].total >= r.total), "لوحة النقاط مرتبة بالنقاط");

// آخر دور: الاختيار يصير في شاشة الفوز
s = game(3, 1);
E.recordSolo(s, true, word(1)); E.credit(s, others(s)[0].id); E.next(s);
E.recordSolo(s, true, word(2)); E.credit(s, others(s)[0].id); E.next(s);
E.recordSolo(s, true, word(3));
ok(s.phase === "win" && E.creditPending(s), "آخر كلمة: نروح للفوز وننتظر مين جابها");

// لاعب طلع (غير متصل): يتخطّاه الدور، ولو رجع يكمل
s = game(4, 1);
const first = s.explainerId;
const offId = s.queue[0];
s.players.find((p) => p.id === offId).off = true;
E.recordSolo(s, true, word(1)); E.credit(s, null); E.next(s);
ok(s.explainerId !== offId && s.explainerId !== first, "اللاعب الغير متصل ما يجيه الدور");
ok(E.soloTurnsLeft(s) === 1, "الأدوار الباقية ما تحسب الغير متصل");

// لاعب جديد ينضم وسط الجولة (أونلاين): يدخل الطابور
s = game(3, 1);
s.players.push({ id: "new", name: "جديد" }); s.scores.new = 0; s.queue.push("new");
let seen = false;
for (let i = 0; i < 5 && s.phase !== "win"; i++) {
  if (s.explainerId === "new") seen = true;
  E.recordSolo(s, false, word(200 + i)); E.next(s);
}
ok(seen, "اللاعب الجديد ياخذ دوره بنفس الجولة");

// مباراة ثانية
s = game(3, 1);
E.recordSolo(s, true, word(1)); E.credit(s, others(s)[0].id);
E.rematch(s);
ok(Object.values(s.scores).every((v) => v === 0) && s.cycle === 1 && s.phase === "turn" && !s.lastResult, "مباراة ثانية: كل شي يتصفّر");

// مود الفرق ما تأثر
const t = E.create([{ name: "A", players: players(2) }, { name: "B", players: [{ id: "b0", name: "B0" }, { id: "b1", name: "B1" }] }], { roundTime: 60, stealTime: 20, target: 3, categories: ["x"] });
E.beginTurn(t);
ok(!E.isSolo(t) && E.allPlayers(t).length === 4 && E.explainer(t), "مود الفرق: نفس الشغل القديم");

console.log(fails ? `\n${fails} فشل` : "\nكل الاختبارات نجحت");
process.exit(fails ? 1 : 0);
