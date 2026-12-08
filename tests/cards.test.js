/* اختبار وسائل المساعدة (مود الفرق): متى تنستخدم، وأثرها على الوقت والنقاط.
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
function game(target = 10, turn = 0) {
  const s = E.create(teams(), { roundTime: 60, stealTime: 20, target, categories: ["x"] });
  E.setupCards(s);
  // للاختبار: نعطي الفريقين كل الوسائل عشان نجرّب كل وحدة
  s.cards.hands = [E.CARD_IDS.slice(), E.CARD_IDS.slice()];
  s.turnTeam = turn;
  E.beginTurn(s);
  return s;
}
const A = 0, B = 1;

// الاختيار: ٣ لكل فريق، والناقص بالقرعة
let p = E.create(teams(), { roundTime: 60, stealTime: 20, target: 10, categories: ["x"] });
E.setupCards(p, [["rush", "rush", "bogus"], []]);
ok(p.cards.hands[A].length === 3 && p.cards.hands[A][0] === "rush" && new Set(p.cards.hands[A]).size === 3, "اختاروا وحدة: الباقي يكمل بالقرعة لين ٣ وبدون تكرار");
ok(p.cards.hands[B].length === 3, "الفريق اللي ما اختار ياخذ ٣ بالقرعة");
E.setupCards(p, [["rush", "join", "eyes", "mute"], []]);
ok(p.cards.hands[A].join() === "rush,join,eyes", "ما ياخذ أكثر من ٣");
p.turnTeam = A; E.beginTurn(p);
ok(E.cardBlock(p, A, "double") === "used" || !p.cards.hands[A].includes("double"), "الوسيلة اللي ما اخترتوها ما تقدرون تستخدمونها");

let s = game();
ok(E.cardsLeft(s, A).length === 6, "(للاختبار) الفريق عنده كل الوسائل");

// متى تنستخدم
ok(!E.playCard(s, B, "rush"), "عجّلوا ما تنستخدم قبل ما يبدأ الوقت");
ok(!E.playCard(s, B, "join"), "دخّلونا ما تنستخدم قبل ما يبدأ الوقت");
ok(!E.playCard(s, A, "eyes"), "غمّض على الخصم بس");
ok(E.playCard(s, B, "eyes"), "غمّض قبل الدور على الخصم");
ok(!E.playCard(s, B, "mute", "a1"), "وسيلة وحدة لكل فريق بالدور");
ok(E.playCard(s, A, "double"), "دبلها لفريقك قبل ما تطلع الكلمة");
ok(E.wordLevel(s) === "hard", "دبلها: الكلمة تطلع صعبة");

// دبلها بعد ما تطلع الكلمة: متأخر
s = game();
s.phase = "reveal";
ok(E.cardBlock(s, A, "double") === "time", "دبلها بعد ما شاف الشارح الكلمة: متأخر");
ok(E.playCard(s, B, "mute", E.muteTargets(s)[0].id), "ميوت قبل ما يبدأ الوقت (حتى والشارح يشوف الكلمة)");

// عجّلوا وسط الدور
s = game();
E.startTimer(s, 1000000);
const before = s.endsAt;
ok(!E.playCard(s, B, "eyes"), "غمّض ما تنستخدم وسط الدور");
ok(E.playCard(s, B, "rush", undefined, 1000000), "عجّلوا وسط الدور");
ok(s.endsAt === before - 15000, "عجّلوا: ينقص ١٥ ثانية من الوقت الباقي");
s = game();
E.startTimer(s, 1000000);
ok(E.playCard(s, B, "rush", undefined, 1000000 + 50000) && s.endsAt === 1000000 + 55000, "عجّلوا: ما ينزّل الباقي تحت ٥ ثواني");

// ميوت: المسكّت ما يطلع في «مين جابها»
s = game(10, B);
const muted = E.muteTargets(s)[0].id;
ok(!E.playCard(s, A, "mute", s.explainerId), "ما تسكّت الشارح");
ok(E.playCard(s, A, "mute", muted), "ميوت على لاعب من الخصم");
E.startTimer(s);
E.record(s, B, word(1));
ok(!E.creditCandidates(s).some((p) => p.id === muted) && !E.credit(s, muted), "اللي عليه ميوت ما يطلع في القائمة");

// حصانة: الفريق الثاني بس ما يقدر
s = game(10, A);
ok(E.playCard(s, A, "shield"), "حصانة في دورك");
ok(E.cardBlock(s, B, "eyes") === "shield", "بعد الحصانة: الخصم ما يقدر يستخدم وسيلة قبل الدور");
E.startTimer(s);
ok(E.cardBlock(s, B, "rush") === "shield", "ولا وسط الدور");
s = game(10, A);
ok(E.playCard(s, B, "shield") && E.cardBlock(s, A, "double") === "shield", "حصانة على دور الخصم: ما يقدرون يدبلونها");
E.next(s);
ok(E.turnCards === undefined && !s.turnCards.shieldBy && s.turnCards.played.length === 0, "الدور الجاي: الحصانة تنتهي");

// دخّلونا + دبلها: النقطتين لفريق اللي جابها
s = game(10, A);
ok(E.playCard(s, A, "double"), "دبلها");
E.startTimer(s);
ok(E.playCard(s, B, "join"), "دخّلونا وسط الدور");
const exA = s.explainerId;
E.record(s, A, word(2));
const ids = E.creditCandidates(s).map((p) => p.id);
ok(ids.some((id) => id[0] === "a") && ids.some((id) => id[0] === "b") && !ids.includes(exA), "دخّلونا: «مين جابها» فيها الفريقين بدون الشارح");
ok(s.teams[A].score === 2, "دبلها: نقطتين");
E.credit(s, "b0");
ok(s.teams[A].score === 0 && s.teams[B].score === 2 && s.lastResult.joined, "جابها واحد من الفريق الثاني: النقطتين لهم");
ok(E.reassign(s, null) && s.teams[A].score === 0 && s.teams[B].score === 0, "التصحيح يشيل النقطتين");

// دبلها مع السرقة: النقطتين للي سرقوها
s = game(10, A);
E.playCard(s, A, "double");
E.startTimer(s); E.startSteal(s);
E.record(s, B, word(3));
ok(s.teams[B].score === 2, "دبلها وانسرقت: النقطتين للي سرقوها");

// دخّلونا يفوّز الخصم
s = game(3, A);
s.teams[B].score = 2;
E.startTimer(s);
E.playCard(s, B, "join");
E.record(s, A, word(4));
E.credit(s, "b1");
ok(s.phase === "win" && s.winner === B, "دخّلونا: لو الخصم وصل الهدف يفوز هو");

// مرة وحدة بالمباراة
s = game(10, A);
E.playCard(s, B, "eyes"); E.next(s); E.next(s);
ok(!E.cardsLeft(s, B).includes("eyes") && E.cardBlock(s, B, "eyes") === "used", "كل وسيلة مرة وحدة بالمباراة");

// مباراة ثانية: ترجع كاملة
E.rematch(s);
ok(E.cardsLeft(s, B).length === 6 && !s.turnCards.played.length, "مباراة ثانية: الوسائل ترجع كاملة");

// مطفية
s = E.create(teams(), { roundTime: 60, stealTime: 20, target: 10, categories: ["x"] });
s.turnTeam = A; E.beginTurn(s);
ok(!s.cards && !E.playCard(s, B, "eyes") && E.wordLevel(s) === null, "الوسائل مطفية: اللعب عادي");

console.log(fails ? `\n${fails} فشل` : "\nكل الاختبارات نجحت");
process.exit(fails ? 1 : 0);
