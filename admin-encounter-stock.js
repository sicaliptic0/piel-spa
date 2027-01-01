// Products sold and supplies used inside the encounter form (admin.html).
// Saved in clinical_history.procedures_detail:
//   products: [{ product_id, name, qty, pricing, amount, location, charged_by }]
//   supplies: { [service code]: [{ product_id, name, qty, unit, location, lot }] }
// Stock follows what physically left the shelf: a database trigger on clinical_history
// moves the difference when the encounter is saved, edited or deleted.
const STOCK_SITES = { piel_spa: 'NY', divine_bliss: 'NJ' };
const PAYEES = { piel_spa: 'Piel Spa', divine_bliss: 'Divine Bliss' };
const otherSite = site => site === 'divine_bliss' ? 'piel_spa' : 'divine_bliss';

// One product can have several rows in sale_products: one per place and lot.
const stockKey = p => [p.brand, p.name, p.size].map(v => String(v || '').trim().toLowerCase()).join('|');
const stockExpired = p => !!p.expires_on && p.expires_on < clinicDateIso(0);
const byExpiry = (a, b) => String(a.expires_on || '9999').localeCompare(String(b.expires_on || '9999'));

let encStockRows = [], encProducts = [], encSupplies = {}, encStockMoved = {}, encStockDrawn = '';

async function loadEncounterStock(encounterId, detail) {
    const [stock, moves] = await Promise.all([
        _supabase.from('sale_products').select('*').eq('active', true).order('brand').order('name'),
        encounterId ? _supabase.from('inventory_movements').select('product_id, qty').eq('encounter_id', String(encounterId)) : { data: [] },
    ]);
    encStockRows = stock.data || [];
    // What this encounter already took: it counts as available while editing.
    encStockMoved = {};
    (moves.data || []).forEach(m => { encStockMoved[m.product_id] = (encStockMoved[m.product_id] || 0) - Number(m.qty); });
    if (detail !== undefined) {
        encProducts = structuredClone(detail?.products || []).map(line => ({ ...line, key: stockKey(line) }));
        encSupplies = structuredClone(detail?.supplies || {});
    }
    encStockDrawn = '';
}

const encSite = () => document.getElementById('enc-clinic').value || 'piel_spa';
const stockRow = id => encStockRows.find(p => p.id === id);
const stockLeft = p => p ? Number(p.stock_qty) + (encStockMoved[p.id] || 0) : 0;
const stockAt = (key, site) => encStockRows.filter(p => p.location === site && stockKey(p) === key).reduce((sum, p) => sum + Math.max(0, stockLeft(p)), 0);
const productLabel = p => [p.brand, p.name, p.size].filter(Boolean).join(' · ');

function retailGroups() {
    const groups = new Map();
    encStockRows.filter(p => p.kind !== 'supply').forEach(p => { if (!groups.has(stockKey(p))) groups.set(stockKey(p), p); });
    return [...groups.entries()].map(([key, p]) => ({ key, ...p }));
}

// ---- Products ----
function toggleEncounterProduct(key) {
    const at = encProducts.findIndex(line => line.key === key);
    if (at >= 0) encProducts.splice(at, 1);
    else {
        const p = retailGroups().find(g => g.key === key);
        if (!p) return;
        const site = stockAt(key, encSite()) > 0 || !stockAt(key, otherSite(encSite())) ? encSite() : otherSite(encSite());
        encProducts.push({
            key, brand: p.brand, name: p.name, size: p.size, qty: 1, mode: 'regular', manual: null,
            regular: p.sale_price ?? p.suggested_price, promo: p.promo_price, location: site,
            // At Divine Bliss either one can charge it, so somebody has to say which.
            charged_by: encSite() === 'divine_bliss' ? null : 'piel_spa',
        });
    }
    soapDirty = true;
}

const productUnitPrice = line => line.mode === 'manual' ? line.manual : line.mode === 'promo' ? line.promo : line.regular;
const productAmount = line => productUnitPrice(line) == null ? null : roundTo(Number(productUnitPrice(line)) * line.qty, 2);
const encounterProductsTotal = () => roundTo(encProducts.reduce((sum, line) => sum + (productAmount(line) || 0), 0), 2);

// The oldest lot that has enough goes first.
function lotFor(key, site, qty) {
    const lots = encStockRows.filter(p => p.location === site && stockKey(p) === key).sort(byExpiry);
    return lots.find(p => !stockExpired(p) && stockLeft(p) >= qty) || lots.find(p => !stockExpired(p)) || lots[0] || null;
}

function getEncounterProducts() {
    return encProducts.map(({ key, ...line }) => ({ ...line, product_id: lotFor(key, line.location, line.qty)?.id || null, amount: productAmount({ key, ...line }) }));
}

function encounterProductsProblem() {
    for (const line of encProducts) {
        if (productAmount(line) == null) return `Indica el precio de ${line.name}.`;
        if (!line.charged_by) return `Elige quién cobra ${line.name}: Piel Spa o Divine Bliss.`;
    }
    return null;
}

const seg = (action, value, options, label) => `<div class="e-seg" role="group" aria-label="${escapeHtml(label)}">${options.map(([v, text]) =>
    `<button type="button" data-do="${action}" data-v="${v}" aria-pressed="${v === value}">${escapeHtml(text)}</button>`).join('')}</div>`;
const stepper = (qty, unit, label) => `<div class="e-stepper"><button type="button" data-do="step" data-v="-1" aria-label="Reducir cantidad">−</button>
    <input type="number" min="1" step="1" value="${escapeHtml(qty)}" data-do="qty" aria-label="${escapeHtml(label)}">
    <button type="button" data-do="step" data-v="1" aria-label="Aumentar cantidad">+</button>${unit ? `<span>${escapeHtml(unit)}</span>` : ''}</div>`;
const shortMoney = n => formatAmount(n).replace('.00', '');

function renderEncounterProducts() {
    document.getElementById('enc-product-lines').innerHTML = encProducts.map((line, i) => {
        const left = stockAt(line.key, line.location);
        return `<div class="e-line" data-product="${i}">
            <div class="e-line-name"><b>${escapeHtml(line.name)}</b><small>${escapeHtml([line.brand, line.size].filter(Boolean).join(' · '))}</small></div>
            <div class="e-line-controls">${stepper(line.qty, '', `Cantidad de ${line.name}`)}
                ${seg('mode', line.mode, [line.regular != null && ['regular', `Regular ${shortMoney(line.regular)}`], line.promo != null && ['promo', `Promo ${shortMoney(line.promo)}`], ['manual', 'Otro precio']].filter(Boolean), 'Precio')}
                ${line.mode === 'manual' ? `<label class="e-manual"><input type="text" inputmode="decimal" data-do="manual" placeholder="$ por unidad" aria-label="Precio por unidad" value="${escapeHtml(line.manual ?? '')}"></label>` : ''}</div>
            <span class="e-line-total">${productAmount(line) == null ? '—' : escapeHtml(formatAmount(productAmount(line)))}</span>
            <button type="button" class="e-remove" data-do="remove" aria-label="Quitar ${escapeHtml(line.name)}">✕</button>
            ${line.mode === 'manual' && line.manual != null && line.regular != null && Number(line.manual) !== Number(line.regular) ? `<p class="e-hand">✎ Este monto se modificó a mano · precio regular ${escapeHtml(formatAmount(line.regular))}</p>` : ''}
            <div class="e-line-extra">
                <span class="${line.charged_by ? '' : 'need'}">Lo cobra ${seg('payee', line.charged_by, Object.entries(PAYEES), 'Quién cobra')}</span>
                <span>Sale de ${seg('site', line.location, Object.entries(STOCK_SITES).map(([id, name]) => [id, `${name} · ${stockAt(line.key, id)}`]), 'De qué inventario sale')}</span>
                <span class="${line.qty > left ? 'e-bad' : ''}">${line.qty > left ? `Solo hay ${left} en ${STOCK_SITES[line.location]}: revisa el conteo` : `Quedarán ${left - line.qty}`}</span>
            </div></div>`;
    }).join('');
}

// ---- Supplies used in each treatment ----
const supplyRows = code => encStockRows.filter(p => p.kind && p.kind !== 'retail' && p.location === encSite() && (!code || (p.service_codes || []).includes(code)));
const serviceQty = row => Math.max(1, Math.round(Number(row.querySelector('[data-enc-service-qty]')?.value) || 1));

function pickSupply(code, id, qty, auto = false) {
    const p = stockRow(id);
    if (!p || (encSupplies[code] || []).some(use => use.product_id === id)) return;
    (encSupplies[code] ||= []).push({ product_id: id, brand: p.brand, name: p.name, size: p.size, unit: p.unit, location: p.location, lot: p.lot, expires_on: p.expires_on, qty, ...(auto ? { auto: true } : {}) });
    soapDirty = true;
}

// Only one possible product → chosen on its own; several → the staff taps the one used.
function syncEncounterSupplies(rows) {
    const editing = !!document.getElementById('edit-note-id').value;
    const codes = new Set(rows.map(row => row.dataset.encService));
    Object.keys(encSupplies).forEach(code => {
        if (!codes.has(code)) { delete encSupplies[code]; return; }
        if (!editing) encSupplies[code] = encSupplies[code].filter(use => use.location === encSite());
    });
    rows.forEach(row => {
        const code = row.dataset.encService, qty = serviceQty(row);
        (encSupplies[code] || []).forEach(use => { if (use.auto) use.qty = qty; });
        if (encSupplies[code]?.length || row.dataset.supplySeen === encSite() || editing) return;
        const usable = supplyRows(code).filter(p => !stockExpired(p) && stockLeft(p) > 0).sort(byExpiry);
        if (usable.length && new Set(usable.map(stockKey)).size === 1) { pickSupply(code, usable[0].id, qty, true); row.dataset.supplySeen = encSite(); }
    });
}

function supplyHtml(row) {
    const code = row.dataset.encService, uses = encSupplies[code] || [], site = encSite();
    const options = supplyRows(code).filter(p => !uses.some(use => use.product_id === p.id)).sort((a, b) => stockLeft(b) > 0 ? 1 : -1);
    const lines = uses.map((use, i) => {
        const left = stockLeft(stockRow(use.product_id)), bad = use.qty > left;
        const detail = [use.lot && `lote ${use.lot}`, use.expires_on && `vence ${use.expires_on.slice(5, 7)}/${use.expires_on.slice(0, 4)}`].filter(Boolean).join(' · ');
        return `<div class="e-use-line" data-use="${i}"><span class="e-use-name">${escapeHtml(use.name)}${detail ? ` <small>${escapeHtml(detail)}</small>` : ''}</span>
            ${stepper(use.qty, use.unit, `Cantidad usada de ${use.name}`)}
            <span class="e-use-left ${bad ? 'e-bad' : ''}">${STOCK_SITES[use.location]} ${left} → ${left - use.qty}</span>
            <button type="button" class="e-remove" data-do="remove" aria-label="Quitar ${escapeHtml(use.name)}">✕</button></div>`;
    }).join('');
    const chips = !uses.length ? options.map(p => {
        const left = stockLeft(p), expired = stockExpired(p), away = stockAt(stockKey(p), otherSite(site));
        const note = expired ? `vencido${away ? ` · ${away} en ${STOCK_SITES[otherSite(site)]}` : ''}` : left > 0 ? `quedan ${left}` : away ? `0 aquí · ${away} en ${STOCK_SITES[otherSite(site)]}` : 'agotado';
        return `<button type="button" class="e-use-chip" data-do="pick" data-v="${escapeHtml(p.id)}" ${expired || left <= 0 ? 'disabled' : ''}>${escapeHtml(p.name)} <small>${escapeHtml(note)}</small></button>`;
    }).join('') : '';
    const listed = new Set([...options.map(p => p.id), ...uses.map(use => use.product_id)]);
    const rest = supplyRows().filter(p => (uses.length ? !uses.some(use => use.product_id === p.id) : !listed.has(p.id)) && !stockExpired(p) && stockLeft(p) > 0);
    const more = rest.length ? `<select class="e-use-more" data-do="more" aria-label="Agregar otro insumo"><option value="">+ ${uses.length || chips ? 'Otro insumo' : 'Anotar insumo usado'}</option>${rest.map(p =>
        `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.lot ? ` · lote ${escapeHtml(p.lot)}` : ''} · quedan ${stockLeft(p)}</option>`).join('')}</select>` : '';
    return `${chips ? `<div class="e-use-pick"><span class="e-sub">¿Cuál usaste?</span>${chips}</div>` : ''}${lines}${more}`;
}

// Called after every change in the form; draws only when something here changed.
function refreshEncounterStock() {
    const rows = pickedServiceRows().filter(row => !row.catalogService.historical);
    syncEncounterSupplies(rows);
    const now = JSON.stringify([rows.map(row => row.dataset.encService), encSite(), encSupplies, encProducts, encStockRows.length]);
    if (now === encStockDrawn) return;
    encStockDrawn = now;
    const active = document.activeElement?.closest?.('[data-do]');
    const holder = active?.closest('[data-product], [data-use], .e-use');
    const spot = holder && [holder.dataset.product ?? '', holder.closest('[data-enc-service]')?.dataset.encService ?? '', holder.dataset.use ?? '', active.dataset.do, active.dataset.v ?? ''].join('~');
    rows.forEach(row => {
        let box = row.querySelector('.e-use');
        if (!box) { box = document.createElement('div'); box.className = 'e-use'; row.append(box); }
        box.innerHTML = supplyHtml(row);
    });
    renderEncounterProducts();
    if (spot) [...document.querySelectorAll('.e-lines [data-do]')].find(el => {
        const h = el.closest('[data-product], [data-use], .e-use');
        return [h.dataset.product ?? '', h.closest('[data-enc-service]')?.dataset.encService ?? '', h.dataset.use ?? '', el.dataset.do, el.dataset.v ?? ''].join('~') === spot;
    })?.focus({ preventScroll: true });
}

function onEncounterStockAction(el, value) {
    const action = el.dataset.do;
    const productEl = el.closest('[data-product]');
    if (productEl) {
        const at = Number(productEl.dataset.product), line = encProducts[at];
        if (action === 'remove') encProducts.splice(at, 1);
        else if (action === 'step') line.qty = Math.max(1, line.qty + Number(value));
        else if (action === 'qty') line.qty = Math.max(1, Math.round(Number(value)) || 1);
        else if (action === 'mode') { line.mode = value; if (value === 'manual') setTimeout(() => document.querySelector(`[data-product="${at}"] [data-do="manual"]`)?.focus(), 30); }
        else if (action === 'manual') line.manual = parseAmount(value) ?? null;
        else if (action === 'payee') line.charged_by = value;
        else if (action === 'site') line.location = value;
        if (action === 'remove') renderEncounterPicker();
    } else {
        const code = el.closest('[data-enc-service]').dataset.encService;
        const uses = encSupplies[code] || [], use = uses[Number(el.closest('[data-use]')?.dataset.use)];
        const row = encounterServiceRow(code);
        if (action === 'pick' || action === 'more') { if (value) pickSupply(code, value, action === 'pick' ? serviceQty(row) : 1, action === 'pick'); }
        else if (action === 'remove') { uses.splice(uses.indexOf(use), 1); row.dataset.supplySeen = encSite(); }
        else { delete use.auto; use.qty = action === 'step' ? Math.max(1, use.qty + Number(value)) : Math.max(1, Math.round(Number(value)) || 1); }
    }
    soapDirty = true;
    encStockDrawn = '';
    refreshEncounterView();
}

document.getElementById('soap-form').addEventListener('click', e => {
    const el = e.target.closest('.e-lines button[data-do]');
    if (el) onEncounterStockAction(el, el.dataset.v);
});
document.getElementById('soap-form').addEventListener('change', e => {
    if (e.target.matches('.e-lines :is(input, select)[data-do]')) onEncounterStockAction(e.target, e.target.value);
});

// ---- Saving ----
function encounterStockLines(detail) {
    return [
        ...(detail.products || []).filter(l => l.product_id).map(l => ({ product_id: l.product_id, qty: l.qty, kind: 'venta' })),
        ...Object.values(detail.supplies || {}).flat().map(l => ({ product_id: l.product_id, qty: l.qty, kind: 'uso' })),
    ];
}

// ---- Who charges what: products say it; treatments belong to the place of the visit ----
function encounterSplit(note) {
    const products = note.procedures_detail?.products || [];
    const sold = products.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
    const out = { piel_spa: 0, divine_bliss: 0 };
    out[note.clinic === 'divine_bliss' ? 'divine_bliss' : 'piel_spa'] += Math.max(0, (Number(note.amount) || 0) - sold);
    // A product nobody was chosen to charge yet counts for neither.
    products.forEach(line => { if (line.charged_by) out[line.charged_by] += Number(line.amount) || 0; });
    return { piel_spa: roundTo(out.piel_spa, 2), divine_bliss: roundTo(out.divine_bliss, 2) };
}

function openEncounterSplit() {
    return encounterSplit({
        clinic: encSite(), procedures_detail: { products: getEncounterProducts() },
        amount: (parseAmount(document.getElementById('enc-amount').value) || 0) + encounterProductsTotal(),
    });
}
