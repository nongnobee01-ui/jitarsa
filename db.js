// ===== ชั้นข้อมูลกลาง ใช้ร่วมกันทั้ง 2 แอป =====
// โหมดจริง: Supabase + Realtime  |  โหมดทดลอง: localStorage (เปิด 2 แท็บในเบราว์เซอร์เดียวกันจะซิงก์กัน)
(function () {
  const cfg = window.APP_CONFIG || {};
  const LIVE = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  const T = { points: "duty_points", personnel: "duty_personnel", logs: "duty_logs", messages: "duty_messages", acks: "duty_acks" };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const now = () => new Date().toISOString();

  const listeners = new Set();
  let timer = null;
  function emit() {
    clearTimeout(timer);
    timer = setTimeout(() => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } }), 120);
  }

  // ---------------- โหมดทดลอง ----------------
  const KEY = window.SEED_DATA ? "duty_demo_v2" : "duty_demo_v1";
  let mem = null;
  function seed() {
    if (window.SEED_DATA) {
      const pts = window.SEED_DATA.points.map((p) => ({ id: uid(), ...p }));
      const byName = Object.fromEntries(pts.map((p) => [p.name, p.id]));
      const ppl = window.SEED_DATA.personnel.map(({ point, ...p }) => ({ id: uid(), phone: "", on_duty: false, status_at: null, ...p, point_id: byName[point] || null }));
      return { points: pts, personnel: ppl, logs: [], acks: [], messages: [{ id: uid(), sender: "จนท.สื่อสาร", body: "จิตอาสาบรรยายทุกพื้นที่ เมื่อถึงจุดให้กด ON DUTY และกดรับทราบคำสั่ง", urgent: false, created_at: now() }] };
    }
    const pts = ["จุด 1 ท่าเรือ", "จุด 2 สะพานพระราม", "จุด 3 ลานจอดรถ", "จุด 4 ประตูทางเข้า"].map((n, i) => ({ id: uid(), name: n, sort: i + 1 }));
    const names = [
      ["ร.ท.", "ธนากร ศรีสุข"], ["จ.ส.อ.", "สมชาย ใจดี"], ["ส.อ.", "วิชัย มั่นคง"], ["ส.ท.", "อนุชา แก้วกล้า"],
      ["ส.ต.", "กิตติพงษ์ รักชาติ"], ["พลฯ", "ณัฐวุฒิ ทองดี"], ["พลฯ", "ปิยะ สายบุญ"], ["จ.ส.ท.", "ประเสริฐ วงศ์ไทย"],
      ["ส.อ.", "ศักดิ์ชัย พรหมมา"], ["พลฯ", "เอกชัย บุญมา"], ["ส.ท.", "ภาณุ จันทร์เพ็ญ"], ["พลฯ", "สุรเชษฐ์ นาคสวัสดิ์"],
    ];
    const ppl = names.map((p, i) => ({ id: uid(), rank: p[0], name: p[1], phone: "", point_id: pts[i % pts.length].id, on_duty: i % 3 === 0, status_at: i % 3 === 0 ? now() : null }));
    return {
      points: pts, personnel: ppl, logs: [], acks: [],
      messages: [{ id: uid(), sender: "จนท.สื่อสาร", body: "ทดสอบระบบสั่งการ — กำลังพลทุกจุดรายงานเข้าปฏิบัติงานผ่านแอป", urgent: false, created_at: now() }],
    };
  }
  function dload() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { mem = null; }
    if (!mem || !mem.points) { mem = seed(); dsave(); }
    return mem;
  }
  function dsave() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {}
    emit();
  }
  if (!LIVE) {
    window.addEventListener("storage", (e) => { if (e.key === KEY) { mem = null; emit(); } });
  }

  // ---------------- โหมดจริง ----------------
  // ประหยัดโควต้า: ดึงข้อมูลเต็มเฉพาะตอนเปิดแอป / การเชื่อมต่อหลุดแล้วกลับมา / กลับเข้าแอปหลังพักนาน
  // ระหว่างนั้นอัปเดตเฉพาะแถวที่เปลี่ยน จาก Realtime
  let sb = null, cache = null, needFull = true, rtStatus = "INIT", hiddenAt = 0, lastFull = 0;
  const KEYS = { [T.points]: "points", [T.personnel]: "personnel", [T.messages]: "messages", [T.acks]: "acks" };
  const sameRow = (tbl, a, b) => (tbl === T.acks ? a.message_id === b.message_id && a.personnel_id === b.personnel_id : a.id === b.id);
  function applyRow(tbl, type, row) {
    if (!cache || !row) return;
    const k = KEYS[tbl]; if (!k) return;
    const arr = cache[k], i = arr.findIndex((x) => sameRow(tbl, x, row));
    if (type === "DELETE") { if (i >= 0) arr.splice(i, 1); if (tbl === T.messages) cache.acks = cache.acks.filter((a) => a.message_id !== row.id); }
    else if (i >= 0) arr[i] = { ...arr[i], ...row };
    else { arr.push(row); if (tbl === T.messages && arr.length > 200) arr.splice(0, arr.length - 200); }
    if (tbl === T.points) arr.sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name)));
  }
  if (LIVE) {
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    const ch = sb.channel("duty-all");
    Object.values(T).filter((t) => KEYS[t]).forEach((t) => ch.on("postgres_changes", { event: "*", schema: "public", table: t }, (p) => {
      applyRow(t, p.eventType, p.eventType === "DELETE" ? p.old : p.new); emit();
    }));
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED" && rtStatus !== "SUBSCRIBED" && rtStatus !== "INIT") { needFull = true; emit(); } // ต่อกลับมาได้ → เติมข้อมูลที่พลาด
      rtStatus = status;
    });
    // สำรอง: ถ้า Realtime ใช้ไม่ได้ ดึงเต็มทุก 1 นาที, ถ้าใช้ได้ดึงเต็มแค่ทุก 15 นาที
    setInterval(() => {
      const age = Date.now() - lastFull;
      if ((rtStatus !== "SUBSCRIBED" && age > 55000) || age > 15 * 60000) { needFull = true; emit(); }
    }, 30000);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 20000) { needFull = true; emit(); } // มือถือพักแอปไว้ อาจพลาดข้อมูล
    });
  }
  async function q(p) { const { data, error } = await p; if (error) throw error; return data; }

  const clone = (o) => JSON.parse(JSON.stringify(o));

  window.DB = {
    live: LIVE,
    subscribe(fn) { listeners.add(fn); },

    async getAll() {
      if (!LIVE) { const s = dload(); return clone({ points: s.points.slice().sort((a, b) => a.sort - b.sort), personnel: s.personnel, messages: s.messages.slice(-200), acks: s.acks }); }
      if (cache && !needFull) return clone(cache);
      needFull = false;
      try {
        const [points, personnel, msgs] = await Promise.all([
          q(sb.from(T.points).select("*").order("sort").order("name")),
          q(sb.from(T.personnel).select("*").order("name")),
          q(sb.from(T.messages).select("*").order("created_at", { ascending: false }).limit(200)),
        ]);
        const messages = msgs.reverse();
        const ids = messages.map((m) => m.id);
        const acks = ids.length ? await q(sb.from(T.acks).select("*").in("message_id", ids)) : [];
        cache = { points, personnel, messages, acks }; lastFull = Date.now();
      } catch (e) { needFull = true; if (!cache) throw e; }
      return clone(cache);
    },

    async setDuty(personId, onDuty) {
      const at = now();
      if (!LIVE) {
        const s = dload(); const p = s.personnel.find((x) => x.id === personId);
        if (p) { p.on_duty = onDuty; p.status_at = at; s.logs.push({ id: uid(), personnel_id: personId, on_duty: onDuty, created_at: at }); }
        return dsave();
      }
      await q(sb.from(T.personnel).update({ on_duty: onDuty, status_at: at }).eq("id", personId));
      applyRow(T.personnel, "UPDATE", { id: personId, on_duty: onDuty, status_at: at });
      await q(sb.from(T.logs).insert({ personnel_id: personId, on_duty: onDuty }));
    },

    async resetAll() {
      if (!LIVE) { const s = dload(); s.personnel.forEach((p) => { p.on_duty = false; p.status_at = null; }); return dsave(); }
      await q(sb.from(T.personnel).update({ on_duty: false, status_at: null }).eq("on_duty", true));
      needFull = true;
    },

    async sendMessage({ sender, body, urgent }) {
      const m = { sender, body, urgent: !!urgent };
      if (!LIVE) { const s = dload(); const row = { id: uid(), ...m, created_at: now() }; s.messages.push(row); dsave(); return row; }
      const rows = await q(sb.from(T.messages).insert(m).select());
      applyRow(T.messages, "INSERT", rows[0]);
      return rows[0];
    },

    async deleteMessage(id) {
      if (!LIVE) { const s = dload(); s.messages = s.messages.filter((m) => m.id !== id); s.acks = s.acks.filter((a) => a.message_id !== id); return dsave(); }
      await q(sb.from(T.messages).delete().eq("id", id));
      applyRow(T.messages, "DELETE", { id });
    },

    async ack(messageId, personId) {
      if (!LIVE) {
        const s = dload();
        if (!s.acks.some((a) => a.message_id === messageId && a.personnel_id === personId)) s.acks.push({ message_id: messageId, personnel_id: personId, created_at: now() });
        return dsave();
      }
      await q(sb.from(T.acks).upsert({ message_id: messageId, personnel_id: personId }, { onConflict: "message_id,personnel_id", ignoreDuplicates: true }));
      applyRow(T.acks, "INSERT", { message_id: messageId, personnel_id: personId, created_at: now() });
    },

    async addPoint(name) {
      if (!LIVE) { const s = dload(); const p = { id: uid(), name, sort: s.points.length + 1 }; s.points.push(p); dsave(); return p; }
      const rows = await q(sb.from(T.points).insert({ name, sort: 999 }).select());
      applyRow(T.points, "INSERT", rows[0]);
      return rows[0];
    },
    async deletePoint(id) {
      if (!LIVE) { const s = dload(); s.points = s.points.filter((p) => p.id !== id); s.personnel.forEach((p) => { if (p.point_id === id) p.point_id = null; }); return dsave(); }
      await q(sb.from(T.points).delete().eq("id", id));
      needFull = true;
    },

    async addPersonnel(list) {
      if (!LIVE) { const s = dload(); list.forEach((p) => s.personnel.push({ id: uid(), on_duty: false, status_at: null, phone: "", ...p })); return dsave(); }
      await q(sb.from(T.personnel).insert(list));
      needFull = true;
    },
    async updatePersonnel(id, patch) {
      if (!LIVE) { const s = dload(); const p = s.personnel.find((x) => x.id === id); if (p) Object.assign(p, patch); return dsave(); }
      await q(sb.from(T.personnel).update(patch).eq("id", id));
      applyRow(T.personnel, "UPDATE", { id, ...patch });
    },
    async deletePersonnel(id) {
      if (!LIVE) { const s = dload(); s.personnel = s.personnel.filter((p) => p.id !== id); s.acks = s.acks.filter((a) => a.personnel_id !== id); return dsave(); }
      await q(sb.from(T.personnel).delete().eq("id", id));
      applyRow(T.personnel, "DELETE", { id });
    },

    // เรียก Edge Function send-push (เฉพาะโหมดจริง)
    async fn(action, payload = {}) {
      if (!LIVE) return { demo: true };
      const r = await fetch(cfg.SUPABASE_URL + "/functions/v1/send-push", {
        method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY },
        body: JSON.stringify({ action, ...payload }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
      return j;
    },

    // ใช้ทดสอบ
    _state() { return { rtStatus, needFull, lastFull, cached: !!cache }; },

    resetDemo() { if (!LIVE) { mem = seed(); dsave(); } },
  };
})();

// ตัวช่วยที่ใช้ทั้งสองหน้า
window.U = {
  avatar: (p, size = 40) => {
    const s = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px`;
    const ini = String(p.name || "?").trim().charAt(0).replace(/[<>&"']/g, "");
    return p.photo
      ? `<span class="av" style="${s}"><img src="${String(p.photo).replace(/["<>]/g, "")}" alt="" loading="lazy" onerror="this.parentNode.textContent='${ini}'"></span>`
      : `<span class="av" style="${s}">${ini}</span>`;
  },
  badges: (p) => (p.skill ? `<span class="sk sk-${String(p.skill).replace(/[^ABC]/g, "")}" title="ระดับความสามารถ">${String(p.skill).replace(/[<>&"']/g, "")}</span>` : "") + (p.has_mic ? '<span class="mic" title="มีอุปกรณ์ขยายเสียง">🎤</span>' : ""),
  esc: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
  tm: (iso) => (iso ? new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }) + " น." : "-"),
  dt: (iso) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " น." : "-"),
  ls: {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
  },
};
