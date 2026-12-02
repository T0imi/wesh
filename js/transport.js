/* طبقة الاتصال للعب الجماعي.
   - Supabase Realtime (Broadcast + Presence) إذا تم ضبط js/config.js
   - وإلا BroadcastChannel للتجربة بين تبويبات نفس المتصفح
   الواجهة: connect(code, meta, {onMessage, onPresence}) → {send, track, leave, kind} */
window.WB = window.WB || {};

WB.Transport = (() => {
  // supabase-js 2.100.0 محفوظة داخل المشروع عشان ما نعتمد على سيرفر خارجي ممكن ينحجب
  const SUPABASE_CDN = "js/vendor/supabase.min.js";
  const configured = () => !!(WB.CONFIG && WB.CONFIG.SUPABASE_URL && WB.CONFIG.SUPABASE_ANON_KEY);

  let libPromise = null;
  function loadLib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    if (!libPromise) {
      libPromise = new Promise((resolve, reject) => {
        const el = document.createElement("script");
        el.src = SUPABASE_CDN;
        el.onload = resolve;
        el.onerror = () => { libPromise = null; reject(new Error("تعذّر تحميل مكتبة Supabase، تأكد من الإنترنت.")); };
        document.head.appendChild(el);
      });
    }
    return libPromise;
  }

  let client = null;
  async function supabaseConnect(code, meta, h) {
    await loadLib();
    client = client || window.supabase.createClient(WB.CONFIG.SUPABASE_URL, WB.CONFIG.SUPABASE_ANON_KEY, {
      // نبض كل ١٠ ثواني (بدل ٢٥): الاتصال الميت ينكشف أسرع
      realtime: { params: { eventsPerSecond: 20 }, heartbeatIntervalMs: 10000 }
    });
    let current = { ...meta };
    let closed = false;
    const ch = client.channel(`wordbattle-${code}`, {
      config: { broadcast: { self: false }, presence: { key: meta.id } }
    });
    ch.on("broadcast", { event: "msg" }, ({ payload }) => h.onMessage(payload));
    ch.on("presence", { event: "sync" }, () => {
      const st = ch.presenceState();
      h.onPresence(Object.values(st).map((arr) => arr[arr.length - 1]).filter(Boolean));
    });
    let first = true;
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error("انتهت مهلة الاتصال بالخادم.")); } }, 10000);
      ch.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await ch.track(current);
          if (!settled) { settled = true; clearTimeout(timer); resolve(); }
          // رجعنا للقناة بعد انقطاع (المكتبة تعيد الاتصال بنفسها): نطلب آخر حالة على طول
          if (!first && !closed && h.onRejoin) h.onRejoin();
          first = false;
        } else if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !settled) {
          settled = true; clearTimeout(timer);
          reject(new Error("تعذّر الاتصال بالغرفة. تأكد من إعدادات Supabase."));
        }
      });
    });

    /* رجوع الجوال من القفل: المتصفح غالباً قطع الاتصال وهو مقفول، بس الاتصال يبان «شغال»
       لين يفشل النبض الدوري. فنرسل نبض على طول، وإذا ما جا رد خلال ثانية ونص، النبض الثاني
       يعلن إن الاتصال مات، والمكتبة تفتح واحد جديد وترجع للقناة تلقائياً (وتنادي onRejoin). */
    let probe = null;
    function wake() {
      if (closed) return;
      const rt = client.realtime;
      if (!rt) return;
      if (!rt.isConnected()) { try { rt.connect(); } catch { /* تجاهل */ } return; }
      try { rt.sendHeartbeat(); } catch { /* تجاهل */ }
      clearTimeout(probe);
      probe = setTimeout(() => { if (!closed) { try { rt.sendHeartbeat(); } catch { /* تجاهل */ } } }, 1500);
    }
    const onVis = () => { if (!document.hidden) wake(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", wake);

    return {
      kind: "supabase",
      send: (payload) => ch.send({ type: "broadcast", event: "msg", payload }),
      track: (m) => { current = { ...m }; return ch.track(current); },
      wake,
      // ننتظر رسالة الخروج توصل للسيرفر قبل ما نسكّر القناة؛ لو سكّرناها على طول
      // ينقطع الاتصال قبل ما تطلع الرسالة، والباقين ما يدرون إنه طلع إلا بعد دقيقة
      leave: async () => {
        closed = true;
        clearTimeout(probe);
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("online", wake);
        try { await ch.untrack(); } catch { /* تجاهل */ }
        try { await ch.unsubscribe(); } catch { /* تجاهل */ }
        try { client.removeChannel(ch); } catch { /* تجاهل */ }
      }
    };
  }

  /* ===== وضع التجربة: تبويبات نفس المتصفح ===== */
  function localConnect(code, meta, h) {
    const bc = new BroadcastChannel(`wordbattle-${code}`);
    let me = { ...meta };
    const peers = new Map(); // id → {meta, seen}
    let lastSig = "";

    function emit(force) {
      const list = [me, ...[...peers.values()].map((p) => p.meta)];
      const sig = JSON.stringify(list.map((m) => [m.id, m.name, m.team, m.host]).sort());
      if (force || sig !== lastSig) { lastSig = sig; h.onPresence(list); }
    }
    bc.onmessage = (e) => {
      const m = e.data || {};
      if (m.t === "hb") {
        const isNew = !peers.has(m.meta.id);
        peers.set(m.meta.id, { meta: m.meta, seen: Date.now() });
        if (isNew) bc.postMessage({ t: "hb", meta: me });
        emit();
      } else if (m.t === "bye") {
        peers.delete(m.id);
        emit();
      } else if (m.t === "msg") {
        h.onMessage(m.payload);
      }
    };
    const hb = setInterval(() => {
      bc.postMessage({ t: "hb", meta: me });
      const now = Date.now();
      for (const [id, p] of peers) if (now - p.seen > 5000) peers.delete(id);
      emit();
    }, 1500);
    const bye = () => bc.postMessage({ t: "bye", id: me.id });
    window.addEventListener("pagehide", bye);
    bc.postMessage({ t: "hb", meta: me });
    setTimeout(() => emit(true), 0);

    return Promise.resolve({
      kind: "local",
      send: (payload) => bc.postMessage({ t: "msg", payload }),
      track: (m) => { me = { ...m }; bc.postMessage({ t: "hb", meta: me }); emit(); },
      leave: () => { bye(); clearInterval(hb); window.removeEventListener("pagehide", bye); bc.close(); }
    });
  }

  function connect(code, meta, handlers) {
    return configured() ? supabaseConnect(code, meta, handlers) : localConnect(code, meta, handlers);
  }

  /** للتشخيص من الكونسول: القنوات المفتوحة وحالة الاتصال */
  function debug() {
    if (!client) return { client: false };
    const rt = client.realtime;
    return {
      connected: rt && rt.isConnected ? rt.isConnected() : null,
      channels: client.getChannels().map((c) => ({ topic: c.topic, state: c.state }))
    };
  }

  return { connect, configured, debug, _client: () => client /* للتشخيص والاختبار بس */ };
})();
