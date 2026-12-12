import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  CLINIC_WHATSAPP, CORS_HEADERS, appointmentDetailsTable, clinicDate, clinicHour, emailConfig, emailShell,
  escapeHtml, formatTime12h, jsonResponse, sendEmail, treatmentLabels,
} from "../_shared/clinic.ts";
import { templateApproved, whatsappConnected } from "../_shared/whatsapp.ts";
import { sendTemplate } from "../_shared/sendTemplate.ts";
import { clinicPlaces, dayEs, placeFor } from "../_shared/appointmentText.ts";

// Called every hour by pg_cron (migration 20261005_appointment_reminders.sql).
// Between 10:00 and 20:59 New York time, for each of tomorrow's appointments
// that hasn't had a reminder:
//   - email with links to confirm or cancel (cita.html), when there's an email;
//   - WhatsApp template recordatorio_cita (buttons Confirmo asistencia /
//     Reprogramar / Cancelar cita, answered by whatsapp-webhook), when there's
//     a phone and the patient isn't marked "No contactar".
// Each appointment is reminded once, so extra calls do nothing. If only one
// channel went out, the other is retried on the next run.
// Appointments booked more than a month ahead get an earlier notice too, one
// week before (template recordatorio_cita_semana, same buttons and links). If a
// channel can't go out that day, it is tried again the next day.
// An admin can also send one on the spot ("Enviar recordatorio ahora" in Citas):
//   { appointment_id } with their session, ignoring hours and earlier sends.

const SEND_FROM_HOUR = 10;
const SEND_UNTIL_HOUR = 20;
// Booked this recently = they just got the confirmation email; skip the reminder.
const SKIP_IF_BOOKED_WITHIN_HOURS = 12;

// New York date → the same day of the next month (its last day if shorter).
export function oneMonthLater(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10);
}
export function bookedOverAMonthAhead(scheduledAt: string | null, appointmentDate: string): boolean {
  if (!scheduledAt) return false;
  const booked = new Date(scheduledAt).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return oneMonthLater(booked) < appointmentDate;
}

export function renderReminderEmail(input: { week?: boolean; firstName: string; date: string; time: string; treatmentsEs: string[]; token: string }) {
  const link = (action: string) => `https://piel-spa.com/cita.html#t=${input.token}${action ? `&a=${action}` : ""}`;
  const waText = encodeURIComponent(`Hola, quisiera reprogramar mi cita del ${input.date} a las ${input.time}.`);
  const button = (href: string, label: string, bg: string, color: string, border: string) =>
    `<a href="${href}" style="display:inline-block; background:${bg}; color:${color}; border:1px solid ${border}; text-decoration:none; padding:12px 18px; border-radius:6px; font-size:12px; letter-spacing:1px; text-transform:uppercase; font-weight:bold; margin:4px;">${label}</a>`;
  const body = `
    <p style="font-size:16px; margin-top:0;">Hola <strong>${escapeHtml(input.firstName)}</strong>,</p>
    <p style="margin:8px 0; color:#444; line-height:1.7;">
      ${input.week
      ? "Te recordamos tu próxima cita en Piel Spa. Por favor confírmanos si asistirás. Si necesitas cambiarla o cancelarla, avísanos con los botones de abajo."
      : "Te recordamos tu cita de <strong>mañana</strong> en Piel Spa. Por favor confírmanos si asistirás."}
    </p>
    <p style="margin:8px 0; color:#666; font-style:italic; line-height:1.7;">
      ${input.week
      ? "This is a reminder of your upcoming appointment at Piel Spa. Please let us know if you'll attend, or use the buttons below to change or cancel it."
      : "This is a reminder of your appointment <strong>tomorrow</strong> at Piel Spa. Please let us know if you'll attend."}
    </p>
    ${appointmentDetailsTable(input.date, input.time, input.treatmentsEs)}
    <div style="text-align:center; margin:24px 0;">
      ${button(link("confirm"), "✓ Confirmar / Confirm", "#B76E88", "#fff", "#B76E88")}
      ${button(`https://wa.me/${CLINIC_WHATSAPP}?text=${waText}`, "Reprogramar / Reschedule", "#fff", "#128C7E", "#25D366")}
      ${button(link("cancel"), "Cancelar / Cancel", "#fff", "#991B1B", "#FCA5A5")}
    </div>
    <p style="margin:8px 0; color:#444; line-height:1.7; font-size:13px;">
      Llega 15 minutos antes, con la cara limpia y el menor maquillaje posible.<br>
      <em style="color:#666;">Please arrive 15 minutes early, with a clean face and as little makeup as possible.</em>
    </p>
  `;
  return emailShell(input.week ? "Confirma tu cita &nbsp;·&nbsp; Confirm your appointment" : "Recordatorio de cita &nbsp;·&nbsp; Appointment reminder", "#FBF0F3", "#B76E88", body);
}

// One week before. week_reminder_channel keeps what already went out, so a retry
// only sends what is missing; week_reminder_sent_at is set when all of it did.
async function sendWeekReminders({ adminClient, resendApiKey, from, staffEmail, places, doNotContact, useWhatsApp }: {
  adminClient: SupabaseClient; resendApiKey: string; from: string; staffEmail: string;
  places: Record<string, string>; doNotContact: Set<string>; useWhatsApp: boolean;
}) {
  const result = { sent: 0, whatsapp: 0, no_contact: 0, failed: 0, errors: [] as string[] };
  const { data, error } = await adminClient
    .from("appointments")
    .select("id, patient_id, appointment_date, appointment_time, service_type, service_type_ids, location, response_token, scheduled_at, week_reminder_channel, profiles(first_name, email, phone)")
    .in("appointment_date", [clinicDate(7), clinicDate(6)])
    .neq("status", "cancelled")
    .is("week_reminder_sent_at", null);
  if (error) { result.errors.push(error.message); return result; }
  const due = (data || []).filter((a) => bookedOverAMonthAhead(a.scheduled_at, a.appointment_date));
  const templateReady = useWhatsApp && due.length > 0 && await templateApproved("recordatorio_cita_semana");

  for (const appt of due) {
    // deno-lint-ignore no-explicit-any
    const profile = (Array.isArray(appt.profiles) ? appt.profiles[0] : appt.profiles) as any;
    const email = String(profile?.email || "").trim();
    const firstName = String(profile?.first_name || "").trim();
    const time = String(appt.appointment_time).substring(0, 5);
    const done = new Set(String(appt.week_reminder_channel || "").split("+").filter(Boolean));
    let missing = false;

    if (email && !done.has("email")) {
      try {
        await sendEmail(resendApiKey, from, [email], `Confirma tu cita del ${dayEs(appt.appointment_date)} | Piel Spa`,
          renderReminderEmail({
            week: true, firstName, date: appt.appointment_date, time,
            treatmentsEs: treatmentLabels(appt.service_type_ids, appt.service_type, "es"),
            token: String(appt.response_token),
          }),
          staffEmail || undefined);
        done.add("email");
        result.sent++;
      } catch (e) {
        console.error(`week reminder email ${appt.id}:`, (e as Error).message);
        result.errors.push(`correo: ${(e as Error).message}`);
        missing = true;
      }
    }
    if (useWhatsApp && profile?.phone && !done.has("whatsapp") && !done.has("whatsapp_failed") && !doNotContact.has(String(appt.patient_id))) {
      if (!templateReady) missing = true;
      else {
        const sent = await sendTemplate(adminClient, {
          template: "recordatorio_cita_semana",
          params: [firstName || "paciente", dayEs(appt.appointment_date), formatTime12h(time), placeFor(places, appt.location)],
          patientId: appt.patient_id,
          appointmentId: String(appt.id),
        });
        if (sent.ok) { done.add("whatsapp"); result.whatsapp++; }
        else {
          const detail = "detail" in sent && sent.detail ? sent.detail : sent.error;
          console.error(`week reminder whatsapp ${appt.id}:`, detail);
          result.errors.push(`whatsapp: ${detail}`);
          // Not retried: each try leaves a failed message in the chat.
          done.add("whatsapp_failed");
        }
      }
    }
    if (missing) result.failed++;
    else if (!done.size) { done.add("none"); result.no_contact++; }
    const { error: saveError } = await adminClient.from("appointments")
      .update({ week_reminder_channel: [...done].join("+") || null, ...(missing ? {} : { week_reminder_sent_at: new Date().toISOString() }) })
      .eq("id", appt.id);
    if (saveError) console.error(`week reminder save ${appt.id}:`, saveError.message);
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const { resendApiKey, from, staffEmail } = emailConfig();
  if (!supabaseUrl || !serviceRole || !resendApiKey) return jsonResponse({ error: "Missing required env vars" }, 500);
  const adminClient = createClient(supabaseUrl, serviceRole);

  const body = await req.json().catch(() => ({}));
  const forcedId = String(body?.appointment_id || "");
  if (forcedId) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: authData } = await adminClient.auth.getUser(token);
    if (!authData?.user) return jsonResponse({ error: "not_signed_in" }, 401);
    const { data: role } = await adminClient.from("staff_roles").select("role").eq("user_id", authData.user.id).maybeSingle();
    if (role?.role !== "admin") return jsonResponse({ error: "not_allowed" }, 403);
  } else {
    const hour = clinicHour();
    if (hour < SEND_FROM_HOUR || hour > SEND_UNTIL_HOUR) return jsonResponse({ ok: true, skipped: "outside_hours", hour });
  }

  const tomorrow = clinicDate(1);
  let dueQuery = adminClient
    .from("appointments")
    .select("id, patient_id, appointment_date, appointment_time, service_type, service_type_ids, status, location, response_token, created_at, whatsapp_reminder_at, reminder_channel, profiles(first_name, email, phone)")
    .eq("appointment_date", tomorrow)
    .neq("status", "cancelled");
  dueQuery = forcedId ? dueQuery.eq("id", forcedId) : dueQuery.is("reminder_sent_at", null);
  const { data: due, error } = await dueQuery;
  if (error) return jsonResponse({ error: error.message }, 500);
  // The texts say "mañana", so only tomorrow's appointments can be sent by hand.
  if (forcedId && !due?.length) return jsonResponse({ error: "not_tomorrow" }, 409);

  const result = { sent: 0, whatsapp: 0, no_contact: 0, skipped_recent: 0, failed: 0, errors: [] as string[] };
  const recentCutoff = Date.now() - SKIP_IF_BOOKED_WITHIN_HOURS * 3600000;
  const useWhatsApp = whatsappConnected();
  const places = await clinicPlaces(adminClient);
  const { data: flags } = await adminClient.from("patient_staff_flags").select("patient_id").eq("do_not_contact", true);
  const doNotContact = new Set((flags || []).map((f) => String(f.patient_id)));

  for (const appt of due || []) {
    // deno-lint-ignore no-explicit-any
    const profile = (Array.isArray(appt.profiles) ? appt.profiles[0] : appt.profiles) as any;
    const email = String(profile?.email || "").trim();
    const time = String(appt.appointment_time).substring(0, 5);
    const channels: string[] = [];
    let failed = false;
    let whatsappAt: string | null = null;
    // An earlier run already emailed it and only WhatsApp is left to retry.
    const alreadyEmailed = !forcedId && String(appt.reminder_channel || "").split("+").includes("email");

    if (!forcedId && appt.created_at && new Date(appt.created_at).getTime() > recentCutoff) {
      result.skipped_recent++;
      channels.push("skipped_recent");
    } else {
      if (alreadyEmailed) {
        channels.push("email");
      } else if (email) {
        try {
          await sendEmail(resendApiKey, from, [email], "Recordatorio: tu cita es mañana | Piel Spa",
            renderReminderEmail({
              firstName: String(profile?.first_name || "").trim(),
              date: appt.appointment_date,
              time,
              treatmentsEs: treatmentLabels(appt.service_type_ids, appt.service_type, "es"),
              token: String(appt.response_token),
            }),
            staffEmail || undefined);
          channels.push("email");
          result.sent++;
        } catch (e) {
          console.error(`reminder email ${appt.id}:`, (e as Error).message);
          result.errors.push(`correo: ${(e as Error).message}`);
          failed = true;
        }
      }
      // Skipped if the admin already sent it by hand from "Recordatorios de mañana".
      if (useWhatsApp && profile?.phone && (forcedId || !appt.whatsapp_reminder_at) && !doNotContact.has(String(appt.patient_id))) {
        const firstName = String(profile?.first_name || "").trim() || "paciente";
        const sent = await sendTemplate(adminClient, {
          template: "recordatorio_cita",
          params: [firstName, dayEs(appt.appointment_date), formatTime12h(time), placeFor(places, appt.location)],
          patientId: appt.patient_id,
          appointmentId: String(appt.id),
        });
        if (sent.ok) {
          channels.push("whatsapp");
          whatsappAt = new Date().toISOString();
          result.whatsapp++;
        } else {
          console.error(`reminder whatsapp ${appt.id}:`, sent.error, "detail" in sent ? sent.detail : "");
          result.errors.push(`whatsapp: ${"detail" in sent && sent.detail ? sent.detail : sent.error}`);
          failed = true;
        }
      }
      if (failed) {
        // Left unmarked, so the next hourly run tries again what didn't go out.
        result.failed++;
        if (channels.length) {
          await adminClient.from("appointments")
            .update({ reminder_channel: channels.join("+"), ...(whatsappAt ? { whatsapp_reminder_at: whatsappAt } : {}) })
            .eq("id", appt.id);
        }
        continue;
      }
      if (!channels.length) { channels.push("none"); result.no_contact++; }
    }

    await adminClient.from("appointments")
      .update({ reminder_sent_at: new Date().toISOString(), reminder_channel: channels.join("+"), ...(whatsappAt ? { whatsapp_reminder_at: whatsappAt } : {}) })
      .eq("id", appt.id);
  }

  const week = forcedId ? null : await sendWeekReminders({ adminClient, resendApiKey, from, staffEmail, places, doNotContact, useWhatsApp });
  return jsonResponse({ ok: true, date: tomorrow, ...result, ...(week ? { week } : {}) });
});
