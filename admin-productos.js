// "Productos y servicios" (admin-only). Productos = public.sale_products: what Piel Spa sells,
// with prices, stock and expiry. Servicios = public.sale_services.
// Loaded by admin.html after its main script; renders into #products-view; handlers on window.Prod.
(function () {
    'use strict';
    const CATEGORIAS = ['Protector solar', 'Limpiador', 'Sérum', 'Crema', 'Contorno de ojos', 'Tratamiento', 'Mascarilla', 'Kit', 'Otro'];
    const VENCE_PRONTO_DIAS = 60;
    let rows = [], built = false, tab = 'inventario';
    const SERVICE_STATUS = { available: 'Disponible', assessment: 'Tras valoración', soon: 'Próximamente', pending: 'Pendiente', category: 'Categoría' };
    const WEB_SERVICE_GROUPS = ['Consulta', 'Mantenimiento de mi piel', 'Manchas y melasma', 'Acné y brotes', 'Textura y poros',
        'Vello no deseado', 'Relajación y drenaje', 'Arrugas', 'Flacidez', 'Luminosidad e hidratación', 'Pérdida de volumen', 'Ojeras'];
    const groupRank = category => WEB_SERVICE_GROUPS.includes(category) ? WEB_SERVICE_GROUPS.indexOf(category) : WEB_SERVICE_GROUPS.length;
    let services = [], request = 0;
    let serviceProducts = [];

    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = n => n == null || n === '' ? '–' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const today = () => (typeof clinicDateIso === 'function' ? clinicDateIso(0) : new Date().toISOString().slice(0, 10));
    const num = s => { const t = String(s ?? '').replace(/[$,\s]/g, ''); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
    const uniq = list => [...new Set(list.filter(Boolean))];
    const diasPara = d => d ? Math.round((new Date(d + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000) : null;
    const precio = p => p.promo_price > 0 ? p.promo_price : p.sale_price ?? p.suggested_price;
    const margen = p => { const pv = Number(precio(p)), c = p.cost; return pv && c != null ? Math.round((pv - c) / pv * 100) : null; };
    function toast(msg) {
        let t = $('prod-toast');
        if (!t) { t = document.createElement('div'); t.id = 'prod-toast'; t.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#2A2330] text-white text-sm px-4 py-2 rounded-full z-[90] pointer-events-none'; t.style.transition = 'opacity .3s'; document.body.appendChild(t); }
        t.textContent = msg; t.style.opacity = 1; clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = 0, 2400);
    }
    const CSS = `
      .prod .card { background:#fff; border:1px solid #EDE1E7; border-radius:14px; }
      .prod .lbl { font-size:9px; text-transform:uppercase; letter-spacing:.1em; font-weight:700; color:#B76E88; }
      .prod .sub { padding:7px 14px; font-size:10px; text-transform:uppercase; letter-spacing:.12em; border-radius:99px; border:1px solid #EDE1E7; background:#fff; white-space:nowrap; }
      .prod .sub.on { background:#2A2330; color:#fff; border-color:#2A2330; font-weight:700; }
      .prod .pbtn { background:#B76E88; color:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.12em; font-weight:700; padding:9px 18px; border-radius:99px; }
      .prod .pbtn.dark { background:#2A2330; }
      .prod .soft { border:1px solid #EDE1E7; background:#fff; font-size:10px; text-transform:uppercase; letter-spacing:.1em; font-weight:600; padding:8px 14px; border-radius:99px; }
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
              <div class="flex flex-wrap gap-2"><button class="sub" data-t="inventario">Inventario</button><button class="sub" data-t="productos">Productos</button><button class="sub" data-t="compras">Compras</button><button class="sub" data-t="servicios">Servicios</button></div>
              
            </div>
            <div class="inv-seg" id="prod-switch" role="group" style="margin-bottom:16px;font-size:13.5px;display:none"><button type="button" data-t="compras">Para vender</button><button type="button" data-t="insumos">Insumos y kits</button></div>
            <div id="prod-body"><p class="text-sm opacity-50 text-center py-10">Cargando…</p></div></div>`;
        root.querySelectorAll('.sub, #prod-switch button').forEach(b => b.onclick = () => { tab = b.dataset.t; return open(); });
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
        $('prod-body').parentElement.classList.remove('max-w-6xl');
        if (tab === 'inventario') { await Inv.open($('prod-body'), () => current === request); return; }
        if (tab === 'compras' || tab === 'insumos') {
            const use = tab === 'insumos' ? 'professional' : 'retail';
            const { data, error } = await _supabase.from('inventory_purchase_lines').select('*')
                .eq('product_use', use).order('purchased_on', { ascending: false }).order('name');
            if (current !== request) return;
            if (error) {
                $('prod-body').innerHTML = '<p class="text-sm text-red-600 py-8">No se pudo cargar el registro de compras.</p>';
                return;
            }
            renderPurchases(data || [], use);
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
            if (error) { $('prod-body').innerHTML = `<p class="text-sm text-red-700 py-4" role="alert">No se pudo cargar Servicios. ${esc(error.message)}</p>`; return; }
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
        const purchases = tab === 'compras' || tab === 'insumos';
        document.querySelectorAll('#products-view .sub').forEach(b => b.classList.toggle('on', b.dataset.t === (purchases ? 'compras' : tab)));
        $('prod-switch').style.display = purchases ? '' : 'none';
        document.querySelectorAll('#prod-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tab));
    }

    function pricingUpdate(base, mode, value) {
        if (!mode) return { promo_percent: null, promo_price: null };
        const final = mode === 'percent' ? Math.round(Math.round(base * 100) * (10000 - Math.round(value * 100)) / 10000) / 100 : value;
        if (!(base > 0 && final > 0 && final < base) || (mode === 'percent' && !(value > 0 && value < 100))) {
            throw new Error('La oferta debe ser mayor que cero y menor que el precio regular.');
        }
        return { promo_percent: mode === 'percent' ? value : null, promo_price: final };
    }

    // One cell of a table saved, and how to put it back.
    async function put(table, match, values, target, before) {
        const send = async row => {
            const { data, error } = await _supabase.from(table).update(row).eq(...match).select('*').single();
            if (error) throw new Error(error.message);
            Object.assign(target, data);
        };
        await send(values);
        return () => send(before);
    }
    const pickKeys = (row, keys) => Object.fromEntries(keys.map(key => [key, row[key] ?? null]));

    // Purchases by receipt. Each line can be corrected once the table accepts changes (it has an id).
    function renderPurchases(purchases, use) {
        let list = purchases.filter(p => !p.deleted_at);
        const KEYS = ['name', 'brand', 'sku', 'size', 'purchased_on', 'receipt', 'quantity', 'unit_cost', 'suggested_price'];
        const clean = p => Object.fromEntries(KEYS.map(key => [key, p[key] === '' ? null : p[key] ?? null]));
        const hide = async p => {
            const mark = async deleted_at => { const { error } = await _supabase.from('inventory_purchase_lines').update({ deleted_at }).eq('id', p.id); if (error) throw new Error(error.message); };
            await mark(new Date().toISOString());
            list = list.filter(x => x !== p);
            return async () => { await mark(null); list.push(p); };
        };
        const quantity = v => { if (!(v > 0)) throw new Error('La cantidad debe ser 1 o más.'); };
        Hoja.table($('prod-body'), {
            id: use === 'retail' ? 'compras' : 'insumos', label: use === 'retail' ? 'Compras de productos' : 'Insumos y kits', search: 'Buscar producto o comprobante', newLabel: 'Compra', newText: 'Escribe un producto comprado…',
            locked: purchases.length && !('id' in purchases[0]) ? 'Falta activar la edición de compras en la base de datos.' : '',
            help: 'Una fila por producto y comprobante. Registrar una compra no cambia las existencias: eso se hace en Inventario.',
            rows: () => list, key: p => p.id || [p.brand, p.receipt, p.sku].join('|'),
            sorter: (a, b) => String(b.purchased_on).localeCompare(String(a.purchased_on)) || a.name.localeCompare(b.name, 'es'),
            blank: () => ({ name: '', brand: '', sku: '', size: '', purchased_on: today(), receipt: '', quantity: null, unit_cost: null, suggested_price: null }),
            save: (p, patch) => put('inventory_purchase_lines', ['id', p.id], clean({ ...p, ...patch }), p, clean(p)),
            create: async p => {
                const { data, error } = await _supabase.from('inventory_purchase_lines').insert({ ...clean(p), product_use: use }).select('*').single();
                if (error) throw new Error(error.code === '23505' ? 'Ese producto ya está en ese comprobante.' : error.message);
                list.push(data);
                return { row: data, undo: () => hide(data) };
            },
            columns: [
                { key: 'name', label: 'Producto', required: true, list: () => list.map(p => p.name) },
                { key: 'brand', label: 'Marca', required: true, list: () => list.map(p => p.brand) },
                { key: 'purchased_on', label: 'Fecha', type: 'date', today: true, required: true },
                { key: 'receipt', label: 'Comprobante', required: true, list: () => list.map(p => p.receipt) },
                { key: 'quantity', label: 'Cantidad', type: 'int', required: true, total: true, check: quantity },
                { key: 'unit_cost', label: 'Costo unitario', type: 'money', required: true },
                { key: 'cost', label: 'Costo total', type: 'money', ro: true, total: true, get: p => p.quantity && p.unit_cost != null ? Math.round(p.quantity * p.unit_cost * 100) / 100 : null },
                ...(use === 'retail' ? [{ key: 'suggested_price', label: 'Precio sugerido', type: 'money' }] : []),
                { key: 'size', label: 'Presentación' }, { key: 'sku', label: 'Código' },
            ],
            filters: [
                { key: 'receipt', label: 'Todos los comprobantes', options: () => uniq(list.map(p => p.receipt)).sort(), test: (p, v) => !v || p.receipt === v },
                { key: 'brand', label: 'Todas las marcas', options: () => uniq(list.map(p => p.brand)).sort(), test: (p, v) => !v || p.brand === v },
            ],
            info: shown => [`${new Set(shown.map(p => `${p.brand}:${p.sku || p.name}`.toLowerCase())).size} productos`, `${uniq(shown.map(p => p.receipt)).length} comprobantes`],
            actions: [{ label: 'Eliminar', need: 'rows', run: ({ rows: chosen, saveMany, clear }) => {
                if (confirm(chosen.length === 1 ? `¿Eliminar la compra de «${chosen[0].name}»?` : `¿Eliminar ${chosen.length} compras?`)) { clear(); return saveMany(chosen, null, hide); }
            } }],
        });
    }

    const stockLocation = (value) => ({ piel_spa: 'Manhattan', divine_bliss: 'Divine Bliss NJ' })[value] || 'Sin asignar';

    // ---------- Products: one line per product, whatever its places and lots. Prices and names are the same in all
    // of them; quantities, lots and expiry dates belong to Inventario.
    const PRODUCT_KEYS = ['name', 'brand', 'category', 'size', 'sku', 'suggested_price', 'sale_price', 'promo_price', 'promo_percent', 'cost', 'min_stock', 'supplier', 'sales_taxable', 'notes'];
    const lineKey = p => `${stockKey(p)}|${p.active}`;
    function productLines() {
        const groups = new Map();
        rows.forEach(p => { const key = lineKey(p); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(p); });
        return [...groups].map(([key, items]) => productLine({ key }, items));
    }
    function productLine(line, items) {
        const stock = site => items.filter(p => p.location === site).reduce((n, p) => n + p.stock_qty, 0);
        const next = items.filter(p => p.stock_qty > 0 && p.expires_on).map(p => p.expires_on).sort()[0] || null;
        return Object.assign(line, items[0], { items, key: line.key, ny: stock('piel_spa'), nj: stock('divine_bliss'), nowhere: items.filter(p => !p.location).reduce((n, p) => n + p.stock_qty, 0), stock_qty: items.reduce((n, p) => n + p.stock_qty, 0), expires_on: next, bot: items.filter(p => p.bot_visible) });
    }
    // Sites where a value differs (it can come from the form of one place).
    const differs = (line, key) => new Set((line.items || []).map(p => p[key] ?? '')).size > 1;
    function settleProduct(prev, patch) {
        const p = { ...prev, ...patch }, base = p.sale_price ?? p.suggested_price, has = key => key in patch;
        if (has('promo_percent')) Object.assign(p, pricingUpdate(base, p.promo_percent == null ? '' : 'percent', p.promo_percent));
        else if (has('promo_price')) Object.assign(p, pricingUpdate(base, p.promo_price == null ? '' : 'manual', p.promo_price));
        else if ((has('sale_price') || has('suggested_price')) && p.promo_price != null) Object.assign(p, pricingUpdate(base, p.promo_percent != null ? 'percent' : 'manual', p.promo_percent ?? p.promo_price));
        if (has('sale_price') && !(p.sale_price > 0) && p.bot?.length) throw new Error('Este producto se muestra en WhatsApp: necesita precio Piel Spa.');
        return p;
    }
    const productDb = p => Object.fromEntries(PRODUCT_KEYS.map(key => [key, key === 'sales_taxable' ? p[key] !== false : p[key] === '' ? (key === 'brand' ? '' : null) : p[key] ?? null]));
    async function saveProduct(line, patch) {
        const next = productDb(settleProduct(line, patch)), had = productDb(line), items = line.items;
        const keys = PRODUCT_KEYS.filter(key => key in patch || next[key] !== had[key]);
        const before = items.map(p => ({ id: p.id, values: pickKeys(p, keys) }));
        const send = async (ids, values) => {
            const { data, error } = await _supabase.from('sale_products').update({ ...values, updated_at: new Date().toISOString() }).in('id', ids).select('*');
            if (error) throw new Error(error.message);
            data.forEach(row => Object.assign(items.find(p => p.id === row.id), row));
            productLine(line, items);
            if (typeof loadPayProducts === 'function') loadPayProducts();
        };
        await send(items.map(p => p.id), pickKeys(next, keys));
        return async () => { for (const old of before) await send([old.id], old.values); };
    }
    function render() {
        let lines = productLines();
        const remember = fn => async (...args) => { const back = await fn(...args); lines = productLines(); return typeof back === 'function' ? remember(back) : back; };
        const setActive = active => remember(async line => {
            const send = async value => { const { error } = await _supabase.from('sale_products').update({ active: value, updated_at: new Date().toISOString() }).in('id', line.items.map(p => p.id)); if (error) throw new Error(error.message); line.items.forEach(p => { p.active = value; }); };
            await send(active);
            return () => send(!active);
        });
        const low = p => p.stock_qty <= 0 || p.min_stock != null && p.stock_qty <= p.min_stock;
        const soon = p => { const d = diasPara(p.expires_on); return d != null && d <= VENCE_PRONTO_DIAS; };
        const inStock = 'Las cantidades, lotes y vencimientos se cambian en Inventario.', count = (list, value) => list.reduce((sum, p) => sum + Math.max(0, p.stock_qty) * Number(value(p) || 0), 0);
        Hoja.table($('prod-body'), {
            id: 'productos', label: 'Productos para vender', search: 'Buscar producto, marca o código', newLabel: 'Producto', newText: 'Escribe un producto…',
            help: 'El precio, la oferta y el nombre son los mismos en NY y NJ. La oferta se calcula sobre el precio Piel Spa o, si está vacío, sobre el sugerido.',
            rows: () => lines, key: p => p.items[0].id, group: p => p.brand,
            sorter: (a, b) => a.brand.localeCompare(b.brand, 'es', { sensitivity: 'base' }) || a.name.localeCompare(b.name, 'es'),
            settle: settleProduct, save: remember(saveProduct),
            blank: filters => ({ name: '', brand: filters.brand || '', category: filters.category || '', sales_taxable: true, active: true }),
            create: async p => {
                const { data, error } = await _supabase.from('sale_products').insert({ ...productDb(p), kind: 'retail', unit: 'unidad', location: 'piel_spa', stock_qty: 0, active: true, created_by: (await _supabase.auth.getUser()).data.user?.id || null }).select('*').single();
                if (error) throw new Error(error.message);
                rows.push(data); lines = productLines();
                if (typeof loadPayProducts === 'function') loadPayProducts();
                const line = lines.find(x => x.items.includes(data));
                return { row: line, undo: () => setActive(false)(lines.find(x => x.items.includes(data))) };
            },
            rowClass: p => p.active ? '' : 'off',
            columns: [
                { key: 'name', label: 'Producto', required: true },
                { key: 'brand', label: 'Marca', required: true, list: () => rows.map(p => p.brand) },
                { key: 'category', label: 'Categoría', type: 'select', options: CATEGORIAS },
                { key: 'size', label: 'Tamaño' },
                { key: 'suggested_price', label: 'Sugerido', type: 'money' },
                { key: 'sale_price', label: 'Precio Piel Spa', type: 'money' },
                { key: 'promo_percent', label: 'Oferta %', type: 'percent' },
                { key: 'promo_price', label: 'Oferta $', type: 'money', tone: () => 'ok' },
                { key: 'cost', label: 'Costo', type: 'money' },
                { key: 'margin', label: 'Margen', type: 'percent', ro: true, get: margen },
                { key: 'ny', label: 'NY', type: 'qty', ro: inStock, get: p => p.draft ? null : p.ny, tone: p => p.ny > 0 ? '' : 'zero' },
                { key: 'nj', label: 'NJ', type: 'qty', ro: inStock, get: p => p.draft ? null : p.nj, tone: p => p.nj > 0 ? '' : 'zero' },
                ...(lines.some(p => p.nowhere) ? [{ key: 'nowhere', label: 'Sin sede', type: 'qty', ro: 'Di en qué sede está desde Inventario.', get: p => p.nowhere || null, tone: () => 'low' }] : []),
                { key: 'min_stock', label: 'Avisar con', type: 'int' },
                { key: 'expires_on', label: 'Vence', type: 'date', ro: inStock, tone: p => { const d = diasPara(p.expires_on); return d == null || d > VENCE_PRONTO_DIAS ? '' : d < 0 ? 'old' : 'low'; } },
                { key: 'sales_taxable', label: 'Lleva impuesto', type: 'bool' },
                { key: 'bot', label: 'En WhatsApp', type: 'link', get: p => p.draft ? '' : p.bot.length ? 'Visible' : 'No', open: p => abrir(p.items[0].id) },
                { key: 'supplier', label: 'Proveedor', list: () => rows.map(p => p.supplier) },
                { key: 'sku', label: 'Código' }, { key: 'notes', label: 'Notas' },
            ].map(def => PRODUCT_KEYS.includes(def.key) ? { ...def, tone: p => differs(p, def.key) ? 'low' : def.tone?.(p) } : def),
            filters: [
                { key: 'brand', label: 'Todas las marcas', options: () => uniq(rows.map(p => p.brand)).sort(), test: (p, v) => !v || p.brand === v },
                { key: 'category', label: 'Todas las categorías', options: CATEGORIAS, test: (p, v) => !v || p.category === v },
                { key: 'low', label: 'Stock bajo', test: (p, v) => !v || low(p) },
                { key: 'soon', label: 'Por vencer', test: (p, v) => !v || soon(p) },
                { key: 'archived', label: 'Archivados', test: (p, v) => p.active !== !!v },
            ],
            info: list => [`${list.length} productos`, `${count(list, () => 1)} unidades`, `Al costo ${money(count(list, p => p.cost))}`, `A precio de venta ${money(count(list, precio))}`],
            actions: [
                { label: 'Abrir ficha', need: 'row', run: ({ row }) => abrir(row.items[0].id) },
                { label: 'Aplicar descuento', need: 'rows', run: async ({ rows: chosen, saveMany }) => {
                    const answer = await Hoja.ask('Aplicar descuento', [{ key: 'promo_percent', label: 'Porcentaje', type: 'percent', required: true }], { ok: 'Aplicar', note: `${chosen.length} ${chosen.length === 1 ? 'producto' : 'productos'}` });
                    if (answer) await saveMany(chosen, answer);
                } },
                { label: 'Quitar oferta', need: 'rows', run: ({ rows: chosen, saveMany }) => saveMany(chosen, { promo_percent: null }) },
                { label: 'Archivar o restaurar', need: 'rows', run: async ({ rows: chosen, saveMany, clear }) => {
                    const active = !chosen[0].active;
                    if (!active && !confirm(`¿Archivar ${chosen.length === 1 ? `«${chosen[0].name}»` : `${chosen.length} productos`}? Deja de salir en Cobros; las ventas registradas se conservan.`)) return;
                    clear(); await saveMany(chosen.filter(p => p.active !== active), null, setActive(active));
                    if (typeof loadPayProducts === 'function') loadPayProducts();
                } },
            ],
        });
    }

    let skincareCatalog = null;
    const DIALOG = `<dialog id="prod-dlg" class="prod"><form id="prod-form" method="dialog" class="p-6 space-y-3">
        <h3 class="text-2xl italic" id="prod-title" style="font-family:'Cormorant Garamond',serif">Producto</h3><input type="hidden" id="pf-id"><div id="pf-sites" class="flex flex-wrap gap-2"></div>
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
        // A product with stock in several places or lots: the form shows one of them at a time.
        const all = id ? rows.filter(x => lineKey(x) === lineKey(p)) : [];
        $('pf-sites').innerHTML = all.length > 1 ? all.map(x => `<button type="button" class="sub ${x.id === id ? 'on' : ''}" data-site="${esc(x.id)}">${esc([stockLocation(x.location), x.lot && `lote ${x.lot}`, `${x.stock_qty} en stock`].filter(Boolean).join(' · '))}</button>`).join('') : '';
        $('pf-sites').querySelectorAll('button').forEach(b => { b.onclick = () => abrir(b.dataset.site); });
        margenInfo();
        ['pf-price', 'pf-cost', 'pf-sug'].forEach(i => $(i).oninput = margenInfo);
        if (!$('prod-dlg').open) $('prod-dlg').showModal();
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
        // Name, prices and offer are the same in every place and lot of the product.
        const others = previous ? rows.filter(p => p !== previous && lineKey(p) === lineKey(previous)).map(p => p.id) : [];
        if (others.length) {
            const { error } = await _supabase.from('sale_products').update({ ...pickKeys({ ...row, promo_percent: 'promo_percent' in vals ? null : previous.promo_percent }, PRODUCT_KEYS.filter(key => key !== 'min_stock')), updated_at: row.updated_at }).in('id', others);
            if (error) alert('Se guardó esta sede, pero no la otra: ' + error.message);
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

    const byCategory = (a, b) => groupRank(a.category) - groupRank(b.category) || a.category.localeCompare(b.category, 'es');
    const serviceChanged = () => { if (typeof loadPayServices === 'function') loadPayServices(); };
    async function saveServiceCells(service, patch) {
        const row = serviceRow({ ...service, ...patch }, service, patch);
        const keys = Object.keys(row), before = pickKeys(service, keys);
        if (before.volume_tiers === null) before.volume_tiers = [];
        const back = await put('sale_services', ['code', service.code], { ...row, updated_at: new Date().toISOString() }, service, before);
        serviceChanged();
        return async () => { await back(); serviceChanged(); };
    }
    async function setServiceActive(service, active = !service.active) {
        const { error } = await _supabase.from('sale_services').update({ active, updated_at: new Date().toISOString() }).eq('code', service.code);
        if (error) throw new Error(error.message);
        service.active = active; serviceChanged();
        return () => setServiceActive(service, !active);
    }
    // The order of each category is the one patients and Cobros see.
    async function reorderServices(moving, target, after) {
        const visible = services.filter(s => s.active !== false).sort(byCategory), codes = visible.map(s => s.code), chosen = moving.map(s => s.code);
        const next = codes.filter(code => !chosen.includes(code)), index = next.indexOf(target.code);
        if (index < 0) return;
        next.splice(index + Number(after), 0, ...chosen);
        const { error } = await _supabase.rpc('reorder_sale_services', { p_codes: next });
        if (error) { alert(`No se pudo guardar el orden. ${error.message}`); return; }
        const place = new Map(next.map((code, i) => [code, i]));
        services.sort((a, b) => (place.get(a.code) ?? 1e9) - (place.get(b.code) ?? 1e9));
        serviceSheet.refresh(); serviceSheet.status('✓ Orden guardado'); serviceChanged();
    }
    function moveServices(chosen, delta) {
        const list = services.filter(s => s.active !== false && s.category === chosen[0].category).sort(byCategory);
        const group = list.filter(s => chosen.includes(s)), edge = list.indexOf(delta < 0 ? group[0] : group.at(-1)), target = list[edge + delta];
        if (target) return reorderServices(group, target, delta > 0);
    }
    let serviceSheet;
    function renderServices() {
        const code = 'Se cambia en la ficha.';
        serviceSheet = Hoja.table($('prod-body'), {
            id: 'servicios', label: 'Servicios', search: 'Buscar servicio', newLabel: 'Servicio', newText: 'Escribe un servicio…',
            help: 'El nombre corto es lo que ve el paciente en su recibo. Arrastra el número de una fila para cambiar el orden dentro de su categoría.',
            rows: () => services, key: s => s.code, group: s => s.category, sorter: byCategory,
            settle: (s, patch) => ({ ...s, ...patch, ...serviceRow({ ...s, ...patch }, s, patch) }), save: saveServiceCells,
            blank: filters => ({ name: '', short_name: '', category: filters.category || '', unit: 'sesión', status: 'pending', bot_visible: false, bot_price_mode: 'exact', volume_tiers: [], active: true }),
            create: async draft => {
                const { draft: _, active, ...values } = draft;
                const { data, error } = await _supabase.from('sale_services').insert(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === '' ? null : value]))).select('*').single();
                if (error) throw new Error(error.message);
                services.push(data); serviceChanged();
                return { row: data, undo: () => setServiceActive(data, false) };
            },
            rowClass: s => s.active === false ? 'off' : '',
            columns: [
                { key: 'name', label: 'Servicio', required: true },
                { key: 'short_name', label: 'Nombre corto', required: true, max: 40, tone: s => s.short_name ? '' : 'need' },
                { key: 'category', label: 'Categoría', required: true, list: () => [...WEB_SERVICE_GROUPS, ...services.map(s => s.category)] },
                { key: 'unit', label: 'Se cobra por', required: true, list: () => services.map(s => s.unit) },
                { key: 'sale_price', label: 'Precio Piel Spa', type: 'money' },
                { key: 'unit_price', label: 'Precio por unidad', type: 'money' },
                { key: 'promo_percent', label: 'Promoción %', type: 'percent' },
                { key: 'promo_price', label: 'Precio promo', type: 'money', ro: 'Escribe el porcentaje y el precio se calcula solo.', tone: () => 'ok' },
                { key: 'package_min_sessions', label: 'Paquete desde', type: 'int' },
                { key: 'package_session_price', label: 'Paquete, por sesión', type: 'money' },
                { key: 'nyc_price', label: 'Sugerido NYC', type: 'money' },
                { key: 'status', label: 'Estado', type: 'select', required: true, options: Object.entries(SERVICE_STATUS).map(([v, t]) => ({ v, t })) },
                { key: 'bot_visible', label: 'En WhatsApp', type: 'bool' },
                { key: 'bot_price_mode', label: 'Precio en WhatsApp', type: 'select', required: true, options: [{ v: 'exact', t: 'Exacto' }, { v: 'from', t: 'Desde' }, { v: 'consult', t: 'Según consulta' }] },
                { key: 'bot_description', label: 'Descripción WhatsApp', max: 140 },
                { key: 'bot_name_en', label: 'Nombre en inglés', max: 120 },
                { key: 'bot_description_en', label: 'Descripción en inglés', max: 140, hide: true },
                { key: 'volume', label: 'Descuento por volumen', ro: code, hide: true, get: s => (s.volume_tiers || []).map(t => `${t.min}: ${t.percent}%`).join(', ') },
                { key: 'reference_price', label: 'Tarifario interno', type: 'money', ro: 'Es el tarifario de referencia.', hide: true },
                { key: 'notes', label: 'Notas' },
            ],
            filters: [
                { key: 'category', label: 'Todas las categorías', options: () => uniq(services.map(s => s.category)).sort((a, b) => groupRank(a) - groupRank(b)), test: (s, v) => !v || s.category === v },
                { key: 'bot', label: 'En WhatsApp', test: (s, v) => !v || s.bot_visible },
                { key: 'archived', label: 'Archivados', test: (s, v) => (s.active !== false) !== !!v },
            ],
            info: list => [`${list.length} servicios`, list.some(s => !s.short_name) ? `⚠ ${list.filter(s => !s.short_name).length} sin nombre corto` : ''],
            canMove: (a, b) => a !== b && a.active !== false && b.active !== false && a.category === b.category, reorder: reorderServices,
            actions: [
                { label: 'Abrir ficha', need: 'row', run: ({ row }) => editService(row.code) },
                { label: '↑ Subir', need: 'rows', run: ({ rows: chosen }) => moveServices(chosen, -1) },
                { label: '↓ Bajar', need: 'rows', run: ({ rows: chosen }) => moveServices(chosen, 1) },
                { label: 'Archivar o restaurar', need: 'rows', run: ({ rows: chosen, saveMany, clear }) => {
                    const active = chosen[0].active === false;
                    if (!active && !confirm(`¿Archivar ${chosen.length === 1 ? `«${chosen[0].name}»` : `${chosen.length} servicios`}? Los cobros registrados se conservan.`)) return;
                    clear(); return saveMany(chosen.filter(s => (s.active !== false) !== active), null, s => setServiceActive(s, active));
                } },
            ],
        });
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

    // The rules of a service, for the form and the sheet. `patch` holds the cells that changed (sheet only).
    function serviceRow(s, previous, patch) {
        const bad = message => { throw new Error(message); }, cell = key => patch && key in patch, row = {};
        if (!patch || Object.keys(patch).some(key => ['sale_price', 'unit_price', 'promo_percent'].includes(key))) {
            const base = s.unit_price ?? s.sale_price, promotion = servicePromoPrice(base, s.promo_percent);
            if (s.promo_percent != null && (promotion == null || promotion >= base || promotion > 99999999.99)) bad('Ingresa un precio base y un porcentaje que produzca un precio final menor.');
            row.promo_percent = s.promo_percent ?? null;
            row.promo_price = s.promo_percent == null && previous?.promo_percent == null ? previous?.promo_price ?? null : promotion;
        }
        // In the sheet each half of a package is typed on its own: 3 sessions unless said otherwise.
        let min = s.package_min_sessions ?? null, price = s.package_session_price ?? null;
        if (cell('package_session_price')) min = price == null ? null : min ?? 3;
        else if (cell('package_min_sessions')) { if (min == null) price = null; else if (price == null) bad('Escribe primero el precio por sesión del paquete.'); }
        if ((min === null) !== (price === null) || (min !== null && (!Number.isInteger(min) || min < 2 || min > 1000 || !(price > 0)
            || s.sale_price == null || price > s.sale_price || s.unit_price != null))) {
            bad('Para usar paquetes, completa el mínimo y el precio del paquete, y usa Precio Piel Spa para la sesión individual.');
        }
        if (s.unit_price != null && !(s.unit_price > 0)) bad('El precio por unidad debe ser mayor que cero.');
        if (s.unit_price == null && (s.volume_tiers?.length || s.courtesy_min != null || s.inventory_product_id)) {
            bad('Completa el precio unitario antes de vincular inventario o descuentos. La cortesía necesita cantidad y porcentaje.');
        }
        Object.assign(row, { package_min_sessions: min, package_session_price: price, quantity_source: s.unit_price == null ? null : s.quantity_source || 'manual' });
        if (patch) Object.keys(patch).forEach(key => { if (!(key in row)) row[key] = patch[key] === '' ? null : patch[key]; });
        return row;
    }

    function saveService(event) {
        event.preventDefault();
        const fail = (message, field) => { $('svc-error').textContent = message; if (field) $(field).focus(); };
        const identity = $('svc-identity').value;
        const row = Object.fromEntries(Object.keys(SERVICE_FIELDS).map(key => {
            const value = $('svc-' + key).value.trim();
            return [key, key.endsWith('_price') ? num(value) : value];
        }));
        if (!row.short_name || row.short_name.length > 40) return fail('Escribe el nombre corto que verá el paciente en su recibo (hasta 40 caracteres).', 'svc-short_name');
        const sameShort = services.find(other => other.code !== identity && other.active
            && String(other.short_name || '').toLowerCase() === row.short_name.toLowerCase());
        if (sameShort && !confirm(`"${row.short_name}" ya es el nombre corto de ${sameShort.name}. En el libro se sumarán juntos. ¿Guardar igual?`)) return;
        if (!row.name || !row.category || !row.unit) return fail('Completa el nombre, la categoría y la unidad.');
        row.status = $('svc-status').value;
        const tiersText = $('svc-tiers').value.trim();
        const tiers = tiersText ? tiersText.split(',').map(part => part.trim().match(/^([1-9]\d{0,4})\s*:\s*(\d{1,3}(?:\.\d{1,2})?)$/)) : [];
        if (tiers.some(m => !m || Number(m[2]) <= 0 || Number(m[2]) > 100)
            || new Set(tiers.map(m => Number(m[1]))).size !== tiers.length) return fail('Escribe escalas únicas con el formato 4:10, 7:15, 11:20.');
        Object.assign(row, {
            unit_price: num($('svc-unit-price').value), quantity_source: $('svc-quantity-source').value, promo_percent: num($('svc-promo-percent').value),
            inventory_product_id: $('svc-inventory').value || null, volume_tiers: tiers.map(m => ({ min: Number(m[1]), percent: Number(m[2]) })).sort((a, b) => a.min - b.min),
            courtesy_min: num($('svc-courtesy-min').value), courtesy_percent: num($('svc-courtesy-percent').value),
            package_min_sessions: num($('svc-package-min').value), package_session_price: num($('svc-package-price').value),
        });
        if ((row.courtesy_min === null) !== (row.courtesy_percent === null)) return fail('La cortesía necesita cantidad y porcentaje.');
        try { Object.assign(row, serviceRow(row, services.find(s => s.code === identity))); } catch (error) { return fail(error.message); }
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

    window.Prod = { open, abrir, eliminar, archiveService, openLocationStock };
})();
