/* عرض الشاشات والعناصر المشتركة */
window.WB = window.WB || {};

WB.UI = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
  const teamClass = (i) => (i === 1 ? "b" : "a");
  const initial = (name) => (String(name || "؟").trim()[0] || "؟");
  const toArabicDigits = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  // ٣–١٠ ثواني، ١١ وفوق ثانية
  const secWord = (n) => (n >= 3 && n <= 10 ? "ثواني" : "ثانية");
  const stealLabel = (s) => { const n = WB.Engine.stealSec(s); return `${toArabicDigits(n)} ${secWord(n)}`; };

  let current = "home";
  let previous = "home";
  const GAME_SCREENS = ["turn", "reveal", "play", "result", "win"];
  const WIDE_SCREENS = ["setup", "online", "mode"];

  function show(name) {
    const changed = name !== current;
    if (changed) {
      if (current !== "settings") previous = current;
      current = name;
    }
    $$(".screen").forEach((s) => s.classList.toggle("active", s.dataset.screen === name));
    document.body.classList.toggle("wide", WIDE_SCREENS.includes(name));
    $("#gamebar").hidden = !GAME_SCREENS.includes(name);
    // الشاشة ما تطفي أثناء المباراة، ولا في غرفة الانتظار (عشان ما ينقطع أحد).
    // الإعدادات وسط المباراة ما تغيّر شي
    if (WB.Awake && name !== "settings") {
      WB.Awake.set(GAME_SCREENS.includes(name) || (name === "online" && !!(WB.Online && WB.Online.connected())));
    }
    // نطلع لأول الصفحة بس لما ننتقل لشاشة ثانية، مو لما تنعاد نفس الشاشة
    // (مثلاً المضيف يعدّل الوقت في غرفة الانتظار)
    if (changed) window.scrollTo({ top: 0 });
  }

  /* ===== شريط النقاط ===== */
  function updateBar(s) {
    if (!s) return;
    const bind = (k, v) => $$(`[data-bind="${k}"]`).forEach((el) => (el.textContent = v));
    bind("teamA", s.teams[0].name);
    bind("teamB", s.teams[1].name);
    bind("scoreA", s.teams[0].score);
    bind("scoreB", s.teams[1].score);
    bind("target", s.settings.target);
    document.body.dataset.team = s.turnTeam === 1 ? "b" : "a";
  }

  /* ===== عناصر الإعدادات المشتركة ===== */
  function renderSteppers(root = document, { disabled = false, values = null } = {}) {
    $$("[data-stepper]", root).forEach((el) => {
      const key = el.dataset.stepper;
      const lim = WB.Store.LIMITS[key];
      // مباراة قديمة ما فيها وقت سرقة؟ نعرض الافتراضي (٢٠)
      const val = values ? (values[key] ?? (key === "stealTime" ? WB.Engine.stealSec(null) : WB.Store.settings[key])) : WB.Store.settings[key];
      const text = key === "roundTime" || key === "stealTime" ? `${val} ${secWord(val)}` : `${val} نقاط`;
      el.innerHTML = `
        <button type="button" data-step="${key}" data-dir="-1" aria-label="إنقاص" ${disabled || val <= lim.min ? "disabled" : ""}>−</button>
        <output>${text}</output>
        <button type="button" data-step="${key}" data-dir="1" aria-label="زيادة" ${disabled || val >= lim.max ? "disabled" : ""}>+</button>`;
    });
  }

  function renderCategoryChips(root = document, { disabled = false, values = null } = {}) {
    const selected = values || WB.Store.settings.categories;
    $$("[data-categories]", root).forEach((el) => {
      el.innerHTML = WB.CATEGORIES.map(
        (c) => `<button type="button" class="chip" data-cat="${c.id}" aria-pressed="${selected.includes(c.id)}" ${disabled ? "disabled" : ""}>${esc(c.name)}</button>`
      ).join("");
    });
  }

  function syncSettingsScreen() {
    const s = WB.Store.settings;
    $("#setSound").checked = s.sound;
    $("#setVolume").value = s.volume;
    $("#setTicks").checked = s.ticks;
    $("#setVibrate").checked = s.vibrate;
  }

  /* ===== شاشة الدور ===== */
  function renderTurn(v) {
    const s = v.state;
    const ti = s.turnTeam;
    const team = s.teams[ti];
    const ex = WB.Engine.explainer(s);
    const name = ex ? ex.name : "؟";
    const badge = `<span class="team-badge ${teamClass(ti)}">دور فريق ${esc(team.name)}</span>`;
    let html;
    if (v.role === "local" || v.role === "me") {
      html = `
        ${badge}
        <div class="handoff-avatar ${teamClass(ti)}">${esc(initial(name))}</div>
        <div>
          <p class="muted">${v.role === "me" ? "دورك تشرح!" : "استلم الجهاز يا"}</p>
          <p class="who">${esc(name)}</p>
        </div>
        <p class="hint">${v.role === "me" ? "الكلمة بتطلع على جوالك بس. اشرحها لفريقك بالإشارة، بدون ما تتكلم أو تحرّك فمك." : "خذ الجهاز وتأكد إن ما أحد يشوف الشاشة غيرك."}</p>
        <button class="btn btn-primary btn-xl" data-action="ready">${icon("eye")}أنا جاهز، ورّني الكلمة</button>`;
    } else {
      const reading = s.phase === "reveal";
      html = `
        ${badge}
        <div class="handoff-avatar ${teamClass(ti)}">${esc(initial(name))}</div>
        <div>
          <p class="who">${esc(name)}</p>
          <p class="muted">${reading ? "الكلمة عند الشارح الحين" : "على الشرح بهالدور"} <span class="dots"><i></i><i></i><i></i></span></p>
        </div>
        <p class="hint">${v.myTeam === ti ? "جهّز نفسك، أنت من فريقه وبتخمّن!" : v.myTeam === 1 - ti ? `ركّز على الشرح وحاول تخمّن الكلمة! إذا خلص الوقت وما جابوها، عندكم ${stealLabel(s)} تسرقونها.` : ""}</p>
        ${v.offlineNote ? `<p class="banner">${esc(v.offlineNote)}</p>` : ""}`;
    }
    $("#turnView").innerHTML = html;
    rollExplainer(s, team, name);
  }

  /* روليت اختيار الشارح: الأسماء تلف وتوقف على اللي عليه الدور */
  let rollTimer = null;
  let lastRoll = "";
  function rollExplainer(s, team, finalName) {
    clearTimeout(rollTimer);
    const key = `${s.gameId || ""}:${s.round}:${s.explainerId}`;
    const names = team.players.filter((p) => !p.off).map((p) => p.name);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (key === lastRoll || names.length < 2 || reduced) return;
    lastRoll = key;

    const who = $("#turnView .who");
    const avatar = $("#turnView .handoff-avatar");
    const btn = $('#turnView [data-action="ready"]');
    if (!who || !avatar) return;
    if (btn) btn.disabled = true;
    who.setAttribute("aria-live", "polite");
    who.setAttribute("aria-busy", "true");
    who.classList.add("rolling");
    avatar.classList.add("rolling");

    // سرعة تتباطأ تدريجياً مثل العجلة
    const delays = [60, 60, 70, 70, 80, 90, 105, 120, 140, 165, 195, 230];
    let prev = "";
    let step = 0;
    const tick = () => {
      if (step < delays.length) {
        let n;
        do { n = names[Math.floor(Math.random() * names.length)]; } while (n === prev && names.length > 1);
        prev = n;
        who.textContent = n;
        avatar.textContent = initial(n);
        WB.Sound.play("tick");
        rollTimer = setTimeout(tick, delays[step++]);
      } else {
        who.textContent = finalName;
        avatar.textContent = initial(finalName);
        who.classList.remove("rolling");
        who.setAttribute("aria-busy", "false");
        avatar.classList.remove("rolling");
        who.classList.add("landed");
        avatar.classList.add("landed");
        WB.Sound.play("reveal");
        WB.Sound.vibrate(50);
        if (btn) btn.disabled = false;
      }
    };
    tick();
  }

  /* ===== عرض الكلمة ===== */
  /** يقلب الكرت فوراً بدون حركة (مكشوف أو مخفي) */
  function setFlip(card, shown) {
    const inner = card.querySelector(".flip-inner");
    inner.style.transition = "none";
    card.classList.toggle("shown", shown);
    card.setAttribute("aria-pressed", String(shown));
    void inner.offsetWidth;
    inner.style.transition = "";
  }

  /** يعبّي الكرت بالكلمة. الكرت يبدأ دايماً مخفي إلا إذا طُلب غير كذا */
  function fillWord(card, catEl, wordEl, word, shown = false) {
    catEl.textContent = word.catName;
    const lvl = card.querySelector(".word-level");
    if (lvl) {
      lvl.textContent = word.levelName || "";
      lvl.dataset.level = word.level || "";
      lvl.hidden = !word.levelName;
    }
    wordEl.textContent = word.text;
    wordEl.classList.toggle("long", word.text.length > 12);
    card.classList.remove("fly", "shake", "swipe-up", "swipe-down", "dragging", "nudge");
    card.style.transform = "";
    card.style.transition = "";
    delete card.dataset.dragged;
    setFlip(card, shown);
  }

  // حالة كرت اللعب لكل دور: يبدأ مخفي عند بداية الوقت، ويحافظ على اختيار الشارح
  // لو انعادت الشاشة (رجوع من الإعدادات أو تحديث الصفحة)
  let playCard = { key: "", shown: false };

  /** الكلمة توصل مقلوبة، والشارح يقلبها بنفسه. زر الوقت يتفعّل بعد ما يشوفها */
  function renderReveal(word) {
    const card = $("#revealCard");
    fillWord(card, $("#revealCat"), $("#revealWord"), word, false);
    card.classList.add("nudge");
    $('[data-action="start-timer"]').disabled = true;
    $("#revealHint").textContent = "اضغط على الكرت عشان تقلبه وتشوف كلمتك.";
  }

  /** زر التخطي: يظهر للشارح بس. available=false يعني استخدم تخطيه في هالدور */
  function setSkip(visible, available) {
    $$(".skip-btn").forEach((b) => {
      b.hidden = !visible;
      b.disabled = !available;
      b.querySelector("span").textContent = available ? "صعبة؟ تخطّاها (مرة وحدة)" : "استخدمت التخطي هالدور";
    });
  }

  /** زر البلاغ: للشارح بس. left = كم بلاغ باقي له في هالدور (يختفي إذا صفر) */
  let reportState = { visible: false, left: 0 };
  function setReport(visible, left) {
    reportState = { visible, left };
    applyReport();
  }
  // في شاشة الكلمة، الزر ما يطلع إلا بعد ما يقلب الشارح الكرت ويشوف الكلمة
  function applyReport() {
    const { visible, left } = reportState;
    const flipped = $("#revealCard").classList.contains("shown");
    $$(".report-btn").forEach((b) => {
      const onReveal = !!b.closest('[data-screen="reveal"]');
      // يبقى ظاهر حتى لو خلصت البلاغات؛ الضغطة الزايدة تطلع رسالة توضيح (في app.js)
      b.hidden = !visible || (onReveal && !flipped);
      b.classList.toggle("used-up", left <= 0);
      // الحد (٣ بالدور) مخفي عن اللاعب عن قصد، عشان ما يعرف كم يقدر يبلّغ
      b.querySelector("span").textContent = "🚩 فيها غلط؟";
    });
  }

  /** نافذة البلاغ: ترجّع {reason, details} أو null إذا لغى */
  function openReport() {
    return new Promise((resolve) => {
      const m = $("#reportModal");
      const box = $("#reportReasons");
      const details = $("#reportDetails");
      const count = $("#reportCount");
      let reason = null;
      box.innerHTML = WB.Reports.REASONS.map((r) =>
        `<button type="button" class="chip" role="radio" aria-checked="false" aria-pressed="false" data-reason="${r.id}">${esc(r.label)}</button>`).join("");
      details.value = "";
      count.textContent = "٠ / ٢٠٠";
      $("#reportError").textContent = "";
      m.hidden = false;

      box.onclick = (e) => {
        const chip = e.target.closest("[data-reason]");
        if (!chip) return;
        reason = chip.dataset.reason;
        $$("[data-reason]", box).forEach((c) => {
          const on = c === chip;
          c.setAttribute("aria-pressed", String(on));
          c.setAttribute("aria-checked", String(on));
        });
        $("#reportError").textContent = "";
      };
      details.oninput = () => { count.textContent = `${toArabicDigits(details.value.length)} / ٢٠٠`; };

      const done = (v) => {
        m.hidden = true;
        box.onclick = details.oninput = $("#reportSend").onclick = $("#reportCancel").onclick = m.onclick = null;
        resolve(v);
      };
      $("#reportSend").onclick = () => {
        if (!reason) { $("#reportError").textContent = "اختر نوع المشكلة أول."; return; }
        done({ reason, details: details.value });
      };
      $("#reportCancel").onclick = () => done(null);
      m.onclick = (e) => { if (e.target === m) done(null); };
      box.querySelector("button").focus();
    });
  }

  /** تبديل الكلمة بعد التخطي: الكرت ينقلب، يتغير، ويرجع مكشوف للشارح */
  function swapWord(word, screen) {
    const isReveal = screen === "reveal";
    const card = $(isReveal ? "#revealCard" : "#playCard");
    card.classList.remove("shown", "nudge");
    setTimeout(() => {
      fillWord(card, $(isReveal ? "#revealCat" : "#playCat"), $(isReveal ? "#revealWord" : "#playWord"), word, false);
      // مؤقت عادي (مو requestAnimationFrame) عشان ما يتجمّد لو الصفحة بالخلفية
      setTimeout(() => { card.classList.add("shown"); applyReport(); }, 30);
      card.setAttribute("aria-pressed", "true");
      if (isReveal) {
        $('[data-action="start-timer"]').disabled = false;
        $("#revealHint").textContent = "لا تتكلم ولا تحرّك فمك، اشرح بالإشارة بس. اضغط الكرت إذا تبي تخفيها.";
      } else {
        playCard.key = `${playCard.key.split(":").slice(0, 2).join(":")}:${word.id}`;
        playCard.shown = true;
      }
    }, 380);
  }

  // الضغط على الكرت يقلبه (يظهر الكلمة أو يخفيها)
  function toggleFlip(card) {
    if (card.dataset.dragged) { delete card.dataset.dragged; return; }
    card.classList.toggle("shown");
    const shown = card.classList.contains("shown");
    card.setAttribute("aria-pressed", String(shown));
    card.classList.remove("nudge");
    if (card.id === "playCard") playCard.shown = shown;
    WB.Sound.play(shown ? "reveal" : "tap");
    if (card.id === "revealCard" && card.classList.contains("shown")) {
      $('[data-action="start-timer"]').disabled = false;
      $("#revealHint").textContent = "لا تتكلم ولا تحرّك فمك، اشرح بالإشارة بس. اضغط الكرت إذا تبي تخفيها.";
    }
    if (card.id === "revealCard") applyReport();
  }
  document.addEventListener("click", (e) => {
    const card = e.target.closest(".flip");
    if (card) toggleFlip(card);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("flip")) {
      e.preventDefault();
      toggleFlip(e.target);
    }
  });

  /** شرارات صغيرة من نقطة معيّنة */
  function sparks(x, y, colors = ["#3fe0b5", "#8f7bff", "#4c9dff"]) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 18; i++) {
      const s = document.createElement("i");
      s.className = "spark";
      const a = (Math.PI * 2 * i) / 18;
      const d = 60 + Math.random() * 70;
      s.style.left = x + "px";
      s.style.top = y + "px";
      s.style.background = colors[i % colors.length];
      s.style.setProperty("--dx", Math.cos(a) * d + "px");
      s.style.setProperty("--dy", Math.sin(a) * d + "px");
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 800);
    }
  }

  /* ===== المؤقت ===== */
  const Timer = (() => {
    const C = 2 * Math.PI * 54;
    let raf = null, endsAt = 0, total = 1, onEnd = null, lastSec = null, ended = false;

    function paint() {
      const ms = Math.max(0, endsAt - Date.now());
      const sec = Math.ceil(ms / 1000);
      const ring = $("#timerRing");
      ring.style.strokeDasharray = C;
      ring.style.strokeDashoffset = C * (1 - ms / total);
      const el = $("#timer");
      el.classList.toggle("warn", sec <= 15 && sec > 5);
      el.classList.toggle("danger", sec <= 5 && ms > 0);
      el.classList.toggle("done", ms <= 0);
      document.body.classList.toggle("hurry", sec <= 5 && ms > 0);
      if (sec !== lastSec) {
        $("#timerNum").textContent = toArabicDigits(sec);
        if (lastSec !== null && sec > 0 && sec <= 10 && WB.Store.settings.ticks) {
          WB.Sound.play(sec <= 3 ? "tickHard" : "tick");
          if (sec <= 3) WB.Sound.vibrate(30);
        }
        lastSec = sec;
      }
      if (ms <= 0) {
        if (!ended) { ended = true; stop(); onEnd && onEnd(); }
        return;
      }
      raf = requestAnimationFrame(paint);
    }

    function start(end, totalMs, cb) {
      stop();
      endsAt = end; total = totalMs; onEnd = cb; lastSec = null; ended = false;
      paint();
    }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = null; document.body.classList.remove("hurry"); }
    // عند الرجوع للتبويب نحدّث فوراً (requestAnimationFrame يتوقف بالخلفية)
    document.addEventListener("visibilitychange", () => { if (!document.hidden && raf) { cancelAnimationFrame(raf); paint(); } });
    // احتياط إذا كان التبويب بالخلفية: فحص كل ثانية
    setInterval(() => { if (raf && document.hidden) paint(); }, 1000);
    return { start, stop };
  })();

  /** شاشة اللعب. فيها مرحلتين:
      play  = الشارح يشرح لفريقه
      steal = خلص الوقت، والفريق الثاني عنده ٢٠ ثانية يسرق، والشارح يحدد النقطة لمين */
  function renderPlay(v) {
    const s = v.state;
    const stealing = s.phase === "steal";
    const own = s.turnTeam;
    const other = 1 - own;

    // شريط السرقة يظهر للكل
    const banner = $("#stealBanner");
    banner.hidden = !stealing;
    $(".play").classList.toggle("stealing", stealing); // نصغّر المؤقت والكرت عشان الأزرار تبان
    banner.classList.toggle("a", other === 0);
    $("#stealText").textContent = `فريق ${s.teams[other].name}: عندكم ${stealLabel(s)} تسرقونها!`;
    $("#stealTip").textContent = "ركّزوا على الشرح وحاولوا تخمّنون الكلمة.";

    $("#playExplainer").hidden = !v.word;
    $("#playWatcher").hidden = !!v.word;
    $("#timeupMsg").hidden = true;
    if (v.word) {
      // دور جديد = كرت مخفي. نفس الدور = نرجّع الكرت مثل ما تركه الشارح
      const key = `${s.gameId || ""}:${s.round}:${v.word.id}`;
      if (playCard.key !== key) playCard = { key, shown: false };
      fillWord($("#playCard"), $("#playCat"), $("#playWord"), v.word, playCard.shown);
      $("#playVerdict").hidden = stealing;
      $("#stealVerdict").hidden = !stealing;
      $("#swipeHint").hidden = stealing;
      $("#stealQ").textContent = `فريق ${s.teams[other].name} سرقوها؟`;
      $("#awardOther").textContent = `إيه سرقوها، النقطة لـ ${s.teams[other].name}`;
      $('[data-action="award-other"]').className = `btn btn-award ${teamClass(other)}`;
      $$("#playExplainer .verdict .btn, #stealVerdict .btn").forEach((b) => (b.disabled = false));
    } else {
      const ex = WB.Engine.explainer(s);
      const name = ex ? ex.name : "الشارح";
      if (stealing) {
        $("#watchTitle").textContent = v.myTeam === other ? "يلا اسرقوها!" : "الفريق الثاني يحاول يسرقها";
        $("#watchSub").textContent = v.myTeam === other
          ? `ركّز على الشرح وحاول تخمّن الكلمة. والقرار عند ${name}: سرقتوها أو لا.`
          : `القرار عند ${name}: سرقوها أو لا.`;
      } else {
        $("#watchTitle").textContent = `${name} على الشرح الحين`;
        $("#watchSub").textContent = v.myTeam === s.turnTeam
          ? "خمّن بصوت عالي، وقول الكلمة صح مثل ما هي بالضبط!"
          : `ركّز على الشرح وحاول تخمّن الكلمة. إذا خلص وقت فريق ${s.teams[s.turnTeam].name}، عندكم ${stealLabel(s)} تسرقونها.`;
      }
    }
  }

  /** رسالة تحت الكرت لما يخلص وقت السرقة */
  function stealOver() {
    const m = $("#timeupMsg");
    m.textContent = "خلص وقت السرقة! سرقوها أو لا؟";
    m.hidden = false;
  }

  /* ===== لوحة النقاط ===== */
  function scoreboardHTML(s, bumpTeam = null) {
    const lead = s.teams[0].score === s.teams[1].score ? -1 : s.teams[0].score > s.teams[1].score ? 0 : 1;
    return `<div class="scoreboard">${s.teams.map((t, i) => `
      <div class="score-card ${teamClass(i)} ${lead === i ? "lead" : ""}">
        <span class="sc-name">${esc(t.name)}</span>
        <span class="sc-num ${bumpTeam === i ? "bump" : ""}">${t.score}</span>
        <span class="bar"><i style="width:${Math.min(100, (t.score / s.settings.target) * 100)}%"></i></span>
      </div>`).join("")}</div>`;
  }

  function renderResult(v) {
    const s = v.state;
    const r = s.lastResult || {};
    const nextTeam = s.teams[1 - s.turnTeam];
    // لمين راحت النقطة؟ (النتائج القديمة ما فيها to، فنرجع لـ got)
    const to = r.to === 0 || r.to === 1 ? r.to : r.got ? r.team : null;
    const scored = to !== null;
    const title = !scored
      ? "ما أحد جابها هالمرة"
      : r.stolen
        ? `سرقها فريق ${esc(s.teams[to].name)}! +١`
        : `جابوها! +١ لـ ${esc(s.teams[to].name)}`;
    $("#resultView").innerHTML = `
      <div class="verdict-badge">
        <div class="verdict-icon ${scored ? "got" : "miss"}">${icon(scored ? "check" : "x")}</div>
        <h2>${title}</h2>
        ${r.word ? `<p class="was">الكلمة كانت: <b>${esc(r.word)}</b></p>` : ""}
      </div>
      ${scoreboardHTML(s, to)}
      ${fixHTML(s, v.canFix)}
      ${WB.Engine.creditPending(s)
        ? creditPickHTML(s, v.canCredit)
        : `${creditDoneHTML(s)}
      <p class="next-up">الدور الجاي لفريق <b>${esc(nextTeam.name)}</b></p>
      ${v.canNext
        ? `<button class="btn btn-primary btn-xl" data-action="next">الدور الجاي</button>`
        : `<p class="muted center">${esc(v.waitText || "")} <span class="dots"><i></i><i></i><i></i></span></p>`}`}`;
    // العدّاد يرتفع قدام اللاعبين (مرة وحدة، مو كل ما تنرسم الشاشة)
    const bumpKey = `${s.gameId || ""}:${s.round}:${s.teams[0].score}:${s.teams[1].score}`;
    if (scored && bumpKey !== resultBumpKey) {
      resultBumpKey = bumpKey;
      const num = $(`#resultView .score-card.${teamClass(to)} .sc-num`);
      if (num) {
        num.textContent = s.teams[to].score - 1;
        num.classList.remove("bump");
        setTimeout(() => { num.textContent = s.teams[to].score; num.classList.add("bump"); }, 450);
      }
    }
  }

  function renderWin(v) {
    const s = v.state;
    const w = s.winner;
    const pending = WB.Engine.creditPending(s);
    boardState = pending ? null : s;
    $("#winView").innerHTML = `
      <div class="trophy ${teamClass(w)}">${icon("crown")}</div>
      <p class="muted">انتهت المباراة</p>
      <h1>فريق ${esc(s.teams[w].name)} فاز!</h1>
      ${scoreboardHTML(s)}
      ${fixHTML(s, v.canFix)}
      ${pending ? creditPickHTML(s, v.canCredit, true) : boardHTML(s)}
      <div class="actions">
        ${v.canAct ? `<button class="btn btn-primary btn-xl" data-action="rematch">مباراة ثانية بنفس الفرق</button>` : `<p class="muted center">المضيف يقدر يبدأ مباراة ثانية</p>`}
        <button class="btn btn-ghost" data-action="quit-now">${icon("home")}القائمة الرئيسية</button>
      </div>`;
    // الاحتفال مرة وحدة لكل فوز، حتى لو انرسمت الشاشة من جديد (بعد اختيار مين جابها مثلاً)
    const key = `${s.gameId || ""}:${s.round}:${w}`;
    if (key !== confettiKey) { confettiKey = key; confetti(w); }
  }

  /* ===== مين جاب الكلمة؟ ولوحة النقاط ===== */
  let confettiKey = "";
  let resultBumpKey = "";
  let boardSort = "total";
  let boardState = null;

  const playerName = (s, id) => {
    for (const t of s.teams) { const p = t.players.find((x) => x.id === id); if (p) return p.name; }
    return "";
  };

  /** زر «النقطة راحت غلط؟»: الشارح يصحّح لمين النقطة قبل ما ينتقل الدور */
  function fixHTML(s, canFix) {
    const r = s.lastResult;
    if (!r) return "";
    const cur = r.to === 0 || r.to === 1 ? r.to : null;
    const note = r.fixed ? `<p class="fix-note">تم تصحيح النقطة</p>` : "";
    if (!canFix) return note;
    const opt = (to, label) => {
      const isCur = (to === "none" ? null : to) === cur;
      return `<button type="button" class="fix-opt ${to === "none" ? "" : teamClass(to)}" data-fix="${to}" ${isCur ? "disabled aria-current=\"true\"" : ""}>${label}${isCur ? " <small>(الحالية)</small>" : ""}</button>`;
    };
    return `
      ${note}
      <div class="fix-box">
        <button type="button" class="fix-toggle" data-fix-open aria-expanded="false">${icon("shuffle")}النقطة راحت غلط؟</button>
        <div class="fix-opts" hidden>
          <p class="fix-q">لمين النقطة الصح؟</p>
          ${opt(0, `فريق ${esc(s.teams[0].name)}`)}
          ${opt(1, `فريق ${esc(s.teams[1].name)}`)}
          ${opt("none", "ما أحد جابها")}
        </div>
      </div>`;
  }

  /** قائمة أسماء الفريق اللي أخذ النقطة، والشارح يختار مين جابها */
  function creditPickHTML(s, canCredit, last = false) {
    const r = s.lastResult;
    const team = s.teams[r.to];
    const verb = r.stolen ? "سرقها" : "جابها";
    if (!canCredit) {
      // «الشارح» بدل الاسم عشان الفعل يركب صح للولد والبنت
      return `<p class="muted center credit-wait">بانتظار الشارح${r.explainerName ? ` (${esc(r.explainerName)})` : ""} يختار مين اللي ${verb} <span class="dots"><i></i><i></i><i></i></span></p>`;
    }
    const list = WB.Engine.creditCandidates(s);
    return `
      <div class="credit-pick ${teamClass(r.to)}">
        <p class="credit-q">${last ? "قبل لوحة النقاط: " : ""}مين اللي ${verb}؟</p>
        <p class="credit-sub">${r.stolen ? `من فريق ${esc(team.name)}` : "من فريقك"}، وتنحسب له نقطة تخمين</p>
        <div class="credit-list">${list.map((p, i) => `
          <button type="button" class="credit-btn" data-credit="${esc(p.id)}" style="--i:${i}">
            <span class="cb-av">${esc(initial(p.name))}</span>
            <span class="cb-name">${esc(p.name)}</span>
          </button>`).join("")}
        </div>
        <button type="button" class="credit-skip" data-credit="none">ما أدري، صاحوا مع بعض</button>
      </div>`;
  }

  /** بعد الاختيار: مين أخذ نقطة تخمين ونقطة شرح */
  function creditDoneHTML(s) {
    const r = s.lastResult;
    if (!r || r.credit !== "done") return "";
    const chips = [];
    if (r.guesserId) chips.push(`<span class="credit-chip guess ${teamClass(r.to)}">+١ تخمين · ${esc(playerName(s, r.guesserId))}</span>`);
    if (r.got && r.explainerName) chips.push(`<span class="credit-chip explain ${teamClass(r.team)}">+١ شرح · ${esc(r.explainerName)}</span>`);
    return chips.length ? `<div class="credit-chips">${chips.join("")}</div>` : "";
  }

  const SORTS = [
    { id: "total", label: "المجموع", top: "نجم المباراة" },
    { id: "guess", label: "التخمين", top: "أفضل مخمّن" },
    { id: "explain", label: "الشرح", top: "أفضل شارح" }
  ];

  /** لوحة النقاط: ترتيب اللاعبين، وتتبدّل بين المجموع والتخمين والشرح */
  function boardHTML(s) {
    const sort = SORTS.find((x) => x.id === boardSort) || SORTS[0];
    const rows = WB.Engine.leaderboard(s, sort.id);
    const val = (p) => p[sort.id];
    const top = rows.length ? val(rows[0]) : 0;
    return `
      <section class="board" aria-label="لوحة النقاط">
        <div class="board-head">
          <h2>لوحة النقاط</h2>
          <div class="seg" role="tablist" aria-label="ترتيب اللوحة">${SORTS.map((x) => `
            <button type="button" role="tab" data-board-sort="${x.id}" aria-selected="${x.id === sort.id}">${x.label}</button>`).join("")}
          </div>
        </div>
        <ol class="board-list">${rows.map((p, i) => {
          const best = top > 0 && val(p) === top;
          return `
          <li class="board-row ${teamClass(p.team)} ${best ? "best" : ""}" style="--i:${i}">
            <span class="br-rank">${best ? icon("crown") : toArabicDigits(i + 1)}</span>
            <span class="br-av">${esc(initial(p.name))}</span>
            <span class="br-main">
              <span class="br-name">${esc(p.name)}${best ? `<em>${sort.top}</em>` : ""}</span>
              <span class="br-meta"><b>${toArabicDigits(p.guess)}</b> تخمين · <b>${toArabicDigits(p.explain)}</b> شرح</span>
              <span class="br-bar"><i style="width:${top ? Math.round((val(p) / top) * 100) : 0}%"></i></span>
            </span>
            <span class="br-total">${toArabicDigits(val(p))}</span>
          </li>`;
        }).join("")}
        </ol>
        <p class="board-legend">التخمين: الكلمات اللي جابها اللاعب. الشرح: الكلمات اللي شرحها وجابها فريقه.</p>
      </section>`;
  }

  function sortBoard(by) {
    if (!boardState || !SORTS.some((x) => x.id === by) || by === boardSort) return;
    boardSort = by;
    const el = $("#winView .board");
    if (el) el.outerHTML = boardHTML(boardState);
  }

  function confetti(team) {
    const wrap = document.createElement("div");
    wrap.className = "confetti";
    const colors = team === 1 ? ["#3fe0b5", "#4c9dff", "#eef0f7"] : ["#8f7bff", "#4c9dff", "#eef0f7"];
    for (let i = 0; i < 60; i++) {
      const p = document.createElement("i");
      p.style.left = Math.random() * 100 + "%";
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = 2.2 + Math.random() * 2 + "s";
      p.style.animationDelay = Math.random() * 0.8 + "s";
      p.style.transform = `rotate(${Math.random() * 360}deg)`;
      wrap.appendChild(p);
    }
    document.body.appendChild(wrap);
    setTimeout(() => wrap.remove(), 5000);
  }

  /* ===== نافذة التأكيد والتنبيه ===== */
  /** رسالة مهمة بزر واحد (مثلاً: المضيف أنهى المباراة) */
  function notify(title, text, okText = "تمام") {
    return confirm(title, text, okText, { single: true });
  }

  function confirm(title, text, okText = "تمام", { single = false, cancelText = "إلغاء" } = {}) {
    return new Promise((resolve) => {
      const m = $("#modal");
      $("#modalTitle").textContent = title;
      $("#modalText").textContent = text;
      $("#modalOk").textContent = okText;
      $("#modalCancel").textContent = cancelText;
      $("#modalCancel").hidden = single;
      $(".modal-actions").classList.toggle("single", single);
      m.hidden = false;
      const done = (v) => { m.hidden = true; $("#modalOk").onclick = $("#modalCancel").onclick = null; resolve(v); };
      $("#modalOk").onclick = () => done(true);
      $("#modalCancel").onclick = () => done(false);
      $("#modalOk").focus();
    });
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  return {
    $, $$, esc, icon, teamClass,
    show, current: () => current, previous: () => previous,
    updateBar, renderSteppers, renderCategoryChips, syncSettingsScreen,
    renderTurn, renderReveal, renderPlay, renderResult, renderWin, scoreboardHTML, sortBoard,
    Timer, confirm, notify, toast, sparks, setSkip, setReport, openReport, swapWord, stealOver,
    reportsLeft: () => reportState.left
  };
})();
