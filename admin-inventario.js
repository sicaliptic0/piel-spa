// Productos y servicios → Inventario: every product for sale and every supply, NY and NJ,
// edited like a spreadsheet. Rows come from sale_products (one per product, place and lot);
// "NY y NJ" joins them in one line per product. Every quantity change goes through
// set_stock / move_stock, so inventory_movements says who moved what and why.
(function () {
    'use strict';
    const KINDS = { retail: 'Venta', supply: 'Insumo', both: 'Venta e insumo' };
    const MOVES = { venta: 'Venta', uso: 'Usado en tratamiento', entrada: 'Entrada', ajuste: 'Ajuste de conteo', traslado: 'Traslado', devolucion: 'Devuelto al editar' };
    const SOON_DAYS = 60;
    const COLS = {
        name: { label: 'Producto' }, brand: { label: 'Marca' }, kind: { label: 'Tipo', type: 'kind' },
        size: { label: 'Presentación' }, unit: { label: 'Se cuenta en' },
        piel_spa: { label: 'NY', type: 'qty', site: 'piel_spa' }, divine_bliss: { label: 'NJ', type: 'qty', site: 'divine_bliss' },
        total: { label: 'Total', type: 'total' }, qty: { label: 'Cantidad', type: 'qty' },
        min_stock: { label: 'Mínimo', type: 'int' }, lot: { label: 'Lote', lot: true }, expires_on: { label: 'Vence', type: 'date', lot: true },
        service_codes: { label: 'Se usa en', type: 'services' }, cost: { label: 'Costo', type: 'money' }, sale_price: { label: 'Precio', type: 'money' },
    };
    const VIEWS = {
        all: ['name', 'piel_spa', 'divine_bliss', 'total', 'min_stock', 'kind', 'brand', 'size', 'unit', 'service_codes', 'expires_on', 'lot', 'cost', 'sale_price'],
        site: ['name', 'qty', 'lot', 'expires_on', 'min_stock', 'kind', 'brand', 'size', 'unit', 'service_codes', 'cost', 'sale_price'],
    };
    const SHARED = ['name', 'brand', 'kind', 'size', 'unit', 'service_codes', 'cost', 'sale_price', 'min_stock'];
    let root, rows = [], services = [], order = [], view = 'all', kind = 'all', only = '', query = '', sort = null;
    let sel = { r: 0, c: 0, r2: 0, c2: 0 }, editing = null, undo = [], lines = [], saving = 0;

    const esc = v => escapeHtml(v ?? '');
    const $ = s => root.querySelector(s);
    const cols = () => VIEWS[view === 'all' ? 'all' : 'site'];
    const plain = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const showDate = d => d ? d.split('-').reverse().join('/') : '';
    const daysTo = d => d ? Math.round((new Date(d + 'T12:00:00') - new Date(clinicDateIso(0) + 'T12:00:00')) / 86400000) : null;

    // ---- Lines on screen ----
    // all: one line per product, its rows in both places. NY / NJ: one line per lot.
    function buildLines() {
        const live = rows.filter(p => p.active !== false);
        const groups = new Map();
        live.forEach(p => {
            if (view !== 'all' && p.location !== view) return;
            const key = view === 'all' ? stockKey(p) : p.id;
            if (!groups.has(key)) groups.set(key, { key, items: [] });
            groups.get(key).items.push(p);
        });
        groups.forEach(line => line.items.sort(byExpiry));
        const text = plain(query);
        const wanted = line => {
            const p = line.items[0], type = p.kind || 'retail';
            return (kind === 'all' || type === kind || type === 'both')
                && (!text || plain([p.name, p.brand, p.size, ...line.items.map(i => i.lot), ...(p.service_codes || []).map(serviceName)].join(' ')).includes(text))
                && (!only || (only === 'low' ? isLow(line) : isSoon(line)));
        };
        const list = [...groups.values()];
        const place = new Map(order.map((key, i) => [key, i]));
        list.sort((a, b) => (place.get(a.key) ?? 1e9) - (place.get(b.key) ?? 1e9));
        lines = list.filter(wanted);
    }
    function resort() {
        order = []; buildLines();
        const value = line => { const v = sort ? raw(line, sort.col) : null; return typeof v === 'number' ? v : plain(v); };
        const byName = (a, b) => plain(a.items[0].kind || 'retail').localeCompare(plain(b.items[0].kind || 'retail')) * -1
            || plain(a.items[0].brand).localeCompare(plain(b.items[0].brand)) || plain(a.items[0].name).localeCompare(plain(b.items[0].name));
        lines.sort((a, b) => {
            if (!sort) return byName(a, b);
            const x = value(a), y = value(b);
            return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true })) * sort.up || byName(a, b);
        });
        order = lines.map(line => line.key);
    }
    const sum = (line, site) => line.items.filter(p => !site || p.location === site).reduce((n, p) => n + Number(p.stock_qty || 0), 0);
    const isLow = line => sum(line) <= Number(line.items[0].min_stock ?? 0);
    const isSoon = line => line.items.some(p => p.stock_qty > 0 && p.expires_on && daysTo(p.expires_on) <= SOON_DAYS);
    const serviceName = code => services.find(s => s.code === code)?.name || code;

    function raw(line, col) {
        const def = COLS[col], p = line.items[0];
        if (def.type === 'qty') return sum(line, def.site);
        if (def.type === 'total') return sum(line);
        if (def.lot) { const filled = line.items.filter(i => i.stock_qty > 0 && i[col]); return (filled[0] || line.items.find(i => i[col]) || p)[col] || ''; }
        if (col === 'kind') return KINDS[p.kind || 'retail'];
        if (col === 'service_codes') return (p.service_codes || []).map(serviceName).join(', ');
        return p[col] ?? '';
    }
    function shown(line, col) {
        const v = raw(line, col), type = COLS[col].type;
        if (type === 'date') return showDate(v);
        if (type === 'money') return v === '' ? '' : formatAmount(v);
        return String(v);
    }
    // Several lots in one place: that quantity, lot or date is edited in the NY or NJ tab.
    function locked(line, col) {
        const def = COLS[col];
        if (def.type === 'total') return 'El total se calcula solo.';
        if (view !== 'all') return '';
        if (def.type === 'qty' && line.items.filter(p => p.location === def.site).length > 1) return `Hay varios lotes en ${def.label}: edítalos en la pestaña ${def.label}.`;
        if (def.lot && new Set(line.items.map(p => p[col] || '')).size > 1) return 'NY y NJ tienen un valor distinto: edítalo en la pestaña NY o NJ.';
        return '';
    }

    // ---- Drawing ----
    function cell(line, col, r, c) {
        const def = COLS[col], text = shown(line, col);
        const tag = [c === 0 && 'c0', ['qty', 'total', 'int', 'money'].includes(def.type) && 'n', def.type === 'qty' && 'qty', (def.type === 'total') && 'ro'];
        if (def.type === 'qty') { if (sum(line, def.site) <= 0) tag.push('zero'); else if (isLow(line)) tag.push('low'); }
        if (def.type === 'total' && isLow(line)) tag.push('low');
        if (def.type === 'date' && text) { const d = daysTo(raw(line, col)); if (d < 0) tag.push('old'); else if (d <= SOON_DAYS) tag.push('low'); }
        return `<td class="${tag.filter(Boolean).join(' ')}" data-r="${r}" data-c="${c}" title="${esc(text)}">${esc(text)}</td>`;
    }
    function draw() {
        buildLines();
        const list = cols(), grid = $('.inv-grid'), top = grid.scrollTop, left = grid.scrollLeft;
        grid.innerHTML = `<table role="grid" aria-label="Inventario"><thead><tr><th class="rn"></th>${list.map((col, c) =>
            `<th class="${c === 0 ? 'c0' : ''} ${['qty', 'total', 'int', 'money'].includes(COLS[col].type) ? 'n' : ''}" data-sort="${col}">${COLS[col].label}${sort?.col === col ? (sort.up > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
            <tbody>${lines.map((line, r) => `<tr><td class="rn">${r + 1}</td>${list.map((col, c) => cell(line, col, r, c)).join('')}</tr>`).join('')}
            <tr class="new"><td class="rn">+</td>${list.map((_, c) => `<td class="${c === 0 ? 'c0' : ''}" data-r="${lines.length}" data-c="${c}">${c === 0 ? 'Escribe un producto…' : ''}</td>`).join('')}</tr></tbody></table>`;
        grid.scrollTop = top; grid.scrollLeft = left;
        paint(); info();
    }
    function info() {
        const live = rows.filter(p => p.active !== false), was = [view, kind, only, query, lines];
        const units = site => live.filter(p => p.location === site).reduce((n, p) => n + Math.max(0, p.stock_qty), 0).toLocaleString('en-US');
        const worth = live.reduce((n, p) => n + Math.max(0, p.stock_qty) * Number(p.cost || 0), 0);
        [kind, only, query] = ['all', '', '']; buildLines();
        const count = lines.length, low = lines.filter(isLow).length, soon = lines.filter(isSoon).length;
        [view, kind, only, query, lines] = was;
        const lost = live.filter(p => !p.location);
        $('[data-lost]').innerHTML = lost.length ? `<p><b>${lost.length === 1 ? '1 producto no dice' : `${lost.length} productos no dicen`} en qué sede está${lost.length === 1 ? '' : 'n'}</b></p>` + lost.map(p =>
            `<div><span>${esc([p.brand, p.name, p.size].filter(Boolean).join(' · '))} · ${p.stock_qty}</span><button type="button" class="inv-btn" data-place="piel_spa" data-id="${esc(p.id)}">Está en NY</button><button type="button" class="inv-btn" data-place="divine_bliss" data-id="${esc(p.id)}">Está en NJ</button></div>`).join('') : '';
        $('[data-info]').innerHTML = `<span>${count} productos</span><span>NY ${units('piel_spa')} unidades</span><span>NJ ${units('divine_bliss')} unidades</span><span>${esc(formatAmount(worth))} al costo</span>`;
        $('[data-only=low]').textContent = `Por reponer · ${low}`;
        $('[data-only=soon]').textContent = `Por vencer · ${soon}`;
        root.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view));
        root.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind));
        root.querySelectorAll('[data-only]').forEach(b => b.setAttribute('aria-pressed', b.dataset.only === only));
        $('[data-act=undo]').disabled = !undo.length;
        $('[data-act=lot]').classList.toggle('hidden', view === 'all');
    }
    const box = () => ({ r1: Math.min(sel.r, sel.r2), r2: Math.max(sel.r, sel.r2), c1: Math.min(sel.c, sel.c2), c2: Math.max(sel.c, sel.c2) });
    const at = (r, c) => $(`td[data-r="${r}"][data-c="${c}"]`);
    function paint() {
        sel.r = Math.min(sel.r, lines.length); sel.r2 = Math.min(sel.r2, lines.length);
        sel.c = Math.min(sel.c, cols().length - 1); sel.c2 = Math.min(sel.c2, cols().length - 1);
        const b = box(), many = b.r1 !== b.r2 || b.c1 !== b.c2;
        root.querySelectorAll('.inv-grid td.in, .inv-grid td.at').forEach(td => td.classList.remove('in', 'at'));
        if (many) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) at(r, c)?.classList.add('in');
        at(sel.r, sel.c)?.classList.add('at');
        root.querySelectorAll('[data-act=move], [data-act=archive]').forEach(x => x.disabled = !lines[sel.r]);
        // A sum of the chosen quantities, as in a spreadsheet.
        const numbers = [];
        if (many) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) if (lines[r] && ['qty', 'total'].includes(COLS[cols()[c]].type)) numbers.push(raw(lines[r], cols()[c]));
        if (numbers.length > 1) status(`Suma: ${numbers.reduce((a, n) => a + n, 0)}`);
    }
    function select(r, c, extend) {
        r = Math.max(0, Math.min(r, lines.length)); c = Math.max(0, Math.min(c, cols().length - 1));
        sel = extend ? { ...sel, r2: r, c2: c } : { r, c, r2: r, c2: c };
        paint();
        at(r, c)?.scrollIntoView({ block: 'nearest', inline: c === 0 ? 'nearest' : 'nearest' });
    }
    const status = text => { $('[role=status]').textContent = text; };

    // ---- Changing data ----
    function parse(col, text, current) {
        const type = COLS[col].type, t = String(text).trim();
        const bad = message => { throw new Error(message); };
        if (type === 'qty') {
            if (t === '') return 0;
            const m = /^([+-]?)\s*(\d+)$/.exec(t.replace(/[,\s](?=\d{3}\b)/g, ''));
            if (!m) bad('Escribe un número entero, o +5 / -2 para sumar o restar.');
            const n = m[1] ? current + Number(m[1] + m[2]) : Number(m[2]);
            return n < 0 ? bad(`Solo hay ${current}.`) : n;
        }
        if (type === 'int') return t === '' ? null : /^\d+$/.test(t) ? Number(t) : bad('Escribe un número entero.');
        if (type === 'money') { const n = parseAmount(t); return n === undefined ? bad('Ese precio no es válido.') : n; }
        if (type === 'date') {
            if (!t) return null;
            let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), y, mo, d;
            if (m) [, y, mo, d] = m;
            else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t))) { [, d, mo, y] = m; if (Number(mo) > 12) [d, mo] = [mo, d]; }
            else if ((m = /^(\d{1,2})[/-](\d{4})$/.exec(t))) { [, mo, y] = m; d = new Date(Number(y), Number(mo), 0).getDate(); }
            else bad('Escribe la fecha como 30/06/2027 o 06/2027.');
            const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            return new Date(iso + 'T12:00:00Z').toISOString?.().slice(0, 10) === iso ? iso : bad('Esa fecha no existe.');
        }
        if (type === 'kind') return Object.keys(KINDS).find(k => plain(KINDS[k]) === plain(t) || k === t) || bad('El tipo es Venta, Insumo o Venta e insumo.');
        if (type === 'services') {
            const names = t ? t.split(/\s*,\s*/) : [];
            return names.map(name => services.find(s => plain(s.name) === plain(name) || s.code === name)?.code || bad(`No encuentro el tratamiento «${name}».`));
        }
        if (col === 'name' && !t) bad('El producto necesita un nombre.');
        return t || null;
    }

    const track = async work => { saving++; status('Guardando…'); try { await work(); } finally { saving--; if (!saving) status('✓ Guardado'); } };
    async function write(p, patch, moveKind) {
        const { stock_qty, ...fields } = patch;
        if (Object.keys(fields).length) {
            const { error } = await _supabase.from('sale_products').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', p.id);
            if (error) throw new Error(error.message);
        }
        if (stock_qty !== undefined && stock_qty !== p.stock_qty) {
            const { error } = await _supabase.rpc('set_stock', { p_product_id: p.id, p_qty: stock_qty, p_kind: moveKind || 'ajuste' });
            if (error) throw new Error(error.message);
        }
        Object.assign(p, patch);
    }
    async function create(fields) {
        const row = { brand: '', name: '', kind: kind === 'retail' ? 'retail' : 'supply', unit: 'unidad', service_codes: [], stock_qty: 0, active: true, sales_taxable: true,
            location: view === 'all' ? 'piel_spa' : view, ...fields };
        const { data, error } = await _supabase.from('sale_products').insert([{ ...row, stock_qty: 0 }]).select('*').single();
        if (error) throw new Error(error.message);
        rows.push(data);
        if (row.stock_qty) await write(data, { stock_qty: row.stock_qty }, 'entrada');
        return data;
    }
    const copyOf = p => { const { id, created_at, updated_at, lot, expires_on, stock_qty, ...rest } = p; return structuredClone(rest); };

    // One cell. `done` collects what is needed to undo it.
    async function setCell(r, c, text, done) {
        const col = cols()[c], def = COLS[col];
        let line = lines[r];
        if (!line) {
            if (!String(text).trim()) return;
            if (col !== 'name') throw new Error('Escribe primero el nombre del producto.');
            const p = await create({ name: parse('name', text) });
            done.push({ id: p.id, created: true });
            const key = view === 'all' ? stockKey(p) : p.id;
            order.push(key);
            // On screen even if the current filter would hide it, so the rest of the row can be typed.
            lines.push({ key, items: [p] });
            return;
        }
        const why = locked(line, col);
        if (why) throw new Error(why);
        if (def.type === 'qty') {
            const now = sum(line, def.site), next = parse(col, text, now);
            if (next === now) return;
            let p = def.site ? line.items.find(i => i.location === def.site) : line.items[0];
            if (!p) { p = await create({ ...copyOf(line.items[0]), location: def.site }); line.items.push(p); done.push({ id: p.id, created: true }); }
            done.push({ id: p.id, before: { stock_qty: p.stock_qty } });
            await write(p, { stock_qty: next }, next > now ? 'entrada' : 'ajuste');
            return;
        }
        const value = parse(col, text);
        // The name, price or use of a product is the same in NY, NJ and every lot.
        const key = stockKey(line.items[0]);
        const targets = SHARED.includes(col) ? rows.filter(p => p.active !== false && stockKey(p) === key) : def.lot ? line.items : [line.items[0]];
        for (const p of targets) {
            if (JSON.stringify(p[col] ?? null) === JSON.stringify(value)) continue;
            done.push({ id: p.id, before: { [col]: p[col] ?? null } });
            await write(p, { [col]: value });
        }
        if (view === 'all' && ['name', 'brand', 'size'].includes(col)) { const next = stockKey(line.items[0]); order[order.indexOf(line.key)] = next; line.key = next; }
    }
    async function change(edits) {
        const done = [], problems = [];
        await track(async () => {
            for (const [r, c, text] of edits) {
                try { await setCell(r, c, text, done); } catch (error) { problems.push(error.message); }
            }
        });
        if (done.length) undo.push(done);
        draw();
        if (problems.length) status(`⚠ ${[...new Set(problems)].slice(0, 2).join(' ')}`);
    }
    async function undoLast() {
        const steps = undo.pop();
        if (!steps) return;
        await track(async () => {
            for (const step of steps.reverse()) {
                const p = rows.find(x => x.id === step.id);
                if (step.created) await write(p, { stock_qty: 0, active: false }); else await write(p, step.before);
            }
        });
        order = order.length ? order : []; draw(); status('Cambio deshecho');
    }

    // ---- Editing a cell ----
    function edit(first) {
        const { r, c } = sel, col = cols()[c], def = COLS[col], line = lines[r], td = at(r, c);
        if (!td || editing) return;
        if (!line && col !== 'name') { status('Escribe primero el nombre del producto.'); return; }
        const why = line && locked(line, col);
        if (why) { status(why); return; }
        if (def.type === 'services') { pickServices(line, r, c); return; }
        const value = line ? raw(line, col) : '';
        td.classList.add('edit');
        td.innerHTML = def.type === 'kind' ? `<select>${Object.values(KINDS).map(k => `<option ${k === value ? 'selected' : ''}>${k}</option>`).join('')}</select>`
            : `<input type="text" ${['qty', 'int', 'money'].includes(def.type) ? 'inputmode="decimal"' : ''} ${def.type === 'date' ? 'placeholder="mm/aaaa"' : ''}>`;
        const field = td.firstElementChild;
        field.setAttribute('aria-label', def.label);
        if (field.matches('input')) { field.value = first ?? (def.type === 'date' ? showDate(value) : value); }
        editing = { r, c, field, was: field.value, first: first !== undefined };
        field.focus();
        if (field.matches('input') && first === undefined) field.select();
        field.onblur = () => finish(true);
        field.onkeydown = e => {
            e.stopPropagation();
            if (e.key === 'Escape') { e.preventDefault(); finish(false); }
            else if (e.key === 'Enter') { e.preventDefault(); finish(true, 1, 0); }
            else if (e.key === 'Tab') { e.preventDefault(); finish(true, 0, e.shiftKey ? -1 : 1); }
        };
        if (field.matches('select')) field.onchange = () => finish(true);
    }
    async function finish(keep, dr = 0, dc = 0) {
        if (!editing) return;
        const { r, c, field, was, first } = editing;
        const text = field.value;
        editing = null; field.onblur = null;
        if (dr || dc) sel = { r: r + dr, c: c + dc, r2: r + dr, c2: c + dc };
        if (keep && (first || text !== was)) await change([[r, c, text]]); else draw();
        $('.inv-grid')?.focus({ preventScroll: true });
        if (dr || dc) select(sel.r, sel.c);
    }

    function dialog(html) {
        const dlg = document.createElement('dialog');
        dlg.className = 'inv-dlg'; dlg.innerHTML = html;
        document.body.append(dlg);
        dlg.addEventListener('close', () => { dlg.remove(); $('.inv-grid')?.focus({ preventScroll: true }); });
        dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });
        dlg.showModal();
        return dlg;
    }
    function pickServices(line, r, c) {
        const chosen = new Set(line.items[0].service_codes || []);
        const dlg = dialog(`<h3>¿En qué tratamientos se usa ${esc(line.items[0].name)}?</h3><p class="opacity-70 mb-2">Al elegir uno de estos en el encuentro, este producto aparecerá para marcarlo como usado.</p>
            <input type="search" placeholder="Buscar tratamiento…" aria-label="Buscar tratamiento" class="mb-2">
            ${services.map(s => `<label class="opt"><input type="checkbox" value="${esc(s.code)}" ${chosen.has(s.code) ? 'checked' : ''} class="accent-[#A85C78]"><span>${esc(s.name)}</span></label>`).join('')}
            <div class="acts"><button type="button" class="inv-btn" data-x>Cancelar</button><button type="button" class="inv-btn main" data-ok>Listo</button></div>`);
        dlg.querySelector('[type=search]').oninput = e => dlg.querySelectorAll('.opt').forEach(o => { o.style.display = plain(o.textContent).includes(plain(e.target.value)) ? '' : 'none'; });
        dlg.querySelector('[data-ok]').onclick = async () => {
            const codes = [...dlg.querySelectorAll('.opt input:checked')].map(i => i.value);
            dlg.close();
            await change([[r, c, codes.join(',')]]);
        };
    }
    function moveDialog() {
        const line = lines[sel.r];
        if (!line) return;
        const all = rows.filter(p => p.active !== false && stockKey(p) === stockKey(line.items[0]));
        const has = site => all.filter(p => p.location === site).reduce((n, p) => n + p.stock_qty, 0);
        const from = view !== 'all' ? view : has('piel_spa') >= has('divine_bliss') ? 'piel_spa' : 'divine_bliss';
        const dlg = dialog(`<h3>Mover ${esc(line.items[0].name)}</h3>
            <div class="inv-tools"><select data-from aria-label="Dirección" style="width:auto"><option value="piel_spa">De NY (${has('piel_spa')}) a NJ</option><option value="divine_bliss">De NJ (${has('divine_bliss')}) a NY</option></select>
            <input data-n type="number" min="1" step="1" value="1" aria-label="Cantidad" style="width:90px"></div><p data-msg class="text-sm"></p>
            <div class="acts"><button type="button" class="inv-btn" data-x>Cancelar</button><button type="button" class="inv-btn main" data-ok>Mover</button></div>`);
        dlg.querySelector('[data-from]').value = from;
        dlg.querySelector('[data-ok]').onclick = async () => {
            const site = dlg.querySelector('[data-from]').value, n = Number(dlg.querySelector('[data-n]').value);
            // Oldest lot first; one lot per move keeps lot and expiry right.
            const lot = all.filter(p => p.location === site && p.stock_qty >= n).sort(byExpiry)[0];
            if (!Number.isInteger(n) || n < 1 || !lot) { dlg.querySelector('[data-msg]').textContent = `No hay un lote con ${n || 0} unidades en ${STOCK_SITES[site]}.`; return; }
            const { error } = await _supabase.rpc('move_stock', { p_product_id: lot.id, p_qty: n });
            if (error) { dlg.querySelector('[data-msg]').textContent = error.message; return; }
            dlg.close(); undo = [];
            await load(); draw(); status(`✓ ${n} de ${STOCK_SITES[site]} a ${STOCK_SITES[otherSite(site)]}`);
        };
    }
    async function movesDialog() {
        const only = lines[sel.r] && box().r1 === box().r2 ? new Set(lines[sel.r].items.map(p => p.id)) : null;
        const [{ data }, people] = await Promise.all([_supabase.from('inventory_movements').select('*').order('created_at', { ascending: false }).limit(200), _supabase.from('profiles').select('id, first_name, last_name')]);
        const name = id => { const p = (people.data || []).find(x => x.id === id); return p ? `${p.first_name || ''} ${p.last_name || ''}`.trim() : ''; };
        const list = filter => (data || []).filter(m => !filter || filter.has(m.product_id)).map(m => {
            const p = rows.find(x => x.id === m.product_id) || {};
            return `<div class="mv"><span>${esc(p.name || 'Producto')}</span><b>${m.qty > 0 ? '+' : ''}${m.qty} ${esc(STOCK_SITES[p.location] || '')}</b>
                <small>${esc([MOVES[m.kind] || m.kind, name(m.patient_id), p.lot && `lote ${p.lot}`].filter(Boolean).join(' · '))}</small><small>${esc(new Date(m.created_at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</small></div>`;
        }).join('') || '<p class="opacity-70">Todavía no hay movimientos.</p>';
        const dlg = dialog(`<h3>Movimientos</h3>${only ? `<label class="opt"><input type="checkbox" data-one class="accent-[#A85C78]"> Solo ${esc(lines[sel.r].items[0].name)}</label>` : ''}<div data-list>${list()}</div><div class="acts"><button type="button" class="inv-btn" data-x>Cerrar</button></div>`);
        dlg.querySelector('[data-one]')?.addEventListener('change', e => { dlg.querySelector('[data-list]').innerHTML = list(e.target.checked ? only : null); });
    }
    async function addLot() {
        const line = lines[sel.r];
        if (!line) { status('Elige primero el producto.'); return; }
        const p = await create({ ...copyOf(line.items[0]), location: view });
        undo.push([{ id: p.id, created: true }]);
        order.splice(order.indexOf(line.key) + 1, 0, p.id);
        draw(); select(lines.findIndex(l => l.key === p.id), cols().indexOf('lot')); edit();
    }
    async function archive() {
        const b = box(), chosen = lines.slice(b.r1, b.r2 + 1);
        if (!chosen.length || !confirm(`¿Quitar del inventario ${chosen.length === 1 ? `«${chosen[0].items[0].name}»` : `${chosen.length} productos`}? Los encuentros y cobros donde aparece se conservan.`)) return;
        const done = [];
        await track(async () => { for (const p of chosen.flatMap(l => l.items)) { done.push({ id: p.id, before: { active: true } }); await write(p, { active: false }); } });
        undo.push(done); draw();
    }

    // ---- Keyboard, mouse, copy and paste ----
    function onKey(e) {
        if (editing) return;
        const mod = e.ctrlKey || e.metaKey;
        const go = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        const from = e.shiftKey ? [sel.r2, sel.c2] : [sel.r, sel.c];
        if (go) { e.preventDefault(); select(mod ? (go[0] < 0 ? 0 : go[0] > 0 ? lines.length - 1 : from[0]) : from[0] + go[0], mod ? (go[1] < 0 ? 0 : go[1] > 0 ? 99 : from[1]) : from[1] + go[1], e.shiftKey); }
        else if (e.key === 'Tab') { const next = sel.c + (e.shiftKey ? -1 : 1); if (next >= 0 && next < cols().length) { e.preventDefault(); select(sel.r, next); } }
        else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); edit(); }
        else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
        else if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            const b = box(), edits = [];
            for (let r = b.r1; r <= b.r2 && r < lines.length; r++) for (let c = b.c1; c <= b.c2; c++) if (!['name', 'kind', 'total'].includes(cols()[c])) edits.push([r, c, '']);
            if (edits.length) change(edits);
        }
        else if (!mod && !e.altKey && e.key.length === 1) { e.preventDefault(); edit(e.key); }
    }
    function onCopy(e) {
        if (editing) return;
        const b = box(), out = [];
        for (let r = b.r1; r <= b.r2 && r < lines.length; r++) out.push(cols().slice(b.c1, b.c2 + 1).map(col => shown(lines[r], col)).join('\t'));
        e.clipboardData.setData('text/plain', out.join('\n')); e.preventDefault(); status(`Copiado: ${out.length} ${out.length === 1 ? 'fila' : 'filas'}`);
    }
    // From Excel or Google Sheets: starts at the chosen cell; rows past the end become new products.
    function onPaste(e) {
        if (editing) return;
        e.preventDefault();
        const table = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map(row => row.split('\t'));
        const b = box(), edits = [];
        const one = table.length === 1 && table[0].length === 1;
        if (one) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) edits.push([r, c, table[0][0]]);
        else table.forEach((row, i) => row.forEach((text, j) => { const c = b.c1 + j; if (c < cols().length && cols()[c] !== 'total' && (text.trim() || b.r1 + i < lines.length)) edits.push([b.r1 + i, c, text]); }));
        change(edits);
    }

    async function load() {
        const [stock, list] = await Promise.all([_supabase.from('sale_products').select('*').order('brand').order('name'), _supabase.from('sale_services').select('code, name, active').order('name')]);
        rows = stock.data || []; services = (list.data || []).filter(s => s.active !== false);
        return stock.error;
    }
    async function open(target, current) {
        const error = await load();
        if (!current()) return;
        if (error) { target.innerHTML = `<p class="text-sm text-red-600 py-8">No se pudo cargar el inventario: ${esc(error.message)}</p>`; return; }
        root = target; undo = []; editing = null;
        const seg = (name, list) => `<div class="inv-seg" role="group">${list.map(([v, t]) => `<button type="button" data-${name}="${v}">${t}</button>`).join('')}</div>`;
        root.innerHTML = `<div class="inv"><div class="inv-tools">${seg('view', [['all', 'NY y NJ'], ['piel_spa', 'NY'], ['divine_bliss', 'NJ']])}${seg('kind', [['all', 'Todo'], ['retail', 'Venta'], ['supply', 'Insumos']])}
                <input type="search" placeholder="Buscar producto, lote o tratamiento" aria-label="Buscar en el inventario" value="${esc(query)}">
                <button type="button" class="inv-btn" data-only="low"></button><button type="button" class="inv-btn" data-only="soon"></button></div>
            <div class="inv-tools"><button type="button" class="inv-btn main" data-act="add" data-new="retail">+ Producto para vender</button><button type="button" class="inv-btn main" data-act="add" data-new="supply">+ Insumo de cabina</button><button type="button" class="inv-btn" data-act="lot">+ Otro lote</button><button type="button" class="inv-btn" data-act="move">⇄ Mover entre sedes</button>
                <button type="button" class="inv-btn" data-act="moves">Movimientos</button><button type="button" class="inv-btn" data-act="undo">↶ Deshacer</button><button type="button" class="inv-btn" data-act="archive">Quitar</button></div>
            <div class="inv-info"><span data-info class="contents"></span><span role="status" aria-live="polite">Cada cambio se guarda solo</span></div>
            <div data-lost class="inv-lost"></div>
            <div class="inv-grid" tabindex="0"></div>
            <p class="inv-help">Escribe encima de una celda para cambiarla. En cantidades, <b>+5</b> suma y <b>-2</b> resta. Puedes copiar y pegar desde Excel o Google Sheets.</p></div>`;
        const grid = $('.inv-grid');
        root.firstElementChild.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (b?.dataset.place) {
                const p = rows.find(x => x.id === b.dataset.id);
                track(() => write(p, { location: b.dataset.place })).then(() => { resort(); draw(); }, error => status(error.message));
                return;
            }
            if (b?.dataset.view) { view = b.dataset.view; sel = { r: 0, c: 0, r2: 0, c2: 0 }; }
            else if (b?.dataset.kind) kind = b.dataset.kind;
            else if (b?.dataset.only) only = only === b.dataset.only ? '' : b.dataset.only;
            else if (b?.dataset.act) { ({ add: () => { kind = b.dataset.new; resort(); draw(); select(lines.length, 0); edit(); }, lot: addLot, move: moveDialog, moves: movesDialog, undo: undoLast, archive })[b.dataset.act](); return; }
            else if (e.target.closest('th[data-sort]')) { const col = e.target.closest('th').dataset.sort; sort = sort?.col === col ? (sort.up > 0 ? { col, up: -1 } : null) : { col, up: 1 }; }
            else return;
            resort(); draw();
        });
        $('[type=search]').addEventListener('input', e => { query = e.target.value; resort(); draw(); });
        let drag = false;
        grid.addEventListener('pointerdown', e => {
            const td = e.target.closest('td[data-r]');
            if (!td || td.classList.contains('edit')) return;
            const r = Number(td.dataset.r), c = Number(td.dataset.c), again = sel.r === r && sel.c === c && document.activeElement === grid;
            if (editing) return; // the open cell saves on blur first
            select(r, c, e.shiftKey);
            drag = e.pointerType === 'mouse';
            // Touch: the second tap on a cell opens it.
            if (e.pointerType !== 'mouse' && again) setTimeout(() => edit(), 0);
        });
        grid.addEventListener('pointerover', e => { const td = drag && e.target.closest('td[data-r]'); if (td) { sel.r2 = Number(td.dataset.r); sel.c2 = Number(td.dataset.c); paint(); } });
        addEventListener('pointerup', () => { drag = false; });
        grid.addEventListener('dblclick', e => { if (e.target.closest('td[data-r]')) edit(); });
        grid.addEventListener('keydown', onKey);
        grid.addEventListener('copy', onCopy);
        grid.addEventListener('paste', onPaste);
        resort(); draw();
    }
    // From Inicio: opens on what is low, about to expire, or everything.
    const show = filter => { [only, view, kind, query] = [filter, 'all', 'all', '']; };
    window.Inv = { open, show };
})();
