/* اللعب من جوالات متعددة.
   المضيف يملك حالة المباراة ويبثها للجميع. الكلمة تُختار على جهاز الشارح فقط
   ولا تُرسل لأحد إلا بعد انتهاء الدور (لعرضها في شاشة النتيجة). */
window.WB = window.WB || {};

WB.Online = (() => {
  const { Engine, Store, Sound, Words, Transport } = WB;
  const UI = WB.UI;
  const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const ROOM_KEY = "wb.room";
  const WORD_KEY = "wb.myWord";

  /* المقعد في الغرفة (رقم اللاعب، والغرفة، وكلمة الشارح) محفوظ في sessionStorage:
     يبقى بعد التحديث، وكل تبويب له لاعب مستقل.
     بس إذا انسكّر المتصفح أو التطبيق كامل (سحبته لفوق من قائمة التطبيقات)، sessionStorage
     ينمسح ويرجع اللاعب كأنه جديد. عشان كذا نحفظ نسخة احتياطية في localStorage (٦ ساعات).
     ولما تنفتح صفحة جديدة بدون مقعد، تسأل التبويبات الثانية: «أحد يستخدم هالمقعد؟»
     إذا أحد رد، تبدأ لاعب جديد (عشان تبويبين ما يصيرون نفس اللاعب). وإذا ما أحد رد،
     ترجع لمقعدها القديم (recoverSeat تحت). */
  // النسخة الاحتياطية «حزمة وحدة»: رقم اللاعب + الغرفة + كلمة الشارح، وتنحفظ بس وهو داخل غرفة
  // (عشان ما يختلط رقم لاعب بغرفة لاعب ثاني لو فيه أكثر من تبويب)
  const SEAT_BACKUP = "wb.backup.seat";
  const BACKUP_MS = 6 * 60 * 60 * 1000;
  const readSeatBackup = () => {
    try {
      const b = JSON.parse(localStorage.getItem(SEAT_BACKUP));
      return b && b.clientId && b.room && Date.now() - b.at < BACKUP_MS ? b : null;
    } catch { return null; }
  };

  const sGet = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
  const sSet = (k, v) => {
    try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* تجاهل */ }
    if ((k === ROOM_KEY || k === WORD_KEY) && seatReady) {
      try {
        const room = sGet(ROOM_KEY);
        if (room) localStorage.setItem(SEAT_BACKUP, JSON.stringify({ clientId: myId, room, word: sGet(WORD_KEY), at: Date.now() }));
        else localStorage.removeItem(SEAT_BACKUP); // طلع من الغرفة: ما فيه شي نرجع له
      } catch { /* تجاهل */ }
    }
  };

  // معرّف لكل تبويب/جهاز (يبقى بعد التحديث)
  let seatReady = !!sGet("wb.clientId");      // ما نكتب على النسخة الاحتياطية قبل ما نقرر نرجع لها
  let myId = sGet("wb.clientId") || Engine.uid() + Engine.uid();
  if (seatReady) sSet("wb.clientId", myId);
  // نقرأ الحزمة مرة وحدة وقت التحميل (قبل ما أي شي يكتب عليها)
  const seatAtLoad = seatReady ? null : readSeatBackup();

  // التبويبات المفتوحة ترد على «أحد يستخدم هالمقعد؟»
  const seatCh = "BroadcastChannel" in window ? new BroadcastChannel("wb-seat") : null;
  if (seatCh) seatCh.onmessage = (e) => {
    const m = e.data || {};
    if (m.ask && seatReady && m.ask === myId) seatCh.postMessage({ taken: m.ask });
  };

  /** صفحة جديدة بدون مقعد (بعد ما انسكّر المتصفح/التطبيق): نرجع للمقعد القديم
      إذا ما فيه تبويب ثاني يستخدمه. يرجّع true إذا رجّعناه من النسخة الاحتياطية
      (يعني اللعبة انسكّرت وانفتحت، مو مجرد تحديث) */
  async function recoverSeat() {
    if (seatReady) return false;
    const seat = seatAtLoad;
    let recovered = false;
    let taken = false;
    if (seat && seatCh) {
      const onReply = (e) => { if (e.data && e.data.taken === seat.clientId) taken = true; };
      seatCh.addEventListener("message", onReply);
      seatCh.postMessage({ ask: seat.clientId });
      await new Promise((r) => setTimeout(r, 250));
      seatCh.removeEventListener("message", onReply);
    }
    if (seat && !taken) {
      myId = seat.clientId;
      try {
        sessionStorage.setItem(ROOM_KEY, JSON.stringify(seat.room));
        if (seat.word) sessionStorage.setItem(WORD_KEY, JSON.stringify(seat.word));
        recovered = true;
      } catch { /* تجاهل */ }
    }
    seatReady = true;
    sSet("wb.clientId", myId);
    return recovered;
  }

  /** اللاعب اختار «بطلع» بعد ما رجعت اللعبة: ننسى الغرفة (ويطلع منها بعد مهلة الـ٢٠ ثانية) */
  function forgetSeat() {
    sSet(WORD_KEY, null);
    sSet(ROOM_KEY, null);
  }

  let me = null;          // {id, name, team, host}
  let code = null;
  let tx = null;          // الاتصال
  let roster = [];        // المتصلون حالياً
  let st = null;          // آخر حالة
  let localEndsAt = null;
  let joinTimer = null, helloTimer = null, healTimer = null, nameTimer = null, tickTimer = null;
  let lastKey = "";
  let lastFx = "";
  let lastCardKey = "";
  let timeUpShown = false;

  const isHost = () => !!(me && me.host);
  /** أقدر أختار مين جاب الكلمة؟ الشارح بس.
      (إذا طلع الشارح نهائياً، المضيف يكمّلها تلقائياً بـ«ما أدري» في hostTick) */
  const canCredit = () => !!(st && me && Engine.creditPending(st) && st.lastResult.explainerId === me.id);
  /** أقدر أصحّح النقطة لو راحت غلط؟ الشارح بس */
  const canFix = () => !!(st && me && st.lastResult && st.lastResult.explainerId === me.id);
  const connected = () => !!tx;
  const hostKey = () => `wb.host.${code}`;
  const saveRoom = () => sSet(ROOM_KEY, { code, name: me.name, team: me.team, host: me.host });

  function genCode() {
    let c = "";
    for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return c;
  }

  /* ================= المضيف ================= */
  function newLobby() {
    const setup = Store.getSetup();
    return {
      phase: "lobby",
      hostId: me.id,
      rev: 0,
      teamNames: setup.teams.map((t) => t.name || ""),
      mode: Store.settings.gameMode === "solo" ? "solo" : "teams", // نوع المباراة اللي بتبدأ
      cardsOn: !!Store.settings.cards, // وسائل المساعدة
      cardPicks: [[], []],
      settings: { roundTime: Store.settings.roundTime, stealTime: Store.settings.stealTime, target: Store.settings.target, rounds: Store.settings.rounds, categories: Store.settings.categories.slice() }
    };
  }
  /** غرفة الانتظار على «كل واحد لحاله»؟ (أو المباراة نفسها) */
  const soloRoom = () => !!(st && (st.phase === "lobby" ? st.mode === "solo" : Engine.isSolo(st)));

  function broadcast() {
    if (!tx || !st) return;
    tx.send({ type: "state", state: st, remaining: st.endsAt ? st.endsAt - Date.now() : null });
  }

  function commit() {
    st.rev = (st.rev || 0) + 1;
    Store.write(hostKey(), st);
    broadcast();
    applyState(st, null, true);
  }

  function teamSizes(useGame) {
    if (useGame && st && st.teams && !Engine.isSolo(st)) return st.teams.map((t) => t.players.filter((p) => !p.off).length);
    return [0, 1].map((i) => roster.filter((r) => r.team === i).length);
  }
  const smaller = (sizes) => (sizes[1] < sizes[0] ? 1 : 0);

  const cleanWord = (w) => (w
    ? { id: String(w.id || ""), text: String(w.text || "").slice(0, 80), catName: String(w.catName || "").slice(0, 30) }
    : null);

  // الشارح المنقطع ننتظره مهلة الـ ٢٠ ثانية (GRACE_MS تحت). إذا ما رجع، الدور ينتقل
  // لغيره من نفس الفريق تلقائياً. ما فيه أحد عنده صلاحية يتخطى الشارح بيده.
  const OFFLINE_SKIP_MS = 0;
  let offlineSince = null;

  /** فحص دوري عند المضيف: انتهاء الوقت، والشارح المنقطع */
  function hostTick() {
    const s = st;
    if (!isHost() || !Engine.inMatch(s)) return;
    const solo = Engine.isSolo(s);
    const now = Date.now();
    // الوقت خلص ومحد بلّغ (مثلاً جوال الشارح بالخلفية): نبدأ السرقة
    // (كل واحد لحاله ما فيه سرقة: الشارح يحدد جابوها أو لا)
    if (!solo && s.phase === "play" && s.endsAt && now > s.endsAt + 1500) { Engine.startSteal(s, now); commit(); return; }
    const ex = Engine.explainer(s);
    // الشارح طلع نهائياً (خلصت مهلته) وهو ما اختار مين جابها: النقطة تبقى للفريق،
    // وما تنحسب لأحد في لوحة النقاط، واللعبة تكمل بدون ما توقف
    if ((s.phase === "result" || s.phase === "win") && Engine.creditPending(s) && (!ex || ex.off)) {
      Engine.credit(s, null); commit(); return;
    }
    const live = ["turn", "reveal", "play", "steal"].includes(s.phase);
    // ما كان فيه أحد متصل من الفريق، ورجع واحد منهم: نختار شارح ونكمل
    const someoneBack = solo ? s.players.some((p) => !p.off) : s.teams[s.turnTeam].players.some((p) => !p.off);
    if (s.phase === "turn" && !ex && someoneBack) { Engine.beginTurn(s); commit(); return; }
    if (live && ex && ex.off) {
      if (!offlineSince || offlineSince.id !== ex.id || offlineSince.round !== s.round) offlineSince = { id: ex.id, round: s.round, at: now };
      else if (now - offlineSince.at > OFFLINE_SKIP_MS) { offlineSince = null; Engine.beginTurn(s); commit(); }
    } else {
      offlineSince = null;
    }
  }

  function hostAction(from, a) {
    const s = st;
    // غرفة الانتظار: أي لاعب يختار وسائل فريقه (٣ بالكثير)
    if (s && s.phase === "lobby") {
      if (a.act === "pickCard" && Engine.CARDS[a.card]) {
        const r = roster.find((x) => x.id === from);
        const t = r ? r.team : null;
        if (t !== 0 && t !== 1) return;
        s.cardPicks = s.cardPicks || [[], []];
        const list = s.cardPicks[t];
        const i = list.indexOf(a.card);
        if (i !== -1) list.splice(i, 1);
        else if (list.length < Engine.HAND) list.push(a.card);
        else return;
        commit();
      }
      return;
    }
    if (!Engine.inMatch(s)) return;
    const isEx = s.explainerId === from;
    const solo = Engine.isSolo(s);
    switch (a.act) {
      case "card": {
        // وسيلة مساعدة: اللاعب يستخدمها لفريقه بس (والمحرّك يتأكد من التوقيت)
        const t = solo ? -1 : s.teams.findIndex((tm) => tm.players.some((p) => p.id === from));
        if (t !== -1 && Engine.playCard(s, t, String(a.card || ""), a.target == null ? undefined : String(a.target))) commit();
        break;
      }
      case "ready":
        if (s.phase === "turn" && isEx) { s.phase = "reveal"; commit(); }
        break;
      case "start":
        if (s.phase === "reveal" && isEx) { Engine.startTimer(s); commit(); }
        break;
      case "verdict":
        // أثناء الشرح: جابوها = نقطة لفريق الشارح. ما جابوها = يبدأ وقت السرقة
        if (s.phase === "play" && isEx) {
          // كل واحد لحاله: جابوها أو محد جابها، بدون سرقة
          if (solo) { Engine.recordSolo(s, !!a.got, cleanWord(a.word)); commit(); }
          else if (a.got) { Engine.record(s, s.turnTeam, cleanWord(a.word)); commit(); }
          else { Engine.startSteal(s); commit(); }
        }
        break;
      case "timeup":
        // جهاز الشارح يبلغ إن الوقت خلص (والمضيف يتأكد بنفسه بعد في hostTick)
        if (s.phase === "play" && isEx && !solo) { Engine.startSteal(s); commit(); }
        break;
      case "award":
        // وقت السرقة: الشارح يحدد سرقوها أو لا. فريق الشارح ما له نقطة بعد وقته
        if (s.phase === "steal" && isEx) {
          Engine.record(s, a.who === "other" ? 1 - s.turnTeam : null, cleanWord(a.word));
          commit();
        }
        break;
      case "seen": {
        // جهاز الشارح يقول «هالكلمة انشافت»: ما تطلع لأحد ثاني بهالمباراة
        const h = typeof a.h === "string" ? a.h.slice(0, 16) : "";
        if (isEx && h && ["turn", "reveal", "play", "steal"].includes(s.phase)) {
          s.burned = s.burned || [];
          if (!s.burned.includes(h)) { s.burned.push(h); if (s.burned.length > 300) s.burned.shift(); commit(); }
        }
        break;
      }
      case "reassign": {
        // النقطة راحت غلط: الشارح بس يصحّحها
        const r = s.lastResult;
        const to = a.to === 0 || a.to === 1 ? a.to : null;
        if (r && r.explainerId === from && Engine.reassign(s, to)) commit();
        break;
      }
      case "credit": {
        // الشارح بس يختار مين جابها
        const r = s.lastResult;
        if ((s.phase === "result" || s.phase === "win") && r && r.explainerId === from && Engine.credit(s, a.id === null ? null : String(a.id))) commit();
        break;
      }
      case "next":
        if (s.phase === "result" && !Engine.creditPending(s) && (from === me.id || (s.lastResult && s.lastResult.explainerId === from))) { Engine.next(s); commit(); }
        break;
      case "rematch":
        if (from === me.id && s.phase === "win") { Engine.rematch(s); s.gameId = Engine.uid(); commit(); }
        break;
    }
  }

  /** مزامنة قائمة المتصلين مع لاعبي المباراة */
  function reconcile() {
    if (!Engine.inMatch(st)) return false;
    let changed = false;
    const inGame = new Map();
    Engine.allPlayers(st).forEach((p) => inGame.set(p.id, p));
    const online = new Map(roster.map((r) => [r.id, r]));
    for (const [id, p] of inGame) {
      const r = online.get(id);
      // away = انقطع وننتظره (مهلة ٢٠ ثانية)، off = طلع نهائياً
      if (!!p.off !== !r) { p.off = !r; changed = true; }
      const away = !!(r && r.away);
      if (!!p.away !== away) { p.away = away; changed = true; }
      if (r && r.name && r.name !== p.name) { p.name = r.name; changed = true; }
    }
    for (const r of roster) {
      if (inGame.has(r.id)) continue;
      // كل واحد لحاله: اللاعب الجديد يدخل، وياخذ دوره بنفس الجولة
      if (Engine.isSolo(st)) {
        st.players.push({ id: r.id, name: r.name });
        st.scores[r.id] = 0;
        if (st.phase !== "win") st.queue.push(r.id);
        changed = true;
        continue;
      }
      const ti = r.team === 0 || r.team === 1 ? r.team : smaller(teamSizes(true));
      st.teams[ti].players.push({ id: r.id, name: r.name });
      changed = true;
    }
    return changed;
  }

  /* ================= الرسائل ================= */
  function onMessage(m) {
    if (!m || !m.type) return;
    if (isHost()) {
      if (m.type === "hello") broadcast();
      else if (m.type === "action") hostAction(m.from, m);
    } else {
      if (m.type === "state") applyState(m.state, m.remaining, false);
      else if (m.type === "closed" && st && m.hostId === st.hostId) roomClosed();
    }
  }

  function applyState(s, remaining, fromSelf) {
    if (!fromSelf) {
      if (!s) return;
      if (st && st.hostId === s.hostId && (s.rev || 0) < (st.rev || 0)) return;
      clearTimeout(joinTimer); clearInterval(helloTimer); joinTimer = helloTimer = null;
      UI.$("#onlineError").textContent = "";
      st = s;
      localEndsAt = remaining != null ? Date.now() + remaining : null;
    } else {
      localEndsAt = st.endsAt;
    }
    if (st.teams && !Engine.isSolo(st)) {
      const ti = st.teams.findIndex((t) => t.players.some((p) => p.id === me.id));
      if (ti !== -1 && me.team !== ti) { me.team = ti; tx.track(me); saveRoom(); }
    }
    syncPlayed();
    if (autoTeam()) return;
    render();
  }

  /** كل جوال يحفظ عنده كلمات الشلة (تاريخ المضيف + كلمات هالمباراة)،
      عشان لو صار شارح ما يطلّع كلمة انلعبت قبل، حتى في يوم ثاني */
  let playedSig = "";
  function syncPlayed() {
    if (!Engine.inMatch(st)) return;
    const sig = `${st.gameId}:${(st.usedWords || []).length}`;
    if (sig === playedSig) return;
    playedSig = sig;
    Words.markUsedMany([...(st.history || []), ...(st.usedWords || [])]);
  }

  /* مهلة ٢٠ ثانية: إذا انطفى جوال لاعب أو قفل الشاشة، يبقى في الغرفة بعلامة «انقطع…»
     ولو رجع خلالها يكمل عادي. بعدها يطلع من القائمة، ولازم يرجع يفتح الموقع. */
  const GRACE_MS = 20000;
  const gone = new Map(); // id → {meta, at}
  let present = [];       // المتصلين فعلياً حسب السيرفر
  let graceTimer = null;
  let seenHost = false;   // شفنا المضيف متصل مرة على الأقل (عشان ما نعتبره طلع قبل ما يوصلنا)

  function onPresence(list) {
    const now = Date.now();
    const ids = new Set(list.map((r) => r.id));
    const before = new Set(present.map((r) => r.id));
    for (const r of present) if (!ids.has(r.id) && !gone.has(r.id)) gone.set(r.id, { meta: r, at: now });
    for (const id of ids) gone.delete(id);
    for (const [id, g] of gone) if (now - g.at >= GRACE_MS) gone.delete(id);
    present = list;
    roster = [...list, ...[...gone.values()].map((g) => ({ ...g.meta, away: true }))];

    // نرجع نحسب أول ما تخلص مهلة أقرب واحد انقطع
    clearTimeout(graceTimer);
    if (gone.size) {
      const next = Math.min(...[...gone.values()].map((g) => g.at + GRACE_MS)) - now;
      graceTimer = setTimeout(() => onPresence(present), Math.max(0, next) + 50);
    }

    if (before.size && list.some((r) => !before.has(r.id))) Sound.play("join");

    // المضيف طلع وخلصت مهلته (٢٠ ثانية) وما رجع: المباراة انتهت
    if (!isHost() && st && st.hostId) {
      if (roster.some((r) => r.id === st.hostId)) seenHost = true;
      else if (seenHost) { roomClosed(true); return; }
    }

    if (autoTeam()) return;
    if (isHost() && reconcile()) { commit(); return; }
    render();
  }

  /** اختيار الفريق الأقل عدداً للاعب الجديد — بعد ما نعرف مين موجود في الغرفة.
      إذا دخل كذا واحد بنفس اللحظة (مثلاً كلهم صوّروا الـ QR سوا) كل واحد يشوف نفس الأعداد
      ويختار نفس الفريق؛ عشان كذا اللاعب ينتظر لحظة عشوائية قصيرة ثم يحسب من جديد. */
  let teamPick = null;
  function assignTeam() {
    if (!tx || me.team === 0 || me.team === 1) return;
    const others = roster.filter((r) => r.id !== me.id);
    const sizes = st && st.teams
      ? teamSizes(true)
      : [0, 1].map((i) => others.filter((r) => r.team === i).length);
    me.team = smaller(sizes);
    saveRoom();
    tx.track(me);
  }
  function autoTeam() {
    if (me.team === 0 || me.team === 1) return false;
    if (isHost()) { assignTeam(); return true; }
    if (!st || !roster.some((r) => r.host)) return false;
    if (!teamPick) {
      teamPick = setTimeout(() => { teamPick = null; assignTeam(); }, 300 + Math.random() * 1700);
    }
    return false;
  }

  function act(a) {
    if (!tx) return;
    if (isHost()) hostAction(me.id, a);
    else tx.send({ type: "action", from: me.id, ...a });
  }

  /* ================= الكلمة على جهاز الشارح ================= */
  /** الكلمات الممنوعة بهالمباراة: اللي انلعبت، واللي انشافت عند شارح وانقطع (بصمات بس) */
  const banned = (...more) => [...(st.usedWords || []), ...(st.burned || []), ...more];

  /** نقول للمضيف «هالكلمة انشافت» (بصمتها بس، مو الكلمة): لو انقطع الشارح،
      اللي بعده ياخذ كلمة ثانية أكيد، حتى لو قال لخوياه وش كانت */
  const burn = (w) => act({ act: "seen", h: Words.hash(w.id) });

  function myWord() {
    const key = `${code}:${st.gameId}:${st.round}`;
    const saved = sGet(WORD_KEY);
    if (saved && saved.key === key) return saved.word;
    const w = Words.pick(st.settings.categories, banned(), Engine.wordLevel(st)); // دبلها: كلمة صعبة
    Words.markUsed(w.id);
    sSet(WORD_KEY, { key, word: w, skipped: false });
    burn(w);
    return w;
  }

  /** هل استخدم الشارح تخطيه في هالدور؟ (محفوظ على جهازه بس) */
  function skipUsed() {
    const saved = sGet(WORD_KEY);
    return !!(saved && saved.key === `${code}:${st.gameId}:${st.round}` && saved.skipped);
  }

  /** كم بلاغ باقي للشارح في هالدور (٣ بالكثير). محفوظ مع كلمته على جهازه */
  const MAX_REPORTS = 3;
  function reportsLeft() {
    const saved = sGet(WORD_KEY);
    const used = saved && saved.key === `${code}:${st.gameId}:${st.round}` ? saved.reports || 0 : 0;
    return MAX_REPORTS - used;
  }

  /* ================= العرض ================= */
  function netBanner() {
    const b = UI.$("#netBanner");
    if (!st || isHost() || !connected()) { b.hidden = true; return; }
    const host = roster.find((r) => r.id === st.hostId);
    b.hidden = !!host && !host.away;
    b.textContent = "المضيف انقطع اتصاله… ننتظره ٢٠ ثانية، وإذا ما رجع تنتهي المباراة.";
  }

  function fx() {
    // مؤثرات عند تغيّر المرحلة (مرة وحدة لكل مرحلة)
    const k = `${st.gameId}:${st.round}:${st.phase}`;
    if (k === lastFx) return;
    lastFx = k;
    const amEx = st.explainerId === me.id;
    if (st.phase === "turn" && amEx) { Sound.play("reveal"); Sound.vibrate([60, 50, 60]); }
    if (st.phase === "play") { Sound.play("start"); Sound.vibrate(60); }
    if (st.phase === "steal") { Sound.play("timeUp"); Sound.vibrate([220, 90, 220]); }
    if (st.phase === "result" && st.lastResult) {
      const r = st.lastResult;
      Sound.play(r.to === 0 || r.to === 1 || r.got ? "got" : "miss");
    }
    if (st.phase === "win") { Sound.play("win"); Sound.vibrate([100, 60, 100, 60, 300]); }
  }

  function render() {
    if (!st || !me) return;
    netBanner();
    if (st.phase === "lobby") {
      // المضيف أنهى المباراة: الكل يرجع لغرفة الانتظار، ونعلمهم
      if (lastKey && !isHost()) { UI.toast("المضيف أنهى المباراة، رجعتوا لغرفة الانتظار"); Sound.play("miss"); }
      lastKey = "";
      UI.Timer.stop();
      renderLobby();
      if (UI.current() !== "settings") UI.show("online");
      return;
    }
    UI.updateBar(st);
    if (UI.current() === "settings") return;
    const who = (p) => `${p.id}${p.off ? 0 : p.away ? 2 : 1}${p.name}`;
    const key = JSON.stringify([
      st.gameId, st.phase, st.round, st.explainerId, st.winner, st.settings.target, st.settings.rounds, st.cycle,
      st.lastResult ? [st.lastResult.credit, st.lastResult.guesserId, st.lastResult.got, st.lastResult.to] : null,
      st.turnCards || null,
      Engine.isSolo(st)
        ? [st.players.map(who), st.scores]
        : st.teams.map((t) => [t.name, t.score, t.players.map(who)])
    ]);
    if (key === lastKey) return;
    lastKey = key;
    fx();
    // كرت جديد انلعب: يطلع كبير على كل الجوالات (مرة وحدة)
    const played = st.turnCards ? st.turnCards.played : [];
    const ck = `${st.gameId}:${st.round}:${played.length}`;
    if (played.length && ck !== lastCardKey && lastCardKey.startsWith(`${st.gameId}:${st.round}:`)) {
      UI.cardFlash(st, played[played.length - 1]);
      Sound.play("reveal");
      Sound.vibrate([40, 40, 80]);
    }
    lastCardKey = ck;

    const amEx = st.explainerId === me.id;
    const ex = Engine.explainer(st);
    switch (st.phase) {
      case "turn":
      case "reveal":
        UI.Timer.stop();
        timeUpShown = false;
        if (amEx && st.phase === "reveal") {
          UI.renderReveal(myWord());
          UI.revealNotes(st);
          UI.setSkip(true, !skipUsed());
          UI.setReport(true, reportsLeft());
          UI.show("reveal");
        } else if (amEx) {
          UI.renderTurn({ state: st, role: "me", meId: me.id, myTeam: me.team });
          UI.show("turn");
        } else {
          UI.renderTurn({
            state: st, role: "other", myTeam: me.team, meId: me.id,
            offlineNote: !ex
              ? (Engine.isSolo(st) ? "ما فيه أحد متصل يشرح الحين. اللعبة تكمل أول ما يرجع واحد."
                : `ما فيه أحد متصل من فريق ${st.teams[st.turnTeam].name}. اللعبة تكمل أول ما يرجع واحد منهم.`)
              : ex.away || ex.off ? "الشارح انقطع اتصاله… ننتظره ٢٠ ثانية، وإذا ما رجع الدور ينتقل لغيره." : ""
          });
          UI.show("turn");
        }
        break;
      case "play":
      case "steal":
        timeUpShown = false;
        UI.renderPlay({ state: st, word: amEx ? myWord() : null, myTeam: me.team, meId: me.id });
        UI.setSkip(amEx && st.phase === "play", amEx && !skipUsed());
        UI.setReport(amEx && st.phase === "play", amEx ? reportsLeft() : 0);
        UI.show("play");
        UI.Timer.start(localEndsAt || Date.now(), st.timerTotal || st.settings.roundTime * 1000, onTimeUp);
        break;
      case "result": {
        const canNext = isHost() || (st.lastResult && st.lastResult.explainerId === me.id);
        UI.Timer.stop();
        UI.renderResult({ state: st, canNext, canCredit: canCredit(), canFix: canFix(), meId: me.id, waitText: "بانتظار الشارح أو المضيف يكمّل" });
        UI.show("result");
        break;
      }
      case "win":
        UI.Timer.stop();
        UI.renderWin({ state: st, canAct: isHost(), canCredit: canCredit(), canFix: canFix(), quitLabel: isHost() ? "رجوع لغرفة الانتظار" : "" });
        UI.show("win");
        break;
    }
  }

  /** خلص الوقت على هالجهاز:
      وقت الشرح ← جهاز الشارح يبلّغ المضيف عشان يبدأ وقت السرقة
      وقت السرقة ← الشارح يحدد النقطة، والباقين ينتظرون */
  function onTimeUp() {
    if (!st || timeUpShown) return;
    timeUpShown = true;
    const amEx = st.explainerId === me.id;
    // كل واحد لحاله: ما فيه سرقة. الشارح يحدد جابوها أو لا، والباقين ينتظرون
    if (Engine.isSolo(st)) {
      if (st.phase === "play") {
        UI.soloTimeUp(amEx);
        Sound.play("timeUp");
        Sound.vibrate([220, 90, 220]);
      }
      return;
    }
    if (st.phase === "play") {
      if (amEx) act({ act: "timeup" });
    } else if (st.phase === "steal") {
      if (amEx) UI.stealOver();
      else UI.$("#watchSub").textContent = "خلص وقت السرقة! بانتظار الشارح يحدد النقطة لمين.";
      Sound.play("timeUp");
      Sound.vibrate([220, 90, 220]);
    }
  }

  function renderLobby() {
    UI.$("#onlineEntry").hidden = true;
    UI.$("#onlineLobby").hidden = false;
    UI.$("#onlineTitle").textContent = "غرفة الانتظار";
    UI.$("#roomCode").textContent = code;
    // نرسم QR الغرفة مرة وحدة لكل غرفة (مو مع كل تحديث للوبي)
    const qrEl = UI.$("#roomQR");
    if (qrEl.dataset.code !== code) {
      qrEl.dataset.code = code;
      WB.Share.renderQR(qrEl, WB.Share.roomUrl(code), `رمز QR لدخول الغرفة ${code}`);
    }

    // نحافظ على مكان الكتابة إذا كان المضيف يعدّل اسم فريق
    const ae = document.activeElement;
    const focusTeam = ae && ae.dataset ? ae.dataset.lobbyTeamName : undefined;
    // ونحافظ على اسمك وأنت تكتبه (لو انرسمت الغرفة لأن أحد دخل)
    const typingName = ae && ae.dataset && ae.dataset.lobbyMyName !== undefined ? ae.value : null;
    const sel = focusTeam !== undefined || typingName !== null ? [ae.selectionStart, ae.selectionEnd] : null;
    // اسمك تقدر تغيّره من هنا (يتغيّر عند الكل لما تضغط Enter أو تطلع من الخانة)
    const nameCell = (p) => p.id === me.id
      ? `<input type="text" class="my-name-input" data-lobby-my-name value="${UI.esc(p.name)}" maxlength="16" aria-label="غيّر اسمك" enterkeyhint="done" />`
      : `<span class="name">${UI.esc(p.name)}</span>`;

    // نوع المباراة: المضيف يختار، والباقين يشوفون اختياره
    const solo = soloRoom();
    UI.setMode(solo ? "solo" : "teams");
    // نوع المباراة يختاره المضيف قبل ما يسوي الغرفة (بعد «يلا نلعب»)، والكل يشوفه هنا
    UI.$("#lobbyMode").innerHTML = `
      <p class="kind-pick">${solo ? "المباراة: <b>👤 كل واحد لحاله</b>" : "المباراة: <b>⚔️ فريقين</b>"}</p>
      ${solo ? `<p class="mode-note">اللعبة تختار شارح بالقرعة ويشرح للكل. اللي يجيبها ياخذ نقطة والشارح ياخذ نقطة، وإذا محد جابها تنقص من الشارح نقطة.</p>` : ""}`;

    if (solo) {
      UI.$("#lobbyTeams").innerHTML = `
      <div class="team-card solo">
        <div class="team-head">
          <span class="team-dot"></span>
          <h3 style="flex:1">اللاعبين</h3>
          <span class="team-count">${UI.playersLabel(roster.length)}</span>
        </div>
        <ul class="players">
          ${roster.map((p) => `
            <li class="player${p.away ? " offline" : ""}">
              ${nameCell(p)}
              ${p.away ? `<span class="tag away">انقطع…</span>` : ""}
              ${p.host ? `<span class="tag host">${UI.icon("crown")}المضيف</span>` : ""}
              ${p.id === me.id ? `<span class="tag me">أنت</span>` : ""}
            </li>`).join("")}
        </ul>
      </div>`;
    } else UI.$("#lobbyTeams").innerHTML = [0, 1].map((i) => {
      const list = roster.filter((r) => r.team === i);
      const name = st.teamNames[i] || `فريق ${i + 1}`;
      return `
      <div class="team-card ${UI.teamClass(i)}">
        <div class="team-head">
          <span class="team-dot"></span>
          ${isHost()
            ? `<input type="text" class="team-name-input" data-lobby-team-name="${i}" value="${UI.esc(st.teamNames[i])}" placeholder="اكتب اسم الفريق" maxlength="18" aria-label="اسم الفريق" />`
            : `<h3 style="flex:1">${UI.esc(name)}</h3>`}
          <span class="team-count">${UI.playersLabel(list.length)}</span>
        </div>
        <ul class="players">
          ${list.map((p) => `
            <li class="player${p.away ? " offline" : ""}">
              ${nameCell(p)}
              ${p.away ? `<span class="tag away">انقطع…</span>` : ""}
              ${p.host ? `<span class="tag host">${UI.icon("crown")}المضيف</span>` : ""}
              ${p.id === me.id ? `<span class="tag me">أنت</span>` : ""}
            </li>`).join("") || `<li class="muted small">ما فيه أحد للحين</li>`}
        </ul>
        ${me.team === i
          ? `<button class="btn btn-ghost btn-sm join-team joined" disabled>أنت في هالفريق</button>`
          : `<button class="btn btn-soft btn-sm join-team" data-join-team="${i}">انضم لهالفريق</button>`}
        ${st.cardsOn ? UI.cardPicksHTML(i, (st.cardPicks || [[], []])[i], me.team === i) : ""}
      </div>`;
    }).join("") + (st.cardsOn ? `<details class="helpers-info wide"><summary>⚡ وش هي وسائل المساعدة؟</summary><p>كل فريق يختار ٣ وسائل من جوالاته، وكل وسيلة مرة وحدة بالمباراة. وكل فريق يستخدم وسيلة وحدة بالدور.</p>${UI.cardsGuideHTML()}</details>` : "");
    document.body.dataset.cards = st.cardsOn ? "on" : "off";

    if (focusTeam !== undefined) {
      const el = UI.$(`[data-lobby-team-name="${focusTeam}"]`);
      if (el) { el.focus(); try { el.setSelectionRange(sel[0], sel[1]); } catch { /* تجاهل */ } }
    }
    if (typingName !== null) {
      const el = UI.$("[data-lobby-my-name]");
      if (el) { el.value = typingName; el.focus(); try { el.setSelectionRange(sel[0], sel[1]); } catch { /* تجاهل */ } }
    }

    const panel = UI.$("#lobbySettings");
    const s = st.settings;
    const rounds = s.rounds || Store.settings.rounds;
    const roundsText = rounds === 1 ? "جولة وحدة" : rounds === 2 ? "جولتين" : `${rounds} جولات`;
    if (isHost()) {
      panel.innerHTML = solo
        ? `
        <div class="panel-row"><label>وقت الدور<small class="setting-hint">كم ثانية يشرح الشارح</small></label><div class="stepper" data-stepper="roundTime"></div></div>
        <div class="panel-row"><label>عدد الجولات<small class="setting-hint">كم مرة يشرح كل لاعب</small></label><div class="stepper" data-stepper="rounds"></div></div>`
        : `
        <div class="panel-row"><label>وقت الدور<small class="setting-hint">كم ثانية يشرح الشارح</small></label><div class="stepper" data-stepper="roundTime"></div></div>
        <div class="panel-row"><label>وقت السرقة<small class="setting-hint">وقت الخصم يسرقها بعد ما يخلص وقتكم</small></label><div class="stepper" data-stepper="stealTime"></div></div>
        <div class="panel-row"><label>نقاط الفوز<small class="setting-hint">أول فريق يوصلها يفوز</small></label><div class="stepper" data-stepper="target"></div></div>
        <div class="panel-row"><label for="lobbyCards">⚡ وسائل المساعدة<small class="setting-hint">كل فريق يختار ٣ يستخدمها بالمباراة</small></label><label class="switch"><input type="checkbox" id="lobbyCards" data-lobby-cards ${st.cardsOn ? "checked" : ""} /><span></span></label></div>`;
      UI.renderSteppers(panel);
    } else {
      panel.innerHTML = solo
        ? `
        <div class="panel-row"><span>وقت الدور<small class="setting-hint">كم ثانية يشرح الشارح</small></span><b>${s.roundTime} ثانية</b></div>
        <div class="panel-row"><span>عدد الجولات<small class="setting-hint">كم مرة يشرح كل لاعب</small></span><b>${roundsText}</b></div>`
        : `
        <div class="panel-row"><span>وقت الدور<small class="setting-hint">كم ثانية يشرح الشارح</small></span><b>${s.roundTime} ثانية</b></div>
        <div class="panel-row"><span>وقت السرقة<small class="setting-hint">وقت الخصم يسرقها بعد ما يخلص وقتكم</small></span><b>${WB.Engine.stealSec(st)} ${WB.Engine.stealSec(st) <= 10 ? "ثواني" : "ثانية"}</b></div>
        <div class="panel-row"><span>نقاط الفوز<small class="setting-hint">أول فريق يوصلها يفوز</small></span><b>${s.target} نقاط</b></div>
        <div class="panel-row"><span>⚡ وسائل المساعدة<small class="setting-hint">كل فريق يختار ٣ يستخدمها بالمباراة</small></span><b>${st.cardsOn ? "شغّالة" : "مطفية"}</b></div>`;
    }
    UI.$("#lobbyStart").hidden = !isHost();
    UI.$("#lobbyWait").hidden = isHost();
  }

  /* ================= الاتصال ================= */
  async function connect() {
    tx = await Transport.connect(code, { ...me }, { onMessage, onPresence, onRejoin: () => resync() });
    clearInterval(healTimer);
    // المضيف يعيد بث الحالة دورياً لتعويض أي رسالة ضايعة
    healTimer = setInterval(() => { if (isHost()) broadcast(); }, 4000);
    clearInterval(tickTimer);
    tickTimer = setInterval(hostTick, 1000);
  }

  function resetLocal() {
    clearTimeout(joinTimer); clearInterval(helloTimer); clearInterval(healTimer); clearInterval(tickTimer); clearTimeout(nameTimer); clearTimeout(teamPick);
    joinTimer = helloTimer = healTimer = tickTimer = teamPick = null;
    UI.Timer.stop();
    if (tx) tx.leave();
    tx = null; st = null; roster = []; code = null; lastKey = ""; lastFx = ""; lastCardKey = "";
    clearTimeout(graceTimer); gone.clear(); present = []; seenHost = false;
    UI.$("#netBanner").hidden = true;
  }

  // رمز الغرفة إذا اللاعب جا من QR أو رابط: نعرض له الدخول بس بدون «إنشاء غرفة»
  let quickCode = "";

  function showEntry(err = "") {
    UI.$("#onlineEntry").hidden = false;
    UI.$("#onlineLobby").hidden = true;
    UI.$("#onlineTitle").textContent = quickCode ? "ادخل الغرفة" : "اللعب من الجوالات";
    UI.$("#onlineError").textContent = err;
    UI.$("#quickJoin").hidden = !quickCode;
    UI.$("#quickJoinBtn").hidden = !quickCode;
    UI.$("#entrySplit").hidden = !!quickCode;
    if (quickCode) {
      UI.$("#quickCode").textContent = quickCode;
      UI.$("#onCode").value = quickCode;
    }
    const n = UI.$("#onlineNotice");
    if (!Transport.configured()) {
      n.hidden = false;
      n.textContent = "اللعب من أكثر من جوال لسا ما تفعّل. حالياً تقدر تجربه بين تبويبات نفس المتصفح بس، وللعب مع الشلة استخدم «جهاز واحد».";
    } else n.hidden = true;
    const saved = Store.read("wb.onlineName", "");
    if (saved && !UI.$("#onName").value) UI.$("#onName").value = saved;
    UI.show("online");
  }

  function setBusy(b) {
    UI.$$('[data-action="online-create"], [data-action="online-join"]').forEach((el) => (el.disabled = b));
  }

  function readName() {
    const name = UI.$("#onName").value.trim();
    if (!name) { UI.$("#onlineError").textContent = "اكتب اسمك أول."; UI.$("#onName").focus(); return null; }
    Store.write("wb.onlineName", name);
    return name;
  }

  async function startJoin(c, name, team, host) {
    code = c;
    me = { id: myId, name, team: team ?? null, host };
    setBusy(true);
    try {
      await connect();
    } catch (e) {
      resetLocal(); setBusy(false);
      // رسالة واضحة بالعربي (الخطأ التقني بالإنجليزي يروح للـ console بس)
      console.warn("online connect failed:", e);
      showEntry(/[؀-ۿ]/.test(e && e.message || "") ? e.message : "تعذّر الاتصال بالغرفة. تأكد من النت وجرب مرة ثانية.");
      return;
    }
    setBusy(false);
    saveRoom();
    if (host) {
      st = Store.read(hostKey(), null) || newLobby();
      st.hostId = me.id;
      if (st.teams) reconcile();
      commit();
    } else {
      UI.$("#onlineError").textContent = "جاري الدخول للغرفة…";
      const hello = () => tx && tx.send({ type: "hello", from: me.id });
      hello();
      helloTimer = setInterval(hello, 1500);
      joinTimer = setTimeout(() => {
        if (st) return;
        resetLocal();
        sSet(ROOM_KEY, null);
        showEntry(Transport.configured()
          ? "ما لقينا غرفة بهالرمز، أو المضيف مو متصل. تأكد من الرمز وجرب مرة ثانية."
          : "ما نقدر ندخل غرفة من جهاز ثاني للحين: اللعب بين الجوالات يحتاج ربط Supabase أول. حالياً يشتغل بين تبويبات نفس المتصفح بس.");
      }, 7000);
    }
  }

  /** الغرفة انتهت: نرجّع اللاعب للبداية ونعلمه برسالة واضحة.
      left=true يعني المضيف طلع (انقطع وما رجع)، مو إنه أنهاها بنفسه */
  function roomClosed(left = false) {
    resetLocal();
    sSet(ROOM_KEY, null);
    sSet(WORD_KEY, null);
    if (WB.App) WB.App.endOnline();
    UI.show("home");
    Sound.play("miss");
    Sound.vibrate([120, 60, 120]);
    UI.notify(
      "انتهت المباراة",
      left
        ? "المضيف طلع من الغرفة وما رجع، فانتهت المباراة. تقدرون تبدون مباراة جديدة من «يلا نلعب»."
        : "المضيف أنهى المباراة. تقدرون تبدون مباراة جديدة من «يلا نلعب».",
      "تمام"
    );
  }

  // لما يرجع الجوال من القفل أو من تطبيق ثاني: نعلن وجودنا من جديد ونطلب آخر حالة،
  // عشان يرجع للغرفة على طول بدل ما ينتظر السيرفر يكتشف رجوعه
  // (إذا كان الاتصال مات وهو مقفول، طبقة الاتصال تفتح واحد جديد وتنادي resync بعده)
  function resync() {
    if (!tx || !me) return;
    try { tx.track(me); } catch { /* تجاهل */ }
    if (isHost()) broadcast();
    else tx.send({ type: "hello", from: me.id });
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resync();
  });

  /* ================= الأوامر ================= */
  const ctrl = {
    kind: "online",

    openEntry() {
      if (connected() && st) { render(); return; }
      quickCode = ""; // جا من شاشة الطريقة: يشوف الخيارين (إنشاء ودخول)
      showEntry();
    },

    async create() {
      const name = readName();
      if (!name) return;
      UI.$("#onlineError").textContent = "";
      await startJoin(genCode(), name, 0, true);
    },

    async join() {
      const name = readName();
      if (!name) return;
      const c = UI.$("#onCode").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c.length !== 5) { UI.$("#onlineError").textContent = "رمز الغرفة ٥ خانات."; return; }
      await startJoin(c, name, null, false);
    },

    recoverSeat,
    forgetSeat,
    canRejoin: () => !!sGet(ROOM_KEY),
    rejoinCode: () => (sGet(ROOM_KEY) || {}).code || "",

    /** فتح شاشة الدخول والرمز معبّى (من رابط أو QR) */
    /** جا من QR أو رابط غرفة: اسمه وزر الدخول بس */
    openWithCode(c) {
      quickCode = c;
      showEntry();
      const name = UI.$("#onName");
      if (!name.value.trim()) name.focus();
    },
    async rejoin() {
      const r = sGet(ROOM_KEY);
      if (!r) return false;
      if (tx && code === r.code) return true; // داخل نفس الغرفة أصلاً: لا نعيد الاتصال
      showEntry();
      await startJoin(r.code, r.name, r.team, r.host);
      return true;
    },

    /** اللاعب يغيّر اسمه وهو في غرفة الانتظار: يتغيّر عند الكل على طول */
    rename(value) {
      if (!tx || !st || st.phase !== "lobby") return false;
      const name = String(value || "").trim().slice(0, 16);
      if (!name || name === me.name) return false;
      me.name = name;
      Store.write("wb.onlineName", name);
      saveRoom();
      tx.track(me);
      UI.toast(`صار اسمك: ${name}`);
      return true;
    },

    joinTeam(i) {
      if (!tx || !st || st.phase !== "lobby") return;
      me.team = i;
      saveRoom();
      tx.track(me);
      Sound.play("tap");
    },

    setTeamName(i, value) {
      if (!isHost() || !st || st.phase !== "lobby") return;
      st.teamNames[i] = value;
      clearTimeout(nameTimer);
      nameTimer = setTimeout(commit, 250);
    },

    start() {
      if (!isHost() || !st || st.phase !== "lobby") return;
      if (soloRoom()) {
        const err = UI.$("#lobbyError");
        const players = roster.map((r) => ({ id: r.id, name: r.name }));
        if (players.length < 3) { err.textContent = "تحتاجون ٣ لاعبين على الأقل: واحد يشرح والباقي يتنافسون."; Sound.vibrate(80); return; }
        err.textContent = "";
        const { hostId, rev } = st;
        st = Engine.createSolo(players, { ...st.settings, rounds: st.settings.rounds || Store.settings.rounds });
        Object.assign(st, { hostId, rev, gameId: Engine.uid(), history: Words.usedIds().slice(0, 300) });
        Engine.beginTurn(st);
        commit();
        return;
      }
      const teams = [0, 1].map((i) => ({
        name: (st.teamNames[i] || "").trim() || `فريق ${i + 1}`,
        players: roster.filter((r) => r.team === i).map((r) => ({ id: r.id, name: r.name }))
      }));
      const err = UI.$("#lobbyError");
      if (teams.some((t) => t.players.length < 2)) { err.textContent = "كل فريق يحتاج لاعبين اثنين على الأقل."; Sound.vibrate(80); return; }
      if (teams[0].name === teams[1].name) { err.textContent = "خلّ أسماء الفرق مختلفة."; return; }
      if (!st.settings.categories.length) { err.textContent = "اختر فئة وحدة على الأقل."; return; }
      err.textContent = "";
      const { hostId, rev, settings, cardsOn, cardPicks } = st;
      st = Engine.create(teams, settings);
      if (cardsOn) Engine.setupCards(st, cardPicks || [[], []]);
      // history: كلمات انلعبت قبل عند المضيف (أيام ومباريات سابقة)، كل الجوالات تتجنبها
      Object.assign(st, { hostId, rev, gameId: Engine.uid(), history: Words.usedIds().slice(0, 300) });
      Engine.beginTurn(st);
      commit();
    },

    ready() { if (st && st.phase === "turn" && st.explainerId === me.id) { myWord(); act({ act: "ready" }); } },

    /** تخطي الكلمة على جهاز الشارح بس: الكلمة الجديدة ما تنرسل لأحد */
    skipWord() {
      if (!st || st.explainerId !== me.id || !["reveal", "play"].includes(st.phase) || skipUsed()) return;
      const current = myWord();
      const next = Words.pick(st.settings.categories, banned(current.id), Engine.wordLevel(st));
      Words.markUsed(next.id);
      burn(next);
      const prev = sGet(WORD_KEY) || {};
      sSet(WORD_KEY, { key: `${code}:${st.gameId}:${st.round}`, word: next, skipped: true, reports: prev.reports || 0 });
      Sound.play("reveal");
      Sound.vibrate(30);
      UI.setSkip(true, false);
      UI.swapWord(next, st.phase);
    },

    /** بلاغ عن الكلمة على جهاز الشارح بس: يوصل للأدمن، والكلمة تتبدّل.
        الكلمة الجديدة ما تنرسل لأحد، وما يستهلك التخطي */
    async reportWord({ reason, details }) {
      if (!st || st.explainerId !== me.id || !["reveal", "play"].includes(st.phase) || reportsLeft() <= 0) return;
      const key = `${code}:${st.gameId}:${st.round}`;
      const prev = sGet(WORD_KEY) || {};
      const bad = myWord();
      const next = Words.pick(st.settings.categories, banned(bad.id), Engine.wordLevel(st));
      Words.markUsed(next.id);
      burn(next);
      sSet(WORD_KEY, { key, word: next, skipped: !!prev.skipped, reports: (prev.reports || 0) + 1 });
      UI.setReport(true, reportsLeft());
      UI.swapWord(next, st.phase);
      const r = await WB.Reports.send({ word: bad, reason, details, reporter: me.name, roomCode: code });
      UI.toast(r.sent || r.duplicate ? "وصل البلاغ، شكراً! وتبدّلت الكلمة" : "ما قدرنا نرسل البلاغ، بس ما راح تطلع لك هالكلمة مرة ثانية");
    },
    startTimer() { if (st && st.phase === "reveal") act({ act: "start" }); },
    verdict(got) {
      if (!st || st.phase !== "play" || st.explainerId !== me.id) return;
      UI.$$(".verdict .btn").forEach((b) => (b.disabled = true));
      act({ act: "verdict", got, word: myWord() });
    },
    /** وقت السرقة: الشارح يحدد سرقوها ("other") أو لا ("none") */
    award(who) {
      if (!st || st.phase !== "steal" || st.explainerId !== me.id) return;
      act({ act: "award", who, word: myWord() });
    },
    /** الشارح يختار مين جاب الكلمة (id = null: ما أدري) */
    credit(id) {
      if (!st || !canCredit()) return;
      UI.$$("[data-credit]").forEach((b) => (b.disabled = true));
      act({ act: "credit", id });
    },
    /** النقطة راحت غلط: نصحّح لمين النقطة (to: 0 أو 1 أو null) */
    reassign(to) {
      if (!canFix()) return;
      UI.$$("[data-fix]").forEach((b) => (b.disabled = true));
      act({ act: "reassign", to });
    },
    next() { act({ act: "next" }); },
    rematch() { act({ act: "rematch" }); },

    applySetting(key) {
      if (!isHost() || !st) return;
      // الكروت تتشغّل أو تنطفي من غرفة الانتظار بس
      if (key === "cards") { if (st.phase === "lobby") { st.cardsOn = !!Store.settings.cards; commit(); } return; }
      if (!["roundTime", "stealTime", "target", "rounds", "categories"].includes(key)) return;
      st.settings[key] = key === "categories" ? Store.settings.categories.slice() : Store.settings[key];
      // الجولات وسط المباراة: ما تنزل تحت الجولة الحالية
      if (key === "rounds" && Engine.isSolo(st)) st.settings.rounds = Math.max(Store.settings.rounds, st.cycle || 1);
      if (key === "target") Engine.checkWin(st);
      commit();
    },

    /** كروت الفرق: اختيار كرت في غرفة الانتظار، ولعب كرت قبل الوقت */
    playCard(team, card, target) { act({ act: "card", card, target }); },
    pickCard(card) { if (st && st.phase === "lobby") act({ act: "pickCard", card }); },

    /** المضيف يغيّر نوع المباراة في غرفة الانتظار */
    setMode(mode) {
      if (!isHost() || !st || st.phase !== "lobby" || (mode !== "solo" && mode !== "teams")) return;
      st.mode = mode;
      Store.set("gameMode", mode);
      commit();
    },
    mode: () => (st && st.phase !== "lobby" ? (Engine.isSolo(st) ? "solo" : "teams") : (st && st.mode) || Store.settings.gameMode),

    /** المضيف ينهي المباراة: الكل يرجع لغرفة الانتظار بنفس الفرق والإعدادات، والغرفة تبقى */
    endMatch() {
      if (!isHost() || !st || st.phase === "lobby") return false;
      const lobby = newLobby();
      lobby.hostId = st.hostId;
      lobby.rev = st.rev;
      if (st.teams && !Engine.isSolo(st)) lobby.teamNames = st.teams.map((t) => t.name);
      lobby.mode = Engine.isSolo(st) ? "solo" : "teams";
      lobby.settings = Object.assign({}, lobby.settings, st.settings);
      lobby.cardsOn = !!st.cards || lobby.cardsOn;
      st = lobby;
      UI.Timer.stop();
      sSet(WORD_KEY, null);
      commit();
      return true;
    },
    isHost: () => isHost(),
    /** فيه مباراة شغالة (مو غرفة الانتظار)؟ */
    inMatchNow: () => !!(connected() && st && st.phase !== "lobby"),
    canEditSettings: () => !connected() || isHost(),
    settingsValues: () => (st ? st.settings : null),
    inGame: () => connected() && !!st,
    connected,
    code: () => code,
    /** للتشخيص من الكونسول: مين متصل حسب المضيف، وحالة لاعبي المباراة */
    debug: () => ({
      me, roster: roster.map((r) => ({ id: r.id, name: r.name, team: r.team, host: r.host })),
      phase: st && st.phase, explainerId: st && st.explainerId,
      players: Engine.inMatch(st) ? Engine.allPlayers(st).map((p) => ({ name: p.name, off: !!p.off })) : null,
      scores: st && st.scores,
      offlineSince,
      burned: st && st.burned ? st.burned.length : 0,
      history: st && st.history ? st.history.length : 0,
      usedWords: st && st.usedWords ? st.usedWords.length : 0
    }),
    /** للتشخيص: يجرّب «رجوع الجوال من القفل» (يفتح اتصال جديد ويطلب آخر حالة) */
    _wake: () => tx && tx.wake && tx.wake(),
    _rev: () => st && st.rev,
    render() { lastKey = ""; render(); },

    quit() {
      sSet(ROOM_KEY, null);
      sSet(WORD_KEY, null);
      const wasHost = isHost();
      const id = me && me.id;
      if (wasHost) { try { localStorage.removeItem(hostKey()); } catch { /* تجاهل */ } }
      // نصفّر حالتنا على طول (عشان لو سوّى غرفة جديدة مباشرة ما تتأثر)،
      // ونقفل الاتصال القديم بعد ما نتأكد إن رسالة «انتهت» وصلت للاعبين
      const old = tx;
      tx = null;
      resetLocal();
      if (!old) return;
      (async () => {
        if (wasHost) {
          try { await old.send({ type: "closed", hostId: id }); } catch { /* تجاهل */ }
          await new Promise((r) => setTimeout(r, 300));
          try { await old.send({ type: "closed", hostId: id }); } catch { /* تجاهل */ }
        }
        try { await old.leave(); } catch { /* تجاهل */ }
      })();
    }
  };

  return ctrl;
})();
