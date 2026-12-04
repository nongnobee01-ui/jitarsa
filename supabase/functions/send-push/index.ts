// Edge Function: send-push — ส่งแจ้งเตือน Web Push ถึงมือถือจิตอาสา
// actions: key (ขอ public key) | subscribe | unsubscribe | send (ส่งคำสั่งตาม message_id)
// คีย์ VAPID สร้างอัตโนมัติครั้งแรกและเก็บในตาราง duty_push_config (anon อ่านไม่ได้)
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

// Apple เข้มงวดเรื่อง subject ของ VAPID: ใช้ mailto:
const SUBJECT = "mailto:nongnobee01-ui@users.noreply.github.com";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function getKeys() {
  const { data } = await sb.from("duty_push_config").select("*").eq("id", 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const row = { id: 1, public_key: k.publicKey, private_key: k.privateKey };
  const { error } = await sb.from("duty_push_config").insert(row);
  if (error) { const again = await sb.from("duty_push_config").select("*").eq("id", 1).single(); return again.data; }
  return row;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const keys = await getKeys();

    if (body.action === "key") return json({ publicKey: keys.public_key });

    if (body.action === "subscribe") {
      const s = body.subscription;
      if (!s || !s.endpoint || !String(s.endpoint).startsWith("https://")) return json({ error: "bad subscription" }, 400);
      const { error } = await sb.from("duty_push_subs").upsert({
        endpoint: s.endpoint, subscription: s, personnel_id: body.personnel_id || null, updated_at: new Date().toISOString(),
      });
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    if (body.action === "test") {
      const { data: s } = await sb.from("duty_push_subs").select("subscription").eq("endpoint", body.endpoint || "").maybeSingle();
      if (!s) return json({ error: "เครื่องนี้ยังไม่ได้ลงทะเบียนในระบบ" }, 404);
      webpush.setVapidDetails(SUBJECT, keys.public_key, keys.private_key);
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({ title: "🔔 ทดสอบแจ้งเตือน", body: "ถ้าเห็นข้อความนี้ แปลว่ามือถือรับคำสั่งจาก กอร. ได้แล้ว", tag: "test" }), { TTL: 600, urgency: "high" });
        return json({ ok: true });
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string };
        return json({ error: "ส่งไม่สำเร็จ " + (err.statusCode || "") + " " + String(err.body || err.message || e).slice(0, 200) }, 500);
      }
    }

    // ---------- เบอร์โทร (เก็บในตาราง duty_phones ที่ anon อ่านไม่ได้) ----------
    if (body.action === "phone_submit") {
      const phone = String(body.phone || "").replace(/[^0-9]/g, "");
      if (!/^0[0-9]{8,9}$/.test(phone)) return json({ error: "เบอร์ไม่ถูกต้อง" }, 400);
      const { data: per } = await sb.from("duty_personnel").select("id").eq("id", body.personnel_id || "").maybeSingle();
      if (!per) return json({ error: "ไม่พบรายชื่อ" }, 404);
      await sb.from("duty_phones").upsert({ personnel_id: per.id, phone, source: "self", updated_at: new Date().toISOString() });
      await sb.from("duty_personnel").update({ has_phone: true, phone_mobile: true }).eq("id", per.id);
      return json({ ok: true });
    }
    if (body.action === "phone_get") {
      const { data: pin } = await sb.from("duty_secrets").select("v").eq("k", "phone_pin").maybeSingle();
      if (!pin || String(body.pin || "") !== pin.v) return json({ error: "รหัสไม่ถูกต้อง" }, 403);
      const { data } = await sb.from("duty_phones").select("personnel_id, phone");
      return json({ ok: true, phones: data || [] });
    }

    if (body.action === "unsubscribe") {
      if (body.endpoint) await sb.from("duty_push_subs").delete().eq("endpoint", body.endpoint);
      return json({ ok: true });
    }

    if (body.action === "send") {
      const { data: m } = await sb.from("duty_messages").select("*").eq("id", body.message_id).maybeSingle();
      if (!m) return json({ error: "message not found" }, 404);
      if (m.pushed_at) return json({ ok: true, skipped: "already sent" });
      await sb.from("duty_messages").update({ pushed_at: new Date().toISOString() }).eq("id", m.id);

      webpush.setVapidDetails(SUBJECT, keys.public_key, keys.private_key);
      const { data: subs } = await sb.from("duty_push_subs").select("endpoint, subscription");
      const payload = JSON.stringify({
        title: (m.urgent ? "🚨 คำสั่งด่วน" : "📢 คำสั่งใหม่") + " จาก " + m.sender,
        body: m.body, urgent: !!m.urgent, tag: "cmd-" + m.id,
      });
      let sent = 0;
      const gone: string[] = [];
      const errors: string[] = [];
      await Promise.all((subs || []).map(async (s) => {
        try {
          await webpush.sendNotification(s.subscription, payload, { TTL: 3600, urgency: m.urgent ? "high" : "normal" });
          sent++;
        } catch (e) {
          const err = e as { statusCode?: number; body?: string; message?: string };
          const code = err.statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
          errors.push(`${new URL(s.endpoint).host} ${code || ""} ${(err.body || err.message || "").toString().slice(0, 160)}`);
        }
      }));
      if (gone.length) await sb.from("duty_push_subs").delete().in("endpoint", gone);
      return json({ ok: true, sent, total: (subs || []).length, removed: gone.length, errors });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
