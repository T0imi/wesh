/* حفظ الإعدادات والإعداد المحلي في المتصفح */
window.WB = window.WB || {};

WB.Store = (() => {
  const SETTINGS_KEY = "wb.settings";
  const SETUP_KEY = "wb.setup";
  const GAME_KEY = "wb.localGame";

  const DEFAULT_SETTINGS = {
    sound: true,
    volume: 70,
    ticks: true,
    vibrate: true,
    roundTime: 60,
    stealTime: 20,
    target: 10,
    rounds: 2,          // مود «كل لاعب لحاله»: كم مرة يشرح كل لاعب
    cards: true,        // كروت الفرق (ميوت، دخّلونا، دبل…)
    gameMode: "teams",  // teams = فريقين، solo = كل لاعب لحاله
    categories: WB.CATEGORIES.map((c) => c.id)
  };

  const DEFAULT_SETUP = {
    teams: [
      { name: "الصقور", players: ["", ""] },
      { name: "النشامى", players: ["", ""] }
    ],
    players: ["", "", ""], // كل لاعب لحاله
    cardPicks: [[], []]    // وسائل المساعدة اللي اختارها كل فريق
  };

  const LIMITS = {
    roundTime: { min: 20, max: 180, step: 10 },
    stealTime: { min: 5, max: 30, step: 5 },
    target: { min: 3, max: 30, step: 1 },
    rounds: { min: 1, max: 5, step: 1 }
  };

  function read(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v ?? fallback;
    } catch { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* تجاهل */ }
  }

  const settings = Object.assign({}, DEFAULT_SETTINGS, read(SETTINGS_KEY, {}));
  // كل الفئات دايم مفعّلة: الكلمة مفاجأة وما أحد يدري وش بيطلع له
  settings.categories = DEFAULT_SETTINGS.categories.slice();
  if (settings.gameMode !== "solo") settings.gameMode = "teams";
  delete settings.knownCats;
  write(SETTINGS_KEY, settings);

  const listeners = new Set();

  function setSetting(key, value) {
    if (LIMITS[key]) {
      const l = LIMITS[key];
      value = Math.min(l.max, Math.max(l.min, Number(value) || l.min));
    }
    settings[key] = value;
    write(SETTINGS_KEY, settings);
    listeners.forEach((fn) => fn(key, value));
  }

  return {
    settings,
    LIMITS,
    set: setSetting,
    onChange: (fn) => listeners.add(fn),
    getSetup: () => {
      const s = read(SETUP_KEY, null);
      if (!(s && Array.isArray(s.teams) && s.teams.length === 2)) return JSON.parse(JSON.stringify(DEFAULT_SETUP));
      // الإعدادات القديمة ما فيها قائمة «كل لاعب لحاله»: نبدأها بأسماء الفرق
      if (!Array.isArray(s.players)) {
        const names = s.teams.flatMap((t) => t.players.map((p) => String(p || "").trim()).filter(Boolean));
        s.players = names.length ? names : ["", "", ""];
      }
      // وسائل المساعدة: ٣ من الست لكل فريق (ونشيل أي وسيلة قديمة ما عادت موجودة)
      const ok = WB.Engine ? WB.Engine.CARD_IDS : null;
      if (!Array.isArray(s.cardPicks) || s.cardPicks.length !== 2) s.cardPicks = [[], []];
      s.cardPicks = s.cardPicks.map((l) => (Array.isArray(l) ? l.filter((c) => !ok || ok.includes(c)).slice(0, 3) : []));
      return s;
    },
    saveSetup: (s) => write(SETUP_KEY, s),
    getGame: () => read(GAME_KEY, null),
    saveGame: (g) => write(GAME_KEY, g),
    clearGame: () => { try { localStorage.removeItem(GAME_KEY); } catch { /* تجاهل */ } },
    read,
    write
  };
})();
