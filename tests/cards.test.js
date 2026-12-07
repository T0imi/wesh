/* اختبار كروت الفرق: الاختيار، متى تنلعب، وأثر كل كرت على الوقت والنقاط.
   التشغيل: node tests/cards.test.js */
global.window = global;
global.WB = {};
require("../js/engine.js");
const E = WB.Engine;

let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? "✓ " : "✗ ") + msg); };

const teams = () => [
  { name: "A", players: [0, 1, 2].map((i) => ({ id: "a" + i, name: "A" + i })) },
  { name: "B", players: [0, 1, 2].map((i) => ({ id: "b" + i, name: "B" + i })) }
];
const word = (i) => ({ id: "w" + i, text: "كلمة" + i, catName: "x" });
function game(picks = [["mute", "double", "shield"], ["join", "extend", "rush"]], target = 10) {
  const s = E.create(teams(), { roundTime: 60, stealTime: 20, target, categories: ["x"] });
  E.setupCards(s, picks);
  s.turnTeam = 0;
  E.beginTurn(s);
  return s;
}
const A = 0, B = 1;

// الاختيار
let s = game([["mute", "mute", "bogus"], []]);
ok(s.cards.hands[A].length === 3 && s.cards.hands[A][0] === "mute" && new Set(s.cards.hands[A]).size === 3, "الكروت الناقصة تكمل بالقرعة لين ٣ وبدون تكرار");
ok(s.cards.hands[B].length === 3, "الفريق اللي ما اختار ياخذ ٣ بالقرعة");

// متى ينلعب الكرت
s = game();
ok(!E.playCard(s, A, "rush"), "ما تقدر تلعب كرت مو عندك");
ok(!E.playCard(s, B, "extend"), "تمديد لفريقك بس (في دورك)");
ok(!E.playCard(s, A, "mute", "a1"), "ميوت ما ينلعب على فريقك");
ok(E.playCard(s, A, "double"), "دبل في دورك: ينلعب");
ok(!E.playCard(s, A, "shield"), "كرت واحد لكل فريق بالدور");
ok(E.playCard(s, B, "rush"), "الخصم يقدر يلعب كرته بنفس الدور");
E.startTimer(s);
ok(s.timerTotal === 45000, "عجّلوا: ٦٠ ← ٤٥ ثانية");
ok(!E.playCard(s, B, "join"), "بعد ما يبدأ الوقت: ما فيه كروت");

// دبل: نقطتين، وإذا انسرقت تروح للخصم نقطتين
E.record(s, A, word(1));
ok(s.teams[A].score === 2 && s.lastResult.pts === 2, "دبل: الكلمة بنقطتين");
E.credit(s, "a1");
E.next(s); // دور B
E.playCard(s, A, "double") || true; // (دبل انلعب قبل)
ok(E.cardsLeft(s, A).length === 2, "الكرت ينلعب مرة وحدة بالمباراة");

// تمديد
ok(E.playCard(s, B, "extend"), "تمديد في دوركم");
E.startTimer(s);
ok(s.timerTotal === 75000, "تمديد: ٦٠ ← ٧٥ ثانية");
E.startSteal(s);
E.record(s, A, word(2));
ok(s.lastResult.stolen && s.teams[A].score === 3, "سرقة عادية بدون دبل: نقطة");

// حصانة: بعدها محد يلعب
s = game();
s.turnTeam = B; E.beginTurn(s);
ok(E.playCard(s, A, "shield"), "حصانة على دور الخصم");
ok(!E.playCard(s, B, "extend") && E.cardBlock(s, B, "extend") === "locked", "بعد الحصانة: الخصم ما يقدر يلعب كرته");
E.next(s);
ok(E.cardBlock(s, A, "mute", "a1") === "kind" && !s.turnCards.locked, "الدور الجاي: الكروت ترجع تنفتح");

// ميوت: المسكّت ما يطلع في «مين جابها»
s = game();
s.turnTeam = B; E.beginTurn(s);
const muted = E.muteTargets(s)[0].id;
ok(!E.playCard(s, A, "mute", s.explainerId), "ما تسكّت الشارح");
ok(E.playCard(s, A, "mute", muted), "ميوت على لاعب من الخصم");
E.startTimer(s);
E.record(s, B, word(3));
ok(!E.creditCandidates(s).some((p) => p.id === muted), "اللي عليه ميوت ما يطلع في القائمة");
ok(!E.credit(s, muted), "وما ينحسب له لو حاولوا");

// دخّلونا: أسماء الفريقين، والنقطة لفريق اللي جابها
s = game();
s.turnTeam = A; E.beginTurn(s);
ok(E.playCard(s, B, "join"), "دخّلونا على دور الخصم");
ok(E.playCard(s, A, "double"), "والخصم يدبل بنفس الدور");
const exA = s.explainerId;
E.startTimer(s);
E.record(s, A, word(4));
const names = E.creditCandidates(s).map((p) => p.id);
ok(names.some((id) => id[0] === "a") && names.some((id) => id[0] === "b") && !names.includes(exA), "دخّلونا: القائمة فيها الفريقين بدون الشارح");
ok(s.teams[A].score === 2, "مبدئياً النقاط لفريق الشارح");
E.credit(s, "b0");
ok(s.teams[A].score === 0 && s.teams[B].score === 2, "جابها واحد من الفريق الثاني: النقطتين تروح لهم");
ok(s.lastResult.stolen && s.lastResult.to === B && !(s.stats[exA] && s.stats[exA].explain), "تنحسب سرقة، والشارح ما ياخذ نقطة شرح");
ok(s.stats.b0.guess === 1, "اللي جابها ياخذ نقطة تخمين");
// التصحيح بعدها يشتغل بالنقطتين
ok(E.reassign(s, null) && s.teams[B].score === 0 && s.teams[A].score === 0, "التصحيح لـ«ما أحد جابها»: تنشال النقطتين");

// دخّلونا يفوّز الخصم
s = game(undefined, 3);
s.teams[B].score = 2;
s.turnTeam = A; E.beginTurn(s);
E.playCard(s, B, "join");
E.startTimer(s);
E.record(s, A, word(5));
E.credit(s, "b1");
ok(s.phase === "win" && s.winner === B, "دخّلونا: لو الخصم وصل الهدف بالنقطة، يفوز هو");

// دبل يفوّز
s = game(undefined, 3);
s.teams[A].score = 1;
E.playCard(s, A, "double");
E.startTimer(s);
E.record(s, A, word(6));
ok(s.phase === "win" && s.winner === A && s.teams[A].score === 3, "دبل يوصّل للهدف ويفوز");

// عجّلوا ما ينزّل الوقت تحت ١٥ ثانية
s = E.create(teams(), { roundTime: 20, stealTime: 20, target: 10, categories: ["x"] });
E.setupCards(s, [["mute"], ["rush"]]);
s.turnTeam = A; E.beginTurn(s);
E.playCard(s, B, "rush"); E.startTimer(s);
ok(s.timerTotal === 15000, "عجّلوا: ما ينزل تحت ١٥ ثانية");

// مباراة ثانية: الكروت ترجع
E.rematch(s);
ok(E.cardsLeft(s, B).length === 3 && s.turnCards && !s.turnCards.played.length, "مباراة ثانية: الكروت ترجع كاملة");

// بدون كروت: نفس اللعب القديم
s = E.create(teams(), { roundTime: 60, stealTime: 20, target: 10, categories: ["x"] });
s.turnTeam = A; E.beginTurn(s);
ok(!s.cards && !s.turnCards && !E.playCard(s, A, "double"), "الكروت مطفية: ما فيه كروت");
E.startTimer(s);
ok(s.timerTotal === 60000, "الوقت عادي");

console.log(fails ? `\n${fails} فشل` : "\nكل الاختبارات نجحت");
process.exit(fails ? 1 : 0);
