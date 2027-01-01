import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS, clinicDate, clinicHour, jsonResponse } from "../_shared/clinic.ts";
import { templateApproved, whatsappConnected } from "../_shared/whatsapp.ts";
import { sendTemplate } from "../_shared/sendTemplate.ts";

// "Enviar WhatsApp preguntando cómo está" (encounter check, table
// public.wellbeing_checks). Called every hour by pg_cron (migration
// 20261222_wellbeing_checks.sql). Between 11:00 and 19:59 New York time it
// sends a follow-up template with four quick replies for every check due today or
// earlier that hasn't gone out. Each row is claimed first (scheduled →
// sending), so overlapping calls never send twice. The text always says
// "tu tratamiento" (not the procedure), so a quick encounter never misleads. Patients marked
// "No contactar" are skipped.
//
// Before noon: seguimiento_buenos_dias, or seguimiento_buenos_dias_foto when the
// encounter asks for a photo (request_photo). After noon, or until Meta approves
// those as UTILITY: seguimiento_bienestar (else seguimiento_tratamiento), and
// whatsapp-webhook asks for the photo when the patient taps a button.

const SEND_FROM_HOUR = 11;
const SEND_UNTIL_HOUR = 19;

function dayMonthEs(iso: string): string {
  return new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "long" });
}

// "de ayer" when it was yesterday, else "del 20 de diciembre".
function visitWhen(iso: string): string {
  return String(iso).slice(0, 10) === clinicDate(-1) ? "de ayer" : `del ${dayMonthEs(iso)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRole) return jsonResponse({ error: "Missing required env vars" }, 500);
  const db = createClient(supabaseUrl, serviceRole);

  const hour = clinicHour();
  if (hour < SEND_FROM_HOUR || hour > SEND_UNTIL_HOUR) return jsonResponse({ ok: true, outside_hours: hour });
  if (!whatsappConnected()) return jsonResponse({ error: "whatsapp_not_connected" }, 503);

  const { data: due, error } = await db.from("wellbeing_checks")
    .select("id, patient_id, visit_date, request_photo")
    .eq("status", "scheduled")
    .lte("send_on", clinicDate(0))
    .order("send_on")
    .limit(50);
  if (error) return jsonResponse({ error: error.message }, 500);

  const { data: flags } = await db.from("patient_staff_flags").select("patient_id").eq("do_not_contact", true);
  const doNotContact = new Set((flags || []).map((f) => String(f.patient_id)));
  const result = { sent: 0, skipped: 0, failed: 0 };
  const morning = !!due?.length && hour < 12;
  const [fourReplies, morningText, morningPhoto] = await Promise.all([
    !!due?.length && templateApproved("seguimiento_bienestar"),
    morning && templateApproved("seguimiento_buenos_dias", true),
    morning && templateApproved("seguimiento_buenos_dias_foto", true),
  ]);

  for (const row of due || []) {
    const { data: claimed } = await db.from("wellbeing_checks")
      .update({ status: "sending" }).eq("id", row.id).eq("status", "scheduled").select("id").maybeSingle();
    if (!claimed) continue;

    if (doNotContact.has(String(row.patient_id))) {
      await db.from("wellbeing_checks").update({ status: "skipped", error: "No contactar" }).eq("id", row.id);
      result.skipped++;
      continue;
    }
    const { data: profile } = await db.from("profiles").select("first_name").eq("id", row.patient_id).maybeSingle();
    const firstName = String(profile?.first_name || "").trim().split(/\s+/)[0] || "";
    const sent = await sendTemplate(db, {
      ...(row.request_photo && morningPhoto
        ? { template: "seguimiento_buenos_dias_foto", params: [firstName || "de nuevo", visitWhen(row.visit_date)] }
        : morningText
        ? { template: "seguimiento_buenos_dias", params: [firstName || "de nuevo", visitWhen(row.visit_date)] }
        : fourReplies
        ? { template: "seguimiento_bienestar", params: [firstName || "de nuevo", dayMonthEs(row.visit_date)] }
        : { template: "seguimiento_tratamiento", params: [firstName || "de nuevo", "tratamiento", dayMonthEs(row.visit_date)] }),
      patientId: String(row.patient_id),
    });
    if (sent.ok) {
      await db.from("wellbeing_checks").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("id", row.id);
      result.sent++;
    } else {
      const reason = sent.error === "no_phone" ? "Sin teléfono" : (sent.detail || sent.error);
      await db.from("wellbeing_checks").update({ status: "failed", error: reason }).eq("id", row.id);
      result.failed++;
    }
  }
  return jsonResponse({ ok: true, ...result });
});
