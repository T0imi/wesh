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
    s.endsAt = null;
    s.timeUp = false;
    s.skipUsed = false; // كل شارح معه تخطي واحد في دوره
    s.reportsUsed = 0;  // و٣ بلاغات عن كلمات فيها غلط
    if (isSolo(s)) {
      const id = soloPick(s);
      if (id === DONE) { s.explainerId = null; s.phase = "win"; return; }
      s.explainerId = id; // null = ما فيه أحد متصل يشرح (ننتظر)
      s.phase = "turn";
      return;
    }
    s.explainerId = pickExplainer(s.teams[s.turnTeam]);
    s.phase = "turn";
  }

  /* ================= مود «كل لاعب لحاله» =================
     ما فيه فرق: اللعبة تختار شارح بالقرعة، ويشرح للكل.
     جابوها: اللي جابها +١ والشارح +١. محد جابها: الشارح −١ (وما ينزل تحت الصفر).
     المباراة جولات: في كل جولة كل لاعب يشرح مرة وحدة بترتيب عشوائي،
     وبعد آخر جولة اللي نقاطه أكثر يفوز (وممكن يتعادلون). */
  const DONE = "__done__";
  const isSolo = (s) => !!(s && s.mode === "solo");
  /** كل لاعبي المباراة (في المودين) */
  const allPlayers = (s) => (isSolo(s) ? s.players : s.teams.flatMap((t) => t.players));
  const inMatch = (s) => !!(s && (s.teams || s.players));

  /** players: [{id, name}]، settings: {roundTime, rounds, categories} */
  function createSolo(players, settings) {
    return {
      mode: "solo",
      players: players.slice(),
      scores: Object.fromEntries(players.map((p) => [p.id, 0])),
      settings: { roundTime: settings.roundTime, rounds: settings.rounds, categories: settings.categories.slice() },
      cycle: 0,      // رقم الجولة الحالية
      queue: [],     // اللي باقي يشرحون في هالجولة (بالترتيب)
      last: null,    // آخر شارح (عشان ما يشرح مرتين ورا بعض بين جولتين)
      explainerId: null,
      round: 0,      // عدد الأدوار (يتغير مع كل دور)
      phase: "turn",
      endsAt: null,
      timeUp: false,
      lastResult: null,
      winner: null,
      usedWords: [],
      stats: {}      // لكل لاعب {guess, explain, miss}
    };
  }

  const isActive = (s, id) => s.players.some((p) => p.id === id && !p.off);

  /** الشارح الجاي. يرجّع DONE إذا خلصت كل الجولات، وnull إذا ما فيه أحد متصل */
  function soloPick(s) {
    s.queue = (s.queue || []).filter((id) => s.players.some((p) => p.id === id));
    for (;;) {
      const i = s.queue.findIndex((id) => isActive(s, id));
      if (i !== -1) {
        const id = s.queue.splice(i, 1)[0];
        s.last = id;
        return id;
      }
      // اللي باقين في الجولة طلعوا (غير متصلين): يروح عليهم دورهم بهالجولة
      if (s.cycle >= s.settings.rounds) return DONE;
      const ids = shuffle(s.players.filter((p) => !p.off).map((p) => p.id));
      if (!ids.length) return null;
      if (ids.length > 1 && ids[0] === s.last) ids.push(ids.shift());
      s.cycle += 1;
      s.queue = ids;
    }
  }

  /** كم دور باقي بعد الدور الحالي (للاعبين المتصلين) */
  function soloTurnsLeft(s) {
    const live = s.players.filter((p) => !p.off).length;
    return s.queue.filter((id) => isActive(s, id)).length + Math.max(0, s.settings.rounds - s.cycle) * live;
  }

  const addScore = (s, id, n) => { if (id) s.scores[id] = Math.max(0, (s.scores[id] || 0) + n); };
  const unbump = (s, id, key) => { const st = s.stats && s.stats[id]; if (st && st[key]) st[key] -= 1; };

  /** الشارح يحدد: جابوها (got=true) أو محد جابها */
  function recordSolo(s, got, word) {
    const ex = explainer(s);
    const id = s.explainerId;
    s.lastResult = {
      solo: true,
      got: !!got,
      word: word ? word.text : "",
      catName: word ? word.catName : "",
      explainerName: ex ? ex.name : "",
      explainerId: id,
      penalty: 0,
      credit: null
    };
    applySolo(s, !!got);
    if (word && word.id && !s.usedWords.includes(word.id)) s.usedWords.push(word.id);
    s.endsAt = null;
    s.winner = null;
    s.phase = soloTurnsLeft(s) > 0 ? "result" : "win";
  }

  /** نقاط النتيجة على الشارح (ومين جابها ينختار بعدين) */
  function applySolo(s, got) {
    const r = s.lastResult;
    const id = r.explainerId;
    r.got = got;
    if (got) {
      addScore(s, id, 1);
      bump(s, id, "explain");
      r.penalty = 0;
      r.credit = "pending";
      if (!creditCandidates(s).length) credit(s, null);
    } else {
      r.penalty = (s.scores[id] || 0) > 0 ? 1 : 0;
      addScore(s, id, -r.penalty);
      bump(s, id, "miss");
      r.credit = null;
    }
  }

  /** النتيجة راحت غلط: نلغي أثرها ونطبّق الصح (المرحلة ما تتغير) */
  function reassignSolo(s, got) {
    const r = s.lastResult;
    if (!r || !r.solo || (s.phase !== "result" && s.phase !== "win") || !!r.got === got) return false;
    const id = r.explainerId;
    if (r.got) {
      addScore(s, id, -1);
      unbump(s, id, "explain");
      if (r.guesserId) { addScore(s, r.guesserId, -1); unbump(s, r.guesserId, "guess"); }
    } else {
      addScore(s, id, r.penalty || 0);
      unbump(s, id, "miss");
    }
    r.guesserId = undefined;
    r.fixed = true;
    applySolo(s, got);
    return true;
  }

  /** ترتيب اللاعبين بالنقاط، والفايزين (اللي عندهم أعلى نقاط، ممكن أكثر من واحد) */
  function soloWinners(s) {
    const top = Math.max(0, ...s.players.map((p) => s.scores[p.id] || 0));
    return s.players.filter((p) => (s.scores[p.id] || 0) === top);
  }

  function startTimer(s, now = Date.now()) {
    s.phase = "play";
    s.timeUp = false;
    s.timerTotal = s.settings.roundTime * 1000;
    s.endsAt = now + s.timerTotal;
  }

  function explainer(s) {
    return allPlayers(s).find((x) => x.id === s.explainerId) || null;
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
    st[key] = (st[key] || 0) + 1;
  }

  /** مين ممكن يكون جاب الكلمة: لاعبين الفريق اللي أخذ النقطة، ما عدا الشارح */
  function creditCandidates(s) {
    const r = s.lastResult;
    // كل لاعب لحاله: أي أحد غير الشارح
    if (isSolo(s)) return r && r.got ? s.players.filter((p) => p.id !== r.explainerId) : [];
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
    if (id !== null) {
      bump(s, id, "guess");
      if (isSolo(s)) addScore(s, id, 1); // كل لاعب لحاله: اللي جابها ياخذ نقطة
    }
    return true;
  }

  /** النقطة راحت غلط: الشارح يصحّح لمين النقطة (to: رقم الفريق، أو null = ما أحد جابها).
      يلغي أثر القرار القديم (النقاط ولوحة النقاط والفوز) ويطبّق الجديد. */
  function reassign(s, to) {
    // كل لاعب لحاله: to = 0 يعني «جابوها»، وnull «محد جابها»
    if (isSolo(s)) return reassignSolo(s, to === 0);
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
    // كل لاعب لحاله: المجموع هو نقاطه (فيها نقص الكلمات اللي محد جابها)
    if (isSolo(s)) s.players.forEach((p) => {
      const st = stats[p.id] || {};
      rows.push({ id: p.id, name: p.name, team: -1, guess: st.guess || 0, explain: st.explain || 0, miss: st.miss || 0, total: s.scores[p.id] || 0 });
    });
    else s.teams.forEach((t, ti) => t.players.forEach((p) => {
      const st = stats[p.id] || { guess: 0, explain: 0 };
      rows.push({ id: p.id, name: p.name, team: ti, guess: st.guess, explain: st.explain, total: st.guess + st.explain });
    }));
    const key = by === "guess" || by === "explain" ? by : "total";
    return rows.sort((a, b) => b[key] - a[key] || b.total - a.total || b.guess - a.guess || a.name.localeCompare(b.name, "ar"));
  }

  function next(s) {
    if (!isSolo(s)) s.turnTeam = 1 - s.turnTeam;
    beginTurn(s);
  }

  /** يعيد فحص الفوز إذا تغيّر هدف النقاط أثناء المباراة */
  function checkWin(s) {
    if (isSolo(s) || s.phase !== "result") return;
    const i = s.teams.findIndex((t) => t.score >= s.settings.target);
    if (i !== -1) { s.winner = i; s.phase = "win"; }
  }

  function rematch(s) {
    if (isSolo(s)) {
      s.players.forEach((p) => { s.scores[p.id] = 0; });
      Object.assign(s, { stats: {}, winner: null, lastResult: null, round: 0, cycle: 0, queue: [], last: null });
      beginTurn(s);
      return;
    }
    s.teams.forEach((t) => { t.score = 0; t.done = []; t.last = null; });
    s.stats = {};
    s.winner = null;
    s.lastResult = null;
    s.round = 0;
    s.turnTeam = Math.random() < 0.5 ? 0 : 1;
    beginTurn(s);
  }

  return { uid, shuffle, create, beginTurn, startTimer, startSteal, explainer, record, next, checkWin, rematch, STEAL_MS, stealSec,
    credit, creditCandidates, creditPending, leaderboard, reassign,
    isSolo, allPlayers, inMatch, createSolo, recordSolo, soloTurnsLeft, soloWinners };
})();
