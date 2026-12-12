// Photo viewer of the clinical history: full size, drawing on a photo, and
// before/after comparison (side by side or sliding) with drawing across both.
//
// The photo file is never modified. A drawing is a list of strokes with
// positions relative to the picture (0–1), kept in clinical_history.photo_drawings:
//   { "<photo url>": [stroke…], "<before url>|<after url>": [stroke…] }
//   stroke = { c: colour, w: width relative to the picture, e: 1 if eraser, p: [x, y, x, y…] }
// Photos just picked in an open encounter aren't uploaded yet: their drawings
// wait in `pvPending` and are saved right after the encounter (savePendingDrawings).
(() => {
    const $ = id => document.getElementById(id);
    const COLORS = [['#FFFFFF', 'Blanco'], ['#111111', 'Negro']];
    const SIZES = [['0.006', 'Fino'], ['0.012', 'Medio'], ['0.024', 'Grueso']];
    const tools = `<div class="pv-tools" role="toolbar" aria-label="Herramientas de dibujo">
            ${COLORS.map(([c, name]) => `<button type="button" data-color="${c}" aria-label="${name}" title="${name}"><i class="pv-dot" style="--dot:${c}"></i></button>`).join('')}
            <span class="pv-sep"></span>
            ${SIZES.map(([w, name], i) => `<button type="button" data-size="${w}" aria-label="Trazo ${name.toLowerCase()}" title="${name}"><i class="pv-line" style="height:${[2, 5, 9][i]}px"></i></button>`).join('')}
            <span class="pv-sep"></span>
            <button type="button" data-tool="erase">Borrador</button>
            <button type="button" data-tool="undo">Deshacer</button>
            <button type="button" data-tool="clear">Limpiar</button>
            <button type="button" data-tool="save" class="pv-save">Guardar dibujo</button>
        </div>`;
    document.body.insertAdjacentHTML('beforeend', `
        <div id="pv" class="hidden" role="dialog" aria-modal="true" aria-label="Fotos del paciente">
            <div class="pv-top"><div id="pv-cap"></div><button type="button" id="pv-close" aria-label="Cerrar">✕</button></div>
            <div id="pv-stage"></div>
            <div class="pv-actions">
                <button type="button" id="pv-prev" aria-label="Foto anterior">‹</button>
                <button type="button" id="pv-draw"></button>
                <button type="button" id="pv-show"></button>
                <button type="button" id="pv-mode"></button>
                <button type="button" id="pv-slide"></button>
                <button type="button" id="pv-next" aria-label="Foto siguiente">›</button>
            </div>
            ${tools}
            <div id="pv-strips"></div>
            <p id="pv-toast" role="status" class="hidden"></p>
        </div>`);

    let photos = [], index = 0, before = '', after = '';
    let comparing = false, sliding = false, drawing = false, showing = true, changed = false, busy = false;
    let strokes = [], history = [], color = COLORS[0][0], size = SIZES[1][0], erasing = false;
    let pvPending = {};
    let returnFocus = null;

    const encounterPhotos = n => [...normalizePhotoArray(n.photos), ...legacyPhotoUrls(n)];
    const formOpen = () => !$('soap-form-container').classList.contains('hidden');
    const openNote = () => formOpen() ? notesById[$('edit-note-id').value] || null : null;

    // Every photo of the open patient, oldest first; the open encounter uses what the form holds.
    function patientPhotos() {
        const list = [];
        const add = (date, time, title, note, urls) => urls.forEach((url, i) => list.push({ url, date: date || '', time: String(time || '').slice(0, 5), title, note, n: i + 1, of: urls.length }));
        const editing = openNote();
        Object.values(notesById).filter(n => n.patient_id === currentPatientId && n !== editing)
            .forEach(n => add(n.visit_date, n.visit_time, encounterSummaryText(n), n, encounterPhotos(n)));
        if (formOpen()) add($('soap-date').value, $('soap-time').value, editing ? encounterSummaryText(editing) : 'Encuentro de ahora', editing,
            [...encPhotos.saved, ...encPhotos.pending.map(p => p.previewUrl)]);
        return list.map((p, order) => ({ ...p, order })).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.order - b.order);
    }

    const savedDrawings = () => Object.assign({}, ...Object.values(notesById).map(n => n.photo_drawings || {}), pvPending);
    const photo = url => photos.find(p => p.url === url);
    const currentKey = () => comparing ? `${before}|${after}` : photos[index]?.url;
    const isPending = key => key.split('|').some(url => url.startsWith('blob:'));
    const day = p => formatDayShortEs(p.date) + (p.date.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${p.date.slice(0, 4)}` : '');
    window.photoHasDrawing = url => !!savedDrawings()[url]?.length;

    // ---- Drawing ----
    // widthScale: stroke widths follow one photo, also when the canvas spans two.
    function paint(canvas, list, widthScale = 1) {
        const box = canvas.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (!box.width) return;
        const w = Math.round(box.width * ratio), h = Math.round(box.height * ratio);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = ctx.lineJoin = 'round';
        for (const s of list) {
            ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
            ctx.strokeStyle = ctx.fillStyle = s.c;
            ctx.lineWidth = s.w * w * widthScale * (s.e ? 3 : 1);
            ctx.beginPath();
            if (s.p.length === 2) { ctx.arc(s.p[0] * w, s.p[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); continue; }
            for (let i = 0; i < s.p.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](s.p[i] * w, s.p[i + 1] * h);
            ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
    }
    const canvas = () => $('pv-stage').querySelector('canvas.pv-ink');
    function repaint() {
        const saved = savedDrawings();
        $('pv-stage').querySelectorAll('canvas[data-of]').forEach(c => {
            // A photo's own drawing also shows in the comparison, where the photo is
            // cropped to fill its frame: the canvas takes the size of the whole photo.
            const img = c.previousElementSibling, box = c.parentElement.getBoundingClientRect();
            if (!img.naturalWidth) return;
            const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
            const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
            c.style.cssText = `width:${w}px;height:${h}px;left:${(box.width - w) / 2}px;top:${(box.height - h) / 2}px`;
            paint(c, showing ? saved[c.dataset.of] || [] : []);
        });
        if (canvas()) paint(canvas(), showing || drawing ? strokes : [], comparing ? .5 : 1);
    }

    function bindInk(c) {
        let stroke = null;
        const point = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(v => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4); };
        c.onpointerdown = e => {
            if (!drawing || stroke) return;
            e.preventDefault();
            c.setPointerCapture(e.pointerId);
            history.push([...strokes]);
            stroke = { c: color, w: Number(size), p: point(e) };
            if (erasing) stroke.e = 1;
            strokes = [...strokes, stroke];
            changed = true;
            repaint();
        };
        c.onpointermove = e => {
            if (!stroke) return;
            const [x, y] = point(e), [lx, ly] = stroke.p.slice(-2);
            if (Math.hypot(x - lx, y - ly) < .002) return;
            stroke.p.push(x, y);
            repaint();
        };
        c.onpointerup = c.onpointercancel = () => { stroke = null; syncTools(); };
    }

    function syncTools() {
        $('pv').querySelectorAll('[data-color]').forEach(b => b.setAttribute('aria-pressed', !erasing && b.dataset.color === color));
        $('pv').querySelectorAll('[data-size]').forEach(b => b.setAttribute('aria-pressed', b.dataset.size === size));
        $('pv').querySelector('[data-tool=erase]').setAttribute('aria-pressed', erasing);
        $('pv').querySelector('[data-tool=undo]').disabled = !history.length;
        $('pv').querySelector('[data-tool=clear]').disabled = !strokes.length;
        $('pv').querySelector('[data-tool=save]').disabled = busy || !changed;
    }

    $('pv').querySelector('.pv-tools').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.color) { color = b.dataset.color; erasing = false; }
        else if (b.dataset.size) size = b.dataset.size;
        else if (b.dataset.tool === 'erase') erasing = !erasing;
        else if (b.dataset.tool === 'undo') { strokes = history.pop() || []; changed = true; repaint(); }
        else if (b.dataset.tool === 'clear') { history.push(strokes); strokes = []; changed = true; repaint(); }
        else if (b.dataset.tool === 'save') { saveDrawing(); return; }
        syncTools();
    });

    async function saveDrawing() {
        const key = currentKey(), list = strokes;
        busy = true; syncTools();
        let problem = null;
        if (isPending(key)) {
            if (list.length) pvPending[key] = list; else delete pvPending[key];
            soapDirty = true;
        } else {
            // A comparison is kept with the later visit.
            const note = photo(comparing ? after : key)?.note || photo(before)?.note;
            problem = note ? await storeDrawings(note.id, { [key]: list }) : 'No se encontró el encuentro de esta foto.';
        }
        busy = false;
        if (problem) { syncTools(); alert('No se pudo guardar el dibujo: ' + problem); return; }
        setDrawing(false);
        toast(!list.length ? 'Dibujo borrado.' : isPending(key) ? 'Listo: el dibujo se guarda junto con el encuentro.' : 'Dibujo guardado. La foto original queda intacta.');
        refreshBadges();
    }

    // Reads the latest value first, so drawings saved meanwhile on another device stay.
    async function storeDrawings(id, changes) {
        const { data, error } = await _supabase.from('clinical_history').select('photo_drawings').eq('id', id).single();
        if (error) return error.message;
        const drawings = { ...(data.photo_drawings || {}) };
        for (const [key, list] of Object.entries(changes)) { if (list.length) drawings[key] = list; else delete drawings[key]; }
        const { error: saveError } = await _supabase.from('clinical_history').update({ photo_drawings: drawings }).eq('id', id);
        if (saveError) return saveError.message;
        if (notesById[id]) notesById[id].photo_drawings = drawings;
        return null;
    }

    // Called once the encounter is saved: blob addresses become the uploaded ones.
    // Returns an error message or null.
    window.savePendingDrawings = async (id, previewUrls, uploadedUrls) => {
        const real = url => uploadedUrls[previewUrls.indexOf(url)] || url;
        // Drawings on photos removed before saving are dropped.
        const entries = Object.entries(pvPending).map(([key, list]) => [key.split('|').map(real).join('|'), list]).filter(([key]) => !isPending(key));
        if (!entries.length) return null;
        const problem = await storeDrawings(id, Object.fromEntries(entries));
        if (!problem) pvPending = {};
        return problem;
    };
    window.clearPendingDrawings = () => { pvPending = {}; };

    function refreshBadges() {
        document.querySelectorAll('img.photo-thumb').forEach(img => img.parentElement?.classList.toggle('has-drawing', photoHasDrawing(img.getAttribute('src'))));
    }
    window.refreshPhotoBadges = refreshBadges;

    // ---- View ----
    const layer = url => `<img src="${escapeHtml(url)}" alt="" draggable="false"><canvas data-of="${escapeHtml(url)}"></canvas>`;

    function render() {
        const stage = $('pv-stage'), p = photos[index];
        strokes = [...(savedDrawings()[currentKey()] || [])];
        history = []; changed = false;
        stage.className = comparing ? (sliding ? 'slide' : 'pair') : 'single';
        if (!comparing) {
            stage.innerHTML = `<div class="pv-photo"><img src="${escapeHtml(p.url)}" alt="Foto del paciente" draggable="false"><canvas class="pv-ink"></canvas></div>`;
            $('pv-cap').innerHTML = `<b>${escapeHtml(day(p))} · foto ${p.n} de ${p.of}</b><span>${escapeHtml(p.title || '')}</span>`;
        } else {
            const a = photo(before), b = photo(after);
            const days = Math.round((new Date(b.date) - new Date(a.date)) / 864e5);
            $('pv-cap').innerHTML = `<b>${days === 0 ? 'Mismo día' : `${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'} de diferencia`}</b><span>${escapeHtml(day(a))} → ${escapeHtml(day(b))}</span>`;
            stage.innerHTML = sliding
                ? `<div class="pv-frame">${layer(before)}<div class="pv-after">${layer(after)}</div><i class="pv-handle"></i><em class="l">Antes</em><em class="r">Después</em></div>`
                : `<div class="pv-pair"><div class="pv-frame">${layer(before)}<em class="l">Antes · ${escapeHtml(day(a))}</em></div><div class="pv-frame">${layer(after)}<em class="l">Después · ${escapeHtml(day(b))}</em></div><canvas class="pv-ink"></canvas></div>`;
            if (sliding) bindSlider(stage.firstElementChild);
        }
        stage.querySelectorAll('img').forEach(img => { img.onload = repaint; });
        if (canvas()) bindInk(canvas());
        renderStrips();
        syncButtons();
        repaint();
    }

    function bindSlider(frame) {
        let down = false;
        const move = e => {
            const r = frame.getBoundingClientRect(), pct = Math.min(100, Math.max(0, (e.clientX - r.left) / r.width * 100));
            frame.querySelector('.pv-after').style.clipPath = `inset(0 0 0 ${pct}%)`;
            frame.querySelector('.pv-handle').style.left = pct + '%';
        };
        frame.onpointerdown = e => { down = true; frame.setPointerCapture(e.pointerId); move(e); };
        frame.onpointermove = e => { if (down) move(e); };
        frame.onpointerup = frame.onpointercancel = () => { down = false; };
    }

    function renderStrips() {
        const strip = (side, picked, label) => `<div class="pv-strip"><p>${label}</p><div>${photos.map(p =>
            `<button type="button" data-side="${side}" data-url="${escapeHtml(p.url)}" aria-pressed="${p.url === picked}" aria-label="${escapeHtml(`${label}: ${day(p)}, foto ${p.n}`)}"><img src="${escapeHtml(p.url)}" alt="" loading="lazy"><small>${escapeHtml(day(p).replace(/^\S+\s/, ''))}</small></button>`).join('')}</div></div>`;
        const scroll = [...$('pv-strips').querySelectorAll('.pv-strip > div')].map(d => d.scrollLeft);
        $('pv-strips').innerHTML = comparing ? strip('before', before, 'Antes') + strip('after', after, 'Después') : '';
        $('pv-strips').querySelectorAll('.pv-strip > div').forEach((d, i) => {
            if (scroll[i] != null) d.scrollLeft = scroll[i];
            else { const on = d.querySelector('[aria-pressed=true]'); if (on) d.scrollLeft = on.offsetLeft - d.clientWidth / 2 + on.offsetWidth / 2; }
        });
    }

    function syncButtons() {
        $('pv').classList.toggle('drawing', drawing);
        $('pv-draw').innerText = drawing ? 'Salir sin guardar' : comparing ? '✏️ Dibujar sobre las dos' : '✏️ Dibujar';
        $('pv-mode').innerText = comparing ? 'Ver una sola' : '⇆ Comparar';
        $('pv-slide').innerText = sliding ? 'Lado a lado' : 'Deslizar';
        const saved = savedDrawings();
        const any = (comparing ? [currentKey(), before, after] : [currentKey()]).some(key => saved[key]?.length);
        $('pv-show').innerText = showing ? 'Ocultar dibujo' : 'Ver dibujo';
        const show = (id, on) => $(id).classList.toggle('hidden', !on);
        show('pv-show', any && !drawing);
        show('pv-mode', photos.length > 1 && !drawing);
        show('pv-slide', comparing && !drawing);
        show('pv-prev', !comparing && !drawing && photos.length > 1);
        show('pv-next', !comparing && !drawing && photos.length > 1);
        show('pv-strips', comparing && !drawing);
        syncTools();
    }

    function setDrawing(on) {
        drawing = on; erasing = false;
        if (on) { showing = true; sliding = false; }
        render();
    }
    const mayLeave = () => !drawing || !changed || confirm('El dibujo no se ha guardado. ¿Salir sin guardarlo?');

    function startCompare() {
        const p = photos[index];
        // Same position in the earliest other visit (the team shoots in a fixed
        // order); with a single visit, another of its photos.
        const others = photos.filter(x => x.date !== p.date);
        const mate = others.find(x => x.date === others[0].date && x.n === p.n) || others[0] || photos.find(x => x !== p);
        [before, after] = photos.indexOf(mate) < index ? [mate.url, p.url] : [p.url, mate.url];
        comparing = true;
        render();
    }

    $('pv-draw').onclick = () => { if (mayLeave()) setDrawing(!drawing); };
    $('pv-show').onclick = () => { showing = !showing; syncButtons(); repaint(); };
    $('pv-slide').onclick = () => { sliding = !sliding; render(); };
    $('pv-mode').onclick = () => {
        if (!comparing) { startCompare(); return; }
        comparing = sliding = false;
        index = Math.max(0, photos.findIndex(p => p.url === after));
        render();
    };
    const step = by => { index = (index + by + photos.length) % photos.length; render(); };
    $('pv-prev').onclick = () => step(-1);
    $('pv-next').onclick = () => step(1);
    $('pv-strips').addEventListener('click', e => {
        const b = e.target.closest('[data-side]');
        if (!b) return;
        if (b.dataset.side === 'before') before = b.dataset.url; else after = b.dataset.url;
        render();
    });

    function close() {
        if (!mayLeave()) return;
        drawing = comparing = sliding = changed = false;
        $('pv').classList.add('hidden');
        $('pv-stage').innerHTML = '';
        $('pv-strips').innerHTML = '';
        returnFocus?.focus?.();
    }
    $('pv-close').onclick = close;
    document.addEventListener('keydown', e => {
        if ($('pv').classList.contains('hidden')) return;
        if (e.key === 'Escape') close();
        else if (!comparing && !drawing && photos.length > 1 && e.key === 'ArrowLeft') step(-1);
        else if (!comparing && !drawing && photos.length > 1 && e.key === 'ArrowRight') step(1);
    });
    window.addEventListener('resize', () => { if (!$('pv').classList.contains('hidden')) repaint(); });

    let toastTimer;
    function toast(text) {
        $('pv-toast').innerText = text;
        $('pv-toast').classList.remove('hidden');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => $('pv-toast').classList.add('hidden'), 3200);
    }

    // Any photo of the open patient opens here; other images keep the plain viewer.
    const plainLightbox = window.openImageLightbox;
    window.openImageLightbox = src => {
        photos = patientPhotos();
        index = photos.findIndex(p => p.url === src);
        if (index < 0) { plainLightbox(src); return; }
        returnFocus = document.activeElement;
        drawing = comparing = sliding = false; showing = true;
        $('pv').classList.remove('hidden');
        render();
        $('pv-close').focus();
    };
})();
