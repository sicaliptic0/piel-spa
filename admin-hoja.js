// The spreadsheet used by Productos y servicios and Contabilidad.
//   Hoja.sheet(root, o): the grid itself — choosing cells, typing, copy and paste, undo.
//   Hoja.table(target, o): a full table on top of it — search, filters, order, new rows, totals.
// Each table says how a row is saved (o.save / o.create); the rules of the money stay there.
(function () {
    'use strict';
    const NUMERIC = ['qty', 'total', 'int', 'money', 'percent'];
    const YES = 'Sí', NO = 'No';
    const esc = v => escapeHtml(v ?? '');
    const plain = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const showDate = d => d ? d.split('-').reverse().join('/') : '';
    const blank = v => v === null || v === undefined || v === '';
    const isTouch = () => matchMedia('(pointer: coarse)').matches;
    const bad = message => { throw new Error(message); };
    const choices = (def, row) => (typeof def.options === 'function' ? def.options(row) : def.options || []).map(o => typeof o === 'string' ? { v: o, t: o } : o);

    // def.today: the date is a day of work, so "hoy" and "24/12" are enough.
    function parseDate(text, def = {}) {
        const t = String(text).trim();
        if (!t) return null;
        if (def.today && plain(t) === 'hoy') return clinicDateIso(0);
        let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), y, mo, d;
        if (m) [, y, mo, d] = m;
        else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t))) { [, d, mo, y] = m; if (Number(mo) > 12) [d, mo] = [mo, d]; }
        else if (def.today && (m = /^(\d{1,2})[/-](\d{1,2})$/.exec(t))) { [, d, mo] = m; y = clinicDateIso(0).slice(0, 4); if (Number(mo) > 12) [d, mo] = [mo, d]; }
        else if (!def.today && (m = /^(\d{1,2})[/-](\d{4})$/.exec(t))) { [, mo, y] = m; d = new Date(Number(y), Number(mo), 0).getDate(); }
        else bad(def.today ? 'Escribe la fecha como 24/12/2026.' : 'Escribe la fecha como 30/06/2027 o 06/2027.');
        const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, date = new Date(iso + 'T12:00:00Z');
        return !isNaN(date) && date.toISOString().slice(0, 10) === iso ? iso : bad('Esa fecha no existe.');
    }
    function parse(def, text, row) {
        const t = String(text).trim();
        if (def.required && !t) bad(`«${def.label}» no puede quedar vacío.`);
        if (def.type === 'int') return t === '' ? null : /^\d+$/.test(t) ? Number(t) : bad(`${def.label}: escribe un número entero.`);
        if (def.type === 'money') {
            const minus = def.negative && /^\(.*\)$|^-/.test(t), n = minus ? -parseAmount(t.replace(/[()-]/g, '')) : parseAmount(t);
            if (n === undefined || Number.isNaN(n)) bad(`${def.label}: ese monto no es válido.`);
            return n;
        }
        if (def.type === 'percent') {
            if (!t) return null;
            const n = Number(t.replace('%', '').replace(',', '.').trim());
            return Number.isFinite(n) && n > 0 && n <= 100 ? n : bad(`${def.label}: escribe un porcentaje entre 0 y 100.`);
        }
        if (def.type === 'date') return parseDate(t, def);
        if (def.type === 'bool') return ['si', 's', 'x', 'true', '1'].includes(plain(t)) ? true : ['no', 'n', 'false', '0', ''].includes(plain(t)) ? false : bad(`${def.label}: escribe Sí o No.`);
        if (def.type === 'select') {
            if (!t) return '';
            const found = choices(def, row).find(o => o.v === t || plain(o.t) === plain(t));
            return found ? found.v : bad(`${def.label}: «${t}» no está en la lista.`);
        }
        if (def.max && t.length > def.max) bad(`${def.label}: máximo ${def.max} letras.`);
        return t;
    }

    function dialog(html, back) {
        const dlg = document.createElement('dialog');
        dlg.className = 'inv-dlg'; dlg.innerHTML = html;
        document.body.append(dlg);
        dlg.addEventListener('close', () => { dlg.remove(); back?.(); });
        dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });
        dlg.showModal();
        return dlg;
    }
    // A few questions before saving. Returns the answers, or null if it was cancelled.
    function ask(title, fields, { note = '', ok = 'Guardar' } = {}) {
        return new Promise(resolve => {
            let answer = null;
            const dlg = dialog(`<form><h3>${esc(title)}</h3>${note ? `<p class="inv-note">${esc(note)}</p>` : ''}
                ${fields.map(f => `<label class="fld">${esc(f.label)}${f.type === 'select' ? `<select name="${f.key}"><option value=""></option>${choices(f).map(o => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join('')}</select>`
                    : `<input name="${f.key}" ${f.type === 'date' ? 'type="date"' : f.type === 'text' ? '' : 'inputmode="decimal"'} autocomplete="off">`}</label>`).join('')}
                <p data-msg role="alert"></p><div class="acts"><button type="button" class="inv-btn" data-x>Cancelar</button><button class="inv-btn main">${esc(ok)}</button></div></form>`, () => resolve(answer));
            const form = dlg.querySelector('form');
            fields.forEach(f => { form.elements[f.key].value = f.value ?? ''; });
            form.onsubmit = e => {
                e.preventDefault();
                try {
                    answer = Object.fromEntries(fields.map(f => [f.key, parse(f, form.elements[f.key].value)]));
                    resolve(answer); // not in the close event: the browser can take a second to send it
                    dlg.close(); dlg.remove();
                } catch (error) { answer = null; dlg.querySelector('[data-msg]').textContent = error.message; }
            };
        });
    }

    // ---------- The grid
    // o.cols() → column definitions; o.lines() → rows on screen; o.text(line, def); o.value(line, def) for the editor;
    // o.why(line, def) → why a cell cannot change, or ''; o.apply(edits, done, problems) saves
    // [{ line, slot, key, text, only }] (line is null for a new row; slot tells new rows apart).
    function sheet(root, o) {
        const grid = root.querySelector('.inv-grid');
        const status = text => { const el = root.querySelector('[role=status]'); if (el) el.textContent = text; };
        const undo = o.undoStack || [];
        let sel = o.sel || { r: 0, c: 0, r2: 0, c2: 0 }, editing = null, stale = false, saving = 0, queue = Promise.resolve(), top, sum = false;
        const view = () => !o.newRow ? o.lines() : o.newRow.top ? [null, ...o.lines()] : [...o.lines(), null];
        const isNumber = def => NUMERIC.includes(def.type);
        const at = (r, c) => grid.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
        const box = () => ({ r1: Math.min(sel.r, sel.r2), r2: Math.max(sel.r, sel.r2), c1: Math.min(sel.c, sel.c2), c2: Math.max(sel.c, sel.c2) });

        function draw() {
            if (editing) { stale = true; return; }
            stale = false;
            const list = o.cols(), rows = view(), y = grid.scrollTop, x = grid.scrollLeft;
            let last;
            const body = rows.map((line, r) => {
                if (!line) return `<tr class="new"><td class="rn">+</td>${list.map((_, c) => `<td class="${c === 0 ? 'c0' : ''}" data-r="${r}" data-c="${c}">${c === 0 ? esc(o.newRow.text) : ''}</td>`).join('')}</tr>`;
                const group = o.group?.(line), head = group && group !== last ? `<tr class="grp"><td class="rn"></td><td class="c0">${esc(group)}</td><td colspan="${list.length - 1}"></td></tr>` : '';
                last = group;
                return `${head}<tr class="${o.rowClass?.(line) || ''}" data-row="${r}"><td class="rn" ${o.move?.() ? 'draggable="true"' : ''}>${o.newRow?.top ? r : r + 1}</td>${list.map((def, c) => {
                    const text = o.text(line, def);
                    return `<td class="${[c === 0 && 'c0', isNumber(def) && 'n', def.type === 'qty' && 'qty', (def.type === 'total' || def.ro === true) && 'ro', def.type === 'link' && 'link', o.cls?.(line, def)].filter(Boolean).join(' ')}" data-r="${r}" data-c="${c}" title="${esc(text)}">${esc(text)}</td>`;
                }).join('')}</tr>`;
            }).join('');
            const foot = o.totals && list.map(def => o.totals(def));
            grid.innerHTML = `<table role="grid" aria-label="${esc(o.label)}"><thead><tr><th class="rn" ${o.marks ? 'data-all title="Marcar todas"' : ''}></th>${list.map((def, c) =>
                `<th class="${c === 0 ? 'c0' : ''} ${isNumber(def) ? 'n' : ''}" data-sort="${def.key}">${esc(def.label)}${o.sort?.()?.key === def.key ? (o.sort().up > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead><tbody>${body}</tbody>${
                foot?.some(Boolean) ? `<tfoot><tr><td class="rn"></td>${list.map((def, c) => `<td class="${c === 0 ? 'c0' : ''} ${isNumber(def) ? 'n' : ''}">${esc(foot[c] || (c === 0 ? 'Total' : ''))}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
            grid.scrollTop = y; grid.scrollLeft = x;
            paint(); o.onDraw?.();
        }
        function paint() {
            const rows = view(), list = o.cols(), maxR = Math.max(0, rows.length - 1), maxC = list.length - 1;
            sel.r = Math.min(sel.r, maxR); sel.r2 = Math.min(sel.r2, maxR); sel.c = Math.min(sel.c, maxC); sel.c2 = Math.min(sel.c2, maxC);
            const b = box(), many = b.r1 !== b.r2 || b.c1 !== b.c2, numbers = [], types = new Set();
            grid.querySelectorAll('td.in, td.at').forEach(td => td.classList.remove('in', 'at'));
            if (many) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
                at(r, c)?.classList.add('in');
                if (rows[r] && ['qty', 'total', 'money'].includes(list[c].type)) { const n = o.number(rows[r], list[c]); if (typeof n === 'number') { numbers.push(n); types.add(list[c].type); } }
            }
            at(sel.r, sel.c)?.classList.add('at');
            if (o.marks) grid.querySelectorAll('tr[data-row]').forEach(tr => tr.classList.toggle('mark', o.marks.has(o.key(rows[tr.dataset.row]))));
            o.onSelect?.(rows[sel.r], rows.slice(b.r1, b.r2 + 1).filter(Boolean));
            // A sum of the chosen cells, as in a spreadsheet.
            if (numbers.length > 1) { const n = numbers.reduce((a, v) => a + v, 0); status(`Suma: ${types.has('money') ? formatAmount(Math.round(n * 100) / 100) : n}`); sum = true; }
            else if (sum) { status(''); sum = false; }
        }
        function select(r, c, extend) {
            r = Math.max(0, Math.min(r, view().length - 1)); c = Math.max(0, Math.min(c, o.cols().length - 1));
            Object.assign(sel, extend ? { r2: r, c2: c } : { r, c, r2: r, c2: c });
            paint();
            at(r, c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        // ----- Saving
        async function track(work) {
            saving++; status('Guardando…');
            try { return await work(); } finally { saving--; if (!saving) status('✓ Guardado'); }
        }
        // One change after another, so quick typing never saves out of order.
        const inOrder = work => (queue = queue.then(work, work));
        const change = edits => inOrder(async () => {
            const done = [], problems = [];
            const made = await track(() => o.apply(edits, done, problems));
            if (done.length) undo.push(done);
            draw();
            if (problems.length) status(`⚠ ${[...new Set(problems)].slice(0, 2).join(' ')}`);
            return made;
        });
        const undoLast = () => inOrder(async () => {
            const steps = undo.pop();
            if (!steps) return;
            let problem = '';
            await track(async () => { for (const step of steps.reverse()) try { await (typeof step === 'function' ? step() : o.undo(step)); } catch (error) { problem = error.message; } });
            o.onUndo?.(); draw(); status(problem ? `⚠ ${problem}` : 'Cambio deshecho');
        });

        // ----- Editing a cell
        function edit(first) {
            const { r, c } = sel, def = o.cols()[c], line = view()[r], td = at(r, c);
            if (!td || editing) return;
            const why = o.why(line, def);
            if (why) { status(why); return; }
            if (def.type === 'link' || def.pick) { (def.pick || def.open)(line, text => change([{ line, key: def.key, text, only: true }])); return; }
            const value = line ? o.value(line, def) : '', list = def.type === 'bool' ? [YES, NO].map(v => ({ v, t: v })) : def.type === 'select' ? choices(def, line || o.newRow?.blank?.()) : null;
            td.classList.add('edit');
            const known = list && list.some(x => x.v === value || x.t === value);
            td.innerHTML = list ? `<select>${def.required && known ? '' : '<option value=""></option>'}${value && !known ? `<option value="${esc(value)}">${esc(value)}</option>` : ''}${list.map(x => `<option value="${esc(x.v)}" ${x.v === value || x.t === value ? 'selected' : ''}>${esc(x.t)}</option>`).join('')}</select>`
                : `<input type="${def.type === 'date' && isTouch() ? 'date' : 'text'}" ${isNumber(def) ? 'inputmode="decimal"' : ''} ${def.type === 'date' ? `placeholder="${def.today ? 'dd/mm/aaaa' : 'mm/aaaa'}"` : ''} ${def.list ? 'list="inv-list"' : ''} autocomplete="off">${def.list ? `<datalist id="inv-list">${[...new Set(def.list())].filter(Boolean).sort().map(v => `<option value="${esc(v)}">`).join('')}</datalist>` : ''}`;
            const field = td.firstElementChild;
            field.setAttribute('aria-label', def.label);
            if (field.matches('input')) field.value = first ?? (def.type === 'date' && field.type === 'text' ? showDate(value) : value);
            editing = { r, c, line, def, field, was: field.value, first: first !== undefined };
            field.focus();
            if (field.matches('input') && first === undefined && field.type === 'text') field.select();
            field.onblur = () => finish(true);
            field.onkeydown = e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); finish(false); }
                else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true, 0, 0, true); }
                else if (e.key === 'Enter') { e.preventDefault(); finish(true, 1, 0); }
                else if (e.key === 'Tab') { e.preventDefault(); finish(true, 0, e.shiftKey ? -1 : 1); }
            };
            if (field.matches('select')) field.onchange = () => finish(true);
        }
        // all: Ctrl + Enter writes the same value in every chosen cell.
        async function finish(keep, dr = 0, dc = 0, all = false) {
            if (!editing) return;
            const { r, c, line, def, field, was, first } = editing, text = field.value, td = field.parentElement;
            editing = null; field.onblur = null;
            const changed = keep && (first || text !== was || all);
            if (changed && !line) {
                const made = await change([{ line, slot: 0, key: def.key, text, only: true }]);
                grid.focus({ preventScroll: true });
                // The new row went to the first line, under the empty one.
                if (o.newRow.top) { if (made) select(dr ? 0 : 1, dr ? 0 : c + dc); else select(r, c); }
                else if (dr || dc) select(r + dr, c + dc);
                return;
            }
            if (changed) {
                const b = box(), rows = view(), edits = [];
                if (all) for (let i = b.r1; i <= b.r2; i++) for (let j = b.c1; j <= b.c2; j++) if (rows[i]) edits.push({ line: rows[i], key: o.cols()[j].key, text });
                td.classList.remove('edit');
                td.textContent = field.matches('select') ? field.selectedOptions[0]?.textContent || '' : text;
                change(edits.length ? edits : [{ line, key: def.key, text, only: true }]);
            } else draw();
            if (stale) draw();
            grid.focus({ preventScroll: true });
            if (dr || dc) select(r + dr, c + dc);
        }

        // ----- Keyboard, mouse, copy and paste
        function onKey(e) {
            if (editing) return;
            const mod = e.ctrlKey || e.metaKey, end = view().length - 1;
            const go = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
            const from = e.shiftKey ? [sel.r2, sel.c2] : [sel.r, sel.c];
            if (go) { e.preventDefault(); select(mod && go[0] ? (go[0] < 0 ? 0 : end) : from[0] + go[0], mod && go[1] ? (go[1] < 0 ? 0 : 99) : from[1] + go[1], e.shiftKey); }
            else if (e.key === 'Tab') { const next = sel.c + (e.shiftKey ? -1 : 1); if (next >= 0 && next < o.cols().length) { e.preventDefault(); select(sel.r, next); } }
            else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); edit(); }
            else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); undoLast(); }
            else if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                const b = box(), rows = view(), edits = [];
                for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const def = o.cols()[c]; if (rows[r] && !def.required && !['total', 'link', 'bool'].includes(def.type) && (def.ro !== true)) edits.push({ line: rows[r], key: def.key, text: '' }); }
                if (edits.length) change(edits);
            }
            else if (!mod && !e.altKey && e.key.length === 1) { e.preventDefault(); edit(e.key); }
        }
        function onCopy(e) {
            if (editing) return;
            const b = box(), rows = view().slice(b.r1, b.r2 + 1).filter(Boolean), list = o.cols().slice(b.c1, b.c2 + 1);
            e.clipboardData.setData('text/plain', rows.map(line => list.map(def => o.text(line, def)).join('\t')).join('\n'));
            e.preventDefault(); status(`Copiado: ${rows.length} ${rows.length === 1 ? 'fila' : 'filas'}`);
        }
        // From Excel or Google Sheets, starting at the chosen cell. On the empty row, or past the end, each line is a new row.
        async function onPaste(e) {
            if (editing) return;
            e.preventDefault();
            const table = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map(row => row.split('\t'));
            const b = box(), rows = view(), list = o.cols(), edits = [];
            if (table.length === 1 && table[0].length === 1 && rows[b.r1]) {
                for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) if (rows[r]) edits.push({ line: rows[r], key: list[c].key, text: table[0][0] });
            } else table.forEach((row, i) => row.forEach((text, j) => {
                const def = list[b.c1 + j], line = rows[b.r1] ? rows[b.r1 + i] : null;
                if (def && def.type !== 'total' && def.type !== 'link' && def.ro !== true && (line || o.newRow && text.trim())) edits.push({ line: line || null, slot: i, key: def.key, text });
            }));
            if (edits.length === 1) edits[0].only = true;
            if (await change(edits) && o.newRow?.top) select(1, b.c1);
        }

        let drag = false, moving = null;
        grid.addEventListener('pointerdown', e => {
            const td = e.target.closest('td[data-r]');
            if (!td || td.classList.contains('edit') || editing) return; // the open cell saves on blur first
            const r = Number(td.dataset.r), c = Number(td.dataset.c), again = sel.r === r && sel.c === c && document.activeElement === grid;
            select(r, c, e.shiftKey);
            drag = e.pointerType === 'mouse';
            addEventListener('pointerup', () => { drag = false; }, { once: true });
            // Touch: the second tap on a cell opens it.
            if (e.pointerType !== 'mouse' && again) setTimeout(() => edit(), 0);
        });
        grid.addEventListener('pointerover', e => { const td = drag && e.target.closest('td[data-r]'); if (td) { sel.r2 = Number(td.dataset.r); sel.c2 = Number(td.dataset.c); paint(); } });
        grid.addEventListener('dblclick', e => { if (e.target.closest('td[data-r]')) edit(); });
        grid.addEventListener('click', e => {
            const th = e.target.closest('th[data-sort]');
            if (th) { o.onSort?.(th.dataset.sort); return; }
            if (!o.marks) return;
            const rows = o.lines().filter(line => !line.draft);
            if (e.target.closest('th[data-all]')) { const all = rows.every(line => o.marks.has(o.key(line))); o.marks.clear(); if (!all) rows.forEach(line => o.marks.add(o.key(line))); paint(); return; }
            const tr = e.target.closest('td.rn')?.parentElement;
            if (!tr?.dataset.row) return;
            const r = Number(tr.dataset.row), from = e.shiftKey && top !== undefined ? top : r, lines = view();
            if (lines[r].draft) return;
            const on = from !== r || !o.marks.has(o.key(lines[r]));
            for (let i = Math.min(r, from); i <= Math.max(r, from); i++) if (lines[i] && !lines[i].draft) o.marks[on ? 'add' : 'delete'](o.key(lines[i]));
            top = r; paint();
        });
        // Dragging the row number changes the order, where the table keeps one.
        const target = e => { const tr = moving && e.target.closest('tr[data-row]'), line = tr && view()[tr.dataset.row]; return line && o.canMove(moving, line) ? { tr, line, after: e.clientY > tr.getBoundingClientRect().top + tr.offsetHeight / 2 } : null; };
        const unmark = () => grid.querySelectorAll('.drop-before, .drop-after').forEach(tr => tr.classList.remove('drop-before', 'drop-after'));
        grid.addEventListener('dragstart', e => { const tr = e.target.closest?.('tr[data-row]'); if (!tr || !o.move?.()) { e.preventDefault(); return; } moving = view()[tr.dataset.row]; e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move'; });
        grid.addEventListener('dragover', e => { unmark(); const t = target(e); if (!t) return; e.preventDefault(); t.tr.classList.add(t.after ? 'drop-after' : 'drop-before'); });
        grid.addEventListener('drop', e => { const t = target(e); unmark(); if (!t) return; e.preventDefault(); o.onMove(moving, t.line, t.after); moving = null; });
        grid.addEventListener('dragend', () => { moving = null; unmark(); });
        grid.addEventListener('keydown', onKey);
        grid.addEventListener('copy', onCopy);
        grid.addEventListener('paste', onPaste);
        return { draw, paint, select, edit, change, undoLast, track, inOrder, status, undo, sel, box, grid, focus: () => grid.focus({ preventScroll: true }) };
    }

    // ---------- A full table
    // What each table remembers while the page is open: search, filters, order, marks, undo and unfinished rows.
    const memory = {};
    const stateOf = id => memory[id] ||= { q: '', filters: {}, sort: null, marks: new Set(), undo: [], drafts: [], order: [], sel: { r: 0, c: 0, r2: 0, c2: 0 }, scroll: [0, 0] };
    let draftId = 0;
    addEventListener('beforeunload', e => { if (Object.values(memory).some(s => s.drafts.length)) e.preventDefault(); });

    function table(target, o) {
        const S = stateOf(o.id), store = `hoja-cols-${o.id}`;
        let hidden = {};
        try { hidden = JSON.parse(localStorage.getItem(store)) || {}; } catch (e) { /* first time */ }
        const all = o.columns, byKey = new Map(all.map(def => [def.key, def]));
        const cols = () => all.filter((def, i) => i === 0 || !(hidden[def.key] ?? def.hide));
        const keyOf = row => row.draft || o.key(row);
        const raw = (row, def) => def.get ? def.get(row) : row[def.key];
        const typed = (row, def) => def.edit ? def.edit(row) : def.type === 'bool' ? (raw(row, def) ? YES : NO) : raw(row, def) ?? '';
        const text = (row, def) => {
            if (def.show) return def.show(row);
            const v = raw(row, def);
            if (def.type === 'bool') return v ? YES : NO;
            if (blank(v)) return '';
            if (def.type === 'date') return showDate(v);
            if (def.type === 'money') return formatAmount(v);
            if (def.type === 'percent') return `${Number(v)}%`;
            if (def.type === 'select') return choices(def, row).find(x => x.v === v)?.t ?? String(v);
            return String(v);
        };
        const why = (row, def) => {
            if (o.locked) return o.locked;
            if (def.type === 'link' && row?.draft) return 'Completa primero la fila.';
            if (def.type === 'link') return row ? '' : 'Escribe primero en otra celda.';
            if (def.ro === true || def.type === 'total') return 'Esta celda se calcula sola.';
            return typeof def.ro === 'string' ? def.ro : row && def.ro ? def.ro(row) || '' : '';
        };
        const missing = row => all.filter(def => def.required && blank(raw(row, def)));

        // ----- Rows on screen. An edited row stays in place until the next search or sort.
        let lines = [];
        function build() {
            const rows = new Map([...S.drafts, ...o.rows()].map(row => [keyOf(row), row]));
            lines = S.order.map(key => rows.get(key)).filter(Boolean);
        }
        function resort() {
            const words = plain(S.q).split(/\s+/).filter(Boolean);
            const list = o.rows().filter(row => (o.filters || []).every(f => f.test(row, S.filters[f.key] ?? f.value ?? ''))
                && (!words.length || (hay => words.every(w => hay.includes(w)))(plain(all.map(def => text(row, def)).join(' ')))));
            const def = S.sort && byKey.get(S.sort.key), value = def && (def.order || (row => ['bool', 'select'].includes(def.type) ? text(row, def) : raw(row, def)));
            if (def) list.sort((a, b) => {
                const x = value(a), y = value(b);
                if (blank(x) || blank(y)) return blank(x) - blank(y);
                return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true, sensitivity: 'base' })) * S.sort.up;
            }); else if (o.sorter) list.sort(o.sorter);
            S.order = [...S.drafts.map(d => d.draft), ...list.map(keyOf)];
            const shown = new Set(S.order);
            S.marks.forEach(key => { if (!shown.has(key)) S.marks.delete(key); });
            build();
        }

        // ----- Saving
        async function apply(edits, done, problems) {
            const groups = new Map();
            for (const e of edits) { const id = e.line || `new-${e.slot}`; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(e); }
            const single = groups.size === 1, tasks = [];
            let made = 0, at = 0;
            for (const [id, list] of groups) {
                const fresh = typeof id === 'string';
                const row = fresh ? { draft: `draft-${++draftId}`, ...o.blank(S.filters) } : id, patch = {};
                for (const e of list) try {
                    const def = byKey.get(e.key), stop = why(row, def), next = { ...row, ...patch };
                    if (stop) throw new Error(stop);
                    const v = parse(def, e.text, next), now = raw(next, def);
                    if (def.check) def.check(v, next);
                    if (fresh || JSON.stringify(blank(v) ? null : v) !== JSON.stringify(blank(now) ? null : now) || def.show && list.length === 1) patch[def.key] = v;
                } catch (error) { problems.push(error.message); }
                if (!Object.keys(patch).length || fresh && Object.values(patch).every(blank)) continue;
                const context = { ask: single };
                if (!row.draft) { tasks.push(async () => { const back = await o.save(row, patch, context); if (back) done.push(back); }); continue; }
                try {
                    const before = structuredClone(row), next = o.settle ? await o.settle(row, patch, context) : { ...row, ...patch };
                    if (!next) continue;
                    Object.assign(row, next);
                    if (fresh) { S.drafts.push(row); S.order.splice(at++, 0, row.draft); made++; done.push(() => drop(row)); }
                    else done.push(() => { if (S.drafts.includes(row)) { Object.keys(row).forEach(k => { delete row[k]; }); Object.assign(row, before); } });
                    const need = missing(row);
                    if (need.length) { problems.push(`Para guardar la fila falta: ${need.map(def => def.label).join(', ')}.`); continue; }
                    const saved = await o.create(row);
                    const place = S.order.indexOf(row.draft);
                    drop(row); S.order.splice(Math.max(0, place), 0, keyOf(saved.row));
                    done.push(saved.undo);
                } catch (error) { problems.push(error.message); }
            }
            await pool(tasks, problems);
            build(); o.after?.();
            return made;
        }
        const drop = row => { S.drafts = S.drafts.filter(d => d !== row); S.order = S.order.filter(key => key !== row.draft); };
        async function pool(tasks, problems) {
            const next = async () => { for (let work; (work = tasks.shift());) try { await work(); } catch (error) { problems.push(error.message); } };
            await Promise.all(Array.from({ length: 5 }, next));
        }
        // The same change on several rows (a bulk action), undone in one step.
        const saveMany = (rows, patch, work = row => o.save(row, patch, {})) => grid.inOrder(async () => {
            const done = [], problems = [];
            await grid.track(() => pool(rows.map(row => async () => { const back = await work(row); if (back) done.push(back); }), problems));
            if (done.length) S.undo.push(done);
            build(); o.after?.(); grid.draw(); info();
            if (problems.length) grid.status(`⚠ ${[...new Set(problems)].slice(0, 2).join(' ')}`);
            return done.length;
        });

        // ----- Screen
        const filters = o.filters || [], actions = (o.actions || []).filter(Boolean);
        target.innerHTML = `<div class="inv"><div class="inv-tools"><input type="search" placeholder="${esc(o.search || 'Buscar')}" aria-label="${esc(o.search || 'Buscar')}" value="${esc(S.q)}">
                ${filters.map(f => f.options ? `<select data-filter="${f.key}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}</option>${choices(f).map(x => `<option value="${esc(x.v)}">${esc(x.t)}</option>`).join('')}</select>`
                    : `<button type="button" class="inv-btn" data-flip="${f.key}">${esc(f.label)}</button>`).join('')}
                <button type="button" class="inv-btn" data-clear hidden>Quitar filtros</button></div>
            <div class="inv-tools">${o.locked || !o.create ? '' : `<button type="button" class="inv-btn main" data-new>+ ${esc(o.newLabel)}</button>`}
                ${actions.map((a, i) => `<button type="button" class="inv-btn" data-do="${i}">${esc(a.label)}</button>`).join('')}
                ${o.locked ? '' : '<button type="button" class="inv-btn" data-undo>↶ Deshacer</button>'}<button type="button" class="inv-btn" data-cols>Columnas</button></div>
            <div class="inv-info"><span data-info class="contents"></span><span role="status" aria-live="polite">${o.locked ? '' : 'Cada cambio se guarda solo'}</span></div>
            <div class="inv-grid tall" tabindex="0"></div>
            <p class="inv-help">${o.help || ''} ${o.locked ? '' : 'Escribe encima de una celda para cambiarla, o copia y pega desde Excel. Toca el número de una fila para marcarla.'}</p></div>`;
        const root = target.firstElementChild, find = s => root.querySelector(s);
        let current = null, chosen = [];
        const picked = () => { build(); return S.marks.size ? lines.filter(row => S.marks.has(keyOf(row))) : chosen.filter(row => !row.draft); };
        const grid = sheet(root, {
            label: o.label, cols, lines: () => lines, key: keyOf, text, value: typed, why, apply, marks: S.marks, sel: S.sel, undoStack: S.undo,
            number: (row, def) => { const v = raw(row, def); return blank(v) || row.draft || o.counts && !o.counts(row) ? undefined : Number(v); },
            cls: (row, def) => [row.draft && def.required && blank(raw(row, def)) && 'need', def.tone?.(row)].filter(Boolean).join(' '),
            rowClass: row => [row.draft && 'draft', o.rowClass?.(row)].filter(Boolean).join(' '),
            group: o.group && (row => S.sort || row.draft ? null : o.group(row)),
            newRow: o.locked || !o.create ? null : { top: true, text: o.newText || 'Escribe aquí para agregar…', blank: () => o.blank(S.filters) },
            sort: () => S.sort, onSort: key => { S.sort = S.sort?.key === key ? (S.sort.up > 0 ? { key, up: -1 } : null) : { key, up: 1 }; refresh(); },
            totals: all.some(def => def.total) ? def => def.total ? (n => def.type === 'money' ? formatAmount(Math.round(n * 100) / 100) : String(n))(lines.filter(row => !row.draft && (!o.counts || o.counts(row))).reduce((sum, row) => sum + Number(raw(row, def) || 0), 0)) : '' : null,
            move: o.reorder && (() => !S.sort && !S.q), canMove: o.canMove,
            onMove: (row, to, after) => { const group = S.marks.has(keyOf(row)) ? picked().filter(x => o.canMove(x, row) || x === row) : [row]; if (!group.includes(to)) o.reorder(group, to, after); },
            onSelect: (row, rows) => { current = row?.draft ? null : row; chosen = rows; buttons(); },
            onDraw: () => { buttons(); info(); },
            onUndo: () => { resort(); o.after?.(); },
        });
        function buttons() {
            const some = S.marks.size || chosen.some(row => !row.draft);
            actions.forEach((a, i) => { const b = find(`[data-do="${i}"]`); b.disabled = a.need === 'row' ? !current && S.marks.size !== 1 : a.need === 'rows' ? !some : false; if (a.need === 'rows') b.textContent = S.marks.size > 1 ? `${a.label} (${S.marks.size})` : a.label; });
            if (find('[data-undo]')) find('[data-undo]').disabled = !S.undo.length;
        }
        function info() {
            const list = o.info ? o.info(lines.filter(row => !row.draft)) : [`${lines.length} filas`];
            find('[data-info]').innerHTML = [...list, S.drafts.length ? `⚠ ${S.drafts.length} sin guardar: faltan datos` : ''].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('');
            find('[data-clear]').hidden = !S.q && !Object.values(S.filters).some(Boolean);
            filters.forEach(f => { const el = find(`[data-filter="${f.key}"]`), b = find(`[data-flip="${f.key}"]`); if (el) { el.value = S.filters[f.key] || ''; el.classList.toggle('on', !!S.filters[f.key]); } b?.setAttribute('aria-pressed', !!S.filters[f.key]); });
        }
        const refresh = () => { resort(); grid.draw(); };
        function pickColumns() {
            const dlg = dialog(`<h3>Columnas</h3><p class="inv-note">Elige lo que quieres ver. Se recuerda en este equipo.</p>${all.slice(1).map(def => `<label class="opt"><input type="checkbox" value="${def.key}" ${(hidden[def.key] ?? def.hide) ? '' : 'checked'} class="accent-[#A85C78]"><span>${esc(def.label)}</span></label>`).join('')}
                <div class="acts"><button type="button" class="inv-btn" data-x>Listo</button></div>`, grid.focus);
            dlg.onchange = e => { hidden[e.target.value] = !e.target.checked; try { localStorage.setItem(store, JSON.stringify(hidden)); } catch (err) { /* private window */ } refresh(); };
        }
        root.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.do) { const rows = picked(); actions[b.dataset.do].run({ row: S.marks.size === 1 ? rows[0] : current || rows[0], rows, saveMany, status: grid.status, clear: () => { S.marks.clear(); grid.paint(); } }); }
            else if ('new' in b.dataset) { grid.focus(); grid.select(0, 0); grid.edit(); }
            else if ('undo' in b.dataset) grid.undoLast();
            else if ('cols' in b.dataset) pickColumns();
            else if (b.dataset.flip) { S.filters[b.dataset.flip] = S.filters[b.dataset.flip] ? '' : 'on'; refresh(); }
            else if ('clear' in b.dataset) { S.q = ''; S.filters = {}; find('[type=search]').value = ''; refresh(); }
        });
        root.addEventListener('change', e => { if (e.target.dataset.filter) { S.filters[e.target.dataset.filter] = e.target.value; refresh(); } });
        find('[type=search]').addEventListener('input', e => { S.q = e.target.value; refresh(); });
        grid.grid.addEventListener('scroll', () => { S.scroll = [grid.grid.scrollTop, grid.grid.scrollLeft]; }, { passive: true });
        const [y, x] = S.scroll;
        // As tall as the window allows, so the totals stay in sight.
        const fit = () => { if (!grid.grid.isConnected) { removeEventListener('resize', fit); return; } const page = root.closest('.overflow-y-auto'); grid.grid.style.maxHeight = `${Math.max(360, innerHeight - grid.grid.getBoundingClientRect().top - (page?.scrollTop || 0) - 48)}px`; };
        addEventListener('resize', fit);
        refresh(); fit();
        grid.grid.scrollTop = y; grid.grid.scrollLeft = x;
        return { refresh, status: grid.status, saveMany };
    }
    // Opens a table already filtered, from another screen.
    const filter = (id, filters) => { const S = stateOf(id); S.q = ''; S.filters = filters; S.sort = null; S.scroll = [0, 0]; };

    window.Hoja = { sheet, table, filter, parse, parseDate, showDate, plain, dialog, ask };
})();
