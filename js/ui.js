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
  // ١ جولة، ٢ جولتين، ٣–١٠ جولات
  // ٠ ما فيه، ١ لاعب واحد، ٢ لاعبين، ٣–١٠ لاعبين، ١١ وفوق لاعب
  const playersLabel = (n) => (n === 0 ? "ما فيه أحد" : n === 1 ? "لاعب واحد" : n === 2 ? "لاعبين اثنين" : `${toArabicDigits(n)} ${n <= 10 ? "لاعبين" : "لاعب"}`);
  const roundsLabel = (n) => (n === 1 ? "جولة وحدة" : n === 2 ? "جولتين" : `${n} جولات`);
  const isSolo = (s) => WB.Engine.isSolo(s);

  let current = "home";
  let previous = "home";
  const GAME_SCREENS = ["turn", "reveal", "play", "result", "win"];
  const WIDE_SCREENS = ["setup", "online", "mode", "kind"];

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
  /** نوع المباراة الظاهر (يخفي ويظهر العناصر اللي عليها data-for) */
  function setMode(mode) {
    const m = mode === "solo" ? "solo" : "teams";
    document.body.dataset.mode = m;
    $$("[data-game-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.gameMode === m)));
  }

  function updateBar(s) {
    if (!s) return;
    const bind = (k, v) => $$(`[data-bind="${k}"]`).forEach((el) => (el.textContent = v));
    const label = $(".ms-target span");
    if (WB.Engine.isSolo(s)) {
      setMode("solo");
      if (label) label.textContent = "الجولة";
      bind("target", `${toArabicDigits(Math.max(1, s.cycle))}/${toArabicDigits(s.settings.rounds)}`);
      document.body.dataset.team = "a";
      return;
    }
    setMode("teams");
    if (label) label.textContent = "الهدف";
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
      const text = key === "roundTime" || key === "stealTime" ? `${val} ${secWord(val)}`
        : key === "rounds" ? roundsLabel(val)
        : `${val} نقاط`;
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
    if (isSolo(v.state)) return renderSoloTurn(v);
    const s = v.state;
    const ti = s.turnTeam;
    const team = s.teams[ti];
    const ex = WB.Engine.explainer(s);
    const name = ex ? ex.name : "؟";
    const badge = `<span class="team-badge ${teamClass(ti)}">دور فريق ${esc(team.name)}</span>`;
    // الفرق اللي يقدر هالجهاز يلعب كروتها: جهاز واحد = الفريقين، الجوالات = فريقي بس
    const cardTeams = v.role === "local" ? [0, 1] : v.myTeam === 0 || v.myTeam === 1 ? [v.myTeam] : [];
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
        ${cardsPanelHTML(s, cardTeams, { explainer: true, meId: v.meId, myTeam: v.myTeam })}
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
        <p class="hint">${v.meId && WB.Engine.mutedId(s) === v.meId ? "" : v.myTeam === ti ? "جهّز نفسك، أنت من فريقه وبتخمّن!" : v.myTeam === 1 - ti ? `ركّز على الشرح وحاول تخمّن الكلمة! إذا خلص الوقت وما جابوها، عندكم ${stealLabel(s)} تسرقونها.` : ""}</p>
        ${cardsPanelHTML(s, cardTeams, { explainer: false, meId: v.meId, myTeam: v.myTeam })}
        ${v.offlineNote ? `<p class="banner">${esc(v.offlineNote)}</p>` : ""}`;
    }
    $("#turnView").innerHTML = html;
    rollExplainer(s, team, name);
  }

  /* ===== وسائل المساعدة (مود الفرق) ===== */
  const cardInfo = (id) => WB.Engine.CARDS[id] || { name: id, icon: "⚡", desc: "" };
  const WHEN = { before: "قبل الجولة", word: "قبل الجولة", play: "وسط الجولة" };

  /** شرح مختصر لكل وسيلة (الإعداد وطريقة اللعب) */
  function cardsGuideHTML() {
    return `<ul class="cards-guide">${WB.Engine.CARD_IDS.map((id) => {
      const c = cardInfo(id);
      return `<li><span class="cg-ic">${c.icon}</span><span><b>${esc(c.name)}</b> ${esc(c.desc)} <small>· ${WHEN[c.when]}</small></span></li>`;
    }).join("")}</ul>`;
  }

  /** اختيار ٣ وسائل للفريق (شاشة اللاعبين وغرفة الانتظار) */
  function cardPicksHTML(ti, picks, editable) {
    const n = picks.length, H = WB.Engine.HAND;
    return `
      <div class="card-picks">
        <p class="cp-title">⚡ وسائل المساعدة <small>${editable ? `اختاروا ${toArabicDigits(H)} (${toArabicDigits(n)}/${toArabicDigits(H)})` : `${toArabicDigits(n)}/${toArabicDigits(H)}`}</small></p>
        <div class="cp-list">${WB.Engine.CARD_IDS.map((id) => {
          const c = cardInfo(id), on = picks.includes(id);
          return `<button type="button" class="cp ${on ? "on" : ""}" data-pick-card="${ti}:${id}" aria-pressed="${on}" ${editable ? "" : "disabled"}><span>${c.icon}</span>${esc(c.name)}</button>`;
        }).join("")}</div>
      </div>`;
  }

  /** نص وسيلة انستخدمت: «🔇 ميوت على فهد · الصقور» */
  function playedLabel(s, c) {
    const info = cardInfo(c.card);
    const target = c.card === "mute" && c.target ? ` على ${esc(playerName(s, c.target))}` : "";
    return `${info.icon} ${esc(info.name)}${target} <small>· ${esc(s.teams[c.team].name)}</small>`;
  }

  /** الوسائل اللي يقدر الفريق يستخدمها الحين */
  function usableNow(s, t) {
    const E = WB.Engine;
    return E.cardsLeft(s, t).filter((id) => {
      const target = id === "mute" ? (E.muteTargets(s)[0] || {}).id : undefined;
      return !E.cardBlock(s, t, id, target);
    });
  }

  let helperState = null; // آخر حالة انرسمت (للورقة اللي تطلع لما تضغط وسيلة)

  /** صف أزرار الوسائل لكل فريق يقدر هالجهاز يلعب له */
  function helpersRows(s, teams) {
    // كل فريق بعمود جنب الثاني (وبالجوال الضيق جداً ينزلون تحت بعض)
    const rows = teams.map((t) => {
      const list = usableNow(s, t);
      if (!list.length) return "";
      return `
        <div class="hb ${teamClass(t)}">
          <span class="hb-t">⚡ ${esc(s.teams[t].name)}</span>
          <div class="hb-list">${list.map((id) => {
            const c = cardInfo(id);
            return `<button type="button" class="hb-btn" data-help="${id}" data-help-team="${t}"><span>${c.icon}</span>${esc(c.name)}</button>`;
          }).join("")}</div>
        </div>`;
    }).join("");
    return rows ? `<div class="hb-grid">${rows}</div>` : "";
  }

  const playedChips = (s) => s.turnCards.played.map((c) => `<span class="cp-played ${teamClass(c.team)}">${playedLabel(s, c)}</span>`).join("");

  /** شرح الوسائل اللي انستخدمت هالجولة، وكل واحد يشوف اللي يخصه.
      view: {explainer: هالجهاز عند الشارح؟، meId، myTeam} */
  function helperNotesHTML(s, view = {}) {
    const tc = s.turnCards;
    if (!s.cards || !tc || !tc.played.length) return "";
    const tname = (t) => esc(s.teams[t].name);
    const notes = tc.played.map((c) => {
      const mine = view.myTeam === c.team;
      switch (c.card) {
        case "eyes":
          return view.explainer
            ? [true, `🙈 اشرح وأنت مغمّض`]
            : typeof view.myTeam === "number" && !mine
              ? [true, `🙈 شارحكم يشرح وهو مغمّض`]
              : [true, `🙈 ركّزوا عليه لا يفتح عينه`];
        case "mute":
          return view.meId && view.meId === c.target
            ? [true, `🔇 أنت ميوت هالجولة: لا تخمّن لين يخلص الدور.`]
            : [false, `🔇 ${esc(playerName(s, c.target))} ما يخمّن هالجولة.`];
        case "double":
          return [false, view.explainer ? `✌️ كلمتك بتطلع صعبة، واللي يجيبها ياخذ نقطتين.` : `✌️ الكلمة صعبة، واللي يجيبها ياخذ نقطتين.`];
        case "shield":
          return [false, `🛡️ فريق ${tname(1 - c.team)} ما يقدر يستخدم أي وسيلة هالجولة.`];
        case "join":
          return mine
            ? [true, `👀 خمّنوا معهم! اللي يجيبها أول ياخذ النقطة لفريقه.`]
            : [false, `👀 فريق ${tname(c.team)} يخمّن معكم، واللي يجيبها أول ياخذ النقطة لفريقه.`];
        case "rush":
          return [false, `⏳ نقصت ١٥ ثانية من الوقت.`];
        default:
          return null;
      }
    }).filter(Boolean);
    return `<ul class="cp-notes">${notes.map(([big, t]) => `<li class="${big ? "big" : ""}">${t}</li>`).join("")}</ul>`;
  }

  /** شاشة الدور: الوسائل اللي تنستخدم قبل ما يبدأ الوقت */
  function cardsPanelHTML(s, teams, view = {}) {
    if (!s.cards || !s.turnCards) return "";
    helperState = s;
    const chips = playedChips(s);
    const rows = helpersRows(s, teams);
    const notes = helperNotesHTML(s, view);
    if (!chips && !rows) return "";
    return `<div class="cards-panel">
      ${chips ? `<div class="cp-played-list">${chips}</div>` : ""}${notes}${rows}
      ${rows ? `<p class="cp-hint">اضغط أي وسيلة تشوف وش تسوي قبل ما تستخدمها.</p>` : ""}
    </div>`;
  }

  /** شاشة الكلمة (عند الشارح بس): شرح الوسائل اللي تخصه، مثل «غمّض» */
  function revealNotes(s) {
    const el = $("#revealNotes");
    if (!el) return;
    el.innerHTML = s && !isSolo(s) ? helperNotesHTML(s, { explainer: true }) : "";
  }

  /** شاشة الشرح: الوسائل اللي انستخدمت، وأزرار «عجّلوا» و«دخّلونا» للخصم */
  function renderCardFx(s, v) {
    const el = $("#cardFx");
    const tc = s.turnCards;
    if (!s.cards || !tc) { el.hidden = true; el.innerHTML = ""; return; }
    helperState = s;
    const teams = v.myTeam === 0 || v.myTeam === 1 ? [v.myTeam] : [0, 1];
    const chips = playedChips(s);
    const rows = helpersRows(s, teams);
    // شرح كل وسيلة انستخدمت (الشارح يشوف «غمّض عيونك»، والمسكّت يشوف إنه ميوت…)
    const notes = helperNotesHTML(s, { explainer: !!v.word, meId: v.meId, myTeam: v.myTeam });
    el.innerHTML = `
      ${chips ? `<div class="cp-played-list">${chips}</div>` : ""}
      ${notes}
      ${rows}`;
    el.hidden = !el.textContent.trim() && !rows;
  }

  /** ورقة الوسيلة: شرحها وزر «استخدمها» (وميوت تختار فيها اللاعب) */
  function openHelper(team, id, onUse) {
    const s = helperState;
    if (!s) return;
    const c = cardInfo(id);
    const targets = id === "mute" ? WB.Engine.muteTargets(s) : [];
    let box = $("#helperSheet");
    if (!box) { box = document.createElement("div"); box.id = "helperSheet"; box.className = "hs-bg"; document.body.appendChild(box); }
    box.innerHTML = `
      <div class="hs" role="dialog" aria-modal="true" aria-labelledby="hsTitle">
        <div class="hs-ic">${c.icon}</div>
        <h3 id="hsTitle">${esc(c.name)}</h3>
        <p>${esc(c.desc)}</p>
        ${targets.length ? `<p class="hs-q">مين تسكّتون؟</p><div class="hs-targets">${targets.map((p) => `<button type="button" data-hs-target="${esc(p.id)}">${esc(p.name)}</button>`).join("")}</div>` : ""}
        <button type="button" class="btn btn-primary" data-hs-use ${id === "mute" ? "disabled" : ""}>استخدم ${esc(c.name)}</button>
        <button type="button" class="btn btn-ghost" data-hs-close>رجوع</button>
      </div>`;
    box.hidden = false;
    let target;
    box.onclick = (e) => {
      const tg = e.target.closest("[data-hs-target]");
      if (tg) {
        target = tg.dataset.hsTarget;
        box.querySelectorAll("[data-hs-target]").forEach((b) => b.setAttribute("aria-pressed", String(b === tg)));
        box.querySelector("[data-hs-use]").disabled = false;
        return;
      }
      if (e.target === box || e.target.closest("[data-hs-close]")) { box.hidden = true; return; }
      if (e.target.closest("[data-hs-use]")) { box.hidden = true; onUse(target); }
    };
  }

  /** الكرت ينلعب: يطلع كبير على الشاشة للكل */
  let flashTimer = null;
  function cardFlash(s, c) {
    let el = $("#cardFlash");
    if (!el) { el = document.createElement("div"); el.id = "cardFlash"; el.className = "card-flash"; document.body.appendChild(el); }
    const info = cardInfo(c.card);
    const target = c.card === "mute" && c.target ? `<small>على ${esc(playerName(s, c.target))}</small>` : "";
    el.innerHTML = `<div class="cf-box ${teamClass(c.team)}"><span class="cf-icon">${info.icon}</span><b>${esc(info.name)}</b>${target}<small>فريق ${esc(s.teams[c.team].name)}</small></div>`;
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  /** شاشة الدور في «كل واحد لحاله»: الشارح يشرح للكل */
  function renderSoloTurn(v) {
    const s = v.state;
    const ex = WB.Engine.explainer(s);
    const name = ex ? ex.name : "؟";
    const badge = `<span class="team-badge a">الجولة ${toArabicDigits(Math.max(1, s.cycle))} من ${toArabicDigits(s.settings.rounds)}</span>`;
    let html;
    if (v.role === "local" || v.role === "me") {
      html = `
        ${badge}
        <div class="handoff-avatar a">${esc(initial(name))}</div>
        <div>
          <p class="muted">${v.role === "me" ? "دورك تشرح!" : "استلم الجهاز يا"}</p>
          <p class="who">${esc(name)}</p>
        </div>
        <p class="hint">${v.role === "me"
          ? "الكلمة بتطلع على جوالك بس. اشرحها للكل بالإشارة، بدون ما تتكلم أو تحرّك فمك. إذا جابوها تاخذ نقطة، وإذا محد جابها تنقص نقطة."
          : "خذ الجهاز وتأكد إن ما أحد يشوف الشاشة غيرك. تشرح للكل: إذا جابوها تاخذ نقطة، وإذا محد جابها تنقص نقطة."}</p>
        <button class="btn btn-primary btn-xl" data-action="ready">${icon("eye")}أنا جاهز، ورّني الكلمة</button>`;
    } else {
      const reading = s.phase === "reveal";
      html = `
        ${badge}
        <div class="handoff-avatar a">${esc(initial(name))}</div>
        <div>
          <p class="who">${esc(name)}</p>
          <p class="muted">${reading ? "الكلمة عند الشارح الحين" : "على الشرح بهالدور"} <span class="dots"><i></i><i></i><i></i></span></p>
        </div>
        <p class="hint">جهّز نفسك! خمّن بصوت عالي، وأول واحد يجيبها ياخذ نقطة 🏅</p>
        ${v.offlineNote ? `<p class="banner">${esc(v.offlineNote)}</p>` : ""}`;
    }
    $("#turnView").innerHTML = html;
    rollExplainer(s, { players: s.players }, name);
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
        const unit = $("#timerNum").nextElementSibling;
        if (unit) unit.textContent = secWord(sec);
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
    if (isSolo(v.state)) return renderSoloPlay(v);
    const s = v.state;
    const stealing = s.phase === "steal";
    renderCardFx(s, v);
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
        $("#watchSub").textContent = v.meId && WB.Engine.mutedId(s) === v.meId
          ? "تابع بس، وخمّن بالدور الجاي 🤫"
          : v.myTeam === s.turnTeam
          ? "خمّن بصوت عالي، وقول الكلمة صح مثل ما هي بالضبط!"
          : `ركّز على الشرح وحاول تخمّن الكلمة. إذا خلص وقت فريق ${s.teams[s.turnTeam].name}، عندكم ${stealLabel(s)} تسرقونها.`;
      }
    }
  }

  /** شاشة الشرح في «كل واحد لحاله»: ما فيه سرقة، والشارح يحدد جابوها أو لا */
  function renderSoloPlay(v) {
    const s = v.state;
    $("#cardFx").hidden = true;
    $("#stealBanner").hidden = true;
    $(".play").classList.remove("stealing");
    $("#playExplainer").hidden = !v.word;
    $("#playWatcher").hidden = !!v.word;
    $("#timeupMsg").hidden = true;
    if (v.word) {
      const key = `${s.gameId || ""}:${s.round}:${v.word.id}`;
      if (playCard.key !== key) playCard = { key, shown: false };
      fillWord($("#playCard"), $("#playCat"), $("#playWord"), v.word, playCard.shown);
      $("#playVerdict").hidden = false;
      $("#stealVerdict").hidden = true;
      $("#swipeHint").hidden = false;
      $$("#playExplainer .verdict .btn").forEach((b) => (b.disabled = false));
    } else {
      const ex = WB.Engine.explainer(s);
      $("#watchTitle").textContent = `${ex ? ex.name : "الشارح"} على الشرح الحين`;
      $("#watchSub").textContent = "خمّن بصوت عالي، وقول الكلمة صح مثل ما هي بالضبط! أول واحد يجيبها ياخذ نقطة.";
    }
    if (s.timeUp) soloTimeUp(!!v.word);
  }

  /** «كل واحد لحاله»: خلص الوقت، والشارح يحدد أحد جابها أو لا */
  function soloTimeUp(amEx) {
    if (amEx) {
      const m = $("#timeupMsg");
      m.textContent = "خلص الوقت! أحد جابها؟ إذا محد جابها اضغط «ما جابوها».";
      m.hidden = false;
    } else {
      $("#watchSub").textContent = "خلص الوقت! بانتظار الشارح يحدد أحد جابها أو لا.";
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
    if (isSolo(v.state)) return renderSoloResult(v);
    const s = v.state;
    const r = s.lastResult || {};
    const nextTeam = s.teams[1 - s.turnTeam];
    // لمين راحت النقطة؟ (النتائج القديمة ما فيها to، فنرجع لـ got)
    const to = r.to === 0 || r.to === 1 ? r.to : r.got ? r.team : null;
    const scored = to !== null;
    const title = !scored
      ? "ما أحد جابها هالمرة"
      : r.stolen
        ? `${r.joined ? "👀 جابها" : "سرقها"} فريق ${esc(s.teams[to].name)}! +${toArabicDigits(r.pts || 1)}`
        : `جابوها! +${toArabicDigits(r.pts || 1)} لـ ${esc(s.teams[to].name)}`;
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
        num.textContent = Math.max(0, s.teams[to].score - (r.pts || 1));
        num.classList.remove("bump");
        setTimeout(() => { num.textContent = s.teams[to].score; num.classList.add("bump"); }, 450);
      }
    }
  }

  /** نتيجة الدور في «كل واحد لحاله» */
  function renderSoloResult(v) {
    const s = v.state;
    const r = s.lastResult || {};
    const left = WB.Engine.soloTurnsLeft(s);
    $("#resultView").innerHTML = `
      <div class="verdict-badge">
        <div class="verdict-icon ${r.got ? "got" : "miss"}">${icon(r.got ? "check" : "x")}</div>
        <h2>${r.got ? "جابوها! 🎉" : "محد جابها 😅"}</h2>
        ${r.word ? `<p class="was">الكلمة كانت: <b>${esc(r.word)}</b></p>` : ""}
      </div>
      ${fixHTML(s, v.canFix)}
      ${WB.Engine.creditPending(s)
        ? creditPickHTML(s, v.canCredit)
        : `${creditDoneHTML(s)}
      ${soloRankHTML(s, v.meId)}
      <p class="solo-left">الجولة ${toArabicDigits(Math.max(1, s.cycle))} من ${toArabicDigits(s.settings.rounds)} • باقي ${toArabicDigits(left)} ${left === 1 ? "دور" : "أدوار"}</p>
      ${v.canNext
        ? `<button class="btn btn-primary btn-xl" data-action="next">الدور الجاي</button>`
        : `<p class="muted center">${esc(v.waitText || "")} <span class="dots"><i></i><i></i><i></i></span></p>`}`}`;
  }

  /** ترتيب اللاعبين بالنقاط (مختصر، في شاشة النتيجة) */
  function soloRankHTML(s, meId) {
    const rows = WB.Engine.leaderboard(s, "total");
    const top = rows.length ? rows[0].total : 0;
    return `
      <section class="board solo-rank" aria-label="ترتيب اللاعبين">
        <ol class="board-list">${rows.map((p, i) => {
          const best = top > 0 && p.total === top;
          return `
          <li class="board-row ${best ? "best" : ""} ${p.id === meId ? "me-row" : ""}" style="--i:${i}">
            <span class="br-rank">${best ? icon("crown") : toArabicDigits(i + 1)}</span>
            <span class="br-av">${esc(initial(p.name))}</span>
            <span class="br-main"><span class="br-name">${esc(p.name)}${p.id === meId ? "<em>أنت</em>" : ""}</span></span>
            <span class="br-total">${toArabicDigits(p.total)}</span>
          </li>`;
        }).join("")}
        </ol>
      </section>`;
  }

  /** نهاية «كل واحد لحاله»: اللي نقاطه أكثر يفوز (وممكن يتعادلون) */
  function renderSoloWin(v) {
    const s = v.state;
    const pending = WB.Engine.creditPending(s);
    boardState = pending ? null : s;
    const winners = WB.Engine.soloWinners(s);
    const top = winners.length ? s.scores[winners[0].id] || 0 : 0;
    const names = winners.map((p) => esc(p.name));
    const title = pending ? "آخر كلمة!"
      : top === 0 ? "محد جمع نقاط 😅"
      : winners.length === 1 ? `🏆 المركز الأول: ${names[0]}`
      : `🏆 تعادل على المركز الأول: ${names.slice(0, -1).join("، ")} و${names[names.length - 1]}`;
    $("#winView").innerHTML = `
      <div class="trophy a">${icon("crown")}</div>
      <p class="muted">انتهت المباراة</p>
      <h1>${title}</h1>
      ${!pending && top > 0 ? `<p class="muted center">${top === 1 ? "نقطة وحدة" : top === 2 ? "نقطتين" : `${toArabicDigits(top)} ${top <= 10 ? "نقاط" : "نقطة"}`}</p>` : ""}
      ${fixHTML(s, v.canFix)}
      ${pending ? creditPickHTML(s, v.canCredit, true) : boardHTML(s)}
      <div class="actions">
        ${v.canAct ? `<button class="btn btn-primary btn-xl" data-action="rematch">مباراة ثانية بنفس اللاعبين</button>` : `<p class="muted center">المضيف يقدر يبدأ مباراة ثانية</p>`}
        <button class="btn btn-ghost" data-action="quit-now">${icon("home")}${v.quitLabel || "القائمة الرئيسية"}</button>
      </div>`;
    const key = `${s.gameId || ""}:${s.round}:solo`;
    if (!pending && key !== confettiKey) { confettiKey = key; confetti(0); }
  }

  function renderWin(v) {
    if (isSolo(v.state)) return renderSoloWin(v);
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
        <button class="btn btn-ghost" data-action="quit-now">${icon("home")}${v.quitLabel || "القائمة الرئيسية"}</button>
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
    const p = WB.Engine.allPlayers(s).find((x) => x.id === id);
    return p ? p.name : "";
  };

  /** زر «النقطة راحت غلط؟»: الشارح يصحّح لمين النقطة قبل ما ينتقل الدور */
  function fixHTML(s, canFix) {
    const r = s.lastResult;
    if (!r) return "";
    const note = r.fixed ? `<p class="fix-note">${isSolo(s) ? "تم تصحيح النتيجة" : "تم تصحيح النقطة"}</p>` : "";
    if (!canFix) return note;
    // كل واحد لحاله: الخيارين «جابوها» (0) أو «محد جابها» (none)
    if (isSolo(s)) {
      const o = (val, label, isCur) => `<button type="button" class="fix-opt ${val === "0" ? "a" : ""}" data-fix="${val}" ${isCur ? "disabled aria-current=\"true\"" : ""}>${label}${isCur ? " <small>(الحالية)</small>" : ""}</button>`;
      return `
      ${note}
      <div class="fix-box">
        <button type="button" class="fix-toggle" data-fix-open aria-expanded="false">${icon("shuffle")}النتيجة راحت غلط؟</button>
        <div class="fix-opts" hidden>
          <p class="fix-q">وش صار فعلاً؟</p>
          ${o("0", "جابوها", !!r.got)}
          ${o("none", "محد جابها", !r.got)}
        </div>
      </div>`;
    }
    const cur = r.to === 0 || r.to === 1 ? r.to : null;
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
    const solo = isSolo(s);
    const team = solo ? null : s.teams[r.to];
    const verb = r.stolen ? "سرقها" : "جابها";
    if (!canCredit) {
      // «الشارح» بدل الاسم عشان الفعل يركب صح للولد والبنت
      return `<p class="muted center credit-wait">بانتظار الشارح${r.explainerName ? ` (${esc(r.explainerName)})` : ""} يختار مين اللي ${verb} <span class="dots"><i></i><i></i><i></i></span></p>`;
    }
    const list = WB.Engine.creditCandidates(s);
    return `
      <div class="credit-pick ${teamClass(r.to)}">
        <p class="credit-q">${last ? "قبل لوحة النقاط: " : ""}مين اللي ${verb}؟</p>
        <p class="credit-sub">${solo ? "ياخذ نقطة، وأنت بعد أخذت نقطة على الشرح 👏" : `${r.stolen ? `من فريق ${esc(team.name)}` : "من فريقك"}، وتنحسب له نقطة تخمين`}</p>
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
    // كل واحد لحاله: محد جابها = نقص على الشارح
    if (r && isSolo(s) && !r.got) {
      return `<div class="credit-chips">${r.penalty
        ? `<span class="credit-chip minus">−١ · ${esc(r.explainerName)}</span>`
        : `<span class="credit-chip minus">${esc(r.explainerName)}: ما عنده نقاط ينقص منها</span>`}</div>`;
    }
    if (!r || r.credit !== "done") return "";
    if (isSolo(s)) {
      const chips = [];
      if (r.guesserId) chips.push(`<span class="credit-chip guess a">+١ · ${esc(playerName(s, r.guesserId))}</span>`);
      chips.push(`<span class="credit-chip explain a">+١ شرح · ${esc(r.explainerName)}</span>`);
      return `<div class="credit-chips">${chips.join("")}</div>`;
    }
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
              <span class="br-meta"><b>${toArabicDigits(p.guess)}</b> تخمين · <b>${toArabicDigits(p.explain)}</b> شرح${p.miss ? ` · <b>${toArabicDigits(p.miss)}</b> محد جابها` : ""}</span>
              <span class="br-bar"><i style="width:${top ? Math.round((val(p) / top) * 100) : 0}%"></i></span>
            </span>
            <span class="br-total">${toArabicDigits(val(p))}</span>
          </li>`;
        }).join("")}
        </ol>
        <p class="board-legend">${isSolo(s)
          ? "المجموع: نقاط اللاعب (نقطة لكل كلمة جابها أو شرحها وجابوها، وتنقص نقطة إذا شرح ومحد جابها). التخمين والشرح: عدد الكلمات."
          : "التخمين: الكلمات اللي جابها اللاعب. الشرح: الكلمات اللي شرحها وجابها فريقه."}</p>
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
    $, $$, esc, icon, teamClass, playersLabel,
    show, current: () => current, previous: () => previous,
    updateBar, renderSteppers, renderCategoryChips, syncSettingsScreen,
    renderTurn, renderReveal, renderPlay, renderResult, renderWin, scoreboardHTML, sortBoard,
    Timer, confirm, notify, toast, sparks, setSkip, setReport, openReport, swapWord, stealOver, soloTimeUp, setMode,
    cardsGuideHTML, cardPicksHTML, cardFlash, openHelper, revealNotes,
    reportsLeft: () => reportState.left
  };
})();
