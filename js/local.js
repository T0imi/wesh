/* اللعب على جهاز واحد */
window.WB = window.WB || {};

WB.Local = (() => {
  const { Engine, Store, Sound, Words } = WB;
  const UI = WB.UI;
  let s = null;      // حالة المباراة
  let word = null;   // الكلمة الحالية (محلياً فقط)

  // المباراة تنحفظ للتبويب المفتوح (sessionStorage): تحديث الصفحة يرجّعك لها، والخروج ينهيها.
  // ولو انسكّر المتصفح أو التطبيق كامل (سحبته لفوق)، فيه نسخة احتياطية ٦ ساعات في localStorage
  // ترجّعك لنفس المباراة، إلا إذا فيه تبويب ثاني فاتح نفس المباراة (recover تحت).
  // نمسح أي مباراة محفوظة دائمة من النسخ القديمة.
  Store.clearGame();
  const SESSION_KEY = "wb.localMatch";
  const BACKUP_KEY = "wb.backup.localMatch";
  const BACKUP_MS = 6 * 60 * 60 * 1000;
  function save() {
    try {
      if (!s || s.phase === "win") {
        sessionStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(BACKUP_KEY);
      } else {
        const data = JSON.stringify({ s, word });
        sessionStorage.setItem(SESSION_KEY, data);
        localStorage.setItem(BACKUP_KEY, JSON.stringify({ data, at: Date.now() }));
      }
    } catch { /* تجاهل */ }
  }
  function loadSession() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return null; }
  }

  // التبويبات اللي فيها مباراة شغالة ترد على «أحد فاتح المباراة؟»
  const matchCh = "BroadcastChannel" in window ? new BroadcastChannel("wb-local") : null;
  if (matchCh) matchCh.onmessage = (e) => { if (e.data && e.data.ask && s) matchCh.postMessage({ open: true }); };

  /** صفحة جديدة بدون مباراة: نرجع للنسخة الاحتياطية إذا ما فيه تبويب ثاني فاتحها.
      يرجّع true إذا رجّعناها (يعني اللعبة انسكّرت وانفتحت، مو مجرد تحديث) */
  async function recover() {
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return false;
      const b = JSON.parse(localStorage.getItem(BACKUP_KEY));
      if (!b || Date.now() - b.at >= BACKUP_MS) return false;
      let open = false;
      if (matchCh) {
        const onReply = (e) => { if (e.data && e.data.open) open = true; };
        matchCh.addEventListener("message", onReply);
        matchCh.postMessage({ ask: true });
        await new Promise((r) => setTimeout(r, 250));
        matchCh.removeEventListener("message", onReply);
      }
      if (!open) { sessionStorage.setItem(SESSION_KEY, b.data); return true; }
    } catch { /* تجاهل */ }
    return false;
  }

  /** اللاعب اختار «بطلع»: ننسى المباراة المحفوظة */
  function discard() {
    try { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(BACKUP_KEY); } catch { /* تجاهل */ }
  }

  function render() {
    if (!s) return;
    UI.updateBar(s);
    switch (s.phase) {
      case "turn":
        UI.Timer.stop();
        UI.renderTurn({ state: s, role: "local" });
        UI.show("turn");
        break;
      case "reveal":
        UI.renderReveal(word);
        UI.revealNotes(s);
        UI.setSkip(true, !s.skipUsed);
        UI.setReport(true, reportsLeft());
        UI.show("reveal");
        break;
      case "play":
      case "steal":
        UI.renderPlay({ state: s, word });
        UI.setSkip(s.phase === "play", !s.skipUsed);
        UI.setReport(s.phase === "play", reportsLeft());
        UI.show("play");
        UI.Timer.start(s.endsAt, s.timerTotal, onTimeUp);
        if (s.phase === "steal" && s.timeUp) UI.stealOver();
        break;
      case "result":
        UI.Timer.stop();
        UI.renderResult({ state: s, canNext: true, canCredit: true, canFix: true });
        UI.show("result");
        break;
      case "win":
        UI.Timer.stop();
        UI.renderWin({ state: s, canAct: true, canCredit: true, canFix: true });
        UI.show("win");
        break;
    }
  }

  const MAX_REPORTS = 3; // بلاغات الشارح في الدور الواحد
  const reportsLeft = () => MAX_REPORTS - ((s && s.reportsUsed) || 0);

  /** خلص وقت الشرح ← يبدأ وقت السرقة. خلص وقت السرقة ← الشارح يحدد */
  function onTimeUp() {
    if (!s) return;
    // كل واحد لحاله: ما فيه سرقة، الشارح يحدد جابوها أو لا
    if (Engine.isSolo(s)) {
      if (s.phase === "play" && !s.timeUp) {
        s.timeUp = true;
        UI.soloTimeUp(true);
        Sound.play("timeUp");
        Sound.vibrate([220, 90, 220]);
        save();
      }
      return;
    }
    if (s.phase === "play") {
      startSteal();
    } else if (s.phase === "steal" && !s.timeUp) {
      s.timeUp = true;
      UI.stealOver();
      Sound.play("timeUp");
      Sound.vibrate([220, 90, 220]);
      save();
    }
  }

  function startSteal() {
    Engine.startSteal(s);
    Sound.play("timeUp");
    Sound.vibrate([220, 90, 220]);
    save();
    render();
  }

  function finishSolo(got) {
    UI.Timer.stop();
    Engine.recordSolo(s, got, word);
    word = null;
    if (s.phase === "win") { Sound.play("win"); Sound.vibrate([100, 60, 100, 60, 300]); }
    else { Sound.play(got ? "got" : "miss"); Sound.vibrate(got ? 70 : [40, 40, 40]); }
    save();
    render();
  }

  function finish(to) {
    UI.Timer.stop();
    Engine.record(s, to, word);
    word = null;
    const got = to !== null;
    if (s.phase === "win") { Sound.play("win"); Sound.vibrate([100, 60, 100, 60, 300]); }
    else { Sound.play(got ? "got" : "miss"); Sound.vibrate(got ? 70 : [40, 40, 40]); }
    save();
    render();
  }

  /* ===== شاشة الإعداد ===== */
  let setup = null;

  const solo = () => Store.settings.gameMode === "solo";
  /** قائمة الأسماء: "p" = كل واحد لحاله، وإلا رقم الفريق */
  const listOf = (ti) => (ti === "p" ? setup.players : setup.teams[+ti].players);
  const parseSlot = (v) => { const [ti, pi] = String(v).split(":"); return [ti === "p" ? "p" : +ti, +pi]; };

  function renderSetup(focus) {
    setup = setup || Store.getSetup();
    UI.setMode(Store.settings.gameMode);
    UI.$("#setupTitle").textContent = solo() ? "اللاعبين" : "الفرق واللاعبين";
    const root = UI.$("#setupTeams");
    if (solo()) {
      root.innerHTML = `
      <div class="team-card solo">
        <div class="team-head">
          <span class="team-dot"></span>
          <h3 style="flex:1">اللاعبين</h3>
          <span class="team-count">${UI.playersLabel(setup.players.filter((p) => p.trim()).length)}</span>
        </div>
        <ul class="players">
          ${setup.players.map((p, pi) => `
            <li class="player">
              <input type="text" data-player="p:${pi}" value="${UI.esc(p)}" maxlength="16" placeholder="اسم اللاعب ${pi + 1}" aria-label="اسم اللاعب" enterkeyhint="next" />
              <button type="button" class="player-del" data-del-player="p:${pi}" aria-label="حذف اللاعب">${UI.icon("trash")}</button>
            </li>`).join("")}
        </ul>
        <button type="button" class="btn btn-ghost btn-sm" data-add-player="p">${UI.icon("plus")}إضافة لاعب</button>
      </div>`;
      UI.renderSteppers(UI.$('[data-screen="setup"]'));
      UI.$("#setupError").textContent = "";
      if (focus) { const el = root.querySelector(`[data-player="${focus}"]`); if (el) el.focus(); }
      return;
    }
    root.innerHTML = setup.teams.map((t, ti) => `
      <div class="team-card ${UI.teamClass(ti)}">
        <div class="team-head">
          <span class="team-dot"></span>
          <input type="text" class="team-name-input" data-team-name="${ti}" value="${UI.esc(t.name)}" maxlength="18" placeholder="اكتب اسم الفريق" aria-label="اسم الفريق" />
          <span class="team-count">${UI.playersLabel(t.players.filter((p) => p.trim()).length)}</span>
        </div>
        <ul class="players">
          ${t.players.map((p, pi) => `
            <li class="player">
              <input type="text" data-player="${ti}:${pi}" value="${UI.esc(p)}" maxlength="16" placeholder="اسم اللاعب ${pi + 1}" aria-label="اسم اللاعب" enterkeyhint="next" />
              <button type="button" class="player-del" data-del-player="${ti}:${pi}" aria-label="حذف اللاعب">${UI.icon("trash")}</button>
            </li>`).join("")}
        </ul>
        <button type="button" class="btn btn-ghost btn-sm" data-add-player="${ti}">${UI.icon("plus")}إضافة لاعب</button>
        ${UI.cardPicksHTML(ti, setup.cardPicks[ti], true)}
      </div>`).join("");
    UI.$("#helpersGuide").innerHTML = UI.cardsGuideHTML();
    UI.$("#setCards").checked = !!Store.settings.cards;
    document.body.dataset.cards = Store.settings.cards ? "on" : "off";
    UI.renderSteppers(UI.$('[data-screen="setup"]'));
    UI.$("#setupError").textContent = "";
    updateBalance();
    if (focus) {
      const el = root.querySelector(`[data-player="${focus}"]`);
      if (el) el.focus();
    }
  }

  function updateCounts() {
    if (solo()) {
      const c = UI.$("#setupTeams .team-count");
      if (c) c.textContent = `${UI.playersLabel(setup.players.filter((p) => p.trim()).length)}`;
      return;
    }
    UI.$$("#setupTeams .team-card").forEach((card, ti) => {
      card.querySelector(".team-count").textContent = `${UI.playersLabel(setup.teams[ti].players.filter((p) => p.trim()).length)}`;
    });
    updateBalance();
  }

  /** تنبيه إذا الفرق مو متوازنة: الدور يتبادل بين الفريقين، فالفريق الأصغر يشرح لاعبينه أكثر */
  function updateBalance() {
    const n = setup.teams.map((t) => t.players.filter((p) => p.trim()).length);
    const hint = UI.$("#balanceHint");
    const diff = Math.abs(n[0] - n[1]);
    hint.hidden = diff < 2;
    if (diff >= 2) {
      const small = n[0] < n[1] ? 0 : 1;
      hint.textContent = `فريق ${setup.teams[small].name || "الثاني"} أقل بـ ${UI.playersLabel(diff)}، فلاعبينه بيشرحون أكثر. وزّعوهم بالتساوي عشان الكل ياخذ حقه.`;
    }
  }

  /** يخلط كل الأسماء ويقسمها على الفريقين بالتساوي */
  function shuffleTeams() {
    const names = WB.Engine.shuffle(setup.teams.flatMap((t) => t.players.map((p) => p.trim()).filter(Boolean)));
    if (names.length < 2) { UI.toast("اكتبوا أسماء اللاعبين أول"); return; }
    setup.teams[0].players = names.filter((_, i) => i % 2 === 0);
    setup.teams[1].players = names.filter((_, i) => i % 2 === 1);
    Store.saveSetup(setup);
    renderSetup();
    Sound.play("reveal");
    UI.toast("توزّعت الفرق بالتساوي");
  }

  function bindSetup() {
    const root = UI.$("#setupTeams");
    root.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.teamName !== undefined) setup.teams[+t.dataset.teamName].name = t.value;
      if (t.dataset.player) {
        const [ti, pi] = parseSlot(t.dataset.player);
        listOf(ti)[pi] = t.value;
        updateCounts();
      }
      Store.saveSetup(setup);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.dataset.player) return;
      e.preventDefault();
      const [ti, pi] = parseSlot(e.target.dataset.player);
      const list = listOf(ti);
      if (pi === list.length - 1) {
        if (!e.target.value.trim()) return;
        list.push("");
        Store.saveSetup(setup);
      }
      renderSetup(`${ti}:${pi + 1}`);
    });
    root.addEventListener("click", (e) => {
      // اختيار وسائل الفريق (٣ بالكثير)
      const pick = e.target.closest("[data-pick-card]");
      if (pick) {
        const [ti, id] = pick.dataset.pickCard.split(":");
        const list = setup.cardPicks[+ti];
        const i = list.indexOf(id);
        if (i !== -1) list.splice(i, 1);
        else if (list.length >= Engine.HAND) { UI.toast("٣ وسائل بس لكل فريق، شيلوا وحدة أول"); return; }
        else list.push(id);
        Store.saveSetup(setup);
        // نحدّث صف الوسائل بس (لو نعيد رسم الكل، أسماء اللاعبين ترجع تنبض)
        const box = pick.closest(".card-picks");
        if (box) box.outerHTML = UI.cardPicksHTML(+ti, list, true);
        Sound.play("tap");
        return;
      }
      const add = e.target.closest("[data-add-player]");
      const del = e.target.closest("[data-del-player]");
      if (add) {
        const ti = add.dataset.addPlayer === "p" ? "p" : +add.dataset.addPlayer;
        listOf(ti).push("");
        Store.saveSetup(setup);
        renderSetup(`${ti}:${listOf(ti).length - 1}`);
        Sound.play("tap");
      } else if (del) {
        const [ti, pi] = parseSlot(del.dataset.delPlayer);
        listOf(ti).splice(pi, 1);
        Store.saveSetup(setup);
        renderSetup();
      }
    });
  }

  function validate() {
    if (solo()) {
      const names = setup.players.map((p) => p.trim()).filter(Boolean);
      if (names.length < 3) return { error: "تحتاجون ٣ لاعبين على الأقل: واحد يشرح والباقي يتنافسون." };
      if (new Set(names).size !== names.length) return { error: "فيه اسم لاعب مكرر، فرّق بينهم عشان ما تلخبطون." };
      return { players: names };
    }
    const teams = setup.teams.map((t) => ({ name: t.name.trim(), players: t.players.map((p) => p.trim()).filter(Boolean) }));
    if (teams.some((t) => !t.name)) return { error: "اكتب اسم لكل فريق." };
    if (teams[0].name === teams[1].name) return { error: "خلّ أسماء الفرق مختلفة." };
    if (teams.some((t) => t.players.length < 2)) return { error: "كل فريق يحتاج لاعبين اثنين على الأقل: واحد يشرح والباقي يخمّنون." };
    const all = teams.flatMap((t) => t.players);
    if (new Set(all).size !== all.length) return { error: "فيه اسم لاعب مكرر، فرّق بينهم عشان ما تلخبطون." };
    if (!Store.settings.categories.length) return { error: "اختر فئة وحدة على الأقل." };
    return { teams };
  }

  /* ===== أوامر اللعب ===== */
  const ctrl = {
    kind: "local",

    shuffleTeams,

    openSetup() {
      setup = Store.getSetup();
      renderSetup();
      UI.show("setup");
    },

    start() {
      const v = validate();
      if (v.error) { UI.$("#setupError").textContent = v.error; Sound.vibrate(80); return; }
      if (v.players) {
        s = Engine.createSolo(v.players.map((name) => ({ id: Engine.uid(), name })), Store.settings);
      } else {
        const teams = v.teams.map((t) => ({ name: t.name, players: t.players.map((name) => ({ id: Engine.uid(), name })) }));
        s = Engine.create(teams, Store.settings);
        if (Store.settings.cards) Engine.setupCards(s, setup.cardPicks);
      }
      word = null;
      Engine.beginTurn(s);
      Sound.play("start");
      save();
      render();
    },

    /** تخطي واحد للشارح في دوره: كلمة جديدة والوقت يكمل */
    /** بلاغ عن الكلمة الحالية: يوصل للأدمن، والكلمة تتبدّل (ما يستهلك التخطي) */
    async reportWord({ reason, details }) {
      if (!s || !word || reportsLeft() <= 0 || !["reveal", "play"].includes(s.phase)) return;
      const bad = word;
      const ex = Engine.explainer(s);
      word = Words.pick(s.settings.categories, [...s.usedWords, bad.id], Engine.wordLevel(s));
      Words.markUsed(word.id);
      s.reportsUsed = (s.reportsUsed || 0) + 1;
      save();
      UI.setReport(true, reportsLeft());
      UI.swapWord(word, s.phase);
      const r = await WB.Reports.send({ word: bad, reason, details, reporter: ex ? ex.name : "" });
      UI.toast(r.sent || r.duplicate ? "وصل البلاغ، شكراً! وتبدّلت الكلمة" : "ما قدرنا نرسل البلاغ، بس ما راح تطلع لك هالكلمة مرة ثانية");
    },

    skipWord() {
      if (!s || !word || s.skipUsed || !["reveal", "play"].includes(s.phase)) return;
      const next = Words.pick(s.settings.categories, [...s.usedWords, word.id], Engine.wordLevel(s));
      Words.markUsed(next.id);
      word = next;
      s.skipUsed = true;
      Sound.play("reveal");
      Sound.vibrate(30);
      save();
      UI.setSkip(true, false);
      UI.swapWord(word, s.phase);
    },

    ready() {
      if (!s || s.phase !== "turn") return;
      // دبلها: الكلمة تطلع من المستوى الصعب
      word = Words.pick(s.settings.categories, s.usedWords, Engine.wordLevel(s));
      Words.markUsed(word.id);
      s.phase = "reveal";
      Sound.play("reveal");
      Sound.vibrate(40);
      save();
      render();
    },

    startTimer() {
      if (!s || s.phase !== "reveal") return;
      Engine.startTimer(s);
      Sound.play("start");
      Sound.vibrate(60);
      save();
      render();
    },

    /** أثناء الشرح: جابوها = نقطة لفريق الشارح. ما جابوها = يبدأ وقت السرقة */
    verdict(got) {
      if (!s || s.phase !== "play") return;
      if (Engine.isSolo(s)) finishSolo(got);
      else if (got) finish(s.turnTeam);
      else startSteal();
    },

    /** فريق يلعب كرت قبل ما يبدأ الوقت */
    playCard(team, card, target) {
      if (!s || !Engine.playCard(s, team, card, target)) return;
      Sound.play("reveal");
      Sound.vibrate([40, 40, 80]);
      save();
      render();
      UI.cardFlash(s, s.turnCards.played[s.turnCards.played.length - 1]);
    },

    /** تغيير نوع المباراة من شاشة اللاعبين */
    setMode(mode) {
      if (mode !== "solo" && mode !== "teams") return;
      Store.set("gameMode", mode);
      renderSetup();
    },

    /** وقت السرقة: الشارح يحدد سرقوها ("other") أو لا ("none").
        فريق الشارح ما له نقطة بعد ما يخلص وقته */
    award(who) {
      if (!s || s.phase !== "steal") return;
      finish(who === "other" ? 1 - s.turnTeam : null);
    },

    /** النقطة راحت غلط: نصحّح لمين النقطة (to: 0 أو 1 أو null) */
    reassign(to) {
      if (!s || !Engine.reassign(s, to)) return;
      Sound.play(to === null ? "miss" : "got");
      save();
      render();
    },

    /** الشارح يختار مين جاب الكلمة (id = null: ما أدري) */
    credit(id) {
      if (!s || !Engine.credit(s, id)) return;
      save();
      render();
    },

    next() {
      if (!s || s.phase !== "result" || Engine.creditPending(s)) return;
      Engine.next(s);
      save();
      render();
    },

    rematch() {
      if (!s) return;
      Engine.rematch(s);
      word = null;
      Sound.play("start");
      save();
      render();
    },

    /** تغيير الإعدادات أثناء المباراة: الوقت يطبَّق من الجولة الجاية، الهدف فوراً */
    applySetting(key) {
      if (!s) return;
      if (key === "roundTime") s.settings.roundTime = Store.settings.roundTime;
      if (key === "stealTime") s.settings.stealTime = Store.settings.stealTime;
      if (key === "target" && !Engine.isSolo(s)) { s.settings.target = Store.settings.target; Engine.checkWin(s); }
      // الجولات: ما تنزل تحت الجولة الحالية (اللي بدأت ما تنقطع)
      if (key === "rounds" && Engine.isSolo(s)) s.settings.rounds = Math.max(Store.settings.rounds, s.cycle || 1);
      if (key === "categories") s.settings.categories = Store.settings.categories.slice();
      save();
      UI.updateBar(s);
    },

    canEditSettings: () => true,
    inGame: () => !!s,
    mode: () => (s ? (Engine.isSolo(s) ? "solo" : "teams") : Store.settings.gameMode),
    render,

    /** بعد تحديث الصفحة: نرجع لنفس المباراة بصمت */
    recover,
    discard,
    hasSession: () => { const g = loadSession(); return !!(g && g.s && g.s.phase !== "win"); },
    restore() {
      const g = loadSession();
      if (!g || !g.s) return false;
      s = g.s; word = g.word;
      if (["reveal", "play", "steal"].includes(s.phase) && !word) s.phase = "turn";
      render();
      return true;
    },

    quit() {
      UI.Timer.stop();
      s = null; word = null;
      save();
    }
  };

  bindSetup();
  return ctrl;
})();
