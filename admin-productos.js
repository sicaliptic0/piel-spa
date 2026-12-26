// "Productos y servicios" (admin-only). Productos = public.sale_products: what Piel Spa sells,
// with prices, stock and expiry. Servicios = public.sale_services.
// Loaded by admin.html after its main script; renders into #products-view; handlers on window.Prod.
(function () {
    'use strict';
    const CATEGORIAS = ['Protector solar', 'Limpiador', 'Sérum', 'Crema', 'Contorno de ojos', 'Tratamiento', 'Mascarilla', 'Kit', 'Otro'];
    const VENCE_PRONTO_DIAS = 60;
    let rows = [], built = false, tab = 'inventario', filtro = 'todos', q = '', verEliminados = false;
    const SERVICE_STATUS = { available: 'Disponible', assessment: 'Tras valoración', soon: 'Próximamente', pending: 'Pendiente', category: 'Categoría' };
    const WEB_SERVICE_GROUPS = ['Consulta', 'Mantenimiento de mi piel', 'Manchas y melasma', 'Acné y brotes', 'Textura y poros',
        'Vello no deseado', 'Relajación y drenaje', 'Arrugas', 'Flacidez', 'Luminosidad e hidratación', 'Pérdida de volumen', 'Ojeras'];
    const groupRank = category => WEB_SERVICE_GROUPS.includes(category) ? WEB_SERVICE_GROUPS.indexOf(category) : WEB_SERVICE_GROUPS.length;
    let services = [], serviceError = '', showArchived = false, request = 0;
    let serviceProducts = [];
    let serviceBusy = false;
    const selectedServices = new Set();
    const selectedProducts = new Set();
    let productsBusy = false;

    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = n => n == null || n === '' ? '–' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const today = () => (typeof clinicDateIso === 'function' ? clinicDateIso(0) : new Date().toISOString().slice(0, 10));
    const fdate = d => d ? d.split('-').reverse().join('/') : '';
    const num = s => { const t = String(s ?? '').replace(/[$,\s]/g, ''); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
    const diasPara = d => d ? Math.round((new Date(d + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000) : null;
    const precio = p => p.promo_price > 0 ? p.promo_price : p.sale_price ?? p.suggested_price;
    const margen = p => { const pv = precio(p), c = p.cost; return pv && c != null ? Math.round((pv - c) / pv * 100) : null; };
    function toast(msg) {
        let t = $('prod-toast');
        if (!t) { t = document.createElement('div'); t.id = 'prod-toast'; t.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#2A2330] text-white text-sm px-4 py-2 rounded-full z-[90] pointer-events-none'; t.style.transition = 'opacity .3s'; document.body.appendChild(t); }
        t.textContent = msg; t.style.opacity = 1; clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = 0, 2400);
    }
    function estado(p) {
        const out = [];
        const d = diasPara(p.expires_on);
        if (d != null && d < 0) out.push(['Vencido', 'b-red']);
        else if (d != null && d <= VENCE_PRONTO_DIAS) out.push([`Vence en ${d} días`, 'b-amber']);
        if (p.stock_qty <= 0) out.push(['Sin stock', 'b-red']);
        else if (p.min_stock != null && p.stock_qty <= p.min_stock) out.push(['Stock bajo', 'b-amber']);
        if (!p.sales_taxable) out.push(['Sin sales tax', 'b-grey']);
        if (!p.active) out.push(['Archivado', 'b-grey']);
        return out.map(([t, c]) => `<span class="pbadge ${c}">${esc(t)}</span>`).join('');
    }

    const CSS = `
      .prod .card { background:#fff; border:1px solid #EDE1E7; border-radius:14px; }
      .prod .lbl { font-size:9px; text-transform:uppercase; letter-spacing:.1em; font-weight:700; color:#B76E88; }
      .prod .sub { padding:7px 14px; font-size:10px; text-transform:uppercase; letter-spacing:.12em; border-radius:99px; border:1px solid #EDE1E7; background:#fff; white-space:nowrap; }
      .prod .sub.on { background:#2A2330; color:#fff; border-color:#2A2330; font-weight:700; }
      .prod .pbtn { background:#B76E88; color:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.12em; font-weight:700; padding:9px 18px; border-radius:99px; }
      .prod .pbtn.dark { background:#2A2330; }
      .prod .soft { border:1px solid #EDE1E7; background:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.1em; font-weight:600; padding:8px 14px; border-radius:99px; }
      .prod .pbadge { font-size:9px; padding:2px 8px; border-radius:99px; text-transform:uppercase; font-weight:700; white-space:nowrap; }
      .prod .b-red { background:#F8D4D4; color:#7A1F1F; } .prod .b-amber { background:#FEF3C7; color:#92400E; } .prod .b-grey { background:#EDE1E7; color:#2A2330; }
      .prod table.t { width:100%; font-size:13px; border-collapse:collapse; }
      .prod table.t th { text-align:left; font-size:9px; text-transform:uppercase; letter-spacing:.1em; color:#8A7F8F; font-weight:700; padding:8px 10px; border-bottom:1px solid #EDE1E7; background:#FDFBFC; white-space:nowrap; }
      .prod table.t td { padding:9px 10px; border-bottom:1px solid #F4EDF1; vertical-align:top; }
      .prod table.t tbody tr { cursor:pointer; } .prod table.t tbody tr:hover td { background:#FDF7FA; }
      .prod .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; } .prod th.num { text-align:right; }
      .prod .svc-grip { cursor:grab; padding:6px; font-size:18px; color:#71364c; }
      .prod .svc-order { min-width:32px; min-height:32px; border-radius:6px; }
      .prod .svc-order:hover:not(:disabled) { background:#F4EDF1; }
      .prod .svc-order:disabled { opacity:.25; }
      .prod .svc-drop-before { box-shadow:inset 0 2px #B76E88; }
      .prod .svc-drop-after { box-shadow:inset 0 -2px #B76E88; }
      .prod table.t tbody tr.brand-row { cursor:default; } .prod table.t tbody tr.brand-row td, .prod table.t tbody tr.brand-row:hover td { background:#FBF0F3; }
      .prod .pcard { background:#fff; border:1px solid #EDE1E7; border-radius:12px; padding:12px; cursor:pointer; }
      dialog.prod { border:none; border-radius:16px; padding:0; width:min(620px, calc(100vw - 32px)); }
      dialog.prod::backdrop { background:rgba(42,35,48,.35); }
      @media (max-width:767px) { .prod input, .prod select, .prod textarea { font-size:16px !important; }
        dialog.prod { width:100vw; max-width:100vw; height:100dvh; max-height:100dvh; margin:0; border-radius:0; }
        dialog.prod .dlg-actions { position:sticky; bottom:0; background:#fff; padding:12px 0 calc(12px + env(safe-area-inset-bottom)); border-top:1px solid #EDE1E7; } }`;

    function build() {
        if (built) return; built = true;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        const root = $('products-view'); root.classList.add('prod');
        root.innerHTML = `<div class="max-w-6xl mx-auto">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div class="flex flex-wrap gap-2"><button class="sub" data-t="inventario">Inventario</button><button class="sub" data-t="productos">Productos</button><button class="sub" data-t="compras">Compras de productos</button><button class="sub" data-t="insumos">Insumos y kits</button><button class="sub" data-t="servicios">Servicios</button></div>
              <button class="soft" id="prod-quick-edit" type="button">Edición rápida</button><button class="pbtn" id="prod-add" onclick="Prod.add()">+ Producto</button>
            </div>
            <div id="prod-body"><p class="text-sm opacity-50 text-center py-10">Cargando…</p></div></div>`;
        $('prod-quick-edit').onclick = openQuickEdit;
        root.querySelectorAll('.sub').forEach(b => b.onclick = () => { tab = b.dataset.t; return open(); });
        document.body.insertAdjacentHTML('beforeend', DIALOG + SERVICE_DIALOG);
        $('prod-form').addEventListener('submit', guardar);
        $('prod-location-form').addEventListener('submit', saveLocationStock);
        $('prod-location-dlg').addEventListener('cancel', event => {
            if ($('pl-save').disabled) event.preventDefault();
        });
        $('svc-form').addEventListener('submit', saveService);
    }
    async function open() {
        build();
        const current = ++request;
        updateTabs();
        $('prod-body').innerHTML = '<p class="text-sm opacity-60 text-center py-8">Cargando…</p>';
        $('prod-body').parentElement.classList.toggle('max-w-6xl', tab !== 'inventario');
        if (tab === 'inventario') { await Inv.open($('prod-body'), () => current === request); return; }
        if (tab === 'compras' || tab === 'insumos') {
            const use = tab === 'insumos' ? 'professional' : 'retail';
            const { data, error } = await _supabase.from('inventory_purchase_lines').select('*')
                .eq('product_use', use).order('name').order('purchased_on');
            if (current !== request) return;
            if (error) {
                $('prod-body').innerHTML = '<p class="text-sm text-red-600 py-8">No se pudo cargar el registro de compras.</p>';
                return;
            }
            renderPurchases(data || []);
            return;
        }
        if (tab === 'servicios') {
            const [{ data, error }, products] = await Promise.all([
                _supabase.from('sale_services').select('*').order('sort_order').order('name').order('code'),
                _supabase.from('sale_products').select('id, name, brand, size, stock_qty, active').order('name'),
            ]);
            if (current !== request) return;
            services = data || [];
            serviceProducts = products.data || [];
            serviceError = error ? error.message : '';
            renderServices();
            return;
        }
        const [{ data, error }, catalog] = await Promise.all([
            _supabase.from('sale_products').select('*').neq('kind', 'supply').order('brand').order('name'),
            _supabase.from('skincare_products').select('id, brand, name, active, is_prescription').order('brand').order('name'),
        ]);
        if (current !== request) return;
        if (error) { $('prod-body').innerHTML = `<p class="text-sm text-red-500 text-center py-8">${esc(/sale_products/.test(error.message) ? 'Falta correr el SQL de supabase/migrations/20261121_sale_products.sql.' : error.message)}</p>`; return; }
        rows = data || [];
        skincareCatalog = catalog.error ? null : catalog.data || [];
        render();
    }

    function updateTabs() {
        document.querySelectorAll('#products-view .sub').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
        $('prod-quick-edit').classList.toggle('hidden', tab !== 'productos');
        $('prod-add').textContent = tab === 'servicios' ? '+ Servicio' : '+ Producto';
        $('prod-add').classList.toggle('hidden', ['inventario', 'compras', 'insumos'].includes(tab));
    }

    function pricingUpdate(base, mode, value) {
        if (!mode) return { promo_percent: null, promo_price: null };
        const final = mode === 'percent' ? Math.round(Math.round(base * 100) * (10000 - Math.round(value * 100)) / 10000) / 100 : value;
        if (!(base > 0 && final > 0 && final < base) || (mode === 'percent' && !(value > 0 && value < 100))) {
            throw new Error('La oferta debe ser mayor que cero y menor que el precio regular.');
        }
        return { promo_percent: mode === 'percent' ? value : null, promo_price: final };
    }

    function openQuickEdit() {
        const products = rows.filter(p => p.active && (!selectedProducts.size || selectedProducts.has(p.id)));
        const dialog = document.createElement('dialog');
        dialog.className = 'prod';
        dialog.style.width = 'min(1160px, 96vw)';
        dialog.innerHTML = `<form novalidate class="p-4 space-y-4">
            <h3 class="font-semibold text-lg">Edición rápida de productos</h3>
            <p class="text-sm">Edita varias filas y guarda los cambios juntos. La oferta usa el precio PIEL Spa regular o, si está vacío, el sugerido.</p>
            <label class="block text-sm">Filtrar productos<input type="search" data-filter autocomplete="off"></label>
            <div class="overflow-auto max-h-[55vh]"><table class="t"><thead><tr>
                <th>Producto</th><th>Sugerido</th><th>PIEL Spa regular</th><th>Tipo de oferta</th><th>Valor de oferta (% o $)</th><th>Precio final</th><th>Costo</th><th>Stock</th><th>Sales tax</th>
            </tr></thead><tbody></tbody></table></div>
            <p role="status" class="text-sm"></p>
            <div class="dlg-actions flex justify-end gap-2"><button type="button" class="soft" data-close>Cerrar</button><button class="pbtn">Guardar cambios</button></div>
        </form>`;
        const form = dialog.querySelector('form');
        const status = dialog.querySelector('[role="status"]');
        const save = form.querySelector('button.pbtn');
        const close = form.querySelector('[data-close]');
        const entries = products.map(product => {
            const tr = document.createElement('tr');
            const field = (key, label, step = '0.01') => `<input aria-label="${label}" data-field="${key}" type="number" min="0" step="${step}" max="${step === '1' ? '2147483647' : '99999999.99'}" value="${product[key] ?? ''}">`;
            tr.innerHTML = `<td class="min-w-[160px]">${esc(product.name)}<div class="text-xs opacity-70">${esc(product.brand)} · ${esc(stockLocation(product.location))}</div></td>
                <td>${field('suggested_price', 'Precio sugerido')}</td><td>${field('sale_price', 'Precio PIEL Spa regular')}</td>
                <td><select aria-label="Tipo de oferta"><option value="">Sin oferta</option><option value="percent">Porcentaje</option><option value="manual">Precio manual</option></select></td>
                <td><input aria-label="Valor de oferta" data-offer type="number" min="0.01" max="99999999.99" step="0.01"></td>
                <td><output></output></td><td>${field('cost', 'Costo')}</td><td>${field('stock_qty', 'Stock disponible', '1')}</td>
                <td><input aria-label="Lleva sales tax" data-tax type="checkbox" ${product.sales_taxable ? 'checked' : ''}></td>`;
            form.querySelector('tbody').append(tr);
            const mode = tr.querySelector('select');
            const offerValue = tr.querySelector('[data-offer]');
            mode.value = product.promo_percent != null ? 'percent' : product.promo_price != null ? 'manual' : '';
            offerValue.value = product.promo_percent ?? product.promo_price ?? '';
            const fields = [...tr.querySelectorAll('[data-field]')];
            const tax = tr.querySelector('[data-tax]');
            const signature = () => JSON.stringify([...fields.map(input => input.value), mode.value, offerValue.value, tax.checked]);
            const read = () => {
                if (fields.some(input => !input.validity.valid) || (mode.value && !offerValue.validity.valid)) throw new Error('Revisa los números de la fila.');
                const values = Object.fromEntries(fields.map(input => [input.dataset.field, num(input.value)]));
                if (values.stock_qty === null) throw new Error('Indica el stock disponible.');
                const base = values.sale_price ?? values.suggested_price;
                return { ...values, ...pricingUpdate(base, mode.value, num(offerValue.value)), sales_taxable: tax.checked };
            };
            const preview = () => {
                offerValue.disabled = !mode.value;
                const out = tr.querySelector('output');
                try { out.textContent = money(precio(read())); } catch { out.textContent = 'Revisar'; }
            };
            mode.onchange = () => { offerValue.value = ''; preview(); };
            tr.oninput = preview;
            preview();
            return { product, tr, signature, baseline: signature(), read };
        });
        form.querySelector('[data-filter]').oninput = e => {
            const term = e.target.value.trim().toLowerCase();
            entries.forEach(({product, tr}) => { tr.hidden = ![product.name, product.brand, product.sku, stockLocation(product.location)].join(' ').toLowerCase().includes(term); });
        };
        close.onclick = () => dialog.close();
        dialog.addEventListener('cancel', event => { if (save.disabled) event.preventDefault(); });
        let changed = false;
        dialog.addEventListener('close', () => {
            dialog.remove();
            if (changed && tab === 'productos') render();
            if (changed && typeof loadPayProducts === 'function') loadPayProducts();
        });
        form.onsubmit = async event => {
            event.preventDefault();
            const updates = [];
            for (const entry of entries.filter(item => item.signature() !== item.baseline)) {
                try { updates.push([entry, entry.read()]); }
                catch (error) { status.textContent = entry.product.name + ' · ' + error.message; return; }
            }
            if (!updates.length) { status.textContent = 'No hay cambios para guardar.'; return; }
            save.disabled = close.disabled = true;
            const failures = [];
            for (const [entry, values] of updates) {
                try {
                    const { data, error } = await _supabase.from('sale_products')
                        .update({ ...values, updated_at: new Date().toISOString() }).eq('id', entry.product.id)
                        .eq('updated_at', entry.product.updated_at).select('*').maybeSingle();
                    if (error || !data) { failures.push(entry.product.name + ' · ' + (error?.message || 'La ficha cambió en otra sesión; vuelve a abrirla.')); continue; }
                    Object.assign(entry.product, data);
                    entry.baseline = entry.signature();
                    changed = true;
                } catch (error) { failures.push(entry.product.name + ' · ' + error.message); }
            }
            status.textContent = `Guardados ${updates.length - failures.length} de ${updates.length}. ${failures.join(' | ')}`;
            save.disabled = close.disabled = false;
        };
        document.body.append(dialog);
        dialog.showModal();
    }

    function renderPurchases(purchases) {
        const groups = new Map();
        for (const purchase of purchases) {
            const key = purchase.brand.toLowerCase() + ':' + purchase.sku;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(purchase);
        }
        const quantity = purchases.reduce((total, row) => total + Number(row.quantity), 0);
        $('prod-body').innerHTML = `<div class="card p-4 mb-4">
            <h3 class="font-semibold">${tab === 'insumos' ? 'Insumos y kits profesionales' : 'Compras de productos para venta'}</h3>
            <p class="text-sm mt-1">${groups.size} referencias · ${quantity} unidades compradas según comprobantes.</p>
            <p class="text-xs opacity-70 mt-1">Cada caja o kit cuenta como una unidad. Consulta las existencias actuales en el inventario de cada sede.</p>
        </div><div class="card overflow-x-auto"><table class="t">
            <thead><tr><th>Producto</th><th>Compradas</th><th>Comprobante y costo unitario</th>${tab === 'compras' ? '<th>Sugerido</th>' : ''}</tr></thead>
            <tbody>${[...groups.values()].map(lines => {
                const [item] = lines;
                const units = lines.reduce((total, row) => total + Number(row.quantity), 0);
                return `<tr><td><strong>${esc(item.name)}</strong><div class="text-xs opacity-70">${esc([item.brand, item.size, item.sku].filter(Boolean).join(' · '))}</div></td>
                    <td>${units}</td><td>${lines.map(row => `<div class="text-sm">${esc(row.receipt)} · ${row.quantity} × ${money(row.unit_cost)}</div>`).join('')}</td>
                    ${tab === 'compras' ? `<td>${money(item.suggested_price)}</td>` : ''}</tr>`;
            }).join('')}</tbody></table></div>`;
    }

    function grupos(list) {
        const m = new Map();
        list.slice().sort((a, b) => a.brand.localeCompare(b.brand, 'es', { sensitivity: 'base' }) || a.name.localeCompare(b.name, 'es'))
            .forEach(p => { const k = p.brand.trim().toLowerCase(); if (!m.has(k)) m.set(k, [p.brand.trim(), []]); m.get(k)[1].push(p); });
        return [...m.values()];
    }
    const resumenMarca = items => {
        const u = items.reduce((s, p) => s + Math.max(0, p.stock_qty), 0), c = items.reduce((s, p) => s + Math.max(0, p.stock_qty) * Number(p.cost || 0), 0);
        return `${items.length} ${items.length === 1 ? 'producto' : 'productos'} · ${u} en stock · ${money(c)} al costo`;
    };

    const stockLocation = (value) => ({ piel_spa: 'Manhattan', divine_bliss: 'Divine Bliss NJ' })[value] || 'Sin asignar';
    let locationFilter = 'all';
    const productCheckbox = p => p.active ? `<input type="checkbox" data-product-check="${p.id}" class="accent-[#B76E88]" aria-label="Seleccionar ${esc(p.name)}" onclick="event.stopPropagation()">` : '';
    const offer = p => p.promo_price == null ? '–' : `<span class="font-semibold">${money(p.promo_price)}</span>${p.promo_percent != null
        ? ` <span class="pbadge b-amber">−${Number(p.promo_percent)}%</span>` : (p.sale_price ?? p.suggested_price) > p.promo_price ? ` <span class="pbadge b-amber">-${money((p.sale_price ?? p.suggested_price) - p.promo_price)}</span>` : ''}`;

    function bindProductSelection(visible) {
        const body = $('prod-body');
        const checks = [...body.querySelectorAll('[data-product-check]')];
        const all = $('prod-select-all');
        const buttons = [...body.querySelectorAll('[data-product-action]')];
        const percent = $('prod-discount');
        const refresh = () => {
            checks.forEach(check => {
                check.checked = selectedProducts.has(check.dataset.productCheck);
                check.disabled = productsBusy;
            });
            all.checked = visible.length > 0 && selectedProducts.size === visible.length;
            all.indeterminate = selectedProducts.size > 0 && !all.checked;
            all.disabled = productsBusy || !visible.length;
            percent.disabled = productsBusy || !selectedProducts.size;
            buttons.forEach(button => { button.disabled = percent.disabled; });
            $('prod-selected-count').textContent = `${selectedProducts.size} seleccionados`;
        };
        checks.forEach(check => {
            check.onchange = () => {
                const id = check.dataset.productCheck;
                if (check.checked) selectedProducts.add(id);
                else selectedProducts.delete(id);
                refresh();
            };
        });
        all.onchange = () => {
            selectedProducts.clear();
            if (all.checked) visible.forEach(id => selectedProducts.add(id));
            refresh();
        };
        buttons.forEach(button => {
            button.onclick = async () => {
                if (productsBusy) return;
                const action = button.dataset.productAction;
                const ids = [...selectedProducts];
                if (!ids.length) return;
                if (action === 'discount' && !percent.reportValidity()) return;
                if (action === 'archive' && !confirm(`¿Archivar ${ids.length} productos seleccionados? Se conservarán los cobros registrados.`)) return;
                const update = action === 'archive' ? { active: false } : action === 'clear'
                    ? { promo_percent: null, promo_price: null } : { promo_percent: Number(percent.value) };
                productsBusy = true;
                refresh();
                try {
                    const { data, error } = await _supabase.from('sale_products')
                        .update({ ...update, updated_at: new Date().toISOString() }).in('id', ids).eq('active', true).select('id');
                    if (error) { alert('No se pudo completar la acción: ' + error.message); return; }
                    selectedProducts.clear();
                    const result = { archive: 'archivados', discount: 'con descuento aplicado', clear: 'sin oferta' };
                    toast(`${data.length} productos ${result[action]}.`);
                    productsBusy = false;
                    await open();
                    if (typeof loadPayProducts === 'function') loadPayProducts();
                } catch (error) {
                    alert('No se pudo completar la acción: ' + error.message);
                } finally {
                    const interrupted = productsBusy;
                    productsBusy = false;
                    if (percent.isConnected) refresh();
                    else if (interrupted && tab === 'productos' && $('prod-select-all')) render();
                }
            };
        });
        refresh();
    }

    function render() {
        const activos = rows.filter(p => p.active);
        const unidades = activos.reduce((s, p) => s + Math.max(0, p.stock_qty), 0);
        const alCosto = activos.reduce((s, p) => s + Math.max(0, p.stock_qty) * Number(p.cost || 0), 0);
        const alPrecio = activos.reduce((s, p) => s + Math.max(0, p.stock_qty) * Number(precio(p) || 0), 0);
        const porVencer = activos.filter(p => { const d = diasPara(p.expires_on); return d != null && d <= VENCE_PRONTO_DIAS; }).length;
        const bajo = activos.filter(p => p.stock_qty <= 0 || (p.min_stock != null && p.stock_qty <= p.min_stock)).length;
        const k = [['Productos a la venta', activos.length, ''], ['Unidades en stock', unidades, ''], ['Inventario al costo', money(alCosto), 'para el cierre de año'],
            ['Inventario a precio de venta', money(alPrecio), ''], ['Por vencer o vencidos', porVencer, `${VENCE_PRONTO_DIAS} días o menos`], ['Stock bajo o agotado', bajo, '']];
        const term = q.toLowerCase();
        const list = rows.filter(p => (verEliminados || p.active) && (!term || `${p.brand} ${p.name} ${p.sku || ''} ${p.category || ''}`.toLowerCase().includes(term))
            && (locationFilter === 'all' || (p.location || '') === locationFilter)
            && (filtro === 'todos' || (filtro === 'vencer' && (() => { const d = diasPara(p.expires_on); return d != null && d <= VENCE_PRONTO_DIAS; })())
                || (filtro === 'stock' && (p.stock_qty <= 0 || (p.min_stock != null && p.stock_qty <= p.min_stock)))));
        const visible = list.filter(p => p.active).map(p => p.id);
        const visibleIds = new Set(visible);
        for (const id of selectedProducts) if (!visibleIds.has(id)) selectedProducts.delete(id);
        $('prod-body').innerHTML = `
          <div class="grid grid-cols-2 md:grid-cols-6 gap-3 mb-4">${k.map(([a, b, c]) => `<div class="card p-3"><p class="lbl">${a}</p><p class="text-xl font-semibold mt-1">${b}</p>${c ? `<p class="text-[11px] opacity-60">${c}</p>` : ''}</div>`).join('')}</div>
          <div class="card p-3 mb-4 flex flex-wrap gap-3 items-end">
            <div class="flex-1 min-w-[180px]"><label class="lbl" for="prod-q">Buscar</label><input id="prod-q" type="search" placeholder="Marca, producto o código" value="${esc(q)}"></div>
            <div><label class="lbl" for="prod-f">Mostrar</label><select id="prod-f"><option value="todos">Todos</option><option value="vencer">Por vencer</option><option value="stock">Stock bajo</option></select></div>
            <div><label class="lbl" for="prod-location">Sede</label><select id="prod-location"><option value="all">Todas</option><option value="">Sin asignar</option><option value="piel_spa">Manhattan</option><option value="divine_bliss">Divine Bliss NJ</option></select></div>
            <label class="flex items-center gap-2 text-xs pb-2"><input type="checkbox" id="prod-del" class="accent-[#B76E88]" ${verEliminados ? 'checked' : ''}> Ver archivados</label>
          </div>
          <div class="card p-3 mb-4 flex flex-wrap items-end gap-3 text-sm">
            <label class="flex items-center gap-2"><input type="checkbox" class="accent-[#B76E88]" id="prod-select-all"> Seleccionar visibles</label>
            <span id="prod-selected-count" role="status"></span>
            <div><label class="lbl" for="prod-discount">% de descuento</label><input id="prod-discount" type="number" min="0.01" max="99.99" step="0.01" inputmode="decimal" required class="w-28"></div>
            <button type="button" class="pbtn disabled:opacity-50" data-product-action="discount">Aplicar descuento</button>
            <button type="button" class="soft disabled:opacity-50" data-product-action="clear">Quitar oferta</button>
            <button type="button" class="soft disabled:opacity-50" data-product-action="archive">Archivar</button>
            <p class="basis-full text-xs opacity-70">El descuento se calcula sobre el precio Piel Spa o, si está vacío, sobre el precio sugerido.</p>
          </div>
          <div class="card overflow-hidden hidden md:block"><div class="overflow-x-auto"><table class="t"><thead><tr><th aria-label="Selección"></th><th>Marca</th><th>Producto</th><th>Categoría</th><th class="num">Precio sugerido</th><th class="num">PIEL Spa final</th><th class="num">Oferta y descuento</th><th class="num">Costo</th><th class="num">Margen</th><th class="num">Stock</th><th>Vence</th><th></th></tr></thead><tbody>
            ${grupos(list).map(([marca, items]) => `<tr class="brand-row"><td colspan="12"><span class="font-bold">${esc(marca)}</span> <span class="text-[11px] opacity-60">· ${resumenMarca(items)}</span></td></tr>` + items.map(p => `<tr onclick="Prod.abrir('${p.id}')" class="${p.active ? '' : 'opacity-50'}"><td>${productCheckbox(p)}</td><td class="text-xs whitespace-nowrap opacity-70">${esc(p.brand)}</td><td><div class="font-medium">${esc(p.name)}</div><div class="text-[11px] opacity-60">${p.size ? esc(p.size) : ''}${p.sku ? (p.size ? ' · ' : '') + esc(p.sku) : ''}</div></td>
              <td class="text-xs">${esc(p.category || '')}</td><td class="num">${money(p.suggested_price)}</td><td class="num font-semibold">${money(precio(p))}${p.promo_price > 0 ? `<div class="text-xs opacity-70 line-through">${money(p.sale_price ?? p.suggested_price)}</div>` : ''}</td><td class="num">${offer(p)}</td><td class="num">${money(p.cost)}</td>
              <td class="num">${margen(p) != null ? margen(p) + '%' : '–'}</td><td class="num">${p.stock_qty}<div class="text-[11px] opacity-60">${stockLocation(p.location)}</div></td><td class="whitespace-nowrap text-xs">${fdate(p.expires_on)}</td><td><div class="flex flex-wrap gap-1">${estado(p)}</div></td></tr>`).join('')).join('')}
          </tbody></table></div></div>
          <div class="md:hidden space-y-2">${grupos(list).map(([marca, items]) => `<p class="pt-3 pb-1 font-bold text-[#B76E88] uppercase text-[11px] tracking-widest">${esc(marca)} <span class="normal-case tracking-normal font-normal opacity-70">· ${resumenMarca(items)}</span></p>` + items.map(p => `<div class="pcard ${p.active ? '' : 'opacity-50'}" onclick="Prod.abrir('${p.id}')">
              <div class="flex justify-between gap-2">${productCheckbox(p)}<div class="min-w-0 flex-1"><p class="font-medium leading-snug">${esc(p.name)}</p><p class="text-[12px] opacity-60">${esc(p.brand)}${p.size ? ' · ' + esc(p.size) : ''}</p></div>
              <div class="text-right"><p class="font-semibold">${money(precio(p))}</p>${p.promo_price != null ? `<p class="text-[11px]">Oferta: ${offer(p)}</p>` : ''}${p.sale_price == null && p.suggested_price != null ? '<p class="text-[11px] opacity-60">Precio sugerido</p>' : ''}<p class="text-[11px] opacity-60">${p.stock_qty} en stock · ${stockLocation(p.location)}</p></div></div>
              <div class="flex flex-wrap gap-1 mt-1.5">${estado(p)}${p.expires_on ? `<span class="text-[11px] opacity-60">vence ${fdate(p.expires_on)}</span>` : ''}</div></div>`).join('')).join('')}</div>
          ${list.length ? '' : '<p class="text-sm opacity-60 text-center py-8">No hay productos con este filtro.</p>'}
          <p class="text-[12px] opacity-60 mt-4">En Nueva York, los protectores solares y los cosméticos con SPF pueden tener tratamientos distintos. Revisa el uso principal de cada producto y la jurisdicción de entrega. El inventario al costo del 31 de diciembre es el que pide la contadora para el costo de ventas.</p>`;
        $('prod-q').oninput = e => { q = e.target.value; const pos = e.target.selectionStart; render(); const el = $('prod-q'); el.focus(); el.setSelectionRange(pos, pos); };
        $('prod-location').value = locationFilter;
        $('prod-location').onchange = e => { locationFilter = e.target.value; render(); };
        $('prod-f').value = filtro; $('prod-f').onchange = e => { filtro = e.target.value; render(); };
        $('prod-del').onchange = e => { verEliminados = e.target.checked; render(); };
        bindProductSelection(visible);
    }

    let skincareCatalog = null;
    const DIALOG = `<dialog id="prod-dlg" class="prod"><form id="prod-form" method="dialog" class="p-6 space-y-3">
        <h3 class="text-2xl italic" id="prod-title" style="font-family:'Cormorant Garamond',serif">Producto</h3><input type="hidden" id="pf-id">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="lbl" for="pf-brand">Marca</label><input id="pf-brand" required placeholder="mesoestetic, Colorescience…" list="pf-brands"><datalist id="pf-brands"></datalist></div>
          <div><label class="lbl" for="pf-cat">Categoría</label><select id="pf-cat">${CATEGORIAS.map(c => `<option>${c}</option>`).join('')}</select></div></div>
        <div><label class="lbl" for="pf-name">Producto</label><input id="pf-name" required></div>
        <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="pf-size">Tamaño</label><input id="pf-size" placeholder="50 ml"></div>
          <div><label class="lbl" for="pf-sku">Código / SKU</label><input id="pf-sku" placeholder="Opcional"></div></div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3"><div><label class="lbl" for="pf-sug">Precio sugerido</label><input id="pf-sug" inputmode="decimal" placeholder="$"></div>
          <div><label class="lbl" for="pf-price">Precio Piel Spa</label><input id="pf-price" inputmode="decimal" placeholder="$"></div>
          <div><label class="lbl" for="pf-promo">Precio de oferta</label><input id="pf-promo" type="number" min="0" step="0.01" inputmode="decimal" placeholder="$"></div>
          <div><label class="lbl" for="pf-cost">Costo</label><input id="pf-cost" inputmode="decimal" placeholder="$"></div></div>
        <p class="text-[11px] opacity-60" id="pf-margin"></p>
        <div class="grid grid-cols-3 gap-3"><div><label class="lbl" for="pf-stock">Cantidad en stock</label><input id="pf-stock" inputmode="numeric"></div>
          <div><label class="lbl" for="pf-min">Avisar con</label><input id="pf-min" inputmode="numeric" placeholder="ej. 2"></div>
          <div><label class="lbl" for="pf-exp">Vence</label><input id="pf-exp" type="date"></div></div>
        <div class="grid grid-cols-2 gap-3"><div><label class="lbl" for="pf-lot">Lote</label><input id="pf-lot" placeholder="Opcional"></div>
          <div><label class="lbl" for="pf-sup">Proveedor</label><input id="pf-sup" list="pf-sups"><datalist id="pf-sups"></datalist></div></div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="pf-tax" class="accent-[#B76E88] w-5 h-5"> Lleva sales tax al venderlo</label>
        <label class="block text-sm">Ficha del catálogo de skincare<select id="pf-catalog"></select></label>
        <label class="block text-sm">Sede del inventario<select id="pf-location"><option value="">Sin asignar</option><option value="piel_spa">Piel Spa Manhattan</option><option value="divine_bliss">Divine Bliss NJ</option></select></label>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="pf-bot-visible" class="accent-[#B76E88] w-5 h-5"> Visible en el asistente de WhatsApp</label>
        <div><label class="lbl" for="pf-notes">Notas</label><textarea id="pf-notes" rows="2" placeholder="Para quién es, cómo se usa, dónde está guardado…"></textarea></div>
        <div id="pf-location-actions" class="flex flex-wrap gap-2 border-t border-[#EDE1E7] pt-3">
          <button type="button" class="soft" onclick="Prod.openLocationStock(false)">Duplicar en otra sede</button>
          <button type="button" class="soft" id="pf-move-stock" onclick="Prod.openLocationStock(true)">Mover stock entre sedes</button>
        </div>
        <div class="dlg-actions flex justify-between gap-2 pt-2"><button type="button" class="soft text-red-700" id="pf-del" onclick="Prod.eliminar()">Archivar</button>
          <div class="flex gap-2"><button type="button" class="soft" onclick="this.closest('dialog').close()">Cancelar</button><button class="pbtn dark" id="pf-save">Guardar</button></div></div>
      </form></dialog>
      <dialog id="prod-location-dlg" class="prod" aria-labelledby="pl-title"><form id="prod-location-form" class="p-6 space-y-3">
        <h3 id="pl-title" class="text-xl font-semibold"></h3>
        <p id="pl-origin" class="text-sm"></p>
        <p id="pl-description" class="text-xs opacity-70"></p>
        <div><label class="lbl" for="pl-destination">Sede de destino</label><select id="pl-destination" required></select></div>
        <div><label class="lbl" for="pl-quantity">Cantidad de unidades</label><input id="pl-quantity" type="number" inputmode="numeric" min="1" step="1" required></div>
        <p id="pl-error" class="text-sm text-red-700" role="alert" hidden></p>
        <div class="dlg-actions flex justify-end gap-2">
          <button type="button" id="pl-cancel" class="soft" onclick="this.closest('dialog').close()">Cancelar</button>
          <button id="pl-save" class="pbtn dark disabled:opacity-50"></button>
        </div>
      </form></dialog>`;
    let stockLocationAction;
    function abrir(id) {
        const p = id ? rows.find(x => x.id === id) : { brand: '', name: '', category: 'Protector solar', stock_qty: 0, sales_taxable: true, active: true };
        if (!p) return;
        $('prod-title').textContent = id ? 'Editar producto' : 'Nuevo producto';
        $('pf-brands').innerHTML = [...new Set(rows.map(r => r.brand))].map(b => `<option value="${esc(b)}">`).join('');
        $('pf-sups').innerHTML = [...new Set(rows.map(r => r.supplier).filter(Boolean))].map(b => `<option value="${esc(b)}">`).join('');
        $('pf-id').value = id || ''; $('pf-brand').value = p.brand || ''; $('pf-name').value = p.name || ''; $('pf-size').value = p.size || ''; $('pf-sku').value = p.sku || '';
        $('pf-cat').value = CATEGORIAS.includes(p.category) ? p.category : 'Otro';
        $('pf-sug').value = p.suggested_price ?? ''; $('pf-price').value = p.sale_price ?? ''; $('pf-cost').value = p.cost ?? ''; $('pf-promo').value = p.promo_price ?? '';
        $('pf-stock').value = p.stock_qty ?? 0; $('pf-min').value = p.min_stock ?? ''; $('pf-exp').value = p.expires_on || ''; $('pf-lot').value = p.lot || '';
        $('pf-sup').value = p.supplier || ''; $('pf-tax').checked = p.sales_taxable !== false; $('pf-notes').value = p.notes || '';
        $('pf-bot-visible').checked = !!p.bot_visible;
        $('pf-catalog').replaceChildren(new Option('Sin vincular', ''), ...(skincareCatalog || [])
            .map(item => new Option(`${item.brand} · ${item.name}${item.is_prescription ? ' · con receta' : ''}`, item.id)));
        if (p.catalog_id && !(skincareCatalog || []).some(item => item.id === p.catalog_id)) {
            $('pf-catalog').add(new Option('Ficha vinculada', p.catalog_id));
        }
        $('pf-catalog').value = p.catalog_id || '';
        $('pf-catalog').disabled = !skincareCatalog;
        $('pf-location').value = p.location || '';
        $('pf-del').textContent = p.active === false ? 'Volver a poner a la venta' : 'Archivar';
        $('pf-del').classList.toggle('invisible', !id);
        $('pf-location-actions').classList.toggle('hidden', !id || !p.active);
        $('pf-move-stock').classList.toggle('hidden', !(p.stock_qty > 0));
        margenInfo();
        ['pf-price', 'pf-cost', 'pf-sug'].forEach(i => $(i).oninput = margenInfo);
        $('prod-dlg').showModal();
    }
    function openLocationStock(move) {
        const product = rows.find(p => p.id === $('pf-id').value && p.active);
        if (!product || $('pf-save').disabled || (move && product.stock_qty < 1)) return;
        stockLocationAction = { id: product.id, move };
        $('pl-title').textContent = move ? 'Mover stock entre sedes' : 'Duplicar en otra sede';
        $('pl-origin').textContent = `${product.name} · ${stockLocation(product.location)} · ${product.stock_qty} en stock`;
        $('pl-description').textContent = move
            ? 'Las unidades salen del origen y se agregan al destino.'
            : 'La copia usa los datos guardados del producto. Ingresa solo unidades nuevas.';
        const destinations = ['piel_spa', 'divine_bliss'].filter(location => location !== product.location);
        $('pl-destination').replaceChildren(new Option('Elige una sede', ''), ...destinations.map(location => new Option(stockLocation(location), location)));
        if (destinations.length === 1) $('pl-destination').value = destinations[0];
        const qty = $('pl-quantity');
        qty.max = move ? product.stock_qty : 2147483647;
        qty.value = '';
        $('pl-error').hidden = true;
        $('pl-save').textContent = move ? 'Mover stock' : 'Duplicar producto';
        $('prod-location-dlg').showModal();
    }
    async function saveLocationStock(event) {
        event.preventDefault();
        const save = $('pl-save');
        if (save.disabled) return;
        const { id, move } = stockLocationAction;
        const destination = $('pl-destination').value;
        const errorText = $('pl-error');
        errorText.hidden = true;
        save.disabled = $('pl-cancel').disabled = true;
        try {
            const { data, error } = await _supabase.rpc('change_sale_product_location', {
                p_product_id: id, p_destination: destination, p_quantity: $('pl-quantity').valueAsNumber, p_move: move,
            });
            if (error) throw error;
            const updated = new Map(data.map(product => [product.id, product]));
            rows = rows.filter(product => !updated.has(product.id)).concat(data);
            $('prod-location-dlg').close();
            $('prod-dlg').close();
            if (tab === 'productos') render();
            const target = data.find(product => product.location === destination);
            toast(`${stockLocation(destination)} · ${target.stock_qty} en stock.`);
            if (typeof loadPayProducts === 'function') loadPayProducts();
        } catch (error) {
            errorText.textContent = error.message;
            errorText.hidden = false;
        } finally {
            save.disabled = $('pl-cancel').disabled = false;
        }
    }
    function margenInfo() {
        const pv = num($('pf-price').value) ?? num($('pf-sug').value), c = num($('pf-cost').value);
        $('pf-margin').textContent = pv && c != null && !isNaN(pv) && !isNaN(c) ? `Ganancia por unidad ${money(pv - c)} · margen ${Math.round((pv - c) / pv * 100)}%` : '';
    }
    async function guardar(ev) {
        ev.preventDefault();
        const vals = { suggested_price: num($('pf-sug').value), sale_price: num($('pf-price').value), promo_price: num($('pf-promo').value), cost: num($('pf-cost').value) };
        const botVisible = $('pf-bot-visible').checked;
        const location = $('pf-location').value || null;
        if (botVisible && !location) { alert('Selecciona la sede donde está este stock para mostrarlo en WhatsApp.'); return; }
        if (botVisible && !(vals.sale_price > 0)) { alert('Escribe el Precio Piel Spa para mostrar este producto en WhatsApp.'); return; }
        const catalogId = $('pf-catalog').value || null;
        const catalogItem = skincareCatalog?.find(item => item.id === catalogId);
        if (botVisible && !(catalogItem?.active && catalogItem.is_prescription === false)) {
            alert('Vincula una ficha activa de skincare sin receta para mostrar el producto en WhatsApp.');
            return;
        }
        if (Object.values(vals).some(v => Number.isNaN(v))) { alert('Los precios deben ser números, por ejemplo 55 o 55.50.'); return; }
        const stock = parseInt($('pf-stock').value || '0', 10), min = $('pf-min').value.trim() === '' ? null : parseInt($('pf-min').value, 10);
        if (isNaN(stock) || stock < 0 || (min !== null && (isNaN(min) || min < 0))) { alert('La cantidad y el aviso deben ser números enteros.'); return; }
        const id = $('pf-id').value;
        const previous = rows.find(p => p.id === id);
        if (previous?.promo_percent != null && vals.promo_price !== Number(previous.promo_price)) vals.promo_percent = null;
        const row = { brand: $('pf-brand').value.trim(), name: $('pf-name').value.trim(), size: $('pf-size').value.trim() || null, sku: $('pf-sku').value.trim() || null,
            category: $('pf-cat').value, catalog_id: catalogId, location,
            ...vals, stock_qty: stock, min_stock: min, expires_on: $('pf-exp').value || null, lot: $('pf-lot').value.trim() || null,
            supplier: $('pf-sup').value.trim() || null, sales_taxable: $('pf-tax').checked, bot_visible: botVisible, notes: $('pf-notes').value.trim() || null, updated_at: new Date().toISOString() };
        const btn = $('pf-save'); btn.disabled = true;
        const res = id ? await _supabase.from('sale_products').update(row).eq('id', id).eq('updated_at', previous.updated_at).select('id').maybeSingle()
            : await _supabase.from('sale_products').insert({ ...row, created_by: (await _supabase.auth.getUser()).data.user?.id || null });
        btn.disabled = false;
        if (res.error) { alert('No se pudo guardar: ' + res.error.message); return; }
        if (id && !res.data) {
            $('prod-dlg').close();
            await open();
            toast('La ficha cambió. Vuelve a abrirla para editarla.');
            return;
        }
        $('prod-dlg').close(); toast('Producto guardado.'); open();
        if (typeof loadPayProducts === 'function') loadPayProducts();
    }
    async function eliminar() {
        const id = $('pf-id').value, p = rows.find(x => x.id === id); if (!p) return;
        const volver = p.active === false;
        if (!volver && !confirm(`¿Quitar "${p.name}" de la venta? Deja de salir en Cobros; las ventas que ya tuvo se conservan.`)) return;
        const { error } = await _supabase.from('sale_products').update({ active: volver, updated_at: new Date().toISOString() }).eq('id', id);
        if (error) { alert('No se pudo cambiar: ' + error.message); return; }
        $('prod-dlg').close(); toast(volver ? 'Producto de nuevo a la venta.' : 'Producto archivado.'); open();
        if (typeof loadPayProducts === 'function') loadPayProducts();
    }

    function renderServices() {
        if (serviceError) {
            $('prod-body').innerHTML = `<p class="text-sm text-red-700 py-4" role="alert">No se pudo cargar Servicios. ${esc(serviceError)}</p>`;
            return;
        }
        const visible = services.filter(s => s.active !== showArchived).sort((a, b) =>
            groupRank(a.category) - groupRank(b.category) || a.category.localeCompare(b.category, 'es'));
        const visibleCodes = new Set(visible.map(s => s.code));
        for (const code of selectedServices) if (!visibleCodes.has(code)) selectedServices.delete(code);
        const action = showArchived ? 'Desarchivar' : 'Archivar';
        const disabled = serviceBusy ? 'disabled' : '';
        $('prod-body').innerHTML = `
          <div class="card p-4 mb-4 text-sm space-y-2">
            <p>Montos en USD por la unidad indicada. NYC es una referencia de mercado basada en una muestra pequeña. Tarifario interno muestra importes por confirmar.</p>
            <p>En Cobros, elige el servicio y confirma el monto acordado. Usa el precio Piel Spa o la promoción si corresponde. Si solo realiza la consulta, registra su tarifa. Si realiza un tratamiento, registra el tratamiento una sola vez con la consulta incluida.</p>
            <p>El pago registrado aparece en Contabilidad → Ingresos. Guarda el comprobante y usa el registro de Cobros al conciliar para evitar duplicados.</p>
          </div>
          <div class="flex flex-wrap items-center gap-3 mb-3">
            <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="svc-archived" ${showArchived ? 'checked' : ''} ${disabled}> Solo archivados</label>
            <button class="soft" type="button" id="svc-bulk" disabled>${action} seleccionados</button>
            <span class="text-sm opacity-70" id="svc-count" aria-live="polite"></span>
          </div>
          ${!showArchived && visible.length > 1 ? '<p class="text-xs opacity-70 mb-3">Arrastra por el asa o usa Subir y Bajar para ordenar dentro de cada categoría. Puedes arrastrar juntas las filas marcadas de la misma categoría.</p>' : ''}
          ${visible.length ? `<div class="card overflow-x-auto"><table class="t">
            <thead><tr><th><input type="checkbox" id="svc-select-all" aria-label="Seleccionar todos los servicios visibles" ${disabled}></th>${showArchived ? '' : '<th>Orden</th>'}<th>Servicio</th><th>Estado</th><th class="num">Sugerido NYC</th><th class="num">Precio Piel Spa</th><th class="num">Promoción</th><th class="num">Tarifario interno</th><th><span class="sr-only">Acciones</span></th></tr></thead>
            <tbody>${visible.map((s, index) => `${visible[index - 1]?.category !== s.category ? `<tr><th colspan="${showArchived ? 8 : 9}" scope="rowgroup">${esc(s.category)}</th></tr>` : ''}<tr data-svc-row="${esc(s.code)}">
              <td><input type="checkbox" data-svc-select="${esc(s.code)}" aria-label="Seleccionar ${esc(s.name)}" ${selectedServices.has(s.code) ? 'checked' : ''} ${disabled}></td>
              ${showArchived ? '' : `<td class="whitespace-nowrap"><span class="svc-grip" draggable="${!serviceBusy}" data-svc-drag="${esc(s.code)}" aria-hidden="true" title="Arrastrar">⠿</span>
                <button type="button" class="svc-order" data-svc-move="-1" aria-label="Subir ${esc(s.name)}" title="Subir" ${disabled || (visible[index - 1]?.category !== s.category ? 'disabled' : '')}>↑</button>
                <button type="button" class="svc-order" data-svc-move="1" aria-label="Bajar ${esc(s.name)}" title="Bajar" ${disabled || (visible[index + 1]?.category !== s.category ? 'disabled' : '')}>↓</button></td>`}
              <td class="min-w-[210px]"><strong>${esc(s.name)}</strong><div class="text-xs opacity-70">${esc(s.category)} · ${esc(s.unit)}</div>${s.short_name ? `<div class="text-xs" title="Nombre en el recibo y el libro contable">🧾 ${esc(s.short_name)}</div>` : '<div class="text-xs text-amber-700">Falta el nombre corto</div>'}</td>
              <td>${s.active ? esc(SERVICE_STATUS[s.status]) : 'Archivado'}${s.bot_visible ? `<div class="text-xs" title="Visible en el asistente de WhatsApp">🤖 WhatsApp${s.bot_price_mode === 'from' ? ' · desde' : s.bot_price_mode === 'consult' ? ' · según consulta' : ''}</div>` : ''}</td>
              <td class="num">${money(s.nyc_price)}</td><td class="num">${money(s.unit_price ?? s.sale_price)}${s.unit_price != null ? ' / unidad' : ''}</td><td class="num">${money(s.promo_price)}</td>
              <td class="num">${money(s.reference_price)}${s.reference_promo == null ? '' : `<div class="text-xs">Promo ${money(s.reference_promo)}</div>`}</td>
              <td class="whitespace-nowrap"><button type="button" class="soft" data-service-code="${esc(s.code)}" ${disabled}>Editar</button>
                <button type="button" class="soft" data-svc-toggle="${esc(s.code)}" aria-label="${action} ${esc(s.name)}" ${disabled}>${action}</button></td></tr>`).join('')}</tbody>
          </table></div>` : '<p class="text-sm opacity-60 py-4">No hay servicios en esta vista.</p>'}`;
        $('svc-archived').onchange = e => { showArchived = e.target.checked; selectedServices.clear(); renderServices(); };
        const body = $('prod-body');
        const checks = [...body.querySelectorAll('[data-svc-select]')];
        const all = $('svc-select-all');
        function updateSelection() {
            $('svc-count').textContent = serviceBusy ? 'Guardando…' : `${selectedServices.size} seleccionados`;
            $('svc-bulk').disabled = serviceBusy || !selectedServices.size;
            if (all) {
                all.checked = selectedServices.size === checks.length;
                all.indeterminate = !all.checked && selectedServices.size > 0;
            }
        }
        checks.forEach(box => box.onchange = () => {
            if (box.checked) selectedServices.add(box.dataset.svcSelect);
            else selectedServices.delete(box.dataset.svcSelect);
            updateSelection();
        });
        if (all) all.onchange = () => {
            selectedServices.clear();
            for (const box of checks) {
                box.checked = all.checked;
                if (all.checked) selectedServices.add(box.dataset.svcSelect);
            }
            updateSelection();
        };
        $('svc-bulk').onclick = () => setServiceActive([...selectedServices], showArchived);
        body.querySelectorAll('[data-service-code]').forEach(b => b.onclick = () => editService(b.dataset.serviceCode));
        body.querySelectorAll('[data-svc-toggle]').forEach(b => b.onclick = () => setServiceActive([b.dataset.svcToggle], showArchived));
        updateSelection();
        if (!showArchived && !serviceBusy) bindServiceOrder(body, visible);
    }

    function bindServiceOrder(body, visible) {
        const codes = visible.map(s => s.code);
        const categoryByCode = new Map(visible.map(s => [s.code, s.category]));
        let dragging = null, marker = null;
        function clearMarker() {
            marker?.classList.remove('svc-drop-before', 'svc-drop-after');
            marker = null;
        }
        body.querySelectorAll('[data-svc-drag]').forEach(grip => {
            grip.ondragstart = event => {
                const code = grip.dataset.svcDrag;
                dragging = selectedServices.has(code) ? codes.filter(item => selectedServices.has(item) && categoryByCode.get(item) === categoryByCode.get(code)) : [code];
                event.dataTransfer.setData('text/plain', code);
                event.dataTransfer.effectAllowed = 'move';
            };
            grip.ondragend = () => { dragging = null; clearMarker(); };
        });
        body.querySelectorAll('[data-svc-row]').forEach(row => {
            const target = row.dataset.svcRow;
            const canDrop = () => dragging && !dragging.includes(target) && categoryByCode.get(dragging[0]) === categoryByCode.get(target);
            const after = event => {
                const bounds = row.getBoundingClientRect();
                return event.clientY > bounds.top + bounds.height / 2;
            };
            row.ondragover = event => {
                if (!canDrop()) { clearMarker(); return; }
                event.preventDefault();
                clearMarker();
                marker = row;
                row.classList.add(after(event) ? 'svc-drop-after' : 'svc-drop-before');
            };
            row.ondrop = event => {
                event.preventDefault();
                clearMarker();
                if (canDrop()) moveServices(codes, dragging, target, after(event));
                dragging = null;
            };
            row.querySelectorAll('[data-svc-move]').forEach(button => button.onclick = () => {
                const delta = Number(button.dataset.svcMove);
                return moveServices(codes, [target], codes[codes.indexOf(target) + delta], delta > 0);
            });
        });
    }

    function moveServices(codes, moving, target, after) {
        const next = codes.filter(code => !moving.includes(code));
        const index = next.indexOf(target);
        if (index < 0) return;
        next.splice(index + Number(after), 0, ...moving);
        if (next.every((code, position) => code === codes[position])) return;
        return updateServices(() => _supabase.rpc('reorder_sale_services', { p_codes: next }), 'Orden guardado.');
    }

    async function updateServices(save, message) {
        if (serviceBusy) return;
        serviceBusy = true;
        renderServices();
        try {
            const { error } = await save();
            if (error) throw error;
            toast(message);
            if (typeof loadPayServices === 'function') loadPayServices();
        } catch (error) {
            alert(`No se pudo actualizar el catálogo. ${error.message}`);
        } finally {
            serviceBusy = false;
            if (tab === 'servicios') await open();
        }
    }

    function setServiceActive(codes, active) {
        if (!codes.length) return;
        const verb = active ? 'Desarchivar' : 'Archivar';
        const label = codes.length === 1 ? services.find(s => s.code === codes[0])?.name : `${codes.length} servicios`;
        if (!confirm(`¿${verb} ${label}?`)) return;
        return updateServices(async () => {
            const result = await _supabase.from('sale_services').update({ active, updated_at: new Date().toISOString() })
                .in('code', codes).eq('active', !active).select('code');
            if (!result.error) for (const row of result.data) selectedServices.delete(row.code);
            return result;
        }, active ? 'Servicios desarchivados.' : 'Servicios archivados.');
    }

    const SERVICE_FIELDS = { name: 'Servicio', short_name: 'Nombre corto (recibo y libro)', category: 'Categoría', unit: 'Unidad de cobro', nyc_price: 'Sugerido NYC', sale_price: 'Precio Piel Spa' };

    function servicePromoPrice(base, percent) {
        if (!(base > 0) || !(percent > 0 && percent <= 100)) return null;
        const cents = BigInt(Math.round(base * 100));
        const factor = BigInt(100000000 - Math.round(percent * 1000000));
        return Number((cents * factor + 50000000n) / 100000000n) / 100;
    }

    function previewServicePromo() {
        const percent = num($('svc-promo-percent').value);
        const base = num($('svc-unit-price').value) ?? num($('svc-sale_price').value);
        const price = servicePromoPrice(base, percent);
        const saved = services.find(s => s.code === $('svc-identity').value);
        const legacy = saved?.promo_percent == null && percent == null ? saved?.promo_price : null;
        $('svc-promo-result').value = price != null ? money(price) : legacy != null ? money(legacy) : '';
        $('svc-promo-preview').textContent = legacy != null
            ? 'Ingresa un porcentaje para recalcular la promoción guardada.'
            : 'El precio promocional se muestra con dos decimales.';
    }
    const SERVICE_DIALOG = `<dialog id="svc-dialog" class="prod" aria-labelledby="svc-title"><form id="svc-form" class="p-6 space-y-3">
        <h3 class="text-2xl italic" id="svc-title" style="font-family:'Cormorant Garamond',serif"></h3>
        <input type="hidden" id="svc-identity">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${Object.entries(SERVICE_FIELDS).map(([key, label]) => `<div><label class="lbl" for="svc-${key}">${label}</label><input id="svc-${key}"
            ${key.endsWith('_price') ? 'type="number" min="0" max="99999999.99" step="0.01" inputmode="decimal"' : 'required'}
            ${key === 'short_name' ? 'maxlength="40" autocomplete="off" aria-describedby="svc-code-help" placeholder="Ej. Bioestimulación facial I"' : ''}></div>`).join('')}
          <label class="text-sm">Promoción (% de descuento)<input id="svc-promo-percent" type="number" min="0.000001" max="100" step="0.000001" aria-describedby="svc-promo-preview"></label>
          <label class="text-sm">Precio promocional (USD)<input id="svc-promo-result" type="text" readonly aria-describedby="svc-promo-preview"><span id="svc-promo-preview" class="text-xs opacity-70" aria-live="polite"></span></label>
          <div><label class="lbl" for="svc-status">Estado</label><select id="svc-status">${Object.entries(SERVICE_STATUS).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div>
        </div>
        <div class="card p-3 space-y-2">
          <label class="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" id="svc-bot-visible"> Visible en el asistente de WhatsApp</label>
          <label class="text-sm block">Cómo muestra el precio<select id="svc-bot-price-mode"><option value="exact">Precio exacto</option><option value="from">Desde (precio mínimo)</option><option value="consult">Según consulta (sin precio)</option></select></label>
          <label class="text-sm block">Descripción corta para WhatsApp (opcional)<input id="svc-bot-description" maxlength="140" placeholder="Ej. Limpieza profunda, 60 min"></label>
          <label class="text-sm block">Nombre en inglés (si el paciente elige inglés)<input id="svc-bot-name-en" maxlength="120" placeholder="Ej. Essential Facial"></label>
          <label class="text-sm block">Descripción en inglés (opcional)<input id="svc-bot-description-en" maxlength="140" placeholder="Ej. Deep cleansing, 60 min"></label>
          <p class="text-xs opacity-70">El asistente muestra el nombre, el precio Piel Spa y la promoción de los servicios marcados. Los servicios en estado Próximamente se muestran sin precio.</p>
        </div>
        <p class="text-xs opacity-70" id="svc-code-help">El nombre corto es lo único que ve el paciente en su recibo y lo que dice el Libro Contable. Usa un nombre sutil, sin marcas ni técnicas, de hasta 40 caracteres. Los cobros ya registrados conservan el nombre con el que se cobraron.</p>
        <p class="text-xs opacity-70" id="svc-reference"></p>
        <details class="card p-3" id="svc-quantity-settings">
          <summary class="cursor-pointer font-semibold text-sm">Cobro por unidad y descuentos</summary>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <label class="text-sm">Precio por unidad (USD)<input id="svc-unit-price" type="number" min="0.01" step="0.01" max="99999999.99" placeholder="Vacío para precio fijo"></label>
            <label class="text-sm">Origen de la cantidad<select id="svc-quantity-source"><option value="manual">Ingresar en Cobros</option><option value="fillers">Jeringas de relleno en el encuentro</option><option value="neuromodulators">Unidades de neuromodulador en el encuentro</option></select></label>
            <label class="text-sm sm:col-span-2">Producto de inventario usado (opcional)<select id="svc-inventory"></select></label>
            <label class="text-sm sm:col-span-2">Descuentos por volumen<input id="svc-tiers" placeholder="4:10, 7:15, 11:20"><span class="text-xs opacity-70">Cantidad mínima y porcentaje. Ejemplo 4:10 aplica 10 % desde 4 unidades.</span></label>
            <label class="text-sm">Cortesía manual desde<input id="svc-courtesy-min" type="number" min="1" max="100000" step="1"></label>
            <label class="text-sm">Cortesía sobre subtotal rebajado (%)<input id="svc-courtesy-percent" type="number" min="0.01" max="100" step="0.01"></label>
          </div>
          <p class="mt-2 text-xs opacity-70">Si vinculas inventario, se descuenta una unidad de stock por cada unidad cobrada del servicio.</p>
        </details>
        <details class="card p-3" id="svc-package-settings">
          <summary class="cursor-pointer font-semibold text-sm">Sesiones prepagadas</summary>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <label class="text-sm">Mínimo para iniciar un paquete<input id="svc-package-min" type="number" min="2" max="1000" step="1" placeholder="Ej. 3"></label>
            <label class="text-sm">Precio por sesión prepagada (USD)<input id="svc-package-price" type="number" min="0.01" max="99999999.99" step="0.01" placeholder="Ej. 200"></label>
          </div>
          <p class="mt-2 text-xs opacity-70">Usa Precio Piel Spa para la sesión individual. Con saldo activo se puede añadir desde una sesión. Para láser, crea un servicio por zona.</p>
        </details>
        <div><label class="lbl" for="svc-notes">Notas</label><textarea id="svc-notes" rows="3"></textarea></div>
        <p id="svc-error" class="text-sm text-red-700" role="alert"></p>
        <div class="dlg-actions flex flex-wrap justify-between gap-2 pt-2">
          <button type="button" class="soft text-red-700" id="svc-archive" onclick="Prod.archiveService()">Archivar</button>
          <div class="flex gap-2"><button type="button" class="soft" onclick="this.closest('dialog').close()">Cancelar</button><button class="pbtn dark" id="svc-save">Guardar</button></div>
        </div>
      </form></dialog>`;

    function editService(code) {
        const service = services.find(s => s.code === code);
        $('svc-title').textContent = service ? 'Editar servicio' : 'Nuevo servicio';
        for (const key of Object.keys(SERVICE_FIELDS)) $('svc-' + key).value = service?.[key] ?? '';
        $('svc-identity').value = service?.code || '';
        $('svc-status').value = service?.status || 'pending';
        $('svc-notes').value = service?.notes || '';
        $('svc-bot-visible').checked = !!service?.bot_visible;
        $('svc-bot-description').value = service?.bot_description || '';
        $('svc-bot-name-en').value = service?.bot_name_en || '';
        $('svc-bot-description-en').value = service?.bot_description_en || '';
        $('svc-bot-price-mode').value = service?.bot_price_mode || 'exact';
        $('svc-reference').textContent = service?.reference_price == null ? '' :
            `Tarifario interno ${service.source_code || ''} · Regular ${money(service.reference_price)} · Promoción ${money(service.reference_promo)}`;
        $('svc-quantity-settings').open = service?.unit_price != null;
        $('svc-unit-price').value = service?.unit_price ?? '';
        $('svc-promo-percent').value = service?.promo_percent ?? '';
        for (const id of ['svc-sale_price', 'svc-unit-price', 'svc-promo-percent']) $(id).oninput = previewServicePromo;
        previewServicePromo();
        $('svc-quantity-source').value = service?.quantity_source || 'manual';
        const linked = service?.inventory_product_id;
        $('svc-inventory').innerHTML = '<option value="">Sin vínculo de inventario</option>' + serviceProducts.filter(p => p.active || p.id === linked)
            .map(p => `<option value="${esc(p.id)}">${esc([p.brand, p.name, p.size].filter(Boolean).join(' · '))} (${p.stock_qty} en stock)</option>`).join('');
        if (linked && !serviceProducts.some(p => p.id === linked)) {
            $('svc-inventory').add(new Option('Producto vinculado', linked));
        }
        $('svc-inventory').value = linked || '';
        $('svc-tiers').value = (service?.volume_tiers || []).map(tier => `${tier.min}:${tier.percent}`).join(', ');
        $('svc-courtesy-min').value = service?.courtesy_min ?? '';
        $('svc-courtesy-percent').value = service?.courtesy_percent ?? '';
        $('svc-package-settings').open = service?.package_session_price != null;
        $('svc-package-min').value = service?.package_min_sessions ?? '';
        $('svc-package-price').value = service?.package_session_price ?? '';
        $('svc-error').textContent = '';
        $('svc-archive').classList.toggle('invisible', !service);
        $('svc-archive').textContent = service?.active === false ? 'Restaurar' : 'Archivar';
        $('svc-dialog').showModal();
    }

    async function writeService(query) {
        const save = $('svc-save'), archive = $('svc-archive');
        if (save.disabled) return;
        save.disabled = archive.disabled = true;
        $('svc-error').textContent = '';
        try {
            const { error } = await query.select('code').single();
            if (error) throw error;
            $('svc-dialog').close();
            toast('Catálogo actualizado.');
            if (tab === 'servicios') open();
            if (typeof loadPayServices === 'function') loadPayServices();
        } catch (error) {
            $('svc-error').textContent = `No se pudo guardar. ${error.message}`;
        } finally {
            save.disabled = archive.disabled = false;
        }
    }

    function saveService(event) {
        event.preventDefault();
        const identity = $('svc-identity').value;
        const row = Object.fromEntries(Object.keys(SERVICE_FIELDS).map(key => {
            const value = $('svc-' + key).value.trim();
            return [key, key.endsWith('_price') ? num(value) : value];
        }));
        if (!row.short_name || row.short_name.length > 40) {
            $('svc-error').textContent = 'Escribe el nombre corto que verá el paciente en su recibo (hasta 40 caracteres).';
            $('svc-short_name').focus();
            return;
        }
        const sameShort = services.find(other => other.code !== $('svc-identity').value && other.active
            && String(other.short_name || '').toLowerCase() === row.short_name.toLowerCase());
        if (sameShort && !confirm(`"${row.short_name}" ya es el nombre corto de ${sameShort.name}. En el libro se sumarán juntos. ¿Guardar igual?`)) return;
        if (!row.name || !row.category || !row.unit) {
            $('svc-error').textContent = 'Completa el nombre, la categoría y la unidad.';
            return;
        }
        row.status = $('svc-status').value;
        const tiersText = $('svc-tiers').value.trim();
        const tiers = tiersText ? tiersText.split(',').map(part => part.trim().match(/^([1-9]\d{0,4})\s*:\s*(\d{1,3}(?:\.\d{1,2})?)$/)) : [];
        const unitPrice = num($('svc-unit-price').value);
        const percent = num($('svc-promo-percent').value);
        const promoBase = unitPrice ?? row.sale_price;
        const promotion = servicePromoPrice(promoBase, percent);
        if (percent != null && (promotion == null || promotion >= promoBase || promotion > 99999999.99)) {
            $('svc-error').textContent = 'Ingresa un precio base y un porcentaje que produzca un precio final menor.';
            return;
        }
        const previous = services.find(s => s.code === identity);
        row.promo_percent = percent;
        row.promo_price = percent == null && previous?.promo_percent == null ? previous?.promo_price ?? null : promotion;
        const courtesyMin = num($('svc-courtesy-min').value);
        const courtesyPercent = num($('svc-courtesy-percent').value);
        const inventory = $('svc-inventory').value || null;
        const packageMin = num($('svc-package-min').value);
        const packagePrice = num($('svc-package-price').value);
        if ((packageMin === null) !== (packagePrice === null) || (packageMin !== null &&
            (!Number.isInteger(packageMin) || packageMin < 2 || packageMin > 1000 || !(packagePrice > 0)
                || row.sale_price == null || packagePrice > row.sale_price || unitPrice !== null))) {
            $('svc-error').textContent = 'Para usar paquetes, completa el mínimo y el precio del paquete, y usa Precio Piel Spa para la sesión individual.';
            return;
        }
        if (tiers.some(m => !m || Number(m[2]) <= 0 || Number(m[2]) > 100)
            || new Set(tiers.map(m => Number(m[1]))).size !== tiers.length) {
            $('svc-error').textContent = 'Escribe escalas únicas con el formato 4:10, 7:15, 11:20.';
            return;
        }
        if ((courtesyMin === null) !== (courtesyPercent === null)
            || (unitPrice === null && (tiers.length || courtesyMin !== null || inventory))) {
            $('svc-error').textContent = 'Completa el precio unitario antes de vincular inventario o descuentos. La cortesía necesita cantidad y porcentaje.';
            return;
        }
        Object.assign(row, {
            unit_price: unitPrice, quantity_source: unitPrice === null ? null : $('svc-quantity-source').value,
            inventory_product_id: inventory, volume_tiers: tiers.map(m => ({ min: Number(m[1]), percent: Number(m[2]) })).sort((a, b) => a.min - b.min),
            courtesy_min: courtesyMin, courtesy_percent: courtesyPercent,
            package_min_sessions: packageMin, package_session_price: packagePrice,
        });
        row.notes = $('svc-notes').value.trim() || null;
        row.bot_visible = $('svc-bot-visible').checked;
        row.bot_description = $('svc-bot-description').value.trim() || null;
        row.bot_name_en = $('svc-bot-name-en').value.trim() || null;
        row.bot_description_en = $('svc-bot-description-en').value.trim() || null;
        row.bot_price_mode = $('svc-bot-price-mode').value;
        row.updated_at = new Date().toISOString();
        const table = _supabase.from('sale_services');
        return writeService(identity ? table.update(row).eq('code', identity) : table.insert(row));
    }

    function archiveService() {
        const service = services.find(s => s.code === $('svc-identity').value);
        if (!service || (service.active && !confirm(`¿Archivar "${service.name}"? Se conservarán los cobros registrados.`))) return;
        return writeService(_supabase.from('sale_services').update({ active: !service.active, updated_at: new Date().toISOString() }).eq('code', service.code));
    }

    function add() {
        if (tab === 'servicios') {
            if (!serviceBusy) editService();
        }
        else abrir();
    }

    window.Prod = { open, add, abrir, eliminar, archiveService, openLocationStock };
})();
