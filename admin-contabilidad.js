// Contabilidad (admin-only). Loaded by admin.html after its main script, so it uses
// _supabase, clinicDateIso and the admin's sign-in. Data lives in Supabase:
//   acct_expenses, acct_partner_movements, acct_income, acct_categories, acct_settings
//   payments (Cobros) for client income.
// Everything renders inside #accounting-view; handlers are exposed on window.Acc.
(function () {
    'use strict';
    const SOCIOS = ['Freddy', 'Samuel'];
    const ESTADOS = ['Pendiente', 'Parcial', 'Reembolsado', 'Aportado como capital', 'No aplica (pagó la LLC)', 'Sin dato'];
    // Capital fund: same kinds in the database plus capital_fund = true.
    const FUND_IN = 'Aporte al fondo de capital', FUND_OUT = 'Retiro del fondo de capital';
    const fundName = socio => `Fondo capital ${socio}`;
    const movLabel = m => !m.fondo ? m.tipo : m.tipo === 'Retiro de capital' ? FUND_OUT : FUND_IN;
    const DEBT_STATES = ['Deuda pendiente', 'Deuda pagada parcialmente', 'Deuda pagada'];
    const ALLOCATION_TYPES = ['Pago de tarjeta LLC', 'Pago de otra deuda', 'Reembolso a socio'];
    const FUND_SOURCES = ['Capital aportado', 'Ingresos de la LLC', 'Fondos de operación', 'Ganancias reservadas', 'Otro', 'Sin dato'];
    const PAGADORES = ['LLC', 'Freddy LLC', 'Samuel LLC', 'Freddy', 'Samuel', 'Ambos (50/50)', 'Otra persona', 'Sin dato'];
    const FIXED_PAYERS = PAGADORES.slice(0, 6);
    const LIBROS = ['LLC', 'NJ (fuera de la LLC)', 'Revisar'];
    const PAY_LABEL = { cash: 'Efectivo', transfer: 'Transferencia', zelle: 'Zelle', debit: 'Tarjeta de débito', credit: 'Tarjeta de crédito', cherry: 'Cherry', check: 'Cheque', other: 'Otro' };
    const VIEWS = [['panel', 'Panel'], ['resumen', 'Resumen'], ['gastos', 'Gastos'], ['fijos', 'Gastos fijos'], ['socios', 'Socios'], ['estado', 'Estado de cuenta'], ['ingresos', 'Ingresos'],
        ['impuestos', 'Impuestos'], ['conciliacion', 'Conciliación'], ['reportes', 'Reportes']];

    // ---------- state
    let db = null, view = 'resumen', built = false, loading = null;
    const sortState = { resumen: { k: 'mes', d: 1 } };
    const SHEETS = ['gastos', 'fijos', 'socios', 'ingresos', 'impuestos']; // full width, edited like a spreadsheet
    let conc = null;

    // ---------- helpers
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
    const money = n => (n < 0 ? '(' : '') + '$' + Math.abs(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (n < 0 ? ')' : '');
    const cell = n => `<td class="num ${n < -0.004 ? 'neg' : ''}">${Math.abs(n || 0) < 0.005 ? '<span class="opacity-30">–</span>' : money(n)}</td>`;
    const today = () => (typeof clinicDateIso === 'function' ? clinicDateIso(0) : new Date().toISOString().slice(0, 10));
    const amt = s => { const n = parseFloat(String(s ?? '').replace(/[$,\s]/g, '')); return isNaN(n) ? null : r2(n); };
    const fdate = d => d ? d.split('-').reverse().join('/') : '';
    const ym = d => (d || '').slice(0, 7);
    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const mesLabel = m => { const [y, mo] = m.split('-'); return MESES[+mo - 1].slice(0, 3) + ' ' + y; };
    const mesLargo = m => { const [y, mo] = m.split('-'); return MESES[+mo - 1] + ' de ' + y; };
    const share = (row, socio) => row === socio ? 1 : row === 'Ambos (50/50)' ? (socio === 'Freddy' ? db.cfg.share_freddy : db.cfg.share_samuel) : 0;
    const SHARE = s => s === 'Freddy' ? Number(db.cfg.share_freddy) : Number(db.cfg.share_samuel);
    const catTipo = c => (db.categorias.find(x => x.name === c) || {}).kind || 'Revisar';
    const refundRecorded = status => status === 'Reembolsado' || status === 'Parcial';
    const isPartial = status => status === 'Parcial' || status === 'Deuda pagada parcialmente';
    const paymentRecorded = status => refundRecorded(status) || DEBT_STATES.slice(1).includes(status);
    const refundAmount = g => g.estado === 'Reembolsado' || g.estado === 'Deuda pagada' ? g.monto : g.monto_reembolsado || 0;
    const companyPayer = payer => FIXED_PAYERS.slice(0, 3).includes(payer);
    const reembolsable = g => g.libro === 'LLC' && (g.estado === 'Pendiente' || refundRecorded(g.estado)) && !companyPayer(g.pagado_por);
    const paidFrom = g => [g.metodo_pago, g.cuenta, g.pagado_por].filter(Boolean).join(' · ');
    const refundFrom = g => [g.reembolsado_desde, g.origen_fondos].filter(Boolean).join(' · ');
    const isCard = m => m === 'Tarjeta de crédito' || m === 'Tarjeta de débito';
    function toast(msg) {
        let t = $('acc-toast');
        if (!t) { t = document.createElement('div'); t.id = 'acc-toast'; t.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#2A2330] text-white text-sm px-4 py-2 rounded-full z-[90] pointer-events-none'; t.style.transition = 'opacity .3s'; document.body.appendChild(t); }
        t.textContent = msg; t.style.opacity = 1; clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = 0, 2600);
    }
    const userId = async () => (await _supabase.auth.getUser()).data.user?.id || null;
    const payerLabel = payer => ['Freddy', 'Samuel'].includes(payer) ? payer + ' (personal)' : payer;
    const paymentMethodKey = label => Object.keys(PAY_LABEL).find(key => PAY_LABEL[key] === label) || (label ? 'other' : '');
    const findAccount = name => db.cuentas.find(account => account.name === name);

    function accountOptions(accounts, method, saved) {
        const list = accounts.filter(account => account.active && (!method || account.methods.includes(method)));
        return [...list.map(account => ({ v: account.name, t: account.name })),
            ...(saved && !list.some(account => account.name === saved) ? [{ v: saved, t: saved + ' (guardada)' }] : []),
            { v: '__otra', t: 'Otra…' }];
    }

    function fillCuentas(el, value, { method = '', onChange = () => {} } = {}) {
        fill(el, accountOptions(db.cuentas, method, value), 'Elige una cuenta o tarjeta');
        el.value = value || '';
        el.dataset.prev = el.value;
        el.onchange = () => {
            if (el.value !== '__otra') { el.dataset.prev = el.value; onChange(findAccount(el.value)); return; }
            el.value = el.dataset.prev;
            openAccountEditor(null, method, account => {
                fillCuentas(el, account.name, { method, onChange });
                onChange(account);
            });
        };
    }
    function fill(el, opts, first) { el.innerHTML = (first ? `<option value="">${first}</option>` : '') + opts.map(o => `<option value="${esc(o.v ?? o)}">${esc(o.t ?? o)}</option>`).join(''); }

    async function manageAccounts() {
        if (!db) await open();
        if (!db || document.getElementById('acc-accounts-dialog')) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'acc-accounts-dialog';
        dialog.className = 'acc';
        const renderAccounts = () => {
            dialog.innerHTML = `<div class="p-5 space-y-3">
              <div class="flex items-center justify-between gap-3"><h3 class="text-xl">Cuentas y métodos de pago</h3><button type="button" class="soft" data-close>Cerrar</button></div>
              <button type="button" class="abtn" data-account-add>+ Agregar cuenta o tarjeta</button>
              <ul class="divide-y">${db.cuentas.map((account, index) => `<li class="flex justify-between items-center gap-3 py-2">
                <div><strong>${esc(account.name)}</strong>${account.active ? '' : ' · Archivada'}
                  <div class="text-xs opacity-70">${esc([...account.methods.map(key => PAY_LABEL[key]), payerLabel(account.default_payer)].filter(Boolean).join(' · '))}</div></div>
                <button type="button" class="soft" data-account-index="${index}">Editar</button></li>`).join('')}</ul></div>`;
            dialog.querySelector('[data-close]').onclick = () => dialog.close();
            dialog.querySelector('[data-account-add]').onclick = () => openAccountEditor(null, '', renderAccounts);
            dialog.querySelectorAll('[data-account-index]').forEach(button => {
                button.onclick = () => openAccountEditor(db.cuentas[Number(button.dataset.accountIndex)], '', renderAccounts);
            });
        };
        renderAccounts();
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.showModal();
    }

    function openAccountEditor(account, method, onSave) {
        const dialog = document.createElement('dialog');
        dialog.className = 'acc';
        dialog.innerHTML = `<form class="p-5 space-y-3">
          <h3 class="text-xl">${account ? 'Editar cuenta o tarjeta' : 'Agregar cuenta o tarjeta'}</h3>
          <label class="lbl">Nombre<input name="name" maxlength="80" required ${account ? 'readonly' : ''}></label>
          <fieldset ${method ? 'hidden' : ''}><legend class="lbl">Métodos compatibles</legend>
            <div class="grid grid-cols-2 gap-1 text-sm">${Object.entries(PAY_LABEL).map(([key, label]) => `<label class="flex items-center gap-2">
              <input type="checkbox" name="methods" value="${key}" ${(account?.methods || [method]).includes(key) ? 'checked' : ''}>${esc(label)}</label>`).join('')}</div>
          </fieldset>
          <label class="lbl">Titular predeterminado<select name="payer"></select></label>
          <label class="lbl">Últimos cuatro dígitos (opcional)<input name="last_four" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off"></label>
          ${account ? '<label class="flex items-center gap-2 text-sm"><input type="checkbox" name="active"> Disponible para gastos nuevos</label>' : ''}
          <div class="flex justify-end gap-2"><button type="button" class="soft" data-close>Cancelar</button><button class="abtn" type="submit">Guardar</button></div>
        </form>`;
        const form = dialog.querySelector('form'), fields = form.elements;
        fields.name.value = account?.name || '';
        fields.last_four.value = account?.last_four || '';
        const allowed = account?.allowed_payers || [];
        fill(fields.payer, (allowed.length ? allowed : PAGADORES).map(payer => ({ v: payer, t: payerLabel(payer) })), allowed.length ? '' : 'Sin titular predeterminado');
        fields.payer.value = account?.default_payer || '';
        if (account) fields.active.checked = account.active;
        form.querySelector('[data-close]').onclick = () => dialog.close();
        form.onsubmit = async event => {
            event.preventDefault();
            const button = form.querySelector('[type="submit"]');
            if (button.disabled) return;
            const name = fields.name.value.trim();
            const methods = [...form.querySelectorAll('[name=methods]:checked')].map(field => field.value);
            if (!name || (!methods.length && (!account || fields.active.checked))) { alert('Escribe un nombre y elige al menos un método para una cuenta activa.'); return; }
            const details = { methods, default_payer: fields.payer.value || null, last_four: fields.last_four.value || null, active: account ? fields.active.checked : true };
            button.disabled = true;
            try {
                const table = _supabase.from('acct_accounts');
                const query = account ? table.update(details).eq('name', account.name) : table.insert({ ...details, name, created_by: await userId() });
                const { data, error } = await query.select('*').single();
                if (error) { alert(error.code === '23505' ? 'Ya existe una cuenta con ese nombre.' : 'No se pudo guardar la cuenta: ' + error.message); return; }
                db.cuentas = [...db.cuentas.filter(entry => entry.name !== data.name), data]
                    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
                dialog.close();
                onSave(data);
            } finally { button.disabled = false; }
        };
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.showModal();
    }

    // ---------- data
    const mapExpense = e => ({ id: e.id, fecha: e.spent_on, descripcion: e.description, proveedor: e.vendor || '', categoria: e.category, libro: e.ledger,
        monto: Number(e.amount), cuenta: e.account || '', pagado_por: e.paid_by, estado: e.reimb_status, fecha_reembolso: e.reimbursed_on, metodo_pago: e.payment_method, reembolsado_desde: e.reimbursed_from, origen_fondos: e.reimbursement_funds, monto_reembolsado: Number(e.reimbursed_amount || 0), nota: e.note || '',
        receipt: e.receipt_path, source: e.source, fijo: !!e.recurring_id });
    const mapMov = m => ({ id: m.id, fecha: m.moved_on, socio: m.partner, tipo: m.kind, fondo: !!m.capital_fund, monto: Number(m.amount), concepto: m.concept,
        confirmado: m.confirmed, nota: (m.note || '').replace(' [libro]', '').replace('[libro]', ''),
        destino: m.allocation_kind, asignado: Number(m.allocation_amount || 0), detalle: m.allocation_detail,
        metodo: m.payment_method, cuenta: m.receiving_account });
    const mapIncome = i => ({ id: 'inc:' + i.id, tabla: 'acct_income', fecha: i.received_on, cliente: i.client, servicio: i.service || '', categoria: i.category || '',
        metodo: i.method || '', cuenta: i.receiving_account || '', monto: i.amount == null ? null : Number(i.amount), impuesto: 0, recargo: 0, total: i.amount == null ? null : Number(i.amount),
        libro: i.ledger, nota: i.note || '', anulado: false });
    async function load() {
        const q = (p) => p.then(r => { if (r.error) throw r.error; return r.data || []; });
        const [cfg, cats, exp, mov, inc, pay, fijos, cuentas, services] = await Promise.all([
            q(_supabase.from('acct_settings').select('*').eq('id', 1)),
            q(_supabase.from('acct_categories').select('*').order('sort')),
            q(_supabase.from('acct_expenses').select('*').is('deleted_at', null).order('spent_on', { ascending: false }).limit(5000)),
            q(_supabase.from('acct_partner_movements').select('*').is('deleted_at', null)),
            q(_supabase.from('acct_income').select('*').is('deleted_at', null)),
            q(_supabase.from('payments').select('*, service:sale_services!payments_service_catalog_code_fkey(billing_code)').limit(5000)),
            q(_supabase.from('acct_recurring').select('*').order('description')),
            q(_supabase.from('acct_accounts').select('*').order('sort').order('name')),
            q(_supabase.from('sale_services').select('code,billing_code')),
        ]);
        const serviceCodes = new Map(services.map(service => [service.code, service.billing_code]));
        // ST-100 returns: the tab still works (with a note) before their migration is run.
        const st100 = await _supabase.from('acct_sales_tax_returns').select('*');
        db = {
            declaraciones: new Map((st100.data || []).map(d => [d.period_start.slice(0, 7), d])),
            sinDeclaraciones: !!st100.error,
            cfg: cfg[0] || { share_freddy: 0.5, share_samuel: 0.5, loan_rate: 0 },
            categorias: cats,
            fijos,
            cuentas,
            gastos: exp.map(mapExpense),
            movimientos: mov.map(mapMov),
            ingresos: [
                ...inc.map(mapIncome),
                ...pay.map(p => {
                    const servBase = r2(Number(p.amount) - Number(p.discount || 0)), prod = Number(p.product_amount || 0);
                    const packageLine = p.package_sessions ? [{
                        service_id: p.service_catalog_code,
                        name: p.service_short_name || p.category, category: p.category, unit: 'sesión', quantity: p.package_sessions,
                        unit_price: Number(p.package_unit_price), amount: Number(p.amount), discount: Number(p.discount || 0),
                    }] : [];
                    // Receipt and book use the short name saved with the payment; no codes or technical names.
                    const details = (p.service_lines?.length ? p.service_lines : packageLine).map(line => ({ ...line, name: line.short_name || line.name }));
                    return { id: 'pay:' + p.id, tabla: 'payments', pid: p.id, fecha: p.paid_on, cliente: p.patient_name,
                        servicio: [Number(p.amount) > 0 || !p.product_desc ? p.service_short_name || p.category : null, p.product_desc].filter(Boolean).join(' + ') || 'Cobro', detalle_servicios: details, descuento: Number(p.discount || 0), categoria: p.category || 'Sin categoría',
                        metodo: PAY_LABEL[p.method] || p.method, cuenta: p.receiving_account || '', monto: r2(servBase + prod), baseServ: servBase, baseProd: prod,
                        taxServ: Number(p.service_tax || 0) || (prod ? 0 : Number(p.tax || 0)), taxProd: Number(p.product_tax || 0), impuesto: Number(p.tax || 0),
                        recargo: Number(p.surcharge || 0), total: Number(p.total), comision: Number(p.processor_fee || 0), libro: p.ledger || 'LLC',
                        original: p.original_total, ajuste: p.original_total == null ? 0 : r2(Number(p.total) - Number(p.original_total)),
                        propina: Number(p.tip_amount || 0), checkout: p.checkout_id, conjunto: p.checkout_size > 1,
                        nota: p.notes || '', anulado: !!p.voided_at, conciliado: !!p.reconciled_at };
                }),
            ],
        };
    }
    async function refresh() { await load(); render(); }

    // ---------- calculations
    function months() {
        const set = new Set();
        [...db.gastos, ...db.ingresos, ...db.movimientos].forEach(x => x.fecha && set.add(ym(x.fecha)));
        set.add(today().slice(0, 7));
        const arr = [...set].sort(), out = [];
        let [y, m] = arr[0].split('-').map(Number); const [ly, lm] = arr[arr.length - 1].split('-').map(Number);
        while (y < ly || (y === ly && m <= lm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
        return out;
    }
    function socioMes(socio, m) {
        // aportes/retiros include the fund; fondoIn/fondoOut are the part that belongs to it.
        const r = { aportes: 0, retiros: 0, fondoIn: 0, fondoOut: 0, gastos: 0, reembolsos: 0, prestamos: 0, pagosPrestamo: 0, listaGastos: [], listaReemb: [], listaMov: [] };
        db.movimientos.filter(x => x.confirmado && ym(x.fecha) === m).forEach(x => {
            const f = share(x.socio, socio); if (!f) return;
            const v = x.monto * f; r.listaMov.push({ ...x, parte: v });
            if (x.tipo === 'Aporte de capital') r.aportes += v; else if (x.tipo === 'Retiro de capital') r.retiros += v;
            else if (x.tipo === 'Préstamo del socio') r.prestamos += v; else r.pagosPrestamo += v;
            if (x.fondo) { if (x.tipo === 'Aporte de capital') r.fondoIn += v; else r.fondoOut += v; }
        });
        db.gastos.forEach(g => {
            const f = share(g.pagado_por, socio); if (!f || !reembolsable(g)) return;
            if (ym(g.fecha) === m) { r.gastos += g.monto * f; r.listaGastos.push({ ...g, parte: g.monto * f }); }
            if (refundRecorded(g.estado) && ym(g.fecha_reembolso || g.fecha) === m) {
                const parte = refundAmount(g) * f;
                r.reembolsos += parte;
                r.listaReemb.push({ ...g, parte });
            }
        });
        return r;
    }
    function socioAcumulado(socio, hasta) {
        const acc = { capital: 0, fondo: 0, debe: 0, prestamo: 0 };
        months().filter(m => m <= hasta).forEach(m => { const r = socioMes(socio, m);
            acc.capital += r.aportes - r.retiros; acc.fondo += r.fondoIn - r.fondoOut; acc.debe += r.gastos - r.reembolsos; acc.prestamo += r.prestamos - r.pagosPrestamo; });
        return acc;
    }
    function llcMes(m) {
        const r = { mes: m, serv: 0, otros: 0, cv: 0, op: 0, act: 0, nod: 0, rev: 0 };
        db.ingresos.filter(i => !i.anulado && i.libro === 'LLC' && ym(i.fecha) === m).forEach(i => {
            if (i.categoria === 'Otro ingreso') r.otros += i.monto || 0; else r.serv += i.monto || 0;
            r.otros += (i.recargo || 0) + (i.ajuste || 0);
        });
        db.gastos.filter(g => g.libro === 'LLC' && ym(g.fecha) === m).forEach(g => {
            const t = catTipo(g.categoria), v = g.monto || 0;
            if (t === 'Costo de ventas') r.cv += v; else if (t === 'Gasto operativo') r.op += v; else if (t === 'Activo') r.act += v;
            else if (t === 'No deducible' || t === 'No es gasto') r.nod += v; else r.rev += v;
        });
        r.res = r.serv + r.otros - r.cv - r.op;
        return r;
    }

    // ---------- sorting
    function sortBy(t, k) { const s = sortState[t]; if (s.k === k) s.d = -s.d; else { s.k = k; s.d = (k === 'fecha' || k === 'mes' || k === 'inicio') ? -1 : 1; } render(); }
    function th(t, k, label, cls = '') {
        const s = sortState[t], on = s.k === k;
        return `<th class="sortable ${on ? 'sorted' : ''} ${cls}" onclick="Acc.sortBy('${t}','${k}')" title="Ordenar">${label}<span class="arr">${on ? (s.d > 0 ? '▲' : '▼') : '↕'}</span></th>`;
    }
    function sortList(t, list) {
        const { k, d } = sortState[t];
        return list.slice().sort((a, b) => {
            const x = a[k], y = b[k], ex = x == null || x === '', ey = y == null || y === '';
            if (ex || ey) return ex && ey ? 0 : ex ? 1 : -1;
            if (typeof x === 'number' && typeof y === 'number') return (x - y) * d;
            if (typeof x === 'boolean') return (x === y ? 0 : x ? -1 : 1) * d;
            return String(x).localeCompare(String(y), 'es', { numeric: true, sensitivity: 'base' }) * d;
        });
    }

    // ---------- shell
    const CSS = `
      .acc .card { background:#fff; border:1px solid #EDE1E7; border-radius:14px; box-shadow:0 1px 2px rgba(42,35,48,.04); }
      .acc .lbl { font-size:9px; text-transform:uppercase; letter-spacing:.1em; font-weight:700; color:#B76E88; }
      .acc .sub { padding:7px 14px; font-size:10px; text-transform:uppercase; letter-spacing:.12em; border-radius:99px; border:1px solid #EDE1E7; background:#fff; white-space:nowrap; }
      .acc .sub.on { background:#2A2330; color:#fff; border-color:#2A2330; font-weight:700; }
      .acc .abtn { background:#2A2330; color:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.12em; font-weight:700; padding:9px 18px; border-radius:99px; }
      .acc .abtn:hover { background:#1D1822; } .acc .abtn.rose { background:#B76E88; } .acc .abtn.rose:hover { background:#9C5570; }
      .acc .soft { border:1px solid #EDE1E7; background:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.1em; font-weight:600; padding:8px 14px; border-radius:99px; }
      .acc .soft:hover { border-color:#B76E88; color:#B76E88; }
      .acc .badge { font-size:9px; padding:2px 8px; border-radius:99px; text-transform:uppercase; font-weight:700; white-space:nowrap; }
      .acc .b-pend { background:#FEF3C7; color:#92400E; } .acc .b-ok { background:#D1FAE5; color:#065F46; } .acc .b-cap { background:#E0E7FF; color:#3730A3; }
      .acc .b-llc { background:#EDE1E7; color:#2A2330; } .acc .b-sd { background:#FEE2E2; color:#991B1B; } .acc .b-nj { background:#E0F0EA; color:#065F46; }
      .acc table.t { width:100%; font-size:13px; border-collapse:collapse; }
      .acc table.t th { text-align:left; font-size:9px; text-transform:uppercase; letter-spacing:.1em; color:#8A7F8F; font-weight:700; padding:8px 10px; border-bottom:1px solid #EDE1E7; background:#FDFBFC; position:sticky; top:0; z-index:1; white-space:nowrap; }
      .acc table.t th.sortable { cursor:pointer; user-select:none; } .acc table.t th.sortable:hover, .acc table.t th.sorted { color:#B76E88; }
      .acc table.t th .arr { display:inline-block; width:10px; margin-left:3px; opacity:.35; } .acc table.t th.sorted .arr { opacity:1; }
      .acc table.t td { padding:8px 10px; border-bottom:1px solid #F4EDF1; vertical-align:top; }
      .acc table.t tbody tr:hover td { background:#FDF7FA; }
      .acc .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; } .acc th.num { text-align:right; } .acc .neg { color:#9B2C2C; }
      .acc .stmt-line { display:flex; justify-content:space-between; gap:12px; padding:6px 0; border-bottom:1px dashed #EDE1E7; font-size:14px; }
      .acc .stmt-line.total { border-bottom:none; border-top:2px solid #2A2330; font-weight:700; padding-top:8px; }
      dialog.acc { border:none; border-radius:16px; padding:0; width:min(560px, calc(100vw - 32px)); }
      dialog.acc::backdrop { background:rgba(42,35,48,.35); }
      /* Only the "Pendiente" status is red, same as the Google Sheet */
      .acc .badge.b-pendr { background:#F8D4D4; color:#7A1F1F; }
      .acc .fab { position:fixed; right:16px; bottom:calc(16px + env(safe-area-inset-bottom)); z-index:40; width:56px; height:56px; border-radius:99px; background:#B76E88; color:#fff; font-size:30px; line-height:56px; text-align:center; box-shadow:0 6px 16px rgba(42,35,48,.25); }
      @media (max-width: 767px) {
        .acc input, .acc select, .acc textarea { font-size:16px !important; }   /* iOS zooms in on smaller text */
        dialog.acc { width:100vw; max-width:100vw; height:100dvh; max-height:100dvh; margin:0; border-radius:0; }
        dialog.acc .dlg-actions { position:sticky; bottom:0; background:#fff; padding:12px 0 calc(12px + env(safe-area-inset-bottom)); border-top:1px solid #EDE1E7; }
      }
      @media print { body.acc-printing * { visibility:hidden !important; } body.acc-printing .acc-print, body.acc-printing .acc-print * { visibility:visible !important; }
        body.acc-printing .acc-print { position:absolute; left:0; top:0; width:100%; border:none; box-shadow:none; } body.acc-printing { height:auto !important; overflow:visible !important; }
        body.acc-printing .acc-print table.t th { position:static; } .acc-nobreak { break-inside:avoid; } }`;
    function build() {
        if (built) return; built = true;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const root = $('accounting-view'); root.classList.add('acc');
        root.innerHTML = `<div class="max-w-6xl mx-auto">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div class="flex gap-2 overflow-x-auto pb-1" id="acc-tabs">${VIEWS.map(([v, t]) => `<button class="sub" data-v="${v}">${t}</button>`).join('')}</div>
            <div class="flex gap-2 max-w-full overflow-x-auto md:flex-wrap [&>*]:shrink-0"><button class="soft" onclick="Acc.openSheets()">Google Sheets</button><button class="soft" onclick="Acc.openIphone()">iPhone</button><button class="soft" onclick="Acc.manageAccounts()">Cuentas y métodos de pago</button><button class="abtn" onclick="Acc.openMov()">+ Aporte de socio</button><button class="abtn rose hidden md:inline-block" onclick="Acc.openGasto()">+ Nuevo gasto</button></div>
          </div>
          <div id="acc-body" class="pb-20 md:pb-0"><p class="text-sm opacity-50 text-center py-10">Cargando…</p></div>
          <button class="fab md:hidden" onclick="Acc.openGasto()" aria-label="Nuevo gasto">+</button></div>`;
        root.querySelectorAll('#acc-tabs .sub').forEach(b => b.onclick = () => { view = b.dataset.v; try { localStorage.setItem('acc-view', view); } catch (e) {} render(); });
        try { view = localStorage.getItem('acc-view') || 'panel'; } catch (e) {}
        if (!VIEWS.some(v => v[0] === view)) view = 'panel';
        document.body.insertAdjacentHTML('beforeend', DIALOGS);
        $('acc-g-form').addEventListener('submit', saveGasto);
        $('acc-m-form').addEventListener('submit', saveMov);
    }

    async function open() {
        build();
        // Fixed monthly expenses whose day has arrived are created before loading.
        if (!loading) loading = _supabase.rpc('acct_generate_recurring').then(() => refresh(), () => refresh()).catch(err => {
            $('acc-body').innerHTML = `<p class="text-sm text-red-500 text-center py-8">${esc(/acct_|schema cache/i.test(err.message || '') ? 'Falta correr el SQL de supabase/migrations/20261121_accounting.sql.' : 'No se pudo cargar: ' + err.message)}</p>`;
        }).finally(() => { loading = null; });
        return loading;
    }

    function render() {
        if (!db) return;
        document.querySelectorAll('#acc-tabs .sub').forEach(b => b.classList.toggle('on', b.dataset.v === view));
        const body = $('acc-body');
        body.parentElement.classList.toggle('max-w-6xl', !SHEETS.includes(view));
        ({ panel: viewPanel, fijos: viewFijos, resumen: viewResumen, gastos: viewGastos, socios: viewSocios, estado: viewEstado, ingresos: viewIngresos,
            impuestos: viewImpuestos, conciliacion: viewConciliacion, reportes: viewReportes })[view](body);
    }

    // ---------- Resumen
    function viewResumen(body) {
        const rows = months().map(llcMes);
        const tot = rows.reduce((t, r) => { ['serv', 'otros', 'cv', 'op', 'act', 'nod', 'rev', 'res'].forEach(k => t[k] = (t[k] || 0) + r[k]); return t; }, {});
        const line = r => `${cell(r.serv)}${cell(r.otros)}${cell(r.cv)}${cell(r.op)}${cell(r.res)}${cell(r.act)}${cell(r.nod)}${cell(r.rev)}`;
        const last = months().slice(-1)[0];
        const debe = SOCIOS.reduce((s, x) => s + socioAcumulado(x, last).debe, 0);
        const sinDato = db.gastos.filter(g => g.libro === 'LLC' && g.estado === 'Sin dato').reduce((s, g) => s + g.monto, 0);
        const k = [['Ingresos LLC', money(tot.serv + tot.otros), 'Servicios, recargos y otros'], ['Resultado', money(tot.res), 'Antes de depreciación'],
            ['La LLC debe a socios', money(debe), 'Reembolsos pendientes'], ['Por aclarar', money(sinDato), 'Gastos con estado "Sin dato"']];
        body.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">${k.map(([a, b, c]) => `<div class="card p-4"><p class="lbl">${a}</p><p class="text-2xl font-semibold mt-1 ${b.startsWith('(') ? 'neg' : ''}">${b}</p><p class="text-[11px] opacity-60">${c}</p></div>`).join('')}</div>
          <div class="card overflow-hidden"><div class="px-5 pt-4 pb-2 flex flex-wrap items-baseline justify-between gap-2"><h3 class="text-2xl italic">Resultado mensual de la LLC</h3><p class="text-xs opacity-60">Antes de depreciación. Toca un encabezado para ordenar.</p></div>
          <div class="overflow-x-auto"><table class="t"><thead><tr>${th('resumen', 'mes', 'Mes')}${th('resumen', 'serv', 'Servicios', 'num')}${th('resumen', 'otros', 'Otros ingresos', 'num')}${th('resumen', 'cv', 'Costo de ventas', 'num')}${th('resumen', 'op', 'Gastos operativos', 'num')}${th('resumen', 'res', 'Resultado', 'num')}${th('resumen', 'act', 'Equipo (activo)', 'num')}${th('resumen', 'nod', 'No deducible', 'num')}${th('resumen', 'rev', 'Por revisar', 'num')}</tr></thead>
          <tbody>${sortList('resumen', rows).map(r => `<tr><td class="whitespace-nowrap">${mesLabel(r.mes)}</td>${line(r)}</tr>`).join('')}</tbody>
          <tfoot><tr class="font-bold"><td>Total</td>${line(tot)}</tr></tfoot></table></div></div>`;
    }

    // ---------- Gastos
    // A row changed in the database, and how to put it back.
    async function putRow(table, id, row, target, map, before) {
        const send = async values => {
            const { data, error } = await _supabase.from(table).update(values).eq('id', id).select('*').single();
            if (error) throw new Error(error.message);
            Object.assign(target, map(data));
        };
        const changed = Object.fromEntries(Object.entries(row).filter(([key, value]) => (value ?? null) !== (before[key] ?? null)));
        if (!Object.keys(changed).length) return null;
        await send(changed);
        return () => send(before);
    }
    async function addRow(table, row, list, map) {
        const { data, error } = await _supabase.from(table).insert({ ...row, created_by: await userId() }).select('*').single();
        if (error) throw new Error(error.message);
        const saved = map(data);
        db[list].push(saved);
        return { row: saved, undo: () => hideRow(table, data.id, saved, list) };
    }
    // Deleted rows stay in the database with a date, so they can come back.
    async function hideRow(table, id, row, list) {
        const mark = async deleted_at => { const { error } = await _supabase.from(table).update({ deleted_at }).eq('id', id); if (error) throw new Error(error.message); };
        await mark(new Date().toISOString());
        db[list] = db[list].filter(x => x !== row);
        return async () => { await mark(null); db[list].push(row); };
    }
    const accountNames = row => db.cuentas.filter(a => a.active || a.name === row?.cuenta || a.name === row?.account).map(a => a.name);
    const byDate = (a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''));
    const monthOptions = () => months().slice().reverse().map(m => ({ v: m, t: mesLabel(m) }));

    // Which statuses an expense can have, and the one it starts with, depending on who paid. Used by the form and the sheet.
    const tracksDebt = (payer, ledger) => companyPayer(payer) && ledger === 'LLC';
    const settlementOptions = (payer, ledger) => companyPayer(payer)
        ? [...(tracksDebt(payer, ledger) ? DEBT_STATES : []), 'No aplica (pagó la LLC)', 'Sin dato']
        : ESTADOS.filter(status => status !== 'No aplica (pagó la LLC)');
    function settlementDefault(payer, ledger, methodLabel, accountName) {
        if (!companyPayer(payer)) return 'Pendiente';
        const method = paymentMethodKey(methodLabel);
        const credit = method === 'credit' || !method && findAccount(accountName)?.methods.includes('credit');
        return tracksDebt(payer, ledger) && credit ? DEBT_STATES[0] : 'No aplica (pagó la LLC)';
    }
    const expenseDb = g => ({ spent_on: g.fecha, amount: g.monto, description: g.descripcion, vendor: g.proveedor || null, category: g.categoria, account: g.cuenta || null,
        paid_by: g.pagado_por, reimb_status: g.estado, payment_method: g.metodo_pago || null, reimbursed_on: g.fecha_reembolso || null,
        reimbursed_amount: isPartial(g.estado) ? g.monto_reembolsado || null : null, reimbursed_from: g.reembolsado_desde || null,
        reimbursement_funds: g.origen_fondos || null, ledger: g.libro, note: g.nota || null });
    // The rest of the expense after changing some of its cells. Returns null if the person cancels.
    async function settleExpense(prev, patch, { ask } = {}) {
        const g = { ...prev, ...patch }, has = key => key in patch, account = findAccount(g.cuenta);
        if (has('cuenta') && account) {
            if (!has('pagado_por') && account.default_payer) g.pagado_por = account.default_payer;
            if (!has('metodo_pago') && !['other', ...account.methods].includes(paymentMethodKey(g.metodo_pago))) g.metodo_pago = account.methods.length === 1 ? PAY_LABEL[account.methods[0]] : '';
        } else if (has('metodo_pago') && g.metodo_pago && account && !account.methods.includes(paymentMethodKey(g.metodo_pago))) {
            throw new Error(`«${account.name}» no usa ${g.metodo_pago}. Cambia primero la cuenta.`);
        }
        const payer = g.pagado_por, options = settlementOptions(payer, g.libro);
        if (has('pagado_por') && account?.allowed_payers?.length && !account.allowed_payers.includes(payer)) throw new Error(`«${account.name}» solo puede ser de ${account.allowed_payers.join(' o ')}.`);
        if (has('estado')) {
            if (!options.includes(g.estado)) throw new Error(`Si pagó ${payer}, el estado puede ser: ${options.join(', ')}.`);
        } else if (payer !== prev.pagado_por || has('cuenta') || !options.includes(g.estado) && (has('libro') || has('metodo_pago'))) {
            if (paymentRecorded(g.estado)) { if (!options.includes(g.estado)) throw new Error(`Este gasto ya está en «${g.estado}». Cambia primero su estado.`); }
            else if (payer !== prev.pagado_por || !options.includes(g.estado) || g.estado !== 'Aportado como capital') g.estado = settlementDefault(payer, g.libro, g.metodo_pago, g.cuenta);
        }
        if (!paymentRecorded(g.estado)) return Object.assign(g, { fecha_reembolso: null, reembolsado_desde: null, origen_fondos: null, monto_reembolsado: 0 });
        const partial = isPartial(g.estado), debt = DEBT_STATES.includes(g.estado);
        if (has('estado') && ask) {
            const answer = await Hoja.ask(g.estado, [
                { key: 'fecha_reembolso', label: 'Fecha del pago', type: 'date', required: true, value: g.fecha_reembolso || today() },
                ...(partial ? [{ key: 'monto_reembolsado', label: `Monto pagado, de ${money(g.monto)}`, type: 'money', required: true, value: g.monto_reembolsado || '' }] : []),
                { key: 'reembolsado_desde', label: 'Pagado desde (cuenta o medio)', type: 'text', value: g.reembolsado_desde || '' },
                { key: 'origen_fondos', label: 'Origen de los fondos', type: 'select', options: FUND_SOURCES, required: debt, value: g.origen_fondos || '' },
            ]);
            if (!answer) return null;
            Object.assign(g, answer);
        }
        if (!partial) g.monto_reembolsado = 0;
        if (!g.fecha_reembolso && has('estado') && g.estado === 'Reembolsado') g.fecha_reembolso = today();
        if ((partial || debt) && !g.fecha_reembolso) throw new Error('Falta la fecha del pago.');
        if (partial && !(g.monto_reembolsado > 0 && g.monto_reembolsado < g.monto)) throw new Error('El monto pagado debe ser mayor que cero y menor que el gasto.');
        if (debt && !g.origen_fondos) throw new Error('Falta el origen de los fondos.');
        return g;
    }
    async function saveExpense(g, patch, context) {
        const next = await settleExpense(g, patch, context);
        return next && putRow('acct_expenses', g.id, expenseDb(next), g, mapExpense, expenseDb(g));
    }
    const paidOnly = g => paymentRecorded(g.estado) ? '' : 'Primero cambia el Estado a Reembolsado, Parcial o Deuda pagada.';
    async function attachReceipt(g) {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = 'image/*,application/pdf';
        input.onchange = async () => {
            try {
                const path = await uploadReceipt(input.files[0]);
                const { data, error } = await _supabase.from('acct_expenses').update({ receipt_path: path }).eq('id', g.id).select('*').single();
                if (error) throw error;
                Object.assign(g, mapExpense(data)); render(); toast('Recibo guardado.');
            } catch (error) { alert('No se pudo guardar el recibo: ' + error.message); }
        };
        input.click();
    }
    function viewGastos(body) {
        Hoja.table(body, {
            id: 'gastos', label: 'Gastos', search: 'Buscar gasto o proveedor', newLabel: 'Gasto', newText: 'Escribe un gasto…',
            rows: () => db.gastos, key: g => g.id, sorter: byDate, settle: settleExpense, save: saveExpense,
            blank: filters => ({ fecha: today(), libro: 'LLC', pagado_por: 'LLC', estado: 'No aplica (pagó la LLC)', categoria: filters.cat || '', descripcion: '', proveedor: '', cuenta: '', metodo_pago: '', monto_reembolsado: 0, nota: '' }),
            create: g => addRow('acct_expenses', { ...expenseDb(g), source: 'admin' }, 'gastos', mapExpense),
            columns: [
                { key: 'descripcion', label: 'Gasto', required: true },
                { key: 'fecha', label: 'Fecha', type: 'date', today: true, required: true },
                { key: 'monto', label: 'Monto', type: 'money', required: true, total: true },
                { key: 'categoria', label: 'Categoría', type: 'select', required: true, options: () => db.categorias.map(c => c.name), tone: g => g.categoria === 'Revisar' ? 'low' : '' },
                { key: 'cuenta', label: 'Cuenta o tarjeta', type: 'select', options: accountNames },
                { key: 'pagado_por', label: 'Quién pagó', type: 'select', required: true, options: g => (findAccount(g?.cuenta)?.allowed_payers?.length ? findAccount(g.cuenta).allowed_payers : PAGADORES).map(p => ({ v: p, t: payerLabel(p) })) },
                { key: 'estado', label: 'Estado', type: 'select', required: true, options: g => settlementOptions(g?.pagado_por || 'LLC', g?.libro || 'LLC'),
                    tone: g => ['Pendiente', 'Parcial', 'Deuda pendiente', 'Deuda pagada parcialmente', 'Sin dato'].includes(g.estado) ? 'old' : ['Reembolsado', 'Deuda pagada'].includes(g.estado) ? 'ok' : '' },
                { key: 'proveedor', label: 'Proveedor', list: () => db.gastos.map(g => g.proveedor) },
                { key: 'metodo_pago', label: 'Método', type: 'select', options: Object.values(PAY_LABEL).filter(m => m !== 'Otro') },
                { key: 'receipt', label: 'Recibo', type: 'link', get: g => g.draft ? '' : g.receipt ? 'Ver' : 'Adjuntar', open: g => g.receipt ? verRecibo(g.id) : attachReceipt(g) },
                { key: 'nota', label: 'Nota' },
                { key: 'fecha_reembolso', label: 'Fecha de pago', type: 'date', today: true, ro: paidOnly },
                { key: 'monto_reembolsado', label: 'Pagado', type: 'money', get: g => paymentRecorded(g.estado) ? refundAmount(g) : null, ro: g => isPartial(g.estado) ? '' : 'Solo se escribe cuando el estado es parcial.' },
                { key: 'reembolsado_desde', label: 'Pagado desde', ro: paidOnly, list: () => db.cuentas.map(a => a.name) },
                { key: 'origen_fondos', label: 'Origen de fondos', type: 'select', options: FUND_SOURCES, ro: paidOnly },
                { key: 'libro', label: 'Libro', type: 'select', required: true, options: LIBROS },
                { key: 'origen', label: 'Registrado', ro: true, hide: true, get: g => g.fijo ? 'Gasto fijo' : ({ telefono: 'iPhone', cobros: 'Cobros', libro: 'Libro anterior' })[g.source] || 'Aquí' },
            ],
            filters: [
                { key: 'mes', label: 'Todos los meses', options: monthOptions, test: (g, v) => !v || ym(g.fecha) === v },
                { key: 'cat', label: 'Todas las categorías', options: () => db.categorias.map(c => c.name), test: (g, v) => !v || g.categoria === v },
                { key: 'pag', label: 'Pagó cualquiera', options: PAGADORES, test: (g, v) => !v || g.pagado_por === v },
                { key: 'est', label: 'Todos los estados', options: [...ESTADOS, ...DEBT_STATES], test: (g, v) => !v || g.estado === v },
            ],
            info: list => {
                const pend = list.filter(g => reembolsable(g) && ['Pendiente', 'Parcial'].includes(g.estado)).reduce((s, g) => s + g.monto - refundAmount(g), 0);
                const debt = list.filter(g => DEBT_STATES.slice(0, 2).includes(g.estado)).reduce((s, g) => s + g.monto - refundAmount(g), 0);
                return [`${list.length} gastos`, `Por reembolsar a socios ${money(pend)}`, `Deuda de la LLC ${money(debt)}`];
            },
            actions: [
                { label: 'Abrir ficha', need: 'row', run: ({ row }) => openGasto(row.id) },
                { label: 'Marcar reembolsado', need: 'rows', run: context => settleMany(context, 'Reembolsado') },
                { label: 'Pasar a capital', need: 'rows', run: context => settleMany(context, 'Aportado como capital') },
                { label: 'Eliminar', need: 'rows', run: ({ rows, saveMany, clear }) => {
                    if (confirm(rows.length === 1 ? `¿Eliminar «${rows[0].descripcion}»? Deja de contar en los totales.` : `¿Eliminar ${rows.length} gastos? Dejan de contar en los totales.`)) { clear(); return saveMany(rows, null, g => hideRow('acct_expenses', g.id, g, 'gastos')); }
                } },
            ],
        });
    }
    async function settleMany({ rows, saveMany, clear }, estado) {
        const eligible = rows.filter(g => reembolsable(g) && g.estado === 'Pendiente');
        if (!eligible.length) { toast('La selección no incluye gastos de socios sin reembolso registrado.'); return; }
        const total = `${eligible.length} ${eligible.length === 1 ? 'gasto' : 'gastos'}, ${money(eligible.reduce((s, g) => s + g.monto, 0))}.`;
        const answer = estado === 'Reembolsado'
            ? await Hoja.ask('Marcar reembolsado', [{ key: 'fecha_reembolso', label: 'Fecha del reembolso', type: 'date', required: true, value: today() }], { note: total })
            : confirm(`¿Pasar a capital ${total}`.replace(/\.$/, '?')) && {};
        if (!answer) return;
        clear();
        const n = await saveMany(eligible, { estado, ...answer });
        toast(estado === 'Reembolsado' ? `${n} gastos marcados como reembolsados.` : `${n} gastos pasaron a capital.`);
    }

    // ---------- expense and movement forms
    const DIALOGS = `
    <dialog id="acc-dg" class="acc"><form id="acc-g-form" method="dialog" class="p-6 space-y-3">
      <h3 class="text-2xl italic" id="acc-g-title">Nuevo gasto</h3><input type="hidden" id="acc-g-id">
      <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="acc-g-fecha">Fecha</label><input type="date" id="acc-g-fecha" required></div>
        <div><label class="lbl" for="acc-g-monto">Monto ($)</label><input id="acc-g-monto" inputmode="decimal" required placeholder="0.00" style="font-size:20px;font-weight:600"></div></div>
      <div><label class="lbl" for="acc-g-desc">Descripción</label><input id="acc-g-desc" required></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" for="acc-g-prov">Proveedor</label><input id="acc-g-prov"></div>
        <div><label class="lbl" for="acc-g-cat">Categoría</label><select id="acc-g-cat"></select></div></div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><div><label class="lbl" for="acc-g-metodo">Método de pago</label><select id="acc-g-metodo"></select></div><div><label class="lbl" for="acc-g-cuenta">Cuenta / tarjeta</label><select id="acc-g-cuenta"></select></div>
        <div><label class="lbl" for="acc-g-pag">Titular del pago</label><select id="acc-g-pag"></select></div></div>
      <div id="acc-g-metodo-otro-row" class="hidden"><label class="lbl" for="acc-g-metodo-otro">Especifica el método de pago</label><input id="acc-g-metodo-otro" maxlength="80"></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" id="acc-g-est-label" for="acc-g-est">Estado del reembolso</label><select id="acc-g-est"></select></div>
        <div><label class="lbl" for="acc-g-freemb">Fecha de pago o reembolso</label><input type="date" id="acc-g-freemb"></div></div>
      <div id="acc-g-refund" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label class="lbl" for="acc-g-desde">Pagado desde</label><input id="acc-g-desde" list="acc-g-cuentas-list" placeholder="Cuenta o medio de pago"><datalist id="acc-g-cuentas-list"></datalist></div>
        <div><label class="lbl" for="acc-g-fondos">Origen de fondos</label><select id="acc-g-fondos"></select></div>
        <div id="acc-g-parcial"><label class="lbl" for="acc-g-reemb-monto">Monto pagado ($)</label><input id="acc-g-reemb-monto" type="number" min="0.01" step="0.01" inputmode="decimal"></div>
      </div>
      <div><label class="lbl" for="acc-g-lib">Libro</label><select id="acc-g-lib"></select></div>
      <label id="acc-g-fijo-row" class="flex items-start gap-2 text-sm cursor-pointer"><input type="checkbox" id="acc-g-fijo" class="accent-[#B76E88] w-5 h-5 mt-0.5 shrink-0">
        <span><b>Gasto fijo</b>: se repite cada mes. Desde el mes que viene se crea solo, el mismo día y por el mismo monto.</span></label>
      <p id="acc-g-fijo-info" class="text-[12px] text-[#3730A3] hidden">Es un gasto fijo. El monto o el día de los próximos meses se cambian en la pestaña Gastos fijos.</p>
      <div><label class="lbl" for="acc-g-nota">Nota</label><textarea id="acc-g-nota" rows="2"></textarea></div>
      <div><label class="lbl" for="acc-g-foto">Foto del recibo</label><input type="file" accept="image/*,application/pdf" id="acc-g-foto"><button type="button" class="soft mt-2" id="acc-g-ver-recibo">Ver recibo adjunto</button></div>
      <div class="dlg-actions flex justify-between gap-2 pt-2"><button type="button" class="soft text-red-700" id="acc-g-del" onclick="Acc.delGasto()">Eliminar</button>
        <div class="flex gap-2"><button type="button" class="soft" onclick="this.closest('dialog').close()">Cancelar</button><button class="abtn" id="acc-g-save">Guardar</button></div></div>
    </form></dialog>
    <dialog id="acc-dm" class="acc"><form id="acc-m-form" method="dialog" class="p-6 space-y-3">
      <h3 class="text-2xl italic" id="acc-m-title">Movimiento de socio</h3><input type="hidden" id="acc-m-id">
      <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="acc-m-fecha">Fecha</label><input type="date" id="acc-m-fecha" required></div>
        <div><label class="lbl" for="acc-m-monto">Monto ($)</label><input id="acc-m-monto" inputmode="decimal" required></div></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" for="acc-m-socio">Socio</label><select id="acc-m-socio"><option>Freddy</option><option>Samuel</option><option>Ambos (50/50)</option></select></div>
        <div><label class="lbl" for="acc-m-tipo">Tipo</label><select id="acc-m-tipo"><option>Aporte de capital</option><option>Retiro de capital</option><option>${FUND_IN}</option><option>${FUND_OUT}</option><option>Préstamo del socio</option><option>Pago de préstamo al socio</option></select></div></div>
      <div><label class="lbl" for="acc-m-concepto">Concepto</label><input id="acc-m-concepto" placeholder="Ej. aporte de noviembre para pagar tarjetas" required></div>
      <div id="acc-m-allocation" class="space-y-2">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label class="lbl" for="acc-m-metodo">Método del aporte</label><input id="acc-m-metodo" maxlength="80" placeholder="Ej. Zelle o transferencia"></div>
          <div><label class="lbl" for="acc-m-cuenta">Cuenta que recibe el aporte</label><input id="acc-m-cuenta" maxlength="120" placeholder="Ej. Chase Business"></div>
        </div>
        <label class="lbl" for="acc-m-destino">Uso previsto del aporte</label><select id="acc-m-destino"></select>
        <div id="acc-m-allocation-details" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label class="lbl" for="acc-m-asignado">Monto destinado ($)</label><input id="acc-m-asignado" type="number" min="0.01" step="0.01"></div>
          <div><label class="lbl" for="acc-m-detalle">Tarjeta, deuda o socio</label><input id="acc-m-detalle" maxlength="160"></div>
        </div>
      </div>
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="acc-m-conf" checked class="accent-[#B76E88]"> Confirmado (ya pasó el dinero)</label>
      <div class="dlg-actions flex justify-between gap-2 pt-2"><button type="button" class="soft text-red-700" id="acc-m-del" onclick="Acc.delMov()">Eliminar</button>
        <div class="flex gap-2"><button type="button" class="soft" onclick="this.closest('dialog').close()">Cancelar</button><button class="abtn">Guardar</button></div></div>
    </form></dialog>`;
    async function openGasto(id) {
        await (db ? null : open());
        const g = id ? db.gastos.find(x => x.id === id) : { fecha: today(), libro: 'LLC', estado: 'No aplica (pagó la LLC)', pagado_por: 'LLC', categoria: 'Insumos y productos de tratamiento' };
        $('acc-g-title').textContent = id ? 'Editar gasto' : 'Nuevo gasto';
        fill($('acc-g-cat'), db.categorias.map(c => ({ v: c.name, t: `${c.name} · ${c.kind}` })));
        fill($('acc-g-pag'), PAGADORES.map(payer => ({ v: payer, t: payerLabel(payer) })));
        fill($('acc-g-lib'), LIBROS);
        $('acc-g-id').value = id || ''; $('acc-g-fecha').value = g.fecha || ''; $('acc-g-monto').value = g.monto ?? ''; $('acc-g-desc').value = g.descripcion || '';
        $('acc-g-prov').value = g.proveedor || ''; $('acc-g-cat').value = g.categoria;
        $('acc-g-freemb').value = g.fecha_reembolso || ''; $('acc-g-lib').value = g.libro; $('acc-g-nota').value = g.nota || ''; $('acc-g-foto').value = '';
        const methods = Object.values(PAY_LABEL).filter(method => method !== 'Otro');
        fill($('acc-g-metodo'), [...methods, 'Otro'], 'Sin especificar');
        fill($('acc-g-fondos'), FUND_SOURCES, 'Sin especificar');
        const customMethod = g.metodo_pago && !methods.includes(g.metodo_pago);
        $('acc-g-metodo').value = customMethod ? 'Otro' : g.metodo_pago || '';
        $('acc-g-metodo-otro').value = customMethod ? g.metodo_pago : '';
        const showCustomMethod = () => {
            const custom = $('acc-g-metodo').value === 'Otro';
            $('acc-g-metodo-otro-row').classList.toggle('hidden', !custom);
            $('acc-g-metodo-otro').required = custom;
        };
        showCustomMethod();
        $('acc-g-fondos').value = g.origen_fondos || '';
        $('acc-g-desde').value = g.reembolsado_desde || '';
        $('acc-g-reemb-monto').value = g.monto_reembolsado || '';
        $('acc-g-cuentas-list').replaceChildren(...db.cuentas.filter(account => account.active).map(account => new Option(account.name, account.name)));
        const updateSettlementFields = () => {
            const status = $('acc-g-est').value;
            const partial = isPartial(status);
            const recorded = paymentRecorded(status);
            const debtPaid = recorded && DEBT_STATES.includes(status);
            $('acc-g-refund').classList.toggle('hidden', !recorded);
            $('acc-g-parcial').classList.toggle('hidden', !partial);
            $('acc-g-reemb-monto').required = partial;
            $('acc-g-reemb-monto').disabled = !partial;
            $('acc-g-freemb').disabled = !recorded;
            $('acc-g-freemb').required = partial || debtPaid;
            $('acc-g-fondos').required = debtPaid;
        };
        const updateSettlementOptions = (preferred, keepLegacy = false) => {
            const payer = $('acc-g-pag').value;
            const state = $('acc-g-est');
            const company = companyPayer(payer), ledger = $('acc-g-lib').value;
            const options = settlementOptions(payer, ledger);
            if (keepLegacy && preferred && !options.includes(preferred)) options.push(preferred);
            fill(state, options);
            const fallback = settlementDefault(payer, ledger, $('acc-g-metodo').value, $('acc-g-cuenta').value);
            state.value = options.includes(preferred) ? preferred : fallback;
            $('acc-g-est-label').textContent = company ? 'Estado de la deuda' : 'Estado del reembolso';
            updateSettlementFields();
        };
        const setPayer = (account, value, keepExisting = false) => {
            const allowed = account?.allowed_payers?.length ? account.allowed_payers : PAGADORES;
            const options = keepExisting && !allowed.includes(value) ? [...allowed, value] : allowed;
            fill($('acc-g-pag'), options.map(payer => ({ v: payer, t: payerLabel(payer) })));
            $('acc-g-pag').value = options.includes(value) ? value : account?.default_payer || 'LLC';
        };
        const onAccountChange = account => {
            setPayer(account, account?.default_payer || $('acc-g-pag').value);
            updateSettlementOptions('');
        };
        const accountEl = $('acc-g-cuenta');
        fillCuentas(accountEl, g.cuenta, { method: paymentMethodKey($('acc-g-metodo').value), onChange: onAccountChange });
        setPayer(findAccount(g.cuenta), g.pagado_por, !!id);
        $('acc-g-metodo').onchange = () => {
            showCustomMethod();
            const method = paymentMethodKey($('acc-g-metodo').value);
            const account = findAccount(accountEl.value);
            const keep = account?.active && (!method || account.methods.includes(method));
            fillCuentas(accountEl, keep ? account.name : '', { method, onChange: onAccountChange });
            if (!keep) setPayer(null, $('acc-g-pag').value);
            updateSettlementOptions($('acc-g-est').value);
        };
        $('acc-g-pag').onchange = () => updateSettlementOptions('');
        $('acc-g-lib').onchange = () => updateSettlementOptions($('acc-g-est').value);
        $('acc-g-est').onchange = updateSettlementFields;
        updateSettlementOptions(g.estado, !!id);
        $('acc-g-ver-recibo').classList.toggle('hidden', !g.receipt);
        $('acc-g-ver-recibo').onclick = () => verRecibo(id);
        $('acc-g-fijo').checked = false;
        $('acc-g-fijo-row').classList.toggle('hidden', !!g.fijo); $('acc-g-fijo-info').classList.toggle('hidden', !g.fijo);
        $('acc-g-del').classList.toggle('invisible', !id);
        $('acc-dg').showModal();
    }
    async function uploadReceipt(file) {
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = `${today().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
        const { error } = await _supabase.storage.from('receipts').upload(path, file, { contentType: file.type || undefined });
        if (error) throw error;
        return path;
    }
    async function saveGasto(ev) {
        ev.preventDefault();
        const monto = amt($('acc-g-monto').value);
        if (monto === null) { alert('Escribe un monto válido.'); return; }
        const id = $('acc-g-id').value, pag = $('acc-g-pag').value;
        const est = $('acc-g-est').value;
        const partial = isPartial(est) ? amt($('acc-g-reemb-monto').value) : null;
        if (isPartial(est) && (!(partial > 0 && partial < monto) || !$('acc-g-freemb').value)) {
            alert('Ingresa la fecha y un monto parcial menor que el gasto.');
            return;
        }
        const selectedMethod = $('acc-g-metodo').value;
        const method = selectedMethod === 'Otro' ? $('acc-g-metodo-otro').value.trim() : selectedMethod;
        if (selectedMethod === 'Otro' && !method) { alert('Especifica el método de pago.'); return; }
        const row = { spent_on: $('acc-g-fecha').value, amount: monto, description: $('acc-g-desc').value.trim(), vendor: $('acc-g-prov').value.trim() || null,
            category: $('acc-g-cat').value, account: $('acc-g-cuenta').value || null, paid_by: pag, reimb_status: est,
            payment_method: method || null,
            reimbursed_on: paymentRecorded(est) ? ($('acc-g-freemb').value || null) : null,
            reimbursed_amount: partial, reimbursed_from: paymentRecorded(est) ? $('acc-g-desde').value.trim() || null : null,
            reimbursement_funds: paymentRecorded(est) ? $('acc-g-fondos').value || null : null, ledger: $('acc-g-lib').value, note: $('acc-g-nota').value.trim() || null };
        const hacerFijo = $('acc-g-fijo').checked && !$('acc-g-fijo-row').classList.contains('hidden');
        if (hacerFijo && !FIXED_PAYERS.includes(pag)) { alert('Elige la LLC o un socio para el gasto fijo.'); return; }
        if (hacerFijo && !row.spent_on) { alert('Elige la fecha: el gasto fijo se repite ese día de cada mes.'); return; }
        const btn = $('acc-g-save'); btn.disabled = true;
        try {
            const file = $('acc-g-foto').files[0];
            if (file) row.receipt_path = await uploadReceipt(file);
            if (hacerFijo) {
                const rid = await crearFijoDesde(row);
                row.recurring_id = rid; row.recurring_month = ym(row.spent_on);
            }
            const res = id ? await _supabase.from('acct_expenses').update(row).eq('id', id)
                : await _supabase.from('acct_expenses').insert({ ...row, source: 'admin', created_by: await userId() });
            if (res.error) throw res.error;
            $('acc-dg').close(); await refresh(); toast(hacerFijo ? 'Gasto guardado como fijo: se repetirá cada mes.' : 'Gasto guardado.');
        } catch (err) { alert('No se pudo guardar: ' + err.message); }
        finally { btn.disabled = false; }
    }
    // A fixed expense made from an expense: same data, that day of every month, starting this month
    // (this month's row is the expense itself, linked so it is not created twice).
    async function crearFijoDesde(row) {
        const { data, error } = await _supabase.from('acct_recurring').insert({ description: row.description, vendor: row.vendor, category: row.category,
            amount: row.amount, day_of_month: Number(row.spent_on.slice(8, 10)), paid_by: row.paid_by, account: row.account,
            starts_on: row.spent_on, created_by: await userId() }).select('id').single();
        if (error) throw error;
        return data.id;
    }
    async function delGasto() {
        const id = $('acc-g-id').value; if (!id || !confirm('¿Eliminar este gasto? Deja de contar en los totales.')) return;
        const { error } = await _supabase.from('acct_expenses').update({ deleted_at: new Date().toISOString() }).eq('id', id);
        if (error) { alert('No se pudo eliminar: ' + error.message); return; }
        $('acc-dg').close(); await refresh(); toast('Gasto eliminado.');
    }
    async function verRecibo(id) {
        const g = db.gastos.find(x => x.id === id);
        if (g?.receipt) await previewFile('receipts', g.receipt, 'Recibo adjunto');
    }
    async function previewFile(bucket, path, title) {
        const { data, error } = await _supabase.storage.from(bucket).createSignedUrl(path, 300);
        if (error) { alert('No se pudo abrir el archivo: ' + error.message); return; }
        if ($('acc-receipt-preview')) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'acc-receipt-preview';
        dialog.className = 'acc rounded-xl p-4 w-[min(90vw,50rem)]';
        dialog.innerHTML = '<div class="flex items-center justify-between gap-3 mb-3"><h3 class="text-xl"></h3><button class="soft" type="button">Cerrar</button></div><a class="underline text-sm" target="_blank" rel="noopener">Abrir archivo en otra pestaña</a>';
        dialog.querySelector('h3').textContent = title;
        dialog.querySelector('a').href = data.signedUrl;
        dialog.querySelector('button').onclick = () => dialog.close();
        if (/\.pdf$/i.test(path)) {
            const frame = document.createElement('iframe');
            frame.title = title;
            frame.src = data.signedUrl;
            frame.className = 'mt-3 w-full h-[70vh] rounded border';
            dialog.append(frame);
        } else {
            const image = document.createElement('img');
            image.alt = title;
            image.src = data.signedUrl;
            image.className = 'mt-3 mx-auto max-h-[70vh] max-w-full object-contain';
            dialog.append(image);
        }
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.showModal();
    }
    function openContribution(id) { return openMov(id, null, true); }
    function openFund(socio) { return openMov(null, socio, true, true); }
    async function openMov(id, socio, contributionOnly = false, fund = false) {
        build();
        let m = { fecha: today(), socio: socio || (contributionOnly ? '' : 'Freddy'), tipo: fund ? FUND_IN : 'Aporte de capital', confirmado: true };
        if (id) {
            const { data, error } = await _supabase.from('acct_partner_movements').select('*').eq('id', id).is('deleted_at', null).single();
            if (error || contributionOnly && data.kind !== 'Aporte de capital') { alert('No se pudo abrir el movimiento. Actualiza la lista.'); return; }
            m = { fecha: data.moved_on, socio: data.partner, tipo: movLabel({ tipo: data.kind, fondo: data.capital_fund }), monto: data.amount, concepto: data.concept,
                confirmado: data.confirmed, destino: data.allocation_kind, asignado: data.allocation_amount, detalle: data.allocation_detail,
                metodo: data.payment_method, cuenta: data.receiving_account };
        }
        $('acc-m-title').textContent = !contributionOnly ? 'Movimiento de socio' : m.tipo === FUND_IN ? (SOCIOS.includes(m.socio) ? fundName(m.socio) : 'Fondo de capital') : 'Aporte de capital';
        $('acc-m-tipo').disabled = contributionOnly;
        if (!$('acc-m-socio').querySelector('[value=""]')) $('acc-m-socio').prepend(new Option('Elige un socio', ''));
        $('acc-m-socio').required = true;
        $('acc-m-id').value = id || ''; $('acc-m-fecha').value = m.fecha; $('acc-m-monto').value = m.monto ?? ''; $('acc-m-socio').value = m.socio; $('acc-m-tipo').value = m.tipo;
        $('acc-m-concepto').value = m.concepto || ''; $('acc-m-conf').checked = !!m.confirmado; $('acc-m-del').classList.toggle('invisible', !id);
        fill($('acc-m-destino'), ALLOCATION_TYPES, 'Sin destino asignado');
        $('acc-m-destino').value = m.destino || '';
        $('acc-m-asignado').value = m.asignado || '';
        $('acc-m-detalle').value = m.detalle || '';
        $('acc-m-metodo').value = m.metodo || '';
        $('acc-m-cuenta').value = m.cuenta || '';
        const showAllocation = () => {
            const contribution = ['Aporte de capital', FUND_IN].includes($('acc-m-tipo').value);
            const allocated = contribution && !!$('acc-m-destino').value;
            $('acc-m-allocation').classList.toggle('hidden', !contribution);
            $('acc-m-allocation-details').classList.toggle('hidden', !allocated);
            for (const field of [$('acc-m-asignado'), $('acc-m-detalle')]) {
                field.required = allocated;
                field.disabled = !allocated;
            }
        };
        $('acc-m-tipo').onchange = $('acc-m-destino').onchange = showAllocation;
        showAllocation();
        $('acc-dm').showModal();
    }
    async function saveMov(ev) {
        ev.preventDefault();
        const monto = amt($('acc-m-monto').value);
        if (!monto || monto <= 0) { alert('Escribe un monto mayor que cero.'); return; }
        const id = $('acc-m-id').value;
        const type = $('acc-m-tipo').value, fund = type === FUND_IN || type === FUND_OUT;
        const kind = type === FUND_IN ? 'Aporte de capital' : type === FUND_OUT ? 'Retiro de capital' : type;
        const destination = kind === 'Aporte de capital' ? $('acc-m-destino').value || null : null;
        const allocation = destination ? amt($('acc-m-asignado').value) : null;
        const detail = destination ? $('acc-m-detalle').value.trim() : null;
        if (destination && (!(allocation > 0 && allocation <= monto) || !detail)) {
            alert('Indica el destino y un monto que no supere el aporte.');
            return;
        }
        const row = { moved_on: $('acc-m-fecha').value, partner: $('acc-m-socio').value, kind, capital_fund: fund, amount: monto, concept: $('acc-m-concepto').value.trim(), confirmed: $('acc-m-conf').checked,
            allocation_kind: destination, allocation_amount: allocation, allocation_detail: detail,
            payment_method: kind === 'Aporte de capital' ? $('acc-m-metodo').value.trim() || null : null,
            receiving_account: kind === 'Aporte de capital' ? $('acc-m-cuenta').value.trim() || null : null };
        const button = ev.currentTarget.querySelector('button:last-child');
        if (button.disabled) return;
        button.disabled = true;
        try {
            const res = id ? await _supabase.from('acct_partner_movements').update(row).eq('id', id) : await _supabase.from('acct_partner_movements').insert({ ...row, created_by: await userId() });
            if (res.error) { alert('No se pudo guardar: ' + res.error.message); return; }
            $('acc-dm').close();
            await Promise.all([db && refresh(), refreshPayIncomeIfOpen(row.moved_on)]);
            toast('Movimiento guardado.');
        } finally { button.disabled = false; }
    }
    async function delMov() {
        const id = $('acc-m-id').value; if (!id || !confirm('¿Eliminar este movimiento?')) return;
        const { error } = await _supabase.from('acct_partner_movements').update({ deleted_at: new Date().toISOString() }).eq('id', id);
        if (error) { alert('No se pudo eliminar: ' + error.message); return; }
        $('acc-dm').close();
        await Promise.all([db && refresh(), refreshPayIncomeIfOpen()]);
    }

    // ---------- Socios
    function sociosCards() {
        const last = months().slice(-1)[0];
        const cards = SOCIOS.map(s => { const a = socioAcumulado(s, last);
            return `<div class="card p-5"><div class="flex items-baseline justify-between"><h3 class="text-3xl italic">${s}</h3><span class="lbl">${SHARE(s) * 100}% de la LLC</span></div>
              <div class="grid grid-cols-2 gap-3 mt-4">
                <div><p class="lbl">Aporte de capital</p><p class="text-xl font-semibold">${money(r2(a.capital - a.fondo))}</p><p class="text-[11px] opacity-60">aportes − retiros, sin el fondo</p></div>
                <div><p class="lbl">${fundName(s)}</p><p class="text-xl font-semibold">${money(a.fondo)}</p><p class="text-[11px] opacity-60">saldo del fondo</p></div>
                <div><p class="lbl">La LLC le debe</p><p class="text-xl font-semibold">${money(a.debe)}</p><p class="text-[11px] opacity-60">gastos por reembolsar</p></div>
                <div><p class="lbl">Préstamos</p><p class="text-xl font-semibold">${money(a.prestamo)}</p><p class="text-[11px] opacity-60">saldo</p></div></div>
              <div class="flex flex-wrap gap-2 mt-4"><button class="soft" onclick="Acc.openMov(null, '${s}')">+ Aporte</button><button class="soft" onclick="Acc.openFund('${s}')">+ ${fundName(s)}</button><button class="soft" onclick="Acc.verEstado('${s}')">Ver estado de cuenta</button></div></div>`; }).join('');
        return `<div class="grid md:grid-cols-2 gap-4 mb-5">${cards}</div>`;
    }
    const IS_IN = m => m.tipo === 'Aporte de capital';
    const movDb = m => ({ moved_on: m.fecha, partner: m.socio, kind: m.tipo, capital_fund: !!m.fondo, amount: m.monto, concept: m.concepto, confirmed: !!m.confirmado,
        allocation_kind: m.destino || null, allocation_amount: m.destino ? m.asignado : null, allocation_detail: m.destino ? m.detalle : null, payment_method: m.metodo || null, receiving_account: m.cuenta || null });
    function settleMov(prev, patch) {
        const { tipoLabel, ...rest } = patch, m = { ...prev, ...rest };
        if (tipoLabel) { m.fondo = tipoLabel === FUND_IN || tipoLabel === FUND_OUT; m.tipo = tipoLabel === FUND_IN ? 'Aporte de capital' : tipoLabel === FUND_OUT ? 'Retiro de capital' : tipoLabel; }
        if (!IS_IN(m)) Object.assign(m, { destino: null, asignado: 0, detalle: null, metodo: null, cuenta: null });
        if ('monto' in patch && !(m.monto > 0)) throw new Error('Escribe un monto mayor que cero.');
        if (m.destino && m.asignado > m.monto) throw new Error('El monto destinado es mayor que el aporte. Abre la ficha para corregirlo.');
        return m;
    }
    function viewSocios(body) {
        body.innerHTML = '<div data-cards></div><div data-sheet></div>';
        const cards = () => { body.querySelector('[data-cards]').innerHTML = sociosCards(); };
        const inOnly = m => IS_IN(m) ? '' : 'Solo se usa en los aportes.';
        cards();
        Hoja.table(body.querySelector('[data-sheet]'), {
            id: 'socios', label: 'Movimientos de los socios', search: 'Buscar movimiento', newLabel: 'Movimiento', newText: 'Escribe un movimiento…',
            rows: () => db.movimientos, key: m => m.id, sorter: byDate, settle: settleMov,
            blank: filters => ({ fecha: today(), socio: filters.socio || '', tipo: 'Aporte de capital', fondo: false, monto: null, concepto: '', confirmado: true, nota: '', asignado: 0 }),
            save: async (m, patch) => { const back = await putRow('acct_partner_movements', m.id, movDb(settleMov(m, patch)), m, mapMov, movDb(m)); refreshPayIncomeIfOpen(m.fecha); return back; },
            create: m => addRow('acct_partner_movements', movDb(m), 'movimientos', mapMov),
            after: cards,
            columns: [
                { key: 'concepto', label: 'Concepto', required: true },
                { key: 'fecha', label: 'Fecha', type: 'date', today: true, required: true },
                { key: 'socio', label: 'Socio', type: 'select', required: true, options: [...SOCIOS, 'Ambos (50/50)'] },
                { key: 'tipoLabel', label: 'Tipo', type: 'select', required: true, get: movLabel, options: ['Aporte de capital', 'Retiro de capital', FUND_IN, FUND_OUT, 'Préstamo del socio', 'Pago de préstamo al socio'] },
                { key: 'monto', label: 'Monto', type: 'money', required: true, tone: m => /^(Retiro|Pago)/.test(m.tipo) ? 'old' : '' },
                { key: 'confirmado', label: 'Confirmado', type: 'bool', tone: m => m.confirmado ? 'ok' : 'low' },
                { key: 'metodo', label: 'Método', ro: inOnly, max: 80 },
                { key: 'cuenta', label: 'Cuenta que recibe', ro: inOnly, max: 120, list: () => db.cuentas.map(a => a.name) },
                { key: 'destino', label: 'Uso previsto', type: 'link', get: m => m.draft || !IS_IN(m) ? '' : m.destino ? `${m.destino} · ${money(m.asignado)} · ${m.detalle}` : 'Asignar', open: m => openMov(m.id) },
                { key: 'nota', label: 'Nota', ro: 'Esta nota viene del Libro anterior.' },
            ],
            filters: [
                { key: 'socio', label: 'Todos los socios', options: [...SOCIOS, 'Ambos (50/50)'], test: (m, v) => !v || m.socio === v },
                { key: 'mes', label: 'Todos los meses', options: monthOptions, test: (m, v) => !v || ym(m.fecha) === v },
                { key: 'tipo', label: 'Todos los tipos', options: ['Aporte de capital', 'Retiro de capital', FUND_IN, FUND_OUT, 'Préstamo del socio', 'Pago de préstamo al socio'], test: (m, v) => !v || movLabel(m) === v },
            ],
            info: list => [`${list.length} movimientos`, list.some(m => !m.confirmado) ? `${list.filter(m => !m.confirmado).length} por confirmar` : ''],
            actions: [
                { label: 'Abrir ficha', need: 'row', run: ({ row }) => openMov(row.id) },
                { label: 'Eliminar', need: 'rows', run: async ({ rows, saveMany, clear }) => {
                    if (!confirm(rows.length === 1 ? `¿Eliminar «${rows[0].concepto}»?` : `¿Eliminar ${rows.length} movimientos?`)) return;
                    clear(); await saveMany(rows, null, m => hideRow('acct_partner_movements', m.id, m, 'movimientos')); refreshPayIncomeIfOpen();
                } },
            ],
        });
    }

    // ---------- Estado de cuenta
    let eSocio = 'Freddy', eMes = null;
    function verEstado(s) { eSocio = s; view = 'estado'; render(); }
    function prevMonth(m) { let [y, mo] = m.split('-').map(Number); mo--; if (!mo) { mo = 12; y--; } return `${y}-${String(mo).padStart(2, '0')}`; }
    function viewEstado(body) {
        const ms = months(); if (!eMes || !ms.includes(eMes)) eMes = ms[ms.length - 1];
        const s = eSocio, m = eMes, otro = SOCIOS.find(x => x !== s), tasa = Number(db.cfg.loan_rate || 0);
        const ini = socioAcumulado(s, prevMonth(m)), r = socioMes(s, m);
        const capFin = ini.capital + r.aportes - r.retiros, debeFin = ini.debe + r.gastos - r.reembolsos, presFin = ini.prestamo + r.prestamos - r.pagosPrestamo;
        const line = (a, b, cls = '') => `<div class="stmt-line ${cls}"><span>${a}</span><span class="num">${b}</span></div>`;
        const detail = (arr, useR, empty) => arr.length ? `<table class="t mt-2 mb-4"><tbody>${arr.map(g => `<tr><td class="whitespace-nowrap">${fdate(useR && g.fecha_reembolso ? g.fecha_reembolso : g.fecha)}</td><td>${g.fondo ? 'Fondo · ' : ''}${esc(g.descripcion || g.concepto)}${g.pagado_por === 'Ambos (50/50)' || g.socio === 'Ambos (50/50)' ? ' <span class="text-[10px] opacity-60">(50%)</span>' : ''}</td><td class="num">${money(g.parte)}</td></tr>`).join('')}</tbody></table>` : `<p class="text-xs opacity-60 mt-1 mb-4">${empty}</p>`;
        body.innerHTML = `<div class="card p-4 mb-4 grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
            <div><label class="lbl" for="acc-es">Socio</label><select id="acc-es">${SOCIOS.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
            <div><label class="lbl" for="acc-em">Mes</label><select id="acc-em">${ms.slice().reverse().map(x => `<option value="${x}" ${x === m ? 'selected' : ''}>${mesLabel(x)}</option>`).join('')}</select></div>
            <div><label class="lbl" for="acc-et">Tasa anual de préstamos (%)</label><input id="acc-et" inputmode="decimal" value="${r2(tasa * 100)}"></div>
            <div class="col-span-2 flex justify-end"><button class="abtn" onclick="Acc.imprimir()">Imprimir / PDF</button></div></div>
          <div class="card p-6 md:p-10 acc-print" id="acc-stmt">
            <div class="flex flex-wrap items-start justify-between gap-4 mb-6"><div><p class="lbl">Piel Spa LLC · Estado de cuenta del socio</p><h2 class="text-4xl italic">${s}</h2><p class="text-sm opacity-70">${mesLargo(m)} · participación ${SHARE(s) * 100}%</p></div>
              <div class="text-right text-xs opacity-60">Generado ${fdate(today())}<br>Documento interno</div></div>
            <div class="grid md:grid-cols-2 gap-8"><div>
              <h3 class="text-2xl italic mb-2">1. Cuenta de capital</h3>
              ${line('Saldo al inicio del mes', money(ini.capital))}${line('(+) Aportes de capital', money(r.aportes))}${line('(−) Retiros de capital', money(r.retiros))}${line('Saldo al final del mes', money(capFin), 'total')}
              ${line(`Incluye ${fundName(s)}: saldo al final del mes`, money(ini.fondo + r.fondoIn - r.fondoOut))}
              ${detail(r.listaMov.filter(x => x.tipo.includes('capital')), false, 'Sin aportes ni retiros este mes.')}
              <h3 class="text-2xl italic mb-2 mt-4">3. Préstamos del socio</h3>
              ${line('Saldo al inicio del mes', money(ini.prestamo))}${line('(+) Nuevos préstamos', money(r.prestamos))}${line('(−) Pagos recibidos', money(r.pagosPrestamo))}
              ${line(`Interés del mes (${r2(tasa * 100)}% anual)`, money(r2(ini.prestamo * tasa / 12)))}${line('Saldo al final del mes', money(presFin), 'total')}
            </div><div>
              <h3 class="text-2xl italic mb-2">2. Gastos de la LLC pagados por el socio</h3>
              ${line('La LLC le debía al inicio del mes', money(ini.debe))}${line('(+) Gastos que pagó este mes', money(r.gastos))}${detail(r.listaGastos, false, 'No pagó gastos de la LLC este mes.')}
              ${line('(−) Reembolsos recibidos', money(r.reembolsos))}${detail(r.listaReemb, true, 'No recibió reembolsos este mes.')}${line('La LLC le debe al final del mes', money(debeFin), 'total')}
            </div></div>
            <p class="text-xs opacity-70 mt-8">Los gastos pagados por ambos socios se reparten según la participación. Los viajes a jornadas de NJ cuentan como gasto de la LLC; el pago a los socios por esas jornadas no.</p>
            <div class="grid grid-cols-2 gap-10 mt-16"><div class="border-t border-[#2A2330] pt-2 text-sm">${s}<br><span class="text-xs opacity-60">Firma y fecha</span></div><div class="border-t border-[#2A2330] pt-2 text-sm">${otro}<br><span class="text-xs opacity-60">Firma y fecha</span></div></div>
          </div>`;
        $('acc-es').onchange = e => { eSocio = e.target.value; render(); };
        $('acc-em').onchange = e => { eMes = e.target.value; render(); };
        $('acc-et').onchange = async e => {
            const n = parseFloat(e.target.value); const v = isNaN(n) ? 0 : n / 100;
            const { error } = await _supabase.from('acct_settings').update({ loan_rate: v, updated_at: new Date().toISOString() }).eq('id', 1);
            if (error) { alert('No se pudo guardar la tasa: ' + error.message); return; }
            db.cfg.loan_rate = v; render();
        };
    }
    function imprimir() { document.body.classList.add('acc-printing'); window.print(); setTimeout(() => document.body.classList.remove('acc-printing'), 500); }

    // ---------- Ingresos
    // Cuentas for the income forms: Contabilidad's list, or the one Cobros already loaded.
    const incomeAccounts = () => db?.cuentas || (typeof payAccounts !== 'undefined' ? payAccounts : []);
    async function openOtherIncome() {
        if (!incomeAccounts().length && typeof loadPayAccounts === 'function') await loadPayAccounts();
        return showBookIncomeForm({
            fecha: today(), cliente: '', servicio: '', categoria: 'Otro ingreso', metodo: '', cuenta: '', monto: null, libro: 'LLC', nota: '',
        });
    }

    async function editBookIncome(id) {
        if (!db) await open();
        if (db) return editIncome('inc:' + id);
    }

    async function deleteBookIncome(id) {
        if (!confirm('¿Eliminar este ingreso? Se quitará de la tabla y de los totales de Contabilidad.')) return;
        const { error } = await _supabase.from('acct_income').update({ deleted_at: new Date().toISOString() })
            .eq('id', id).is('deleted_at', null).select('id').maybeSingle();
        if (error) { alert('No se pudo eliminar el ingreso: ' + error.message); return; }
        await Promise.all([db && refresh(), refreshPayIncomeIfOpen()]);
        toast('Ingreso eliminado.');
    }

    async function editIncome(id) {
        const income = db.ingresos.find(row => row.id === id);
        if (!income || income.anulado) return;
        if (income.tabla === 'payments') return editPayment(income.pid);
        return showBookIncomeForm(income, id.slice(4));
    }

    function showBookIncomeForm(income, id) {
        if ($('acc-income-dialog')) return;
        const creating = !id;
        const dialog = document.createElement('dialog');
        dialog.id = 'acc-income-dialog';
        dialog.className = 'acc';
        dialog.innerHTML = `<form class="p-5 space-y-3">
          <h3 class="text-xl">${creating ? 'Nuevo ingreso' : 'Editar ingreso del libro'}</h3>
          <div class="grid grid-cols-2 gap-3">
            <label>Fecha<input name="received_on" type="date" ${creating ? 'required' : ''}></label>
            <label>Monto ($)<input name="amount" type="number" min="${creating ? '0.01' : '-99999999.99'}" max="99999999.99" step="0.01" ${creating ? 'required' : ''}></label>
            <label>${creating ? 'Quién pagó o de dónde viene' : 'Cliente u origen'}<input name="client" required></label>
            <label>Concepto<input name="service" ${creating ? 'required' : ''}></label>
            ${creating ? '<input name="category" type="hidden">' : '<label>Categoría<input name="category"></label>'}
            <label>Método<input name="method"></label>
          </div>
          <label>Cuenta donde entró<select name="receiving_account"></select></label>
          <label>Libro<select name="ledger"></select></label>
          <label>Nota<textarea name="note" rows="2"></textarea></label>
          <div class="flex justify-end gap-2"><button class="soft" type="button">Cancelar</button><button class="abtn">Guardar</button></div>
        </form>`;
        const form = dialog.querySelector('form');
        const fields = form.elements;
        fill(fields.ledger, LIBROS);
        const initial = { received_on: income.fecha, amount: income.monto, client: income.cliente, service: income.servicio,
            category: income.categoria, method: income.metodo, receiving_account: income.cuenta, ledger: income.libro, note: income.nota };
        const fillAccount = pick => typeof fillIncomeAccountSelect === 'function' && fillIncomeAccountSelect(fields.receiving_account,
            paymentMethodKey(fields.method.value.trim()), { pick, ledger: fields.ledger.value, accounts: incomeAccounts(), empty: creating ? 'Elige la cuenta' : 'Sin cuenta todavía' });
        for (const [key, value] of Object.entries(initial)) {
            if (key === 'receiving_account') continue;
            fields[key].value = value ?? '';
        }
        fillAccount(creating ? undefined : income.cuenta || '');
        fields.method.addEventListener('change', () => fillAccount());
        fields.ledger.addEventListener('change', () => fillAccount(fields.receiving_account.value || undefined));
        form.querySelector('button[type="button"]').onclick = () => dialog.close();
        form.onsubmit = async event => {
            event.preventDefault();
            const button = form.querySelector('button:last-child');
            if (button.disabled) return;
            const row = Object.fromEntries(Object.keys(initial).map(key => [key, fields[key].value.trim() || null]));
            if (!row.client || creating && !row.service) { alert('Indica el origen y el concepto del ingreso.'); return; }
            if (creating && !row.receiving_account) { alert('Elige la cuenta a la que entró el dinero.'); return; }
            row.amount = row.amount == null ? null : Number(row.amount);
            button.disabled = true;
            try {
                const table = _supabase.from('acct_income');
                const { error } = creating
                    ? await table.insert({ ...row, source: 'admin', created_by: await userId() })
                    : await table.update(row).eq('id', id).is('deleted_at', null).select('id').single();
                if (error) { alert('No se pudo guardar el ingreso: ' + error.message); return; }
                dialog.close();
                await Promise.all([db && refresh(), refreshPayIncomeIfOpen(row.received_on)]);
                toast(creating ? 'Ingreso registrado.' : 'Ingreso actualizado.');
            } finally { button.disabled = false; }
        };
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.showModal();
    }

    // Deposit accounts only (not credit/debit cards); a saved name stays even if it is no longer active.
    const incomeAccountNames = row => db.cuentas.filter(a => (a.active && (a.methods || []).some(k => k !== 'credit' && k !== 'debit')) || a.name === row?.cuenta).map(a => a.name);
    const incomeDb = i => ({ received_on: i.fecha || null, amount: i.monto, client: i.cliente, service: i.servicio || null, category: i.categoria || null, method: i.metodo || null, receiving_account: i.cuenta || null, ledger: i.libro, note: i.nota || null });
    function viewIngresos(body) {
        const own = i => i.anulado ? 'Este cobro está anulado.' : i.tabla === 'payments' ? 'Este ingreso viene de Cobros: usa «Abrir ficha» para corregirlo.' : '';
        Hoja.table(body, {
            id: 'ingresos', label: 'Ingresos', search: 'Buscar cliente o servicio', newLabel: 'Otro ingreso', newText: 'Escribe quién pagó…',
            help: 'Los cobros a clientes salen solos de Cobros y se corrigen allá.',
            rows: () => db.ingresos, key: i => i.id, sorter: byDate,
            blank: () => ({ tabla: 'acct_income', fecha: today(), cliente: '', servicio: '', categoria: 'Otro ingreso', metodo: '', monto: null, libro: 'LLC', nota: '' }),
            save: async (i, patch) => { const back = await putRow('acct_income', i.id.slice(4), incomeDb({ ...i, ...patch }), i, mapIncome, incomeDb(i)); refreshPayIncomeIfOpen(i.fecha); return back; },
            create: i => {
                if (!(i.monto > 0)) throw new Error('Escribe un monto mayor que cero.');
                if (!i.cuenta) throw new Error('Elige la cuenta a la que entró el dinero.');
                return addRow('acct_income', { ...incomeDb(i), source: 'admin' }, 'ingresos', mapIncome);
            },
            counts: i => !i.anulado, rowClass: i => i.anulado ? 'void' : '',
            columns: [
                { key: 'cliente', label: 'Cliente u origen', required: true, ro: own },
                { key: 'fecha', label: 'Fecha', type: 'date', today: true, required: true, ro: own },
                { key: 'servicio', label: 'Servicio o concepto', required: true, ro: own },
                { key: 'monto', label: 'Venta', type: 'money', negative: true, required: true, total: true, ro: own },
                { key: 'impuesto', label: 'Impuesto', type: 'money', ro: true, total: true, get: i => i.impuesto || null },
                { key: 'propina', label: 'Propina', type: 'money', ro: true, hide: true, get: i => i.propina || null },
                { key: 'total', label: 'Total cobrado', type: 'money', ro: true, total: true },
                { key: 'metodo', label: 'Método', ro: own, list: () => Object.values(PAY_LABEL) },
                { key: 'cuenta', label: 'Cuenta donde entró', type: 'select', ro: own, options: incomeAccountNames,
                    tone: i => !i.cuenta && !i.anulado && !i.draft ? 'low' : '' },
                { key: 'categoria', label: 'Categoría', ro: own, list: () => db.ingresos.map(i => i.categoria) },
                { key: 'viene', label: 'Viene de', ro: true, get: i => i.draft ? '' : i.anulado ? 'Anulado' : i.tabla === 'payments' ? i.conjunto ? 'Cobro conjunto' : 'Cobros' : 'Libro' },
                { key: 'original', label: 'Total original', type: 'money', ro: true, hide: true },
                { key: 'libro', label: 'Libro', type: 'select', required: true, options: LIBROS, ro: own },
                { key: 'nota', label: 'Nota', ro: own },
            ],
            filters: [
                { key: 'mes', label: 'Todos los meses', options: monthOptions, test: (i, v) => !v || ym(i.fecha) === v },
                { key: 'cat', label: 'Todas las categorías', options: () => [...new Set(db.ingresos.map(i => i.categoria).filter(Boolean))].sort(), test: (i, v) => !v || i.categoria === v },
                { key: 'viene', label: 'De Cobros y del libro', options: [{ v: 'payments', t: 'Solo Cobros' }, { v: 'acct_income', t: 'Solo libro' }], test: (i, v) => !v || i.tabla === v },
            ],
            info: list => [`${list.filter(i => !i.anulado).length} ingresos`, list.some(i => i.anulado) ? `${list.filter(i => i.anulado).length} anulados` : ''],
            actions: [
                { label: 'Abrir ficha', need: 'row', run: ({ row }) => editIncome(row.id) },
                { label: 'Eliminar o anular', need: 'row', run: ({ row }) => row.anulado ? null : row.tabla === 'payments' ? voidPayment(row.pid, row.conjunto) : deleteBookIncome(row.id.slice(4)) },
            ],
        });
    }

    // ---------- Impuestos (NY sales tax quarters and their ST-100 returns)
    const TAX_BUCKET = 'tax-returns';
    const DOCS = { return_path: 'PDF de la declaración ST-100', confirmation_path: 'PDF de la página de confirmación' };
    function trimestres() {
        const decl = [...db.declaraciones.keys()].sort();
        const firstM = [months()[0], decl[0]].filter(Boolean).sort()[0];
        const lastM = [months().slice(-1)[0], decl.slice(-1)[0]].filter(Boolean).sort().pop();
        const out = []; let [y, m] = firstM.split('-').map(Number);
        if (m <= 2) { y -= 1; m = 12; } else if (m !== 12) m = m - ((m - 3) % 3);
        while (`${y}-${String(m).padStart(2, '0')}` <= lastM) {
            const ms = [0, 1, 2].map(k => { let mm = m + k, yy = y; if (mm > 12) { mm -= 12; yy++; } return `${yy}-${String(mm).padStart(2, '0')}`; });
            let dm = m + 3, dy = y; if (dm > 12) { dm -= 12; dy++; }
            out.push({ inicio: ms[0], meses: ms, vence: `${dy}-${String(dm).padStart(2, '0')}-20` });
            m += 3; if (m > 12) { m -= 12; y++; }
        }
        return out;
    }
    const num = v => v == null ? null : Number(v);
    function trimestreData(q) {
        const r = { inicio: q.inicio, vence: q.vence, label: `${mesLabel(q.meses[0])} – ${mesLabel(q.meses[2])}`, cobros: 0, baseServ: 0, baseProd: 0, taxServ: 0, taxProd: 0 };
        db.ingresos.filter(i => !i.anulado && i.libro === 'LLC' && i.tabla === 'payments' && q.meses.includes(ym(i.fecha))).forEach(i => {
            r.cobros++; r.baseServ += i.baseServ || 0; r.baseProd += i.baseProd || 0; r.taxServ += i.taxServ || 0; r.taxProd += i.taxProd || 0;
        });
        r.total = r2(r.taxServ + r.taxProd);
        const d = db.declaraciones.get(q.inicio);
        r.decl = d ? { ...d, gross_sales: num(d.gross_sales), nontaxable_sales: num(d.nontaxable_sales), taxable_sales: num(d.taxable_sales), tax_due: num(d.tax_due), amount_paid: num(d.amount_paid) } : null;
        r.estado = d?.status || 'Pendiente';
        return r;
    }
    function declAlerts(r) {
        const d = r.decl, out = [];
        if (r.estado !== 'Presentada') return r.vence < today() ? [r.total ? 'Vencida sin presentar' : 'Sin registrar'] : out;
        if (d.tax_due != null && Math.abs(d.tax_due - r.total) >= 0.01) out.push(`Difiere de Cobros (${money(r.total)})`);
        if (d.tax_due != null && d.amount_paid != null && d.amount_paid + 0.005 < d.tax_due) out.push(`Falta pagar ${money(r2(d.tax_due - d.amount_paid))}`);
        if (d.filed_on && d.filed_on > r.vence) out.push('Presentada tarde');
        if (!d.return_path) out.push('Falta PDF ST-100');
        if (!d.confirmation_path) out.push('Falta PDF de confirmación');
        return out;
    }
    const TAX_MONEY = ['gross_sales', 'nontaxable_sales', 'taxable_sales', 'tax_due', 'amount_paid'];
    const TAX_FIELDS = ['filed_on', 'confirmation', ...TAX_MONEY, 'note'];
    const taxRow = q => { const r = trimestreData(q); return { ...r, ...Object.fromEntries(TAX_FIELDS.map(k => [k, r.decl?.[k] ?? null])) }; };
    // Same rules as the form: a filed return has a date, and taxable = gross − non-taxable unless typed by hand.
    function settleTax(r, patch) {
        const d = { ...r, ...patch }, has = key => key in patch;
        if (has('filed_on') && d.filed_on && !has('estado')) d.estado = 'Presentada';
        if (d.estado === 'Presentada' && !d.filed_on) throw new Error('Escribe primero la fecha en «Presentada el».');
        if (d.gross_sales != null && d.nontaxable_sales != null && d.nontaxable_sales > d.gross_sales) throw new Error('Las ventas no gravables no pueden ser mayores que las ventas brutas.');
        const byHand = r.taxable_sales != null && r.gross_sales != null && Math.abs(r.taxable_sales - (r.gross_sales - (r.nontaxable_sales || 0))) >= 0.005;
        if ((has('gross_sales') || has('nontaxable_sales')) && !has('taxable_sales') && !byHand) d.taxable_sales = d.gross_sales == null ? null : r2(d.gross_sales - (d.nontaxable_sales || 0));
        return { status: d.estado, ...Object.fromEntries(TAX_FIELDS.map(k => [k, d[k] === '' ? null : d[k] ?? null])) };
    }
    async function saveTax(r, patch) {
        const send = async values => {
            const { data, error } = await _supabase.from('acct_sales_tax_returns').upsert({ period_start: r.inicio + '-01', ...values, updated_at: new Date().toISOString(), ...(r.decl ? {} : { created_by: await userId() }) }, { onConflict: 'period_start' }).select('*').single();
            if (error) throw new Error(error.message);
            db.declaraciones.set(r.inicio, data);
            Object.assign(r, taxRow(trimestres().find(q => q.inicio === r.inicio)));
        };
        const before = { status: r.estado, ...Object.fromEntries(TAX_FIELDS.map(k => [k, r[k]])) };
        await send(settleTax(r, patch));
        return () => send(before);
    }
    function viewImpuestos(body) {
        const rows = trimestres().map(taxRow);
        const kpis = () => {
            const presentadas = rows.filter(r => r.estado === 'Presentada');
            const atrasadas = rows.filter(r => r.estado !== 'Presentada' && r.vence < today());
            const proxima = rows.filter(r => r.estado !== 'Presentada' && r.vence >= today()).sort((a, b) => a.vence.localeCompare(b.vence))[0];
            const anio = today().slice(0, 4), pagadoAnio = presentadas.filter(r => (r.filed_on || '').startsWith(anio)).reduce((sum, r) => sum + (r.amount_paid || 0), 0);
            const kpi = (label, value, extra = '') => `<div class="card p-4"><div class="lbl">${label}</div><div class="text-xl font-bold mt-1">${value}</div>${extra ? `<div class="text-xs opacity-60 mt-0.5">${extra}</div>` : ''}</div>`;
            body.querySelector('[data-cards]').innerHTML = `<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                ${kpi('Declaraciones presentadas', presentadas.length, `de ${rows.length} trimestres`)}
                ${kpi('Atrasadas sin presentar', atrasadas.length, atrasadas.map(r => r.label).join(', '))}
                ${kpi('Próxima fecha límite', proxima ? fdate(proxima.vence) : '—', proxima ? `${proxima.label} · ${money(proxima.total)} cobrado` : '')}
                ${kpi(`Pagado al estado en ${anio}`, money(r2(pagadoAnio)), 'según las declaraciones')}</div>`;
        };
        body.innerHTML = '<div data-cards></div><div data-sheet></div>';
        kpis();
        const pdf = key => ({ type: 'link', get: r => r.decl?.[key] ? 'Ver' : 'Adjuntar', open: r => r.decl?.[key] ? verDeclaracion(r.inicio, key) : openDeclaracion(r.inicio) });
        Hoja.table(body.querySelector('[data-sheet]'), {
            id: 'impuestos', label: 'Impuestos por trimestre', search: 'Buscar trimestre',
            help: 'Impuesto cobrado a los clientes por trimestre de NY; no es ingreso de la LLC. Lo de «Cobros» se calcula solo, y lo declarado en la ST-100 se escribe aquí.',
            locked: db.sinDeclaraciones ? 'Falta activar el registro de declaraciones ST-100 en la base de datos.' : '',
            rows: () => rows, key: r => r.inicio, sorter: (a, b) => b.inicio.localeCompare(a.inicio), save: saveTax, after: kpis,
            columns: [
                { key: 'label', label: 'Trimestre', ro: true, order: r => r.inicio },
                { key: 'vence', label: 'Fecha límite', type: 'date', ro: true },
                { key: 'estado', label: 'Estado', type: 'select', required: true, options: ['Pendiente', 'Presentada'], tone: r => r.estado === 'Presentada' ? 'ok' : r.vence < today() ? 'old' : 'low' },
                { key: 'total', label: 'Impuesto cobrado', type: 'money', ro: true, total: true },
                { key: 'filed_on', label: 'Presentada el', type: 'date', today: true },
                { key: 'tax_due', label: 'Impuesto declarado', type: 'money', total: true },
                { key: 'amount_paid', label: 'Monto pagado', type: 'money', total: true },
                { key: 'confirmation', label: 'Confirmación', max: 40 },
                { key: 'avisos', label: 'Avisos', ro: true, get: r => declAlerts(r).join(' · '), tone: () => 'low' },
                { key: 'gross_sales', label: 'Ventas brutas', type: 'money', total: true },
                { key: 'nontaxable_sales', label: 'No gravables', type: 'money', total: true },
                { key: 'taxable_sales', label: 'Gravables', type: 'money', total: true },
                { key: 'return_path', label: 'PDF ST-100', ...pdf('return_path') },
                { key: 'confirmation_path', label: 'PDF confirmación', ...pdf('confirmation_path') },
                { key: 'cobros', label: 'Cobros', type: 'total', total: true },
                { key: 'baseServ', label: 'Ventas servicios', type: 'money', ro: true, total: true },
                { key: 'baseProd', label: 'Ventas productos', type: 'money', ro: true, total: true },
                { key: 'taxServ', label: 'Impuesto servicios', type: 'money', ro: true, total: true },
                { key: 'taxProd', label: 'Impuesto productos', type: 'money', ro: true, total: true },
                { key: 'note', label: 'Nota', max: 500 },
            ],
            filters: [{ key: 'anio', label: 'Todos los años', options: [...new Set(rows.map(r => r.inicio.slice(0, 4)))].reverse(), test: (r, v) => !v || r.inicio.startsWith(v) }],
            info: list => [`${list.length} trimestres`],
            actions: [{ label: 'Abrir ficha', need: 'row', run: ({ row }) => openDeclaracion(row.inicio) }],
        });
    }

    async function openDeclaracion(inicio) {
        const q = trimestres().find(x => x.inicio === inicio);
        if (!q || document.getElementById('acc-st100-dialog')) return;
        const r = trimestreData(q), d = r.decl || {};
        const files = { return_path: d.return_path || null, confirmation_path: d.confirmation_path || null };
        const dialog = document.createElement('dialog');
        dialog.id = 'acc-st100-dialog';
        dialog.className = 'acc';
        const field = (name, label, attrs = '') => `<div><label class="lbl" for="acc-st-${name}">${label}</label><input id="acc-st-${name}" name="${name}" ${attrs}></div>`;
        const money_ = (name, label) => field(name, label, 'inputmode="decimal" placeholder="0.00"');
        dialog.innerHTML = `<form class="p-6 space-y-3">
          <h3 class="text-2xl italic">Declaración ST-100 · ${esc(r.label)}</h3>
          <p class="text-xs opacity-70">Fecha límite ${fdate(r.vence)}. Según Cobros: ventas ${money(r2(r.baseServ + r.baseProd))}, impuesto cobrado ${money(r.total)}.
            <button type="button" class="underline text-[#B76E88]" data-fill>Usar estos montos</button></p>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label class="lbl" for="acc-st-status">Estado</label><select id="acc-st-status" name="status"><option value="Pendiente">Pendiente</option><option value="Presentada">Presentada</option></select></div>
            ${field('filed_on', 'Fecha de presentación', 'type="date"')}
            ${field('confirmation', 'Número de confirmación', 'maxlength="40" autocomplete="off" class="font-mono"')}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            ${money_('gross_sales', 'Ventas brutas ($)')}${money_('nontaxable_sales', 'Ventas no gravables ($)')}${money_('taxable_sales', 'Ventas gravables ($)')}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${money_('tax_due', 'Impuesto declarado ($)')}${money_('amount_paid', 'Monto pagado ($)')}</div>
          ${Object.entries(DOCS).map(([key, label]) => `<div><div class="lbl">${label}</div>
            <div class="flex flex-wrap items-center gap-2 mt-1" data-doc="${key}"></div>
            <input type="file" accept="application/pdf,.pdf" name="${key}" class="mt-1 text-sm"></div>`).join('')}
          <div><label class="lbl" for="acc-st-note">Nota</label><input id="acc-st-note" name="note" maxlength="500"></div>
          <div class="flex justify-end gap-2 dlg-actions"><button type="button" class="soft" data-close>Cancelar</button><button class="abtn" type="submit">Guardar</button></div>
        </form>`;
        const form = dialog.querySelector('form'), f = form.elements;
        f.status.value = d.status || 'Pendiente';
        f.filed_on.value = d.filed_on || '';
        f.confirmation.value = d.confirmation || '';
        ['gross_sales', 'nontaxable_sales', 'taxable_sales', 'tax_due', 'amount_paid'].forEach(k => { f[k].value = d[k] == null ? '' : r2(d[k]).toFixed(2); });
        f.note.value = d.note || '';
        // Taxable = gross − non-taxable, unless typed by hand.
        let taxableTyped = d.taxable_sales != null && d.gross_sales != null && Math.abs(d.taxable_sales - ((d.gross_sales || 0) - (d.nontaxable_sales || 0))) >= 0.005;
        const recalc = () => { if (taxableTyped) return; const g = amt(f.gross_sales.value), n = amt(f.nontaxable_sales.value); f.taxable_sales.value = g == null ? '' : r2(g - (n || 0)).toFixed(2); };
        f.gross_sales.oninput = f.nontaxable_sales.oninput = recalc;
        f.taxable_sales.oninput = () => { taxableTyped = f.taxable_sales.value.trim() !== ''; };
        f.filed_on.onchange = () => { if (f.filed_on.value) f.status.value = 'Presentada'; };
        form.querySelector('[data-fill]').onclick = () => {
            f.gross_sales.value = r2(r.baseServ + r.baseProd).toFixed(2); f.tax_due.value = r.total.toFixed(2); taxableTyped = false; recalc();
        };
        const renderDocs = () => Object.keys(DOCS).forEach(key => {
            const box = form.querySelector(`[data-doc="${key}"]`);
            box.innerHTML = files[key] ? `<button type="button" class="soft" data-ver>📄 Ver</button><button type="button" class="soft text-red-700" data-quitar>Quitar</button>` : '<span class="text-xs opacity-60">Sin archivo</span>';
            if (!files[key]) return;
            box.querySelector('[data-ver]').onclick = () => previewFile(TAX_BUCKET, files[key], DOCS[key]);
            box.querySelector('[data-quitar]').onclick = () => { files[key] = null; renderDocs(); };
        });
        renderDocs();
        form.querySelector('[data-close]').onclick = () => dialog.close();
        form.onsubmit = async event => {
            event.preventDefault();
            const button = form.querySelector('[type="submit"]');
            if (button.disabled) return;
            const row = { period_start: inicio + '-01', status: f.status.value, filed_on: f.filed_on.value || null, confirmation: f.confirmation.value.trim() || null, note: f.note.value.trim() || null };
            for (const k of ['gross_sales', 'nontaxable_sales', 'taxable_sales', 'tax_due', 'amount_paid']) {
                const text = f[k].value.trim(), v = amt(text);
                if (text && (v == null || v < 0)) { alert('Revisa los montos: deben ser números de 0 o más.'); f[k].focus(); return; }
                row[k] = text ? v : null;
            }
            if (row.status === 'Presentada' && !row.filed_on) { alert('Escribe la fecha de presentación.'); f.filed_on.focus(); return; }
            if (row.gross_sales != null && row.nontaxable_sales != null && row.nontaxable_sales > row.gross_sales) { alert('Las ventas no gravables no pueden ser mayores que las ventas brutas.'); return; }
            const picked = Object.keys(DOCS).map(key => [key, f[key].files[0]]).filter(([, file]) => file);
            for (const [, file] of picked) {
                if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { alert(`${file.name} no es un PDF.`); return; }
                if (file.size > 10 * 1024 * 1024) { alert(`${file.name} pesa más de 10 MB.`); return; }
            }
            button.disabled = true;
            const uploaded = [];
            try {
                for (const [key, file] of picked) {
                    const path = `${inicio}/${key === 'return_path' ? 'st100' : 'confirmacion'}-${crypto.randomUUID()}.pdf`;
                    const { error } = await _supabase.storage.from(TAX_BUCKET).upload(path, file, { contentType: 'application/pdf' });
                    if (error) throw error;
                    uploaded.push(path); files[key] = path;
                }
                Object.assign(row, files, { updated_at: new Date().toISOString() });
                if (!r.decl) row.created_by = await userId();
                const { data, error } = await _supabase.from('acct_sales_tax_returns').upsert(row, { onConflict: 'period_start' }).select('*').single();
                if (error) throw error;
                // Files replaced or removed are no longer referenced.
                const old = Object.keys(DOCS).map(key => d[key]).filter(path => path && !Object.values(files).includes(path));
                if (old.length) _supabase.storage.from(TAX_BUCKET).remove(old).catch(() => {});
                db.declaraciones.set(inicio, data);
                dialog.close(); render(); toast('Declaración ST-100 guardada.');
            } catch (err) {
                if (uploaded.length) _supabase.storage.from(TAX_BUCKET).remove(uploaded).catch(() => {});
                Object.keys(DOCS).forEach(key => { if (uploaded.includes(files[key])) files[key] = d[key] || null; });
                alert('No se pudo guardar la declaración: ' + err.message);
            } finally { button.disabled = false; }
        };
        document.body.append(dialog);
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        dialog.showModal();
    }
    function verDeclaracion(inicio, key) {
        const d = db.declaraciones.get(inicio);
        if (d?.[key]) previewFile(TAX_BUCKET, d[key], DOCS[key]);
    }

    // ---------- Conciliación (Chase activity CSV)
    function parseCSV(text) {
        const rows = []; let row = [], cur = '', q = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
            else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; }
            else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
            else cur += ch;
        }
        if (cur || row.length) { row.push(cur); rows.push(row); }
        return rows.filter(r => r.some(c => c.trim()));
    }
    function toIso(s) { s = (s || '').trim(); let m; if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; }
    const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    function conciliar(text, nombre) {
        const rows = parseCSV(text); if (rows.length < 2) { alert('El archivo no tiene movimientos.'); return; }
        const h = rows[0].map(x => x.toLowerCase()), ci = re => h.findIndex(x => re.test(x));
        const iD = ci(/posting date|fecha|^date|transaction date/), iT = ci(/description|descrip|detalle/), iA = ci(/^amount|monto|importe/);
        if (iD < 0 || iA < 0) { alert('No encontré las columnas de fecha y monto. Descarga la actividad en CSV desde chase.com.'); return; }
        const dep = rows.slice(1).map((r, k) => ({ k, fecha: toIso(r[iD]), desc: (r[iT] || '').trim(), monto: amt(r[iA]) })).filter(d => d.fecha && d.monto > 0);
        if (!dep.length) { alert('El archivo no tiene depósitos (montos positivos).'); return; }
        const desde = dep.reduce((a, d) => d.fecha < a ? d.fecha : a, '9999'), hasta = dep.reduce((a, d) => d.fecha > a ? d.fecha : a, '0000');
        const byCheckout = new Map();
        db.ingresos.filter(i => !i.anulado && i.libro === 'LLC' && i.fecha && i.total != null && i.metodo !== 'Efectivo' && i.fecha >= addDays(desde, -4) && i.fecha <= hasta)
            .forEach(i => {
                const key = i.checkout ? JSON.stringify([i.checkout, i.fecha, i.metodo]) : i.id;
                if (!byCheckout.has(key)) byCheckout.set(key, []);
                byCheckout.get(key).push(i);
            });
        const cob = [...byCheckout.values()].map(members => {
            const first = members[0];
            const total = r2(members.reduce((sum, i) => sum + i.total, 0));
            const fee = members.reduce((sum, i) => sum + (i.comision || 0), 0);
            return { ...first, members, total, cliente: [...new Set(members.map(i => i.cliente))].join(' + '),
                esperado: isCard(first.metodo) ? [r2(total - fee), total] : [total] };
        });
        const usados = new Set(), pares = [];
        cob.sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(c => {
            const cand = dep.filter(d => !usados.has(d.k) && d.fecha >= c.fecha && d.fecha <= addDays(c.fecha, 4) && c.esperado.some(e => Math.abs(e - d.monto) < 0.02)).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
            if (cand) { usados.add(cand.k); pares.push({ cobros: [c], dep: cand }); c.ok = true; }
        });
        const porDia = {}; cob.filter(c => !c.ok && isCard(c.metodo)).forEach(c => (porDia[c.fecha] = porDia[c.fecha] || []).push(c));
        Object.entries(porDia).forEach(([f, cs]) => {
            const neto = r2(cs.reduce((s, c) => s + c.esperado[0], 0)), bruto = r2(cs.reduce((s, c) => s + c.total, 0));
            const cand = dep.find(d => !usados.has(d.k) && d.fecha >= f && d.fecha <= addDays(f, 4) && (Math.abs(d.monto - neto) < 0.02 || Math.abs(d.monto - bruto) < 0.02));
            if (cand) { usados.add(cand.k); pares.push({ cobros: cs, dep: cand }); cs.forEach(c => c.ok = true); }
        });
        conc = { nombre, desde, hasta, pares, sinDep: cob.filter(c => !c.ok), sinCobro: dep.filter(d => !usados.has(d.k)) };
        render();
    }
    function viewConciliacion(body) {
        const tabla = (titulo, head, rows) => `<div class="card overflow-hidden"><h3 class="text-xl italic px-5 pt-4 pb-2">${titulo}</h3><div class="overflow-x-auto"><table class="t"><thead><tr>${head.map(x => `<th class="${x.startsWith('$') ? 'num' : ''}">${x.replace('$', '')}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="text-sm opacity-60 text-center py-4">Nada aquí.</td></tr>`}</tbody></table></div></div>`;
        body.innerHTML = `<div class="card p-5 mb-4 text-sm space-y-3">
            <p>QuickAccept no se conecta con este sistema. Para comprobar que cada cobro llegó al banco (y que no falta registrar ninguno):</p>
            <ol class="list-decimal pl-5 space-y-1 text-[13px]"><li>En chase.com abre la cuenta Chase Business, elige las fechas y descarga la actividad en <b>CSV</b>.</li><li>Súbelo aquí. Se cruza cada depósito con los cobros que no fueron en efectivo, por monto y fecha.</li></ol>
            <div class="flex flex-wrap gap-2 items-center"><label class="abtn cursor-pointer">Subir CSV de Chase<input type="file" accept=".csv,text/csv" id="acc-cfile" class="hidden"></label>
              <span class="text-xs opacity-60">${conc ? `${esc(conc.nombre)} · depósitos del ${fdate(conc.desde)} al ${fdate(conc.hasta)}` : ''}</span></div></div>` +
            (conc ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">${[['Cuadran', conc.pares.length, 'depósitos con su cobro', 'b-ok'], ['Cobros sin depósito', conc.sinDep.length, 'revisa si QuickAccept o el cliente lo pagó', 'b-pend'], ['Depósitos sin cobro', conc.sinCobro.length, 'ingreso o aporte sin registrar', 'b-sd']]
                .map(([a, b, c, cls]) => `<div class="card p-4"><span class="badge ${cls}">${a}</span><p class="text-3xl font-semibold mt-2">${b}</p><p class="text-[11px] opacity-60">${c}</p></div>`).join('')}</div>
              <div class="space-y-4">` +
              tabla('Depósitos sin cobro registrado', ['Fecha', 'Descripción en el banco', '$Monto', ''], conc.sinCobro.map(d => `<tr><td>${fdate(d.fecha)}</td><td class="text-xs">${esc(d.desc)}</td><td class="num">${money(d.monto)}</td>
                <td class="whitespace-nowrap"><button class="text-xs text-[#B76E88] hover:underline mr-2" onclick="Acc.irACobros()">Registrar cobro</button><button class="text-xs opacity-60 hover:underline" onclick="Acc.depAporte('${d.fecha}', ${d.monto})">Es aporte de socio</button></td></tr>`).join('')) +
              tabla('Cobros sin depósito', ['Fecha', 'Cliente', 'Método', '$Esperado'], conc.sinDep.map(c => `<tr><td>${fdate(c.fecha)}</td><td>${esc(c.cliente)}</td><td class="text-xs">${esc(c.metodo)}</td><td class="num">${money(c.esperado[0])}</td></tr>`).join('')) +
              tabla('Cuadran', ['Depósito', 'Cobro(s)', '$Monto'], conc.pares.map(p => `<tr><td>${fdate(p.dep.fecha)}<div class="text-[11px] opacity-60">${esc(p.dep.desc)}</div></td><td class="text-xs">${p.cobros.map(c => `${fdate(c.fecha)} · ${esc(c.cliente)} · ${esc(c.metodo)}`).join('<br>')}</td><td class="num">${money(p.dep.monto)}</td></tr>`).join('')) +
              `<div class="flex justify-end"><button class="abtn" onclick="Acc.guardarConciliacion()">Marcar los cobros que cuadran como conciliados</button></div></div>` : '');
        $('acc-cfile').onchange = e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => conciliar(String(rd.result), f.name); rd.readAsText(f); };
    }
    async function guardarConciliacion() {
        const ids = conc.pares.flatMap(p => p.cobros.flatMap(c => c.members)).filter(c => c.tabla === 'payments' && !c.conciliado).map(c => c.pid);
        if (!ids.length) { toast('No hay cobros nuevos para marcar.'); return; }
        const { error } = await _supabase.from('payments').update({ reconciled_at: new Date().toISOString() }).in('id', ids);
        if (error) { alert('No se pudo guardar: ' + error.message); return; }
        await refresh(); toast(`${ids.length} cobros marcados como conciliados.`);
    }
    function irACobros() { const link = [...document.querySelectorAll('.nav-link')].find(a => /payments-view/.test(a.getAttribute('onclick') || '')); if (link) link.click(); }
    function depAporte(fecha, monto) { openMov(null, 'Freddy').then(() => { $('acc-m-fecha').value = fecha; $('acc-m-monto').value = monto; }); }

    // ---------- Reportes
    const anios = () => [...new Set(months().map(m => m.slice(0, 4)))].sort();
    let rAnio = null;
    function fiscal(anio, antesDe) {
        const inY = f => f && (antesDe ? f.slice(0, 4) < antesDe : f.slice(0, 4) === anio);
        const r = { l1a: 0, l7: 0, cogs: 0, rent: 0, otras: 0, comidas: 0, comidasNoDed: 0, s179: 0, nodeduc: 0, noGasto: 0, revisar: 0, porCat: {} };
        db.ingresos.filter(i => !i.anulado && i.libro === 'LLC' && inY(i.fecha)).forEach(i => { if (i.categoria === 'Otro ingreso') r.l7 += i.monto || 0; else r.l1a += i.monto || 0; r.l1a += (i.recargo || 0) + (i.ajuste || 0); });
        db.gastos.filter(g => g.libro === 'LLC' && inY(g.fecha)).forEach(g => {
            const t = catTipo(g.categoria), v = g.monto; r.porCat[g.categoria] = (r.porCat[g.categoria] || 0) + v;
            if (t === 'Costo de ventas') r.cogs += v; else if (g.categoria === 'Renta de cabina/suite' || g.categoria === 'Alquiler de cabina') r.rent += v;
            else if (g.categoria === 'Comidas de negocio (50%)') { r.comidas += v / 2; r.comidasNoDed += v / 2; }
            else if (t === 'Gasto operativo') r.otras += v; else if (t === 'Activo') r.s179 += v; else if (t === 'No deducible') r.nodeduc += v;
            else if (t === 'No es gasto') r.noGasto += v; else r.revisar += v;
        });
        r.l21 = r.otras + r.comidas; r.ordinario = r.l1a - r.cogs + r.l7 - r.rent - r.l21; r.capital = r.ordinario - r.s179 - r.nodeduc - r.comidasNoDed;
        Object.keys(r).forEach(k => typeof r[k] === 'number' && (r[k] = r2(r[k])));
        return r;
    }
    function capitalSocio(socio, anio) {
        const mov = (tipo, cond) => db.movimientos.filter(x => x.confirmado && x.tipo === tipo && cond(x.fecha)).reduce((s, x) => s + x.monto * share(x.socio, socio), 0);
        const antes = f => f.slice(0, 4) < anio, en = f => f.slice(0, 4) === anio;
        const inicial = mov('Aporte de capital', antes) - mov('Retiro de capital', antes) + fiscal(anio, anio).capital * SHARE(socio);
        const aportes = mov('Aporte de capital', en), retiros = mov('Retiro de capital', en), resultado = fiscal(anio).capital * SHARE(socio);
        return { inicial: r2(inicial), aportes: r2(aportes), resultado: r2(resultado), retiros: r2(retiros), final: r2(inicial + aportes + resultado - retiros) };
    }
    const lineas1065 = f => [['1a', 'Ingresos brutos (ventas, recargos y ajustes)', f.l1a], ['2', 'Costo de ventas (todo lo comprado; falta restar el inventario al 31 de dic.)', -f.cogs],
        ['7', 'Otros ingresos', f.l7], ['13', 'Alquiler', -f.rent], ['21', 'Otras deducciones (incluye 50% de comidas)', -f.l21], ['23', 'Resultado ordinario estimado', f.ordinario],
        ['4562', 'Equipo para Sec. 179 (va aparte en el K-1)', f.s179], ['—', 'No deducible (multas y 50% de comidas)', f.nodeduc + f.comidasNoDed],
        ['—', 'No es gasto (depósito de garantía)', f.noGasto], ['—', 'Por revisar antes de declarar', f.revisar]];
    function viewReportes(body) {
        if (!rAnio || !anios().includes(rAnio)) rAnio = anios().slice(-1)[0];
        const f = fiscal(rAnio), cs = SOCIOS.map(s => capitalSocio(s, rAnio));
        const line = (a, b, c, cls = '') => `<div class="stmt-line ${cls}"><span><span class="text-[10px] font-bold text-[#B76E88] inline-block w-10">${a}</span>${b}</span><span class="num ${c < 0 ? 'neg' : ''}">${money(c)}</span></div>`;
        const m2 = [['Saldo al inicio del año', 'inicial'], ['(+) Aportes', 'aportes'], ['(+/−) Resultado asignado', 'resultado'], ['(−) Retiros', 'retiros'], ['Saldo al final del año', 'final']];
        body.innerHTML = `<div class="card p-4 mb-4 flex flex-wrap items-end gap-3"><div class="w-36"><label class="lbl" for="acc-ra">Año fiscal</label><select id="acc-ra">${anios().slice().reverse().map(a => `<option ${a === rAnio ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
            <div class="w-40"><label class="lbl" for="acc-cm">Cierre del mes</label><select id="acc-cm">${months().slice().reverse().map(x => `<option value="${x}">${mesLabel(x)}</option>`).join('')}</select></div><button class="soft" onclick="Acc.cierreMes(document.getElementById('acc-cm').value)">Ver cierre / PDF</button>
            <div class="flex flex-wrap gap-2 ml-auto"><button class="abtn" onclick="Acc.exportContadora()">Reporte para la contadora (Excel)</button><button class="soft" onclick="Acc.exportFormatoSheet()">Excel con formato del Sheet</button></div></div>
          <div class="grid md:grid-cols-2 gap-4"><div class="card p-5"><h3 class="text-2xl italic">Form 1065 (estimado)</h3><p class="text-xs opacity-60 mb-3">Para revisar con la contadora. Libro LLC, sin cobros anulados.</p>
            ${lineas1065(f).map(([a, b, c], i) => line(a, b, c, i === 5 ? 'total' : '')).join('')}
            <details class="mt-4 text-sm"><summary class="cursor-pointer text-[#B76E88] text-xs uppercase tracking-widest font-bold">Gastos por categoría</summary>${Object.entries(f.porCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="flex justify-between py-1 border-b border-[#F4EDF1]"><span>${esc(k)}</span><span class="num">${money(v)}</span></div>`).join('')}</details></div>
          <div class="space-y-4"><div class="card p-5"><h3 class="text-2xl italic">Schedule K-1 por socio</h3><table class="t mt-2"><thead><tr><th>Casilla</th><th class="num">Freddy</th><th class="num">Samuel</th></tr></thead><tbody>
              <tr><td>Box 1 · Resultado ordinario</td>${cell(f.ordinario * SHARE('Freddy'))}${cell(f.ordinario * SHARE('Samuel'))}</tr>
              <tr><td>Box 12 · Deducción Sec. 179</td>${cell(f.s179 * SHARE('Freddy'))}${cell(f.s179 * SHARE('Samuel'))}</tr>
              <tr><td>Box 18 · Gastos no deducibles</td>${cell((f.nodeduc + f.comidasNoDed) * SHARE('Freddy'))}${cell((f.nodeduc + f.comidasNoDed) * SHARE('Samuel'))}</tr></tbody></table></div>
            <div class="card p-5"><h3 class="text-2xl italic">Cuentas de capital (M-2)</h3><table class="t mt-2"><thead><tr><th></th><th class="num">Freddy</th><th class="num">Samuel</th></tr></thead><tbody>${m2.map(([l, k], i) => `<tr class="${i === 4 ? 'font-bold' : ''}"><td>${l}</td>${cell(i === 3 ? -cs[0][k] : cs[0][k])}${cell(i === 3 ? -cs[1][k] : cs[1][k])}</tr>`).join('')}</tbody></table>
              <p class="text-[11px] opacity-60 mt-2">Base fiscal. Lo que la LLC les debe en reembolsos no es capital: es una deuda de la LLC y va aparte. Solo cuenta movimientos confirmados.</p></div></div></div>`;
        $('acc-ra').onchange = e => { rAnio = e.target.value; render(); };
    }
    let xlsxLoading = null;
    function needXlsx() {
        if (window.XLSX) return Promise.resolve();
        return xlsxLoading = xlsxLoading || new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = () => { xlsxLoading = null; fail(new Error('No se pudo cargar la librería de Excel.')); }; document.head.appendChild(s); });
    }
    const asDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const sheet = (rows, w) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Sin datos' }], { cellDates: true }); if (w) ws['!cols'] = w.map(x => ({ wch: x })); return ws; };
    async function exportContadora() {
        try { await needXlsx(); } catch (e) { alert(e.message); return; }
        const anio = rAnio, f = fiscal(anio), wb = XLSX.utils.book_new(), add = (n, rows, w) => XLSX.utils.book_append_sheet(wb, sheet(rows, w), n);
        const enAnio = x => (x.fecha || '').slice(0, 4) === anio;
        add('Resumen 1065', lineas1065(f).map(([a, b, c]) => ({ Línea: a, Concepto: b, Monto: c })), [8, 60, 14]);
        add('K-1', SOCIOS.map(s => ({ Socio: s, Participación: SHARE(s), 'Box 1 Resultado ordinario': r2(f.ordinario * SHARE(s)), 'Box 12 Sec. 179': r2(f.s179 * SHARE(s)), 'Box 18 No deducibles': r2((f.nodeduc + f.comidasNoDed) * SHARE(s)) })));
        add('M-2 Capital', SOCIOS.map(s => { const c = capitalSocio(s, anio); return { Socio: s, 'Saldo inicial': c.inicial, Aportes: c.aportes, 'Resultado asignado': c.resultado, Retiros: c.retiros, 'Saldo final': c.final }; }));
        add('Ingresos', db.ingresos.filter(i => enAnio(i) && i.libro === 'LLC' && !i.anulado).map(i => ({ Fecha: asDate(i.fecha), Cliente: i.cliente, Servicio: i.servicio, Categoría: i.categoria, Método: i.metodo, Cuenta: i.cuenta, 'Venta sin impuesto': i.monto, Impuesto: i.impuesto || 0, 'Recargo tarjeta': i.recargo || 0, 'Total cobrado': i.total, 'Total original': i.original, 'Ajuste de cobro': i.ajuste || 0, Propina: i.propina || 0, Nota: i.nota })), [11, 22, 40, 14, 16, 24, 14, 10, 12, 12, 14, 14, 12, 40]);
        add('Gastos', db.gastos.filter(g => enAnio(g) && g.libro === 'LLC').map(g => { const c = db.categorias.find(x => x.name === g.categoria) || {};
            return { Fecha: asDate(g.fecha), Descripción: g.descripcion, Proveedor: g.proveedor, Categoría: g.categoria, Tipo: c.kind || 'Revisar', 'Línea 1065': c.form_line || '', Monto: g.monto,
                Deducible: g.categoria === 'Comidas de negocio (50%)' ? r2(g.monto / 2) : (['Costo de ventas', 'Gasto operativo', 'Activo'].includes(c.kind) ? g.monto : 0), 'Pagado por': g.pagado_por, Cuenta: g.cuenta, Nota: g.nota }; }), [11, 45, 20, 30, 15, 30, 12, 12, 14, 22, 40]);
        add('Activos Sec. 179', db.gastos.filter(g => enAnio(g) && g.libro === 'LLC' && catTipo(g.categoria) === 'Activo').map(g => ({ Activo: g.descripcion, 'Fecha en servicio': asDate(g.fecha), Costo: g.monto, 'Uso negocio': 1, 'Pagado por': g.pagado_por })), [45, 14, 12, 10, 14]);
        add('Impuesto ventas', trimestres().filter(q => q.meses.some(m => m.startsWith(anio))).map(q => { const r = trimestreData(q);
            const d = r.decl || {};
            return { Trimestre: r.label, 'Ventas servicios': r2(r.baseServ), 'Ventas productos': r2(r.baseProd), 'Impuesto servicios': r2(r.taxServ), 'Impuesto productos': r2(r.taxProd), 'Total a pagar': r.total, 'Fecha límite': asDate(r.vence),
                'ST-100': r.estado, 'Fecha de presentación': asDate(d.filed_on), Confirmación: d.confirmation || '', 'Ventas brutas declaradas': d.gross_sales ?? '', 'Ventas no gravables': d.nontaxable_sales ?? '',
                'Ventas gravables': d.taxable_sales ?? '', 'Impuesto declarado': d.tax_due ?? '', 'Monto pagado': d.amount_paid ?? '' }; }));
        const est = []; SOCIOS.forEach(s => { let debe = 0; months().forEach(m => { const r = socioMes(s, m); debe += r.gastos - r.reembolsos;
            if (m.startsWith(anio)) est.push({ Socio: s, Mes: m, Aportes: r2(r.aportes), Retiros: r2(r.retiros), 'De eso, aportes al fondo': r2(r.fondoIn), 'De eso, retiros del fondo': r2(r.fondoOut), 'Gastos pagados': r2(r.gastos), 'Reembolsos recibidos': r2(r.reembolsos), 'LLC le debe (acumulado)': r2(debe) }); }); });
        add('Socios mensual', est);
        add('Por revisar', [...db.gastos.filter(g => enAnio(g) && g.libro === 'LLC' && (g.categoria === 'Revisar' || g.estado === 'Sin dato')).map(g => ({ Tipo: 'Gasto', Fecha: asDate(g.fecha), Detalle: g.descripcion, Monto: g.monto, Motivo: g.categoria === 'Revisar' ? 'Decidir si es del negocio' : 'Falta estado de reembolso' })),
            ...db.ingresos.filter(i => (enAnio(i) || !i.fecha) && i.monto == null).map(i => ({ Tipo: 'Ingreso', Fecha: asDate(i.fecha), Detalle: `${i.cliente}: ${i.servicio}`, Monto: '', Motivo: 'Falta monto o fecha' })),
            ...db.movimientos.filter(m => enAnio(m) && !m.confirmado).map(m => ({ Tipo: 'Socio', Fecha: asDate(m.fecha), Detalle: `${m.socio}: ${m.concepto}`, Monto: m.monto, Motivo: 'Movimiento sin confirmar' }))]);
        add('NJ fuera de la LLC', [...db.ingresos.filter(i => enAnio(i) && i.libro !== 'LLC' && !i.anulado).map(i => ({ Tipo: 'Ingreso', Fecha: asDate(i.fecha), Detalle: `${i.cliente}: ${i.servicio}`, Monto: i.monto })),
            ...db.gastos.filter(g => enAnio(g) && g.libro !== 'LLC').map(g => ({ Tipo: 'Gasto', Fecha: asDate(g.fecha), Detalle: g.descripcion, Monto: g.monto }))]);
        XLSX.writeFile(wb, `Piel Spa - reporte para la contadora ${anio}.xlsx`);
    }
    async function exportFormatoSheet() {
        try { await needXlsx(); } catch (e) { alert(e.message); return; }
        const wb = XLSX.utils.book_new(), mes = f => f ? asDate(f.slice(0, 7) + '-01') : '';
        XLSX.utils.book_append_sheet(wb, sheet(db.ingresos.map(i => ({ Fecha: asDate(i.fecha), Mes: mes(i.fecha), Cliente: i.cliente, 'Servicio realizado': i.servicio, Categoría: i.categoria,
            'Método de pago': i.metodo, 'Cuenta donde entró': i.cuenta, Libro: i.anulado ? 'Anulado' : i.libro, 'Monto del servicio ($)': i.monto, 'Lleva impuesto': i.impuesto ? 'Sí' : 'No', 'Impuesto ($)': i.impuesto || 0,
            'Recargo tarjeta ($)': i.recargo || 0, 'Total cobrado ($)': i.total, 'Total original ($)': i.original, 'Ajuste de cobro ($)': i.ajuste || 0, 'Propina ($)': i.propina || 0, 'ID cobro conjunto': i.conjunto ? i.checkout : '', Nota: i.nota, Origen: i.tabla === 'payments' ? 'Cobros' : 'Libro original' })), [11, 11, 22, 40, 16, 15, 24, 20, 14, 10, 12, 12, 14, 14, 14, 12, 36, 50, 14]), 'Ingresos');
        XLSX.utils.book_append_sheet(wb, sheet(db.ingresos.flatMap(i => (i.detalle_servicios || []).map(line => ({
            Fecha: asDate(i.fecha), 'ID cobro': i.pid, Servicio: line.name,
            Categoría: line.category, Bruto: line.amount, Descuento: line.discount, 'Neto antes de impuestos': r2(line.amount - line.discount),
            Libro: i.anulado ? 'Anulado' : i.libro,
        }))), [11, 36, 32, 24, 14, 14, 20, 14]), 'Detalle servicios');
        XLSX.utils.book_append_sheet(wb, sheet(db.gastos.map(g => ({ Fecha: asDate(g.fecha), Mes: mes(g.fecha), Descripción: g.descripcion, Proveedor: g.proveedor, Categoría: g.categoria, Tipo: catTipo(g.categoria),
            Libro: g.libro, 'Monto ($)': g.monto, 'Pagado desde': paidFrom(g), 'Estado de liquidación': g.estado, 'Pagado desde (liquidación)': g.reembolsado_desde, 'Origen de fondos': g.origen_fondos, 'Monto liquidado ($)': paymentRecorded(g.estado) ? refundAmount(g) : '', 'Fecha de liquidación': asDate(g.fecha_reembolso),
            'Mes de liquidación': paymentRecorded(g.estado) ? mes(g.fecha_reembolso || g.fecha) : '', Reembolsable: reembolsable(g) ? 'Sí' : 'No', Nota: g.nota, Origen: g.source })), [11, 11, 45, 20, 30, 15, 20, 12, 22, 10, 14, 22, 12, 11, 11, 50, 12]), 'Gastos');
        XLSX.utils.book_append_sheet(wb, sheet(db.movimientos.map(m => ({ Fecha: asDate(m.fecha), Mes: mes(m.fecha), Socio: m.socio, Tipo: movLabel(m), 'Monto ($)': m.monto, Concepto: m.concepto,
            Confirmado: m.confirmado ? 'Sí' : 'No', Origen: 'Contabilidad', Nota: m.nota, Destino: m.destino, 'Monto destinado ($)': m.destino ? m.asignado : '', Detalle: m.detalle })), [11, 11, 16, 26, 12, 50, 11, 14, 50, 25, 14, 35]), 'Movimientos socios');
        XLSX.writeFile(wb, `Libro Contable PIEL SPA - datos ${today()}.xlsx`);
    }

    // ---------- Panel: the original Sheet's DASHBOARD, one column per month
    const GRUPOS = [['Costo de ventas', 'Costos variables (insumos y productos)'], ['Gasto operativo', 'Gastos fijos y operativos'],
        ['Activo', 'Equipo (activos)'], ['No deducible', 'No deducible'], ['No es gasto', 'No es gasto (depósitos)'], ['Revisar', 'Por revisar']];
    // Rows: {t:'h'|'r'|'tot'|'sep', label, v:{month:value}, cat?, mov?}
    function panelRows(ms) {
        const rows = [], z = () => Object.fromEntries(ms.map(m => [m, 0]));
        const add = (label, fn, extra = {}) => { const v = z(); ms.forEach(m => v[m] = r2(fn(m))); rows.push({ t: 'r', label, v, ...extra }); return v; };
        const ingLLC = m => db.ingresos.filter(i => !i.anulado && i.libro === 'LLC' && ym(i.fecha) === m);
        const mov = (tipo, m) => db.movimientos.filter(x => x.confirmado && x.tipo === tipo && ym(x.fecha) === m).reduce((s, x) => s + x.monto, 0);
        const gas = (cat, m) => db.gastos.filter(g => g.libro === 'LLC' && g.categoria === cat && ym(g.fecha) === m).reduce((s, g) => s + g.monto, 0);
        const sum = (...vs) => { const v = z(); ms.forEach(m => v[m] = r2(vs.reduce((s, x) => s + (x.sign || 1) * x.v[m], 0))); return v; };
        rows.push({ t: 'h', label: 'A · Entradas' });
        const ap = add('Aportes de capital (socios)', m => mov('Aporte de capital', m));
        const pr = add('Préstamos de socios', m => mov('Préstamo del socio', m));
        const ve = add('Ventas de servicios y productos', m => ingLLC(m).filter(i => i.categoria !== 'Otro ingreso').reduce((s, i) => s + (i.monto || 0), 0));
        const re = add('Recargos de tarjeta', m => ingLLC(m).reduce((s, i) => s + (i.recargo || 0), 0));
        const ot = add('Otros ingresos (bono, etc.)', m => ingLLC(m).filter(i => i.categoria === 'Otro ingreso').reduce((s, i) => s + (i.monto || 0), 0));
        const ajustes = add('Ajustes de cobros', m => ingLLC(m).reduce((s, i) => s + (i.ajuste || 0), 0));
        const tips = add('Propinas recibidas', m => ingLLC(m).reduce((s, i) => s + (i.propina || 0), 0));
        const totE = sum({ v: ap }, { v: pr }, { v: ve }, { v: re }, { v: ot }, { v: ajustes }, { v: tips }); rows.push({ t: 'tot', label: 'Total entradas', v: totE });
        rows.push({ t: 'h', label: 'B · Salidas' });
        const grupoV = {};
        GRUPOS.forEach(([kind, titulo]) => {
            const cats = db.categorias.filter(c => c.kind === kind);
            if (!cats.length) return;
            rows.push({ t: 'sub', label: titulo });
            const vs = cats.map(c => add(c.name, m => gas(c.name, m), { cat: c.name }));
            grupoV[kind] = sum(...vs.map(v => ({ v })));
        });
        const totS = sum(...Object.values(grupoV).map(v => ({ v }))); rows.push({ t: 'tot', label: 'Total gastos', v: totS });
        const ret = add('Retiros de capital (socios)', m => mov('Retiro de capital', m));
        const pp = add('Pagos de préstamos a socios', m => mov('Pago de préstamo al socio', m));
        rows.push({ t: 'tot', label: 'Balance del mes (entradas − salidas)', v: sum({ v: totE }, { v: totS, sign: -1 }, { v: ret, sign: -1 }, { v: pp, sign: -1 }) });
        rows.push({ t: 'h', label: 'C · Resultado y K-1' });
        const res = sum({ v: ve }, { v: re }, { v: ot }, { v: ajustes }, { v: grupoV['Costo de ventas'] || z(), sign: -1 }, { v: grupoV['Gasto operativo'] || z(), sign: -1 });
        rows.push({ t: 'tot', label: 'Resultado (ventas − costos − gastos operativos)', v: res });
        SOCIOS.forEach(s => { const v = z(); ms.forEach(m => v[m] = r2(res[m] * SHARE(s))); rows.push({ t: 'r', label: `${s} · ${SHARE(s) * 100}%`, v }); });
        rows.push({ t: 'h', label: 'D · Socios (saldo al cierre del mes)' });
        SOCIOS.forEach(s => add(`La LLC le debe a ${s}`, m => socioAcumulado(s, m).debe, { acum: true }));
        SOCIOS.forEach(s => add(`Capital de ${s}`, m => socioAcumulado(s, m).capital, { acum: true }));
        SOCIOS.forEach(s => add(`Incluye ${fundName(s)}`, m => socioAcumulado(s, m).fondo, { acum: true }));
        add('Impuesto cobrado (se paga al estado)', m => ingLLC(m).reduce((s, i) => s + (i.impuesto || 0), 0));
        return rows;
    }
    let pAnio = null, pMes = null;
    function viewPanel(body) {
        const todos = months(), anios = [...new Set(todos.map(m => m.slice(0, 4)))];
        if (!pAnio || (pAnio !== 'todo' && !anios.includes(pAnio))) pAnio = today().slice(0, 4);
        const ms = pAnio === 'todo' ? todos : todos.filter(m => m.startsWith(pAnio));
        if (!pMes || !ms.includes(pMes)) pMes = ms.includes(today().slice(0, 7)) ? today().slice(0, 7) : ms[ms.length - 1];
        const rows = panelRows(ms);
        const tot = r => r.acum ? r.v[ms[ms.length - 1]] : ms.reduce((s, m) => s + r.v[m], 0);
        const celda = (r, m) => r.cat && r.v[m] ? `<td class="num"><button class="hover:underline" onclick="Acc.irGastos('${esc(r.cat)}','${m}')">${money(r.v[m])}</button></td>` : cell(r.v[m]);
        const sticky = 'position:sticky;left:0;background:inherit;z-index:1';
        body.innerHTML = `<div class="card p-4 mb-4 flex flex-wrap items-end gap-3">
            <div class="w-32"><label class="lbl" for="acc-pa">Año</label><select id="acc-pa">${anios.map(a => `<option ${a === pAnio ? 'selected' : ''}>${a}</option>`).join('')}<option value="todo" ${pAnio === 'todo' ? 'selected' : ''}>Todo</option></select></div>
            <div class="w-40 md:hidden"><label class="lbl" for="acc-pm">Mes</label><select id="acc-pm">${ms.slice().reverse().map(m => `<option value="${m}" ${m === pMes ? 'selected' : ''}>${mesLabel(m)}</option>`).join('')}</select></div>
            <p class="text-xs opacity-60 md:ml-auto">Como el DASHBOARD del Sheet. Toca un monto de gasto para ver el detalle. Solo libro LLC.</p></div>
          <div class="card overflow-hidden hidden md:block"><div class="overflow-x-auto"><table class="t">
            <thead><tr><th style="${sticky};background:#FDFBFC;z-index:2">Concepto</th>${ms.map(m => `<th class="num">${mesLabel(m)}</th>`).join('')}<th class="num">Total</th></tr></thead>
            <tbody>${rows.map(r => r.t === 'h' ? `<tr><td colspan="${ms.length + 2}" class="pt-5 font-bold text-[#B76E88] uppercase text-[11px] tracking-widest" style="background:#fff">${esc(r.label)}</td></tr>`
                : r.t === 'sub' ? `<tr><td colspan="${ms.length + 2}" class="text-[11px] font-semibold opacity-70" style="background:#FDFBFC">${esc(r.label)}</td></tr>`
                : `<tr class="${r.t === 'tot' ? 'font-bold' : ''}" style="background:${r.t === 'tot' ? '#FBF0F3' : '#fff'}"><td class="whitespace-nowrap" style="${sticky}">${esc(r.label)}</td>${ms.map(m => celda(r, m)).join('')}${cell(tot(r))}</tr>`).join('')}</tbody></table></div></div>
          <div class="md:hidden space-y-1">${rows.map(r => r.t === 'h' ? `<p class="pt-4 pb-1 font-bold text-[#B76E88] uppercase text-[11px] tracking-widest">${esc(r.label)}</p>`
                : r.t === 'sub' ? `<p class="pt-2 text-[12px] font-semibold opacity-70">${esc(r.label)}</p>`
                : (r.v[pMes] || r.t === 'tot') ? `<div class="flex justify-between gap-3 px-3 py-2 rounded-lg ${r.t === 'tot' ? 'bg-[#FBF0F3] font-bold' : 'bg-white border border-[#EDE1E7]'}" ${r.cat ? `onclick="Acc.irGastos('${esc(r.cat)}','${pMes}')"` : ''}><span class="text-sm">${esc(r.label)}</span><span class="num text-sm ${r.v[pMes] < 0 ? 'neg' : ''}">${money(r.v[pMes])}</span></div>` : '').join('')}
            <p class="text-[11px] opacity-60 pt-2">En el teléfono se muestra un mes; las filas en cero se ocultan.</p></div>`;
        $('acc-pa').onchange = e => { pAnio = e.target.value; render(); };
        $('acc-pm').onchange = e => { pMes = e.target.value; render(); };
    }
    function irGastos(cat, mes) { Hoja.filter('gastos', { cat, mes }); view = 'gastos'; render(); }

    // ---------- Gastos fijos (monthly, created by acct_generate_recurring)
    const FIXED_KEYS = ['description', 'vendor', 'category', 'amount', 'day_of_month', 'paid_by', 'account', 'starts_on', 'ends_on', 'active', 'note'];
    const fixedDb = f => Object.fromEntries(FIXED_KEYS.map(key => [key, key === 'active' ? !!f.active : key === 'amount' ? Number(f.amount) : f[key] === '' ? null : f[key] ?? null]));
    function settleFixed(prev, patch) {
        const f = { ...prev, ...patch };
        if ('amount' in patch && !(f.amount > 0)) throw new Error('Escribe un monto mayor que cero.');
        if ('day_of_month' in patch && !(f.day_of_month >= 1 && f.day_of_month <= 31)) throw new Error('El día debe estar entre 1 y 31.');
        if (f.ends_on && f.starts_on && f.ends_on < f.starts_on) throw new Error('«Hasta» no puede ser antes de «Desde».');
        const owner = 'account' in patch && !('paid_by' in patch) && findAccount(f.account)?.default_payer;
        if (FIXED_PAYERS.includes(owner)) f.paid_by = owner;
        return f;
    }
    // Months that already passed since "Desde" are created as expenses, as the form does.
    const pastMonth = f => f.active && f.starts_on && f.starts_on.slice(0, 7) < today().slice(0, 7);
    const agreePast = f => confirm(`«${f.description}» empieza el ${fdate(f.starts_on)}. Se crearán los gastos de los meses que ya pasaron y todavía no existen. ¿Seguir?`);
    async function createDue() {
        const { data: n, error } = await _supabase.rpc('acct_generate_recurring');
        if (error) { toast('Guardado. No se pudieron crear los meses: ' + error.message); return 0; }
        if (n > 0) {
            const { data } = await _supabase.from('acct_expenses').select('*').is('deleted_at', null).order('spent_on', { ascending: false }).limit(5000);
            if (data) db.gastos = data.map(mapExpense);
            toast(`Se crearon ${n} gastos en Gastos.`);
        }
        return n || 0;
    }
    function viewFijos(body) {
        Hoja.table(body, {
            id: 'fijos', label: 'Gastos fijos', search: 'Buscar gasto fijo', newLabel: 'Gasto fijo', newText: 'Escribe un gasto fijo…',
            help: 'Cada gasto fijo se crea solo en Gastos el día indicado. Si un mes fue distinto, corrígelo en Gastos.',
            rows: () => db.fijos, key: f => f.id, sorter: (a, b) => b.active - a.active || String(a.description).localeCompare(String(b.description), 'es'), settle: settleFixed,
            blank: () => ({ description: '', amount: null, day_of_month: null, category: '', vendor: '', paid_by: 'LLC', account: '', starts_on: today(), ends_on: null, active: true, note: '' }),
            save: async (f, patch) => {
                const next = settleFixed(f, patch), dates = ['starts_on', 'ends_on', 'day_of_month', 'active'].some(key => key in patch);
                if (dates && pastMonth(next) && ('starts_on' in patch || patch.active) && !agreePast(next)) return null;
                const back = await putRow('acct_recurring', f.id, fixedDb(next), f, x => x, fixedDb(f));
                if (dates) await createDue();
                return back;
            },
            create: async f => {
                if (pastMonth(f) && !agreePast(f)) throw new Error('Cambia la fecha «Desde» para guardar la fila.');
                const { data, error } = await _supabase.from('acct_recurring').insert({ ...fixedDb(f), created_by: await userId() }).select('*').single();
                if (error) throw new Error(error.message);
                db.fijos.push(data);
                const n = await createDue();
                // Once it has created expenses it is paused, never erased.
                return { row: data, undo: async () => {
                    const { error } = n ? await _supabase.from('acct_recurring').update({ active: false }).eq('id', data.id) : await _supabase.from('acct_recurring').delete().eq('id', data.id);
                    if (error) throw new Error(error.message);
                    if (n) data.active = false; else db.fijos = db.fijos.filter(x => x !== data);
                } };
            },
            counts: f => f.active, rowClass: f => f.active ? '' : 'off',
            columns: [
                { key: 'description', label: 'Gasto fijo', required: true },
                { key: 'amount', label: 'Monto al mes', type: 'money', required: true, total: true },
                { key: 'day_of_month', label: 'Día', type: 'int', required: true },
                { key: 'category', label: 'Categoría', type: 'select', required: true, options: () => db.categorias.filter(c => ['Gasto operativo', 'Costo de ventas'].includes(c.kind)).map(c => c.name) },
                { key: 'vendor', label: 'Proveedor', list: () => db.gastos.map(g => g.proveedor) },
                { key: 'account', label: 'Cuenta o tarjeta', type: 'select', options: accountNames },
                { key: 'paid_by', label: 'Lo paga', type: 'select', required: true, options: FIXED_PAYERS.map(p => ({ v: p, t: payerLabel(p) })) },
                { key: 'active', label: 'Activo', type: 'bool', tone: f => f.active ? 'ok' : 'low' },
                { key: 'starts_on', label: 'Desde', type: 'date', today: true, required: true },
                { key: 'ends_on', label: 'Hasta', type: 'date', today: true },
                { key: 'note', label: 'Nota' },
            ],
            info: list => [`${list.filter(f => f.active).length} activos`, `${money(list.filter(f => f.active).reduce((s, f) => s + Number(f.amount), 0))} al mes`],
            actions: [{ label: 'Abrir ficha', need: 'row', run: ({ row }) => openFijo(row.id) }],
        });
    }
    function openFijo(id) {
        let dlg = $('acc-df');
        if (!dlg) {
            document.body.insertAdjacentHTML('beforeend', `<dialog id="acc-df" class="acc"><form id="acc-f-form" method="dialog" class="p-6 space-y-3">
              <h3 class="text-2xl italic" id="acc-f-title">Gasto fijo</h3><input type="hidden" id="acc-f-id">
              <div><label class="lbl" for="acc-f-desc">Descripción</label><input id="acc-f-desc" required placeholder="Ej. Renta del local, Claude, Tello"></div>
              <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="acc-f-monto">Monto al mes ($)</label><input id="acc-f-monto" inputmode="decimal" required></div>
                <div><label class="lbl" for="acc-f-dia">Día del mes</label><input id="acc-f-dia" inputmode="numeric" required></div></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" for="acc-f-cat">Categoría</label><select id="acc-f-cat"></select></div>
                <div><label class="lbl" for="acc-f-prov">Proveedor</label><input id="acc-f-prov"></div></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" for="acc-f-pag">Lo paga</label><select id="acc-f-pag"></select></div>
                <div><label class="lbl" for="acc-f-cuenta">Cuenta / tarjeta</label><select id="acc-f-cuenta"></select></div></div>
              <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="acc-f-desde">Desde</label><input type="date" id="acc-f-desde" required></div>
                <div><label class="lbl" for="acc-f-hasta">Hasta (opcional)</label><input type="date" id="acc-f-hasta"></div></div>
              <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="acc-f-act" class="accent-[#B76E88]"> Activo</label>
              <p class="text-[11px] opacity-60">Al guardar se crean los meses que ya pasaron desde la fecha "Desde". Si ya cargaste a mano algún mes, pon "Desde" en el mes siguiente.</p>
              <div class="dlg-actions flex justify-end gap-2 pt-2"><button type="button" class="soft" onclick="this.closest('dialog').close()">Cancelar</button><button class="abtn">Guardar</button></div>
            </form></dialog>`);
            dlg = $('acc-df');
            $('acc-f-form').addEventListener('submit', saveFijo);
        }
        const f = id ? db.fijos.find(x => x.id === id) : { description: '', amount: '', day_of_month: 1, category: 'Software y suscripciones', paid_by: 'LLC', account: 'Débito Chase Business', starts_on: today(), active: true };
        fill($('acc-f-cat'), db.categorias.filter(c => ['Gasto operativo', 'Costo de ventas'].includes(c.kind)).map(c => c.name));
        fill($('acc-f-pag'), FIXED_PAYERS);
        $('acc-f-title').textContent = id ? 'Editar gasto fijo' : 'Nuevo gasto fijo';
        $('acc-f-id').value = id || ''; $('acc-f-desc').value = f.description; $('acc-f-monto').value = f.amount; $('acc-f-dia').value = f.day_of_month;
        $('acc-f-cat').value = f.category; $('acc-f-prov').value = f.vendor || ''; $('acc-f-pag').value = f.paid_by;
        fillCuentas($('acc-f-cuenta'), f.account || 'Sin dato', { onChange: account => {
            if (FIXED_PAYERS.includes(account?.default_payer)) $('acc-f-pag').value = account.default_payer;
        } });
        $('acc-f-desde').value = f.starts_on; $('acc-f-hasta').value = f.ends_on || ''; $('acc-f-act').checked = !!f.active;
        dlg.showModal();
    }
    async function saveFijo(ev) {
        ev.preventDefault();
        const amount = amt($('acc-f-monto').value), dia = parseInt($('acc-f-dia').value, 10);
        if (!amount || amount <= 0) { alert('Escribe el monto.'); return; }
        if (!(dia >= 1 && dia <= 31)) { alert('El día debe estar entre 1 y 31.'); return; }
        const id = $('acc-f-id').value;
        const row = { description: $('acc-f-desc').value.trim(), amount, day_of_month: dia, category: $('acc-f-cat').value, vendor: $('acc-f-prov').value.trim() || null,
            paid_by: $('acc-f-pag').value, account: $('acc-f-cuenta').value, starts_on: $('acc-f-desde').value, ends_on: $('acc-f-hasta').value || null, active: $('acc-f-act').checked };
        const res = id ? await _supabase.from('acct_recurring').update(row).eq('id', id) : await _supabase.from('acct_recurring').insert({ ...row, created_by: await userId() });
        if (res.error) { alert('No se pudo guardar: ' + res.error.message); return; }
        const { data: n, error } = await _supabase.rpc('acct_generate_recurring');
        $('acc-df').close(); await refresh();
        toast(error ? 'Guardado. No se pudieron crear los meses: ' + error.message : n ? `Guardado. Se crearon ${n} gastos de meses que ya pasaron.` : 'Gasto fijo guardado.');
    }

    // ---------- Cierre del mes (printable: Imprimir → Guardar como PDF)
    function cierreMes(m) {
        let host = $('acc-cierre');
        if (!host) { document.body.insertAdjacentHTML('beforeend', '<dialog id="acc-cierre" class="acc" style="width:min(900px,calc(100vw - 16px))"><div class="p-4 flex justify-end gap-2 no-print border-b border-[#EDE1E7] sticky top-0 bg-white z-10"><button class="soft" onclick="this.closest(\'dialog\').close()">Cerrar</button><button class="abtn" onclick="Acc.imprimir()">Imprimir / PDF</button></div><div class="p-6 md:p-10 acc-print" id="acc-cierre-body"></div></dialog>'); host = $('acc-cierre'); }
        const rows = panelRows([m]), v = r => r.v ? r.v[m] : 0;
        const gas = db.gastos.filter(g => g.libro === 'LLC' && ym(g.fecha) === m).sort((a, b) => a.categoria.localeCompare(b.categoria) || a.fecha.localeCompare(b.fecha));
        const porCat = {}; gas.forEach(g => (porCat[g.categoria] = porCat[g.categoria] || []).push(g));
        const ing = db.ingresos.filter(i => !i.anulado && ym(i.fecha) === m).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
        const line = (a, b, cls = '') => `<div class="stmt-line ${cls}"><span>${a}</span><span class="num">${b}</span></div>`;
        const socio = s => { const ini = socioAcumulado(s, prevMonth(m)), r = socioMes(s, m);
            return `<div class="acc-nobreak"><h4 class="text-xl italic mt-2">${s}</h4>${line('Capital al inicio', money(ini.capital))}${line('(+) Aportes', money(r.aportes))}${line('(−) Retiros', money(r.retiros))}${line('Capital al final', money(ini.capital + r.aportes - r.retiros), 'total')}${line(`Incluye ${fundName(s)}`, money(ini.fondo + r.fondoIn - r.fondoOut))}
              ${line('La LLC le debía al inicio', money(ini.debe))}${line('(+) Gastos que pagó', money(r.gastos))}${line('(−) Reembolsos recibidos', money(r.reembolsos))}${line('La LLC le debe al final', money(ini.debe + r.gastos - r.reembolsos), 'total')}</div>`; };
        $('acc-cierre-body').innerHTML = `
          <div class="flex flex-wrap items-start justify-between gap-4 mb-6"><div><p class="lbl">Piel Spa LLC · Cierre del mes</p><h2 class="text-4xl italic">${mesLargo(m)}</h2></div>
            <div class="text-right text-xs opacity-60">Generado ${fdate(today())}<br>Documento interno · Form 1065, socios 50/50</div></div>
          <div class="grid md:grid-cols-2 gap-8">
            <div class="acc-nobreak"><h3 class="text-2xl italic mb-2">Resumen</h3>${rows.filter(r => r.t !== 'h' && r.t !== 'sub' && (v(r) || r.t === 'tot')).map(r => line(esc(r.label), money(v(r)), r.t === 'tot' ? 'total' : '')).join('')}</div>
            <div><h3 class="text-2xl italic mb-2">Socios</h3>${SOCIOS.map(socio).join('')}</div>
          </div>
          <h3 class="text-2xl italic mt-8 mb-2">Gastos del mes (${gas.length})</h3>
          ${Object.entries(porCat).map(([c, list]) => `<div class="acc-nobreak mb-3"><p class="font-semibold text-sm flex justify-between"><span>${esc(c)}</span><span class="num">${money(list.reduce((s, g) => s + g.monto, 0))}</span></p>
            <table class="t"><tbody>${list.map(g => `<tr><td class="whitespace-nowrap">${fdate(g.fecha)}</td><td>${esc(g.descripcion)}</td><td class="text-xs">${esc(g.pagado_por)}</td><td class="num">${money(g.monto)}</td></tr>`).join('')}</tbody></table></div>`).join('') || '<p class="text-sm opacity-60">Sin gastos.</p>'}
          <h3 class="text-2xl italic mt-8 mb-2">Ingresos del mes (${ing.length})</h3>
          ${ing.length ? `<table class="t"><thead><tr><th>Fecha</th><th>Cliente</th><th>Servicio</th><th>Método y cuenta</th><th class="num">Venta</th><th class="num">Impuesto</th><th>Libro</th></tr></thead><tbody>${ing.map(i => `<tr><td class="whitespace-nowrap">${fdate(i.fecha)}</td><td>${esc(i.cliente)}</td><td class="text-xs">${esc(i.servicio)}</td><td class="text-xs">${esc([i.metodo, i.cuenta].filter(Boolean).join(' · '))}</td><td class="num">${money(i.monto)}</td>${cell(i.impuesto || 0)}<td class="text-xs">${i.libro === 'LLC' ? 'LLC' : 'NJ fuera'}</td></tr>`).join('')}</tbody></table>` : '<p class="text-sm opacity-60">Sin ingresos.</p>'}
          <div class="grid grid-cols-2 gap-10 mt-16 acc-nobreak">${SOCIOS.map(s => `<div class="border-t border-[#2A2330] pt-2 text-sm">${s}<br><span class="text-xs opacity-60">Firma y fecha</span></div>`).join('')}</div>`;
        host.showModal();
    }

    // ---------- Google Sheets: the sheet pulls everything with its own key (tools/contabilidad-sheets-sync.gs)
    async function openSheets() {
        const { data: key, error } = await _supabase.rpc('accounting_sync_key');
        if (error) { alert(/accounting_sync_key/.test(error.message) ? 'Falta correr el SQL de supabase/migrations/20261121_accounting_fixed_and_sync.sql.' : error.message); return; }
        let dlg = $('acc-ds');
        if (!dlg) { document.body.insertAdjacentHTML('beforeend', `<dialog id="acc-ds" class="acc" style="width:min(640px,calc(100vw - 32px))"><div class="p-6 space-y-4 max-h-[85vh] overflow-y-auto" id="acc-ds-body"></div></dialog>`); dlg = $('acc-ds'); }
        const site = location.origin.includes('localhost') ? 'https://piel-spa.com' : location.origin;
        $('acc-ds-body').innerHTML = `<div class="flex items-start justify-between gap-3"><h3 class="text-3xl italic">Google Sheets</h3><button class="text-2xl opacity-40 hover:opacity-100 leading-none" onclick="this.closest('dialog').close()" aria-label="Cerrar">&times;</button></div>
          <p class="text-sm">El Sheet se actualiza solo cada 10 minutos con todo lo de Contabilidad: Panel, Gastos, Ingresos, Socios, Estado de socios y Gastos fijos. El día 1 de cada mes guarda el cierre del mes anterior en PDF en tu Google Drive.</p>
          <ol class="list-decimal pl-5 text-sm space-y-2">
            <li>Con la cuenta <b>pielspanyc@gmail.com</b>, abre <a class="underline text-[#B76E88]" href="https://sheets.new" target="_blank" rel="noopener">sheets.new</a> y llámalo <b>Libro Contable PIEL SPA</b> (uno solo para todos los años; la primera carga llena las pestañas).</li>
            <li>Menú <b>Extensiones → Apps Script</b>. Borra lo que haya y pega el código de <a class="underline text-[#B76E88]" href="${esc(site)}/tools/contabilidad-sheets-sync.gs" target="_blank" rel="noopener">${esc(site)}/tools/contabilidad-sheets-sync.gs</a>. Guarda.</li>
            <li>Vuelve al Sheet y recarga la página. Aparece el menú <b>Piel Spa · Contabilidad</b>.</li>
            <li>Menú → <b>Configurar clave</b> y pega esta clave:
              <div class="flex gap-2 mt-1"><input readonly value="${esc(key)}" id="acc-ds-key" class="font-mono text-xs"><button class="soft" onclick="navigator.clipboard.writeText(document.getElementById('acc-ds-key').value).then(()=>this.textContent='Copiada')">Copiar</button></div></li>
            <li>Menú → <b>Activar actualización automática</b> y acepta los permisos de Google.</li>
            <li>Menú → <b>Actualizar ahora</b> para la primera carga.</li>
          </ol>
          <p class="text-[12px] opacity-70">Las pestañas que escribe el sistema terminan en "· Sistema" y se reescriben cada vez: no escribas en ellas. Tus otras pestañas no se tocan. La clave solo sirve para leer la contabilidad; no la compartas.</p>`;
        if (!dlg.open) dlg.showModal();
    }

    // ---------- iPhone: home-screen page and the "Gasto Piel" Shortcut
    const ATAJO_URL = 'https://qkjmrnqkoipdltauweub.supabase.co/functions/v1/gasto-atajo';
    async function sha256(v) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
    async function openIphone() {
        let dlg = $('acc-di');
        if (!dlg) {
            document.body.insertAdjacentHTML('beforeend', `<dialog id="acc-di" class="acc" style="width:min(680px,calc(100vw - 32px))"><div class="p-6 space-y-5 max-h-[85vh] overflow-y-auto" id="acc-di-body"></div></dialog>`);
            dlg = $('acc-di');
        }
        const { data: toks, error } = await _supabase.from('acct_shortcut_tokens').select('id, partner, label, default_account, created_at, last_used_at').is('revoked_at', null).order('created_at');
        if (error) { alert(/acct_shortcut/.test(error.message) ? 'Falta correr el SQL de supabase/migrations/20261121_accounting_shortcut.sql.' : error.message); return; }
        const site = location.origin.includes('localhost') ? 'https://piel-spa.com' : location.origin;
        $('acc-di-body').innerHTML = `
          <div class="flex items-start justify-between gap-3"><h3 class="text-3xl italic">Gastos desde el iPhone</h3><button class="text-2xl opacity-40 hover:opacity-100 leading-none" onclick="this.closest('dialog').close()" aria-label="Cerrar">&times;</button></div>
          <div class="card p-4 space-y-2"><p class="lbl">Opción 1 · Ícono en la pantalla (lo más simple)</p>
            <ol class="list-decimal pl-5 text-sm space-y-1"><li>En el iPhone abre <b>${esc(site)}/gasto.html</b> en Safari e inicia sesión con tu usuario del admin.</li>
            <li>Toca Compartir <span aria-hidden="true">⬆︎</span> → <b>Agregar a inicio</b>. Queda como la app "Gasto Piel".</li></ol>
            <p class="text-[12px] opacity-70">Se abre directo en el formulario: monto, qué compraste, categoría, quién pagó y foto.</p></div>
          <div class="card p-4 space-y-3"><p class="lbl">Opción 2 · Widget de Atajos y Siri (sin abrir nada)</p>
            <p class="text-sm">Un toque en el widget (o "Oye Siri, Gasto Piel") te pregunta el monto, qué compraste, la categoría y si quieres foto, y lo guarda. Cada teléfono necesita su propio código.</p>
            <div class="grid grid-cols-3 gap-2 items-end">
              <div><label class="lbl" for="acc-di-p">Teléfono de</label><select id="acc-di-p"><option>Freddy</option><option>Samuel</option><option value="LLC">La LLC</option></select></div>
              <div><label class="lbl" for="acc-di-c">Tarjeta que más usa</label><select id="acc-di-c"></select></div>
              <button class="abtn" onclick="Acc.crearCodigo()">Crear código</button></div>
            <div id="acc-di-new"></div>
            ${(toks || []).length ? `<table class="t"><thead><tr><th>Teléfono</th><th>Tarjeta</th><th>Creado</th><th>Último uso</th><th></th></tr></thead><tbody>${toks.map(t => `<tr><td>${esc(t.label || t.partner)}</td><td class="text-xs">${esc(t.default_account || '')}</td><td class="text-xs">${fdate(t.created_at.slice(0, 10))}</td><td class="text-xs">${t.last_used_at ? fdate(t.last_used_at.slice(0, 10)) : '—'}</td><td><button class="text-xs text-red-700 hover:underline" onclick="Acc.revocarCodigo('${t.id}')">Desactivar</button></td></tr>`).join('')}</tbody></table>` : '<p class="text-xs opacity-60">Todavía no hay códigos.</p>'}
          </div>
          <details class="card p-4" open><summary class="lbl cursor-pointer">Cómo armar el atajo "Gasto Piel" (una sola vez por teléfono)</summary>
            <ol class="list-decimal pl-5 text-sm space-y-2 mt-3">
              <li>Abre la app <b>Atajos</b> → <b>+</b> → ponle de nombre <b>Gasto Piel</b>.</li>
              <li>Agrega <b>Solicitar entrada</b> · tipo <b>Número</b> · pregunta "Monto".</li>
              <li>Agrega <b>Solicitar entrada</b> · tipo <b>Texto</b> · pregunta "¿Qué compraste?".</li>
              <li>Agrega <b>Lista</b> con: <code>Insumos, Envíos, Transporte, Comidas, Equipo menor, Software, Limpieza, Reventa, Otro</code>. Debajo, <b>Elegir de la lista</b> · pregunta "Categoría".</li>
              <li>Agrega <b>Elegir del menú</b> · pregunta "¿Foto del recibo?" · opciones <b>Sí</b> y <b>No</b>. Dentro de "Sí" pon <b>Tomar foto</b>. Deja "No" vacío.</li>
              <li>Agrega <b>Obtener contenido de URL</b>: URL <code class="break-all">${ATAJO_URL}</code> · Método <b>POST</b> · Encabezados: <code>x-gasto-token</code> = tu código · Cuerpo <b>Formulario</b> con los campos:
                <code>monto</code> = Entrada proporcionada (la 1.ª), <code>descripcion</code> = Entrada proporcionada (la 2.ª), <code>categoria</code> = Elemento elegido, <code>foto</code> (tipo Archivo) = Resultado del menú.</li>
              <li>Agrega <b>Mostrar notificación</b> con "Contenido de la URL". Ahí sale "✅ Guardado…".</li>
              <li>Para el widget: mantén presionada la pantalla de inicio → <b>+</b> → <b>Atajos</b> → elige <b>Gasto Piel</b>.</li>
            </ol>
            <p class="text-[12px] opacity-70 mt-3">Si pagó otro socio o la LLC, puedes agregar un campo <code>pagado_por</code> (Freddy, Samuel o LLC). Todo lo del atajo entra como pendiente de reembolso y se corrige en Gastos si hace falta.</p>
          </details>`;
        fillCuentas($('acc-di-c'), 'Chase Ink Business Unlimited 2098');
        if (!dlg.open) dlg.showModal();
    }
    async function crearCodigo() {
        const partner = $('acc-di-p').value, cuenta = $('acc-di-c').value;
        const bytes = crypto.getRandomValues(new Uint8Array(24));
        const token = 'gp_' + btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, c => ({ '+': 'x', '/': 'y', '=': '' }[c]));
        const { error } = await _supabase.from('acct_shortcut_tokens').insert({ token_hash: await sha256(token), user_id: await userId(), partner,
            default_account: cuenta, label: partner === 'LLC' ? 'Teléfono de la LLC' : `iPhone de ${partner}` });
        if (error) { alert('No se pudo crear: ' + error.message); return; }
        await openIphone();
        $('acc-di-new').innerHTML = `<div class="border-2 border-[#B76E88] rounded-xl p-3 space-y-2"><p class="text-sm font-semibold">Código para el iPhone de ${esc(partner)}. Cópialo ahora: no se vuelve a mostrar.</p>
          <div class="flex gap-2"><input readonly value="${esc(token)}" id="acc-di-tok" class="font-mono text-xs"><button class="soft" onclick="navigator.clipboard.writeText(document.getElementById('acc-di-tok').value).then(()=>this.textContent='Copiado')">Copiar</button></div>
          <p class="text-[11px] opacity-70">Pégalo en el encabezado <code>x-gasto-token</code> del atajo (paso 6). Mándatelo por AirDrop o Notas, no por WhatsApp.</p></div>`;
    }
    async function revocarCodigo(id) {
        if (!confirm('¿Desactivar este código? El atajo de ese teléfono deja de funcionar.')) return;
        const { error } = await _supabase.from('acct_shortcut_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', id);
        if (error) { alert(error.message); return; }
        openIphone();
    }

    window.Acc = { open, refresh, refreshIfOpen: () => db && refresh(), irGastos, openFijo, cierreMes, openSheets, openIphone, crearCodigo, revocarCodigo, sortBy, openGasto, delGasto, verRecibo, openMov, openContribution, openFund, delMov, verEstado, imprimir, editBookIncome, openOtherIncome,
        guardarConciliacion, irACobros, depAporte, exportContadora, exportFormatoSheet, deleteBookIncome, manageAccounts, openDeclaracion, verDeclaracion };
})();
