/* منطق المباراة — مشترك بين اللعب المحلي والمضيف في اللعب الجماعي.
   الحالة كائن JSON بسيط حتى يمكن حفظه ومزامنته. */
window.WB = window.WB || {};

WB.Engine = (() => {
  function uid() { return Math.random().toString(36).slice(2, 10); }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** teams: [{name, players:[{id,name}]}] */
  function create(teams, settings) {
    return {
      teams: teams.map((t) => ({ name: t.name, players: t.players.slice(), score: 0, done: [], last: null })),
      settings: { roundTime: settings.roundTime, stealTime: settings.stealTime, target: settings.target, categories: settings.categories.slice() },
      turnTeam: Math.random() < 0.5 ? 0 : 1,
      explainerId: null,
      round: 0,
      phase: "turn",
      endsAt: null,
      timeUp: false,
      lastResult: null,
      winner: null,
      usedWords: [],
      stats: {} // لوحة النقاط: لكل لاعب {guess: كم كلمة خمّنها, explain: كم كلمة شرحها وجابها فريقه}
    };
  }

  /** اختيار عشوائي عادل: ما أحد يشرح مرتين قبل ما يشرح كل أعضاء فريقه.
      team.done = اللي شرحوا في الدورة الحالية. اللي ينضم وسط الدورة يدخلها على طول،
      واللي غير متصل يتخطّاه الدور لين يرجع. */
  function pickExplainer(team) {
    const active = team.players.filter((p) => !p.off).map((p) => p.id);
    if (!active.length) return null;
    team.done = (team.done || []).filter((id) => team.players.some((p) => p.id === id));
    let waiting = active.filter((id) => !team.done.includes(id));
    if (!waiting.length) {
      // خلصت الدورة: نبدأ وحدة جديدة، وما نعيد نفس آخر شارح أول واحد
      team.done = [];
      waiting = active.length > 1 ? active.filter((id) => id !== team.last) : active;
    }
    const id = shuffle(waiting)[0];
    team.done.push(id);
    team.last = id;
    return id;
  }

  function beginTurn(s) {
    s.round += 1;
    s.explainerId = pickExplainer(s.teams[s.turnTeam]);
    s.phase = "turn";
    s.endsAt = null;
    s.timeUp = false;
    s.skipUsed = false; // كل شارح معه تخطي واحد في دوره
    s.reportsUsed = 0;  // و٣ بلاغات عن كلمات فيها غلط
  }

  function startTimer(s, now = Date.now()) {
    s.phase = "play";
    s.timeUp = false;
    s.timerTotal = s.settings.roundTime * 1000;
    s.endsAt = now + s.timerTotal;
  }

  function explainer(s) {
    for (const t of s.teams) {
      const p = t.players.find((x) => x.id === s.explainerId);
      if (p) return p;
    }
    return null;
  }

  // بعد ما يخلص وقت الشرح (أو ما جابوها): الفريق الثاني عنده وقت سرقة (٥–٣٠ ثانية، الافتراضي ٢٠) يسرق الكلمة
  const STEAL_MS = 20000;
  const stealSec = (s) => (s && s.settings && s.settings.stealTime) || STEAL_MS / 1000;

  function startSteal(s, now = Date.now()) {
    const ms = stealSec(s) * 1000;
    s.phase = "steal";
    s.timeUp = false;
    s.timerTotal = ms;
    s.endsAt = now + ms;
  }

  /** الشارح يحدد النقطة لمين.
      to: رقم الفريق اللي ياخذ النقطة، أو null إذا ما أحد جابها.
      word: {id, text, catName} */
  function record(s, to, word) {
    const winnerTeam = to === 0 || to === 1 ? to : null;
    if (winnerTeam !== null) s.teams[winnerTeam].score += 1;
    const ex = explainer(s);
    s.lastResult = {
      to: winnerTeam,
      got: winnerTeam === s.turnTeam,
      stolen: winnerTeam !== null && winnerTeam !== s.turnTeam,
      team: s.turnTeam,
      word: word ? word.text : "",
      catName: word ? word.catName : "",
      explainerName: ex ? ex.name : "",
      explainerId: s.explainerId
    };
    // نقطة «شرح» للشارح إذا جابها فريقه، ونقطة «تخمين» للي جابها (الشارح يختاره بعدين)
    if (winnerTeam !== null && winnerTeam === s.turnTeam) bump(s, s.explainerId, "explain");
    // الشارح يختار دايم (حتى لو فيه اسم واحد بس)، إلا إذا ما فيه أحد يختاره أصلاً
    s.lastResult.credit = winnerTeam !== null ? "pending" : null;
    if (s.lastResult.credit === "pending" && !creditCandidates(s).length) credit(s, null);
    if (word && word.id && !s.usedWords.includes(word.id)) s.usedWords.push(word.id);
    s.endsAt = null;
    if (winnerTeam !== null && s.teams[winnerTeam].score >= s.settings.target) {
      s.winner = winnerTeam;
      s.phase = "win";
    } else {
      s.phase = "result";
    }
  }

  function bump(s, id, key) {
    if (!id) return;
    s.stats = s.stats || {};
    const st = s.stats[id] || (s.stats[id] = { guess: 0, explain: 0 });
    st[key] += 1;
  }

  /** مين ممكن يكون جاب الكلمة: لاعبين الفريق اللي أخذ النقطة، ما عدا الشارح */
  function creditCandidates(s) {
    const r = s.lastResult;
    if (!r || (r.to !== 0 && r.to !== 1)) return [];
    return s.teams[r.to].players.filter((p) => p.id !== r.explainerId);
  }

  /** الشارح يختار مين جاب الكلمة. id = null يعني «ما أدري» (النقطة للفريق بس). */
  function credit(s, id) {
    const r = s.lastResult;
    if (!r || r.credit !== "pending") return false;
    if (id !== null && !creditCandidates(s).some((p) => p.id === id)) return false;
    r.credit = "done";
    r.guesserId = id;
    if (id !== null) bump(s, id, "guess");
    return true;
  }

  /** النقطة راحت غلط: الشارح يصحّح لمين النقطة (to: رقم الفريق، أو null = ما أحد جابها).
      يلغي أثر القرار القديم (النقاط ولوحة النقاط والفوز) ويطبّق الجديد. */
  function reassign(s, to) {
    const r = s.lastResult;
    if (!r || (s.phase !== "result" && s.phase !== "win")) return false;
    const next = to === 0 || to === 1 ? to : null;
    const prev = r.to === 0 || r.to === 1 ? r.to : null;
    if (next === prev) return false;
    const st = (id) => (s.stats && s.stats[id]) || null;
    // نلغي القديم
    if (prev !== null) s.teams[prev].score = Math.max(0, s.teams[prev].score - 1);
    if (r.guesserId && st(r.guesserId)) st(r.guesserId).guess = Math.max(0, st(r.guesserId).guess - 1);
    if (r.got && st(r.explainerId)) st(r.explainerId).explain = Math.max(0, st(r.explainerId).explain - 1);
    // نطبّق الجديد
    r.to = next;
    r.got = next !== null && next === r.team;
    r.stolen = next !== null && next !== r.team;
    r.guesserId = undefined;
    r.fixed = true;
    if (next !== null) s.teams[next].score += 1;
    if (r.got) bump(s, r.explainerId, "explain");
    r.credit = next !== null ? "pending" : null;
    if (r.credit === "pending" && !creditCandidates(s).length) credit(s, null);
    // الفوز: ممكن يروح (النقطة الغلط هي اللي فوّزت) أو يجي (النقطة الصح فوّزت)
    s.winner = null;
    s.phase = "result";
    if (next !== null && s.teams[next].score >= s.settings.target) { s.winner = next; s.phase = "win"; }
    return true;
  }

  /** ننتظر الشارح يختار مين جابها؟ */
  const creditPending = (s) => !!(s && s.lastResult && s.lastResult.credit === "pending");

  /** ترتيب اللاعبين في لوحة النقاط. by: total | guess | explain */
  function leaderboard(s, by = "total") {
    const stats = s.stats || {};
    const rows = [];
    s.teams.forEach((t, ti) => t.players.forEach((p) => {
      const st = stats[p.id] || { guess: 0, explain: 0 };
      rows.push({ id: p.id, name: p.name, team: ti, guess: st.guess, explain: st.explain, total: st.guess + st.explain });
    }));
    const key = by === "guess" || by === "explain" ? by : "total";
    return rows.sort((a, b) => b[key] - a[key] || b.total - a.total || b.guess - a.guess || a.name.localeCompare(b.name, "ar"));
  }

  function next(s) {
    s.turnTeam = 1 - s.turnTeam;
    beginTurn(s);
  }

  /** يعيد فحص الفوز إذا تغيّر هدف النقاط أثناء المباراة */
  function checkWin(s) {
    if (s.phase !== "result") return;
    const i = s.teams.findIndex((t) => t.score >= s.settings.target);
    if (i !== -1) { s.winner = i; s.phase = "win"; }
  }

  function rematch(s) {
    s.teams.forEach((t) => { t.score = 0; t.done = []; t.last = null; });
    s.stats = {};
    s.winner = null;
    s.lastResult = null;
    s.round = 0;
    s.turnTeam = Math.random() < 0.5 ? 0 : 1;
    beginTurn(s);
  }

  return { uid, shuffle, create, beginTurn, startTimer, startSteal, explainer, record, next, checkWin, rematch, STEAL_MS, stealSec,
    credit, creditCandidates, creditPending, leaderboard, reassign };
})();
