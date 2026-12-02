/* اختبار لوحة النقاط: مين جاب الكلمة، ونقاط التخمين والشرح.
   التشغيل: node tests/board.test.js */
global.window = global;
global.WB = {};
require("../js/engine.js");
const E = WB.Engine;

let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? "✓ " : "✗ ") + msg); };

const teams = (n) => [
  { name: "A", players: [...Array(n)].map((_, i) => ({ id: "a" + i, name: "A" + i })) },
  { name: "B", players: [...Array(n)].map((_, i) => ({ id: "b" + i, name: "B" + i })) }
];
const game = (n, target = 10) => {
  const s = E.create(teams(n), { roundTime: 60, stealTime: 20, target, categories: ["x"] });
  s.turnTeam = 0;
  E.beginTurn(s);
  return s;
};

// جابوها: الشارح ياخذ نقطة شرح، ويختار واحد من فريقه (مو هو)
let s = game(3);
const ex = s.explainerId;
E.startTimer(s);
E.record(s, 0, { id: "w1", text: "x" });
ok(E.creditPending(s), "جابوها مع ٣ لاعبين: ننتظر الاختيار");
ok(s.stats[ex].explain === 1, "الشارح ياخذ نقطة شرح");
ok(E.creditCandidates(s).length === 2 && E.creditCandidates(s).every((p) => p.id !== ex), "القائمة فيها فريقه بدون الشارح");
ok(!E.credit(s, "b0"), "ما ينحسب للفريق الثاني");
ok(!E.credit(s, ex), "ما ينحسب للشارح نفسه");
const g = E.creditCandidates(s)[0].id;
ok(E.credit(s, g) && s.stats[g].guess === 1, "اللي جابها ياخذ نقطة تخمين");
ok(!E.credit(s, g), "ما ينحسب مرتين");

// سرقوها: القائمة فيها كل الفريق الثاني، والشارح ما ياخذ نقطة شرح
E.next(s);
E.startTimer(s);
E.startSteal(s);
E.record(s, 0, { id: "w2", text: "y" });
const ex2 = s.lastResult.explainerId;
ok(s.lastResult.stolen && E.creditCandidates(s).length === 3, "سرقوها: كل الفريق الثاني بالقائمة");
ok(!(s.stats[ex2] && s.stats[ex2].explain), "ما فيه نقطة شرح على السرقة");
ok(E.credit(s, null) && s.lastResult.guesserId === null && !E.creditPending(s), "«ما أدري»: النقطة للفريق بس");

// ما أحد جابها: ما فيه اختيار
E.next(s);
E.startTimer(s);
E.startSteal(s);
E.record(s, null, { id: "w3" });
ok(s.lastResult.credit === null && !E.creditPending(s), "ما أحد جابها: بدون اختيار");

// فريق فيه لاعبين بس: القائمة تطلع بعد (فيها الزميل و«ما أدري»)
const s2 = game(2);
E.startTimer(s2);
E.record(s2, 0, { id: "q" });
ok(E.creditPending(s2) && E.creditCandidates(s2).length === 1, "فريق بلاعبين: القائمة تطلع وفيها الزميل");
ok(E.credit(s2, E.creditCandidates(s2)[0].id) && !!s2.lastResult.guesserId, "فريق بلاعبين: الاختيار يشتغل");

// الترتيب
const lb = E.leaderboard(s);
ok(lb.length === 6 && lb.every((r, i) => !i || lb[i - 1].total >= r.total), "اللوحة مرتبة بالمجموع");
ok(E.leaderboard(s, "explain")[0].explain >= E.leaderboard(s, "explain")[1].explain, "الترتيب بالشرح");

// آخر نقطة تفوز: ننتظر الاختيار في شاشة الفوز، ومباراة جديدة تصفّر اللوحة
const s3 = game(3, 1);
E.startTimer(s3);
E.record(s3, 0, { id: "z" });
ok(s3.phase === "win" && E.creditPending(s3), "الفوز: الاختيار قبل اللوحة");
E.rematch(s3);
ok(Object.keys(s3.stats).length === 0, "مباراة ثانية تصفّر اللوحة");

// زر التراجع: النقطة راحت لفريق غلط
const s4 = game(3);
const ex4 = s4.explainerId;
E.startTimer(s4);
E.record(s4, 0, { id: "r1" });                       // «جابوها» بالغلط
const g4 = E.creditCandidates(s4)[0].id;
E.credit(s4, g4);
ok(E.reassign(s4, 1), "التصحيح لفريق ثاني يشتغل");
ok(s4.teams[0].score === 0 && s4.teams[1].score === 1, "النقطة انتقلت للفريق الصح");
ok(s4.stats[ex4].explain === 0 && s4.stats[g4].guess === 0, "انلغت نقطة الشرح والتخمين القديمة");
ok(s4.lastResult.stolen && E.creditPending(s4) && E.creditCandidates(s4).every((p) => p.id[0] === "b"), "يرجع يسأل مين سرقها من الفريق الثاني");
ok(!E.reassign(s4, 1), "نفس الفريق: ما يتغير شي");
ok(E.reassign(s4, null) && s4.teams[1].score === 0 && !E.creditPending(s4), "«ما أحد جابها»: ما فيه نقطة ولا سؤال");
ok(E.reassign(s4, 0) && s4.teams[0].score === 1 && s4.stats[ex4].explain === 1, "رجّعناها للفريق الأول: نقطة الشرح رجعت");

// النقطة الغلط هي اللي فوّزت: التصحيح يلغي الفوز
const s5 = game(3, 1);
E.startTimer(s5);
E.record(s5, 0, { id: "w" });
ok(s5.phase === "win", "فوز بنقطة غلط");
ok(E.reassign(s5, null) && s5.phase === "result" && s5.winner === null, "التصحيح يلغي الفوز ويرجع للنتيجة");
ok(E.reassign(s5, 1) && s5.phase === "win" && s5.winner === 1, "والنقطة الصح تفوّز الفريق الصح");

console.log(fails ? `\n${fails} اختبار فشل` : "\nكل الاختبارات نجحت");
process.exit(fails ? 1 : 0);
