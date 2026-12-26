// Clinical history of one patient (full screen): header with alerts, side
// summary, timeline of encounters and the floating action bar.
// Uses the globals of admin.html (currentPatientId, notesById, staffRole…).
// Styles: admin-history.css.

const INJECTABLE_SERVICE_CODES = ['NCTF', 'PDRN-SALMON', 'S-B5FE8FEF-D679-453C-934D-467EAE14696F']; // sold by session, not by syringe or vial
const HISTORY_FILTERS = [['all', 'Todo'], ['injectable', 'Inyectables'], ['photos', 'Con fotos'], ['due', 'Por cobrar']];
let historyFilter = 'all';
let historyOpenIds = new Set();   // encounters unfolded on screen
let historyRows = [];             // what loadNotes last built, newest first
let historyNotesRequest = 0;

// ---- Header ----
function renderHistoryHead({ email, phone, sex } = {}) {
    const words = String(currentPatientName || '').trim().split(/\s+/).filter(Boolean);
    const el = id => document.getElementById(id);
    el('history-avatar').innerText = [words[0], words.length > 1 ? words[words.length - 1] : ''].map(w => w?.[0] || '').join('').toUpperCase();
    el('history-patient-name').innerHTML = `${escapeHtml(words[0] || 'Paciente')} <em>${escapeHtml(words.slice(1).join(' '))}</em>`;
    const age = currentPatientDob ? calcAge(currentPatientDob) : '';
    const sexLabel = { female: 'Femenino', male: 'Masculino' }[sex] || sex;
    const parts = [[age !== '-' && age, sexLabel].filter(Boolean).join(' · '), phone && `📱 ${phone}`, email && `✉️ ${email}`].filter(Boolean);
    el('history-patient-contact').innerHTML = parts.map(p => `<span>${escapeHtml(p)}</span>`).join('') || '<span>Sin correo ni teléfono registrado</span>';
    el('history-whatsapp-btn').classList.toggle('hidden', !whatsappNumber(phone));
}

// Read-only view of what is set in "Datos y permisos".
function renderHistoryChips() {
    const checked = id => document.getElementById(id).checked;
    const promo = document.getElementById('marketing-consent-select').value;
    const chips = [
        checked('clinic-fs') && ['rose', '📍 Piel Spa'],
        checked('clinic-viva') && ['ok', '📍 Viva Skin'],
        checked('clinic-divine') && ['violet', '📍 Divine Bliss'],
        promo === 'yes' && ['ok', '✓ Acepta promociones'],
        promo === 'no' && ['', 'No acepta promociones'],
        document.getElementById('dnc-select').value === 'block' && ['bad', '⛔ No contactar'],
    ].filter(Boolean);
    document.getElementById('history-chips').innerHTML = chips.map(([kind, text]) => `<span class="h-chip ${kind}">${text}</span>`).join('');
}

// Clears everything of the previous patient before the new one loads.
function resetHistoryView() {
    historyFilter = 'all';
    historyOpenIds = new Set();
    historyRows = [];
    closeIntakeDrawer();
    toggleHistoryMenu(false);
    renderHistoryHead();
    document.getElementById('history-chips').innerHTML = '';
    document.getElementById('history-alerts').innerHTML = '';
    document.getElementById('history-appts').innerHTML = '';
    document.getElementById('history-last').innerHTML = '';
    document.getElementById('history-followups').classList.add('hidden');
    document.getElementById('history-intake-body').innerHTML = '<p class="h-sub">Cargando…</p>';
    document.getElementById('history-perms').open = false;
    document.getElementById('history-side').classList.remove('open');
    document.getElementById('history-side-toggle').setAttribute('aria-expanded', 'false');
    document.getElementById('history-pill').classList.remove('hide');
    document.getElementById('history-modal').scrollTop = 0;
}

// ---- Intake: alerts and side card (called by renderAdmissionSummary) ----
function renderHistoryIntake(data) {
    const extra = [];
    if (data?.glogau) extra.push(`Glogau ${data.glogau}`);
    if (data?.skin_type) extra.push(`Piel ${(ADM_SKIN_TYPE_LABELS_MAP[data.skin_type] || data.skin_type).toLowerCase()}`);
    document.getElementById('history-alerts').innerHTML = intakeAlerts()
        .concat(extra.map(text => ['', text]))
        .map(([kind, text]) => `<span class="h-chip ${kind}">${escapeHtml(text)}</span>`).join('');

    const done = !!data?.intake_completed_at;
    const chip = document.getElementById('history-intake-chip');
    chip.className = `h-chip ${done ? 'ok' : 'warn'}`;
    chip.innerText = done ? 'Completa' : data ? 'Incompleta' : 'Sin llenar';

    const body = document.getElementById('history-intake-body');
    if (!data) { body.innerHTML = '<p class="h-sub">El paciente todavía no ha llenado su historia de ingreso.</p>'; return; }
    const list = (options, ids, other) => [...admLabelsExcludingNone(options, ids), ...(Array.isArray(other) ? other : [])].join(', ');
    const none = done ? 'Ninguno' : '—';
    let otherSurgery = data.surgical_history_other;
    if (typeof otherSurgery === 'string') { try { otherSurgery = JSON.parse(otherSurgery); } catch (_) { otherSurgery = []; } }
    const surgeries = [
        ...admLabelsExcludingNone(ADM_SURGICAL_FACIAL, data.surgical_history_facial),
        ...admLabelsExcludingNone(ADM_SURGICAL_GENERAL, data.surgical_history_general),
        ...(Array.isArray(otherSurgery) && otherSurgery.length ? ['otras'] : []),
    ].join(', ');
    const rows = [
        ['Motivo', list(ADM_CONCERN_OPTIONS, data.consultation_reasons, data.consultation_reasons_other) || '—'],
        ['Antecedentes', list(ADM_MEDICAL_CONDITIONS, data.medical_conditions, data.medical_conditions_other) || none],
        ['Cirugías', surgeries || (done ? 'Ninguna' : '—')],
        ['Alergias', list(ADM_ALLERGY_OPTIONS, data.allergies, data.allergies_other) || (done ? 'Ninguna' : '—')],
        ['Anticoagulantes', list(ADM_BLOOD_THINNERS, data.blood_thinners) || none],
    ];
    const address = [data.address_line1 || data.address, data.address_line2, [data.city, data.state, data.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const contact = [data.emergency_contact_name, data.emergency_contact_relationship && `(${data.emergency_contact_relationship})`,
        data.emergency_contact_phone && `${data.emergency_contact_phone_country_code || ''} ${data.emergency_contact_phone}`].filter(Boolean).join(' ');
    const fold = (title, text) => `<details class="h-fold"><summary>${title}</summary><p>${escapeHtml(text)}</p></details>`;
    body.innerHTML = `<dl class="h-kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>
        ${fold('Contacto de emergencia', contact || 'Sin registrar')}
        ${fold('Dirección', address || 'Sin registrar')}
        ${done ? fold('Consentimiento y firma', `Firmado${data.signature_typed_name ? ` por ${data.signature_typed_name}` : ''}${data.signature_date ? ` el ${data.signature_date}` : ''}`) : ''}`;
}

function openIntakeDrawer(mode = 'summary') {
    setAdmissionMode(mode);
    document.getElementById('history-intake').classList.remove('hidden');
    document.getElementById('history-intake').scrollTop = 0;
    document.getElementById('history-intake-close').focus();
}
// What was typed stays; leaving the history asks about unsaved changes.
function closeIntakeDrawer() { document.getElementById('history-intake').classList.add('hidden'); }

// ---- Side summary that depends on the encounters ----
function renderHistorySide(followUps, checks) {
    const last = historyRows[0];
    const due = historyRows.filter(r => ['due', 'partial'].includes(r.state?.key));
    const owed = due.reduce((sum, r) => sum + r.owed, 0);
    document.getElementById('history-last').innerHTML = (last ? `
        <p class="h-label">Último tratamiento</p>
        <p class="h-strong">${escapeHtml(last.title)}</p>
        <p class="h-sub">${escapeHtml(formatVisitDate(last.note.visit_date))} · ${last.note.clinic === 'divine_bliss' ? 'Divine Bliss' : 'Piel Spa'}</p>`
        : '<p class="h-label">Último tratamiento</p><p class="h-sub">Todavía no tiene encuentros.</p>')
        + (owed > 0 ? `<div class="h-owed"><div><p class="h-label">Por cobrar${due.length > 1 ? ` · ${due.length} encuentros` : ''}</p><p class="h-money">${escapeHtml(formatAmount(owed))}</p></div>
            <button type="button" class="h-btn dark" onclick="chargeFromHistory()">Cobrar</button></div>` : '');
    document.getElementById('history-charge-btn').classList.toggle('hidden', staffRole !== 'admin' || !due.length);

    const today = localIsoDate();
    const lines = [
        ...checks.filter(w => w.status === 'scheduled').map(w => ['💬 WhatsApp «¿cómo te has sentido?»', `${formatDayShortEs(w.send_on)} · 11 AM`]),
        ...followUps.filter(f => f.contact_date >= today).sort((a, b) => a.contact_date.localeCompare(b.contact_date))
            .map(f => [`📅 Contactar${f.reason ? `: ${f.reason}` : ''}`, formatDayShortEs(f.contact_date)]),
    ];
    const card = document.getElementById('history-followups');
    card.classList.toggle('hidden', !lines.length);
    card.innerHTML = `<p class="h-label">Seguimiento</p>${lines.map(([what, when]) => `<div class="h-line"><span>${escapeHtml(what)}</span><span>${escapeHtml(when)}</span></div>`).join('')}`;
}

// One pending encounter is charged directly; with several, they are shown to pick.
function chargeFromHistory() {
    const due = historyRows.filter(r => ['due', 'partial'].includes(r.state?.key));
    if (due.length === 1) { chargeHistoryEncounter(due[0].note.id); return; }
    setHistoryFilter('due');
    document.getElementById('history-filters').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function chargeHistoryEncounter(id) {
    const row = historyRows.find(r => String(r.note.id) === String(id));
    if (row?.state?.key === 'partial') openPayBalance(row.note.id);
    else if (row) startCheckoutForEncounter(row.note.patient_id, row.note.id);
}

// ---- Timeline ----
function isInjectableEncounter(n) {
    const detail = n.procedures_detail && typeof n.procedures_detail === 'object' ? n.procedures_detail : {};
    return ['neuromodulators', 'fillers', 'biostimulators'].some(key => detail[key])
        || Object.entries(detail.catalog_services || {}).some(([code, line]) =>
            INJECTABLE_SERVICE_CODES.includes(code) || /jeringa|vial|unidad|\bml\b/i.test(line?.unit || ''));
}

async function loadNotes() {
    const container = document.getElementById('notes-container');
    const patientId = currentPatientId;
    const request = ++historyNotesRequest;
    if (!historyRows.length) container.innerHTML = '<p class="h-empty">Cargando historia clínica…</p>';

    const forPatient = (table, columns) => _supabase.from(table).select(columns).eq('patient_id', patientId);
    const [encounters, messages, followUps, checks] = await Promise.all([
        forPatient('clinical_history', '*').order('visit_date', { ascending: false }).order('visit_time', { ascending: false }),
        // What was already sent, shown on the encounter it was sent from.
        forPatient('patient_messages', 'id, subject, created_at, encounter_id').order('created_at', { ascending: false }),
        forPatient('follow_ups', 'encounter_id, contact_date, reason, reminder_sent_at'),
        forPatient('wellbeing_checks', 'encounter_id, send_on, status, sent_at, error'),
    ]);
    for (const { error } of [messages, followUps, checks]) if (error) console.error('Load history:', error.message);
    const data = encounters.data || [];
    const paid = await fetchEncounterPayments(data.map(n => n.id)) || new Map();
    if (request !== historyNotesRequest || patientId !== currentPatientId) return;
    if (encounters.error) {
        container.innerHTML = `<p class="h-empty">No se pudieron cargar los encuentros: ${escapeHtml(encounters.error.message)}</p>`;
        return;
    }

    notesById = Object.fromEntries(data.map(n => [n.id, n]));
    const byEncounter = rows => Object.fromEntries((rows || []).filter(r => r.encounter_id).map(r => [String(r.encounter_id), r]));
    const followUpOf = byEncounter(followUps.data), checkOf = byEncounter(checks.data);
    historyRows = data.map(n => {
        const info = paid.get(n.id);
        const state = staffRole === 'admin' ? encounterPayState(n, info) : null;
        return {
            note: n, state, title: encounterSummaryText(n) || 'Encuentro sin tratamientos anotados',
            owed: state?.key === 'partial' ? info.balance : state?.key === 'due' ? Number(n.amount) || 0 : 0,
            photos: [...normalizePhotoArray(n.photos), ...legacyPhotoUrls(n)],
            sent: (messages.data || []).filter(m => String(m.encounter_id) === String(n.id)),
            followUp: followUpOf[String(n.id)], check: checkOf[String(n.id)],
            injectable: isInjectableEncounter(n),
        };
    });
    // The latest visit starts unfolded.
    if (!historyOpenIds.size && data.length) historyOpenIds.add(String(data[0].id));
    document.getElementById('history-photos-btn').classList.toggle('hidden', !historyRows.some(r => r.photos.length));
    renderHistorySide(followUps.data || [], checks.data || []);
    renderTimeline();
}

const historyFilterMatch = { all: () => true, injectable: r => r.injectable, photos: r => r.photos.length, due: r => ['due', 'partial'].includes(r.state?.key) };

function setHistoryFilter(key) { historyFilter = key; renderTimeline(); }

function renderTimeline() {
    const filters = HISTORY_FILTERS.map(([key, label]) => [key, label, historyRows.filter(historyFilterMatch[key]).length]).filter(([key, , count]) => key === 'all' || count);
    if (!filters.some(([key]) => key === historyFilter)) historyFilter = 'all';
    document.getElementById('history-filters').innerHTML = filters.length > 1 ? filters.map(([key, label, count]) =>
        `<button type="button" onclick="setHistoryFilter('${key}')" aria-pressed="${key === historyFilter}">${label} <small>${count}</small></button>`).join('') : '';

    const container = document.getElementById('notes-container');
    if (!historyRows.length) {
        container.innerHTML = '<p class="h-empty">Este paciente todavía no tiene encuentros.<br>Crea el primero con «＋ Encuentro».</p>';
        return;
    }
    const thisYear = String(new Date().getFullYear());
    let year = thisYear;
    container.innerHTML = historyRows.filter(historyFilterMatch[historyFilter]).map(row => {
        const rowYear = String(row.note.visit_date || '').slice(0, 4);
        const divider = rowYear && rowYear !== year ? `<h5 class="h-year">${escapeHtml(rowYear)}</h5>` : '';
        if (rowYear) year = rowYear;
        return divider + encounterCardHtml(row);
    }).join('');
}

const PAY_CHIP = { paid: 'ok', partial: 'warn', due: 'warn', divine: 'violet', package: 'sky' };

// Products sold, supplies used and amounts changed by hand.
function historyStockHtml(n, block) {
    const detail = n.procedures_detail || {};
    const uses = Object.values(detail.supplies || {}).flat();
    const hand = [
        ...Object.values(detail.catalog_services || {}).filter(l => l.pricing?.list_unit_price != null && l.pricing.list_unit_price !== l.pricing.unit_price)
            .map(l => `${l.name}: precio regular ${formatAmount(l.pricing.list_unit_price)}, se cobró ${formatAmount(l.pricing.unit_price)}`),
        ...(detail.products || []).filter(l => l.mode === 'manual' && l.regular != null && Number(l.regular) !== Number(l.manual))
            .map(l => `${l.name}: precio regular ${formatAmount(l.regular)}, se cobró ${formatAmount(l.manual)}`),
        ...(detail.treatments_override ? [`Total de tratamientos: la suma era ${formatAmount(detail.treatments_override.from)}, quedó en ${formatAmount(detail.treatments_override.to)}`] : []),
    ];
    return (detail.products?.length ? block('Productos', detail.products.map(l => `<div class="h-line"><span>${escapeHtml(l.name)} · ${escapeHtml(l.qty)} <small>cobra ${escapeHtml(PAYEES[l.charged_by] || '—')}</small></span><span>${escapeHtml(formatAmount(l.amount))}</span></div>`).join('')) : '')
        + (uses.length ? block('Insumos usados', uses.map(u => `<div class="h-line"><span>${escapeHtml(u.name)}${u.lot ? ` <small>lote ${escapeHtml(u.lot)}</small>` : ''}</span><span>${escapeHtml(u.qty)} ${escapeHtml(u.unit || '')} · ${STOCK_SITES[u.location] || ''}</span></div>`).join('')) : '')
        + (hand.length ? `<div class="h-note"><b>✎ Monto modificado a mano</b> · ${hand.map(escapeHtml).join(' · ')}</div>` : '');
}

function encounterCardHtml({ note: n, state, title, photos, sent, followUp, check, owed }) {
    const id = escapeHtml(n.id), open = historyOpenIds.has(String(n.id));
    const date = n.visit_date ? new Date(`${n.visit_date}T12:00:00`) : null;
    const drafts = n.pending_recommendations || [];
    const checkText = !check ? '' : check.status === 'sent'
        ? `enviado el ${new Date(check.sent_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
        : ['failed', 'skipped'].includes(check.status) ? `no se envió (${check.error || 'error'})`
        : `programado para ${formatVisitDate(check.send_on)}, 11 AM`;
    const weightLoss = n.procedures_detail?.weight_loss;
    const weightText = weightLoss ? [weightLoss.dilution && `Dilución: ${weightLoss.dilution}`, weightLossMeasurementsText(weightLoss)].filter(Boolean).join(' · ') : '';
    const legacy = legacySoapHtml(n);
    const block = (label, html) => `<div class="h-block"><p class="h-label">${label}</p>${html}</div>`;
    const badges = [
        n.visit_time && escapeHtml(formatVisitTime(n.visit_time)),
        photos.length && `📷 ${photos.length}`,
        sent.length && '✓ recomendaciones',
        drafts.length && `✎ ${drafts.length} en borrador`,
        check && `💬 ${check.status === 'sent' ? 'enviado' : ['failed', 'skipped'].includes(check.status) ? 'no enviado' : 'programado'}`,
        followUp && '📅 recordatorio',
    ].filter(Boolean);
    const services = Object.values(n.procedures_detail?.catalog_services || {});

    return `<article class="h-enc ${open ? 'open' : ''}" data-id="${id}">
        <button type="button" class="h-enc-row" aria-expanded="${open}" onclick="toggleHistoryEncounter('${id}')">
            <span class="h-date"><b>${date ? date.getDate() : '—'}</b><span>${date ? date.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') : ''}</span></span>
            <span class="h-enc-main"><span class="h-enc-title">${escapeHtml(title)}</span>
                <span class="h-enc-sub"><span class="h-chip sm ${n.clinic === 'divine_bliss' ? 'violet' : 'rose'}">${n.clinic === 'divine_bliss' ? 'Divine Bliss' : 'Piel Spa'}</span>${badges.map(b => `<span>${b}</span>`).join('')}</span></span>
            <span class="h-enc-right"><span class="h-amount">${escapeHtml(formatAmount(n.amount) || '—')}</span>${state ? `<span class="h-chip sm ${PAY_CHIP[state.key] || ''}">${escapeHtml(state.key === 'paid' ? 'Pagado' : state.key === 'partial' ? `Saldo ${formatAmount(owed)}` : state.label)}</span>` : ''}<span class="h-chev" aria-hidden="true">▾</span></span>
        </button>
        <div class="h-enc-body">
            ${services.length ? block('Procedimientos', services.map(line => `<div class="h-line"><span>${escapeHtml(line.name || '')}${line.qty ? ` · ${escapeHtml(line.qty)} ${escapeHtml(Number(line.qty) === 1 ? line.unit || 'unidad' : pluralUnit(line.unit || 'unidad'))}` : ''}${line.package_id ? ' · paquete' : ''}</span><span>${line.package_id ? '' : escapeHtml(formatAmount(line.amount) || '')}</span></div>`).join('')) : ''}
            ${historyStockHtml(n, block)}
            ${weightText ? block('⚖️ Pérdida de peso · medidas', `<p>${escapeHtml(weightText)}</p>`) : ''}
            ${state?.key === 'paid' || state?.key === 'partial' ? block('Cobro', `<p>${escapeHtml(state.label)}</p>`) : ''}
            ${photos.length ? block(`Fotos (${photos.length})`, `<div class="h-photos">${photos.map(url => `<span class="relative inline-block ${photoHasDrawing(url) ? 'has-drawing' : ''}"><img src="${escapeHtml(url)}" class="photo-thumb" loading="lazy" onclick="openImageLightbox(this.getAttribute('src'))" alt="Foto del encuentro"></span>`).join('')}</div>`) : ''}
            ${n.notes ? block('Notas y seguimiento', `<p class="h-notes">${escapeHtml(n.notes)}</p>`) : ''}
            ${legacy ? `<details class="h-fold"><summary>Notas anteriores (SOAP)</summary><div class="space-y-2 mt-2">${legacy}</div></details>` : ''}
            ${drafts.length ? `<div class="h-note"><b>✎ ${drafts.length} recomendaci${drafts.length === 1 ? 'ón' : 'ones'} en borrador</b>, sin enviar: ${drafts.map(r => escapeHtml(r.title || 'Sin título')).join(', ')}</div>` : ''}
            ${check ? `<div class="h-note"><b>💬 WhatsApp «¿cómo te has sentido?»</b> · ${escapeHtml(checkText)}</div>` : ''}
            ${followUp ? `<div class="h-note"><b>📅 Contactar el ${escapeHtml(formatVisitDate(followUp.contact_date))}</b>${followUp.reason ? ` — ${escapeHtml(followUp.reason)}` : ''} · ${followUp.reminder_sent_at ? 'recordatorio enviado' : 'recordatorio pendiente'}</div>` : ''}
            ${sent.length ? block('Recomendaciones enviadas', sent.map(m => `<div class="h-line"><span>${escapeHtml(m.subject || 'Recomendación')}<small> · ${new Date(m.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span><button type="button" class="h-link bad" onclick="deleteSentMessage('${escapeHtml(m.id)}')">Borrar</button></div>`).join('')) : ''}
            <div class="h-actions">
                ${state?.key === 'due' || state?.key === 'partial' ? `<button type="button" class="h-btn dark" onclick="chargeHistoryEncounter('${id}')">Cobrar${state.key === 'partial' ? ' saldo' : ''} ${escapeHtml(formatAmount(owed))}</button>` : ''}
                <button type="button" class="h-btn" onclick="editNoteById('${id}')">Modificar</button>
                <button type="button" class="h-btn" onclick="sendRecommendationsFromHistory('${id}')">${drafts.length ? 'Revisar y enviar recomendaciones' : 'Enviar recomendaciones'}</button>
                <button type="button" class="h-link bad" onclick="deleteNote('${id}')">Eliminar</button>
            </div>
        </div>
    </article>`;
}

function toggleHistoryEncounter(id) {
    const card = document.querySelector(`.h-enc[data-id="${CSS.escape(id)}"]`);
    const open = card.classList.toggle('open');
    card.querySelector('.h-enc-row').setAttribute('aria-expanded', open);
    if (open) historyOpenIds.add(id); else historyOpenIds.delete(id);
}

async function sendRecommendationsFromHistory(id) {
    const note = notesById[id];
    if (!note) return;
    await toggleSoapForm(true, note);
    document.getElementById('enc-rec').scrollIntoView({ block: 'center' });
}

// ---- Floating bar and "Más" menu ----
function toggleHistoryMenu(open) {
    const menu = document.getElementById('history-menu');
    open ??= !menu.classList.contains('open');
    menu.classList.toggle('open', open);
    document.getElementById('history-more-btn').setAttribute('aria-expanded', open);
}
function openHistoryPhotos() {
    const row = historyRows.find(r => r.photos.length);
    if (row) openImageLightbox(row.photos[0]);
}
function toggleHistorySide(open) {
    const side = document.getElementById('history-side');
    document.getElementById('history-side-toggle').setAttribute('aria-expanded', side.classList.toggle('open', open));
}
function openHistoryPermissions() {
    toggleHistorySide(true);
    const box = document.getElementById('history-perms');
    box.open = true;
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

(() => {
    const screen = document.getElementById('history-modal');
    document.addEventListener('click', e => {
        if (!e.target.closest('#history-more-btn')) toggleHistoryMenu(false);
    });
    // The bar hides while reading down and comes back on the way up.
    let lastTop = 0;
    screen.addEventListener('scroll', () => {
        const top = screen.scrollTop, atEnd = top + screen.clientHeight >= screen.scrollHeight - 40;
        if (Math.abs(top - lastTop) < 6 && !atEnd) return;
        document.getElementById('history-pill').classList.toggle('hide', top > lastTop && top > 200 && !atEnd);
        lastTop = top;
    }, { passive: true });
    document.getElementById('history-perms').addEventListener('change', renderHistoryChips);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !document.getElementById('pv').classList.contains('hidden')) return;
        toggleHistoryMenu(false);
        closeIntakeDrawer();
    });
})();
