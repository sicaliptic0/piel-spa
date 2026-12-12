// Care texts (recommendation_templates / patient_messages), shared by admin.html
// and dashboard.html: the same plain text becomes the on-screen version and a
// PDF in the style of the skincare routine's.
//
// The text: "- " bullets, "1. " numbers, blank lines between paragraphs, and
// headings — a line ALL IN CAPITALS, or a short line right before a list.
// "CUÁNDO PUEDES VOLVER A" with "- Maquillaje: 24 horas" items becomes cards.
(function () {
    const C = { plum: '#B76E88', ink: '#2A2330', soft: '#FBF0F3', line: '#EDE1E7', muted: '#7A7180', pinkOnDark: '#E7B8C8', red: '#9B2C3F', redSoft: '#FCF1F2' };
    const PDF_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/';
    const PHONE = '+1 (929) 561-3388';

    const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    // The PDF font has no emojis.
    const plain = t => String(t || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim();
    // "- text" or "* text"; older texts also have "-Text" without the space.
    const BULLET = /^(?:[-*]\s+|-(?=[\p{L}¿¡]))/u;
    const isListLine = line => BULLET.test(line) || /^\d+\.\s+/.test(line);
    const isCapitals = line => !isListLine(line) && !line.startsWith('*') && (line.match(/\p{L}/gu) || []).length >= 4 && line === line.toUpperCase();

    // → { intro: [blocks], sections: [{ title, blocks }] }; blocks: { p: [lines] } | { ul: [] } | { ol: [], start } | { sub }
    function parse(raw) {
        const lines = String(raw || '').split('\n').map(l => l.trim());
        const hasCapitals = lines.some(isCapitals);
        const out = { intro: [], sections: [] };
        let blocks = out.intro;
        let last = null; // open block
        lines.forEach((line, i) => {
            if (!line) { last = null; return; }
            const numbered = line.match(/^(\d+)\.\s+(.*)$/);
            if (BULLET.test(line)) {
                if (!last?.ul) blocks.push(last = { ul: [] });
                last.ul.push(line.replace(BULLET, ''));
            } else if (numbered) {
                if (!last?.ol) blocks.push(last = { ol: [], start: Number(numbered[1]) });
                last.ol.push(numbered[2]);
            } else if (isCapitals(line) || (line.length <= 70 && !/[.;,]$/.test(line) && isListLine(lines[i + 1] || ''))) {
                if (isCapitals(line) || !hasCapitals) {
                    out.sections.push({ title: line.replace(/:$/, ''), blocks: [] });
                    blocks = out.sections.at(-1).blocks;
                } else blocks.push({ sub: line });
                last = null;
            } else {
                if (!last?.p) blocks.push(last = { p: [] });
                last.p.push(line);
            }
        });
        return out;
    }

    function html(raw) {
        const block = b => b.p ? `<p style="margin:6px 0;">${b.p.map(esc).join('<br>')}</p>`
            : b.sub ? `<p style="margin:10px 0 2px; font-weight:500;">${esc(b.sub)}</p>`
            : `<${b.ul ? 'ul' : `ol start="${b.start}"`} style="margin:6px 0; padding-left:20px; list-style:${b.ul ? 'disc' : 'decimal'};">${(b.ul || b.ol).map(i => `<li>${esc(i)}</li>`).join('')}</${b.ul ? 'ul' : 'ol'}>`;
        const g = parse(raw);
        return g.intro.map(block).join('') + g.sections.map(s => `<p style="margin:14px 0 2px; font-weight:600;">${esc(s.title)}</p>${s.blocks.map(block).join('')}`).join('');
    }

    // WhatsApp formatting: bold headings, • bullets.
    function whatsapp(raw) {
        return String(raw || '').split('\n').map(l => l.trim())
            .map(l => isCapitals(l) ? `*${l}*` : l.replace(BULLET, '• ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    let libPromise = null;
    function loadLib() {
        if (window.pdfMake?.vfs) return Promise.resolve();
        const load = file => new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = PDF_LIB + file;
            tag.onload = resolve;
            tag.onerror = () => reject(new Error('no se pudo cargar el generador de PDF'));
            document.head.appendChild(tag);
        });
        if (!libPromise) libPromise = load('pdfmake.min.js').then(() => load('vfs_fonts.min.js')).catch(e => { libPromise = null; throw e; });
        return libPromise;
    }
    let logoPromise = null;
    const logo = () => logoPromise ||= new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            const k = Math.min(1, 600 / img.naturalWidth);
            const c = document.createElement('canvas');
            c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = () => { logoPromise = null; resolve(null); };
        img.src = 'images/logo.png';
    });

    const noLines = { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 };
    const sentence = t => { const s = plain(t).toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
    // Headings typed in capitals read better in sentence case; brand names and acronyms keep theirs.
    const heading = t => (isCapitals(t) ? sentence(t).replace(/\bcosmelan\b/gi, 'Cosmelan').replace(/\btylenol\b/gi, 'Tylenol') : plain(t));
    const kindOf = title => /EMERGENCIA|911|URGENCIAS/i.test(title) ? 'emergency'
        : /^(LL[ÁA]MANOS|LLAMA|CONTACTA|AV[ÍI]SANOS|SUSPENDE)/i.test(title) ? 'alert'
        : /^CU[ÁA]NDO PUEDES VOLVER/i.test(title) ? 'times'
        : /NORMAL/i.test(title) ? 'normal' : 'plain';

    let compact = false; // set by doc(): less air between boxes
    function box(stack, fill, border, unbreakable) {
        return {
            table: { widths: ['*'], body: [[{ stack, fillColor: fill || null, margin: compact ? [10, 5, 10, 4] : [12, 9, 12, 9] }]] },
            layout: border ? { hLineColor: () => border, vLineColor: () => border, hLineWidth: () => 0.8, vLineWidth: () => 0.8, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } : noLines,
            margin: [0, 0, 0, compact ? 5 : 9], unbreakable,
        };
    }
    function blockNodes(blocks, color, marker) {
        const item = t => {
            // "Sesión 1: semana 3" → the part before the colon in bold.
            const m = plain(t).match(/^([^:.]{2,48}):\s+(.+)$/);
            return { text: m ? [{ text: m[1] + ': ', bold: true }, m[2]] : plain(t), color, margin: [0, 1.5, 0, 1.5] };
        };
        return blocks.map(b => b.p ? { text: b.p.map(plain).join('\n'), color, margin: [0, 0, 0, 4] }
            : b.sub ? { text: plain(b.sub), bold: true, color: color || C.plum, margin: [0, 4, 0, 2] }
            : b.ul ? { ul: b.ul.map(item), markerColor: marker || C.plum, margin: [0, 0, 0, 3] }
            : { ol: b.ol.map(item), start: b.start, markerColor: marker || C.plum, margin: [0, 0, 0, 3] });
    }
    // "Cuándo puedes volver a": three cards per row with the wait in large type.
    function timesNode(section) {
        const items = section.blocks.flatMap(b => b.ul || []).map(t => plain(t).match(/^([^:]+):\s*(.+)$/));
        if (!items.length || items.some(m => !m)) return null;
        const cells = items.map(m => ({ stack: [{ text: m[1].toUpperCase(), style: 'label', color: C.muted }, { text: m[2].charAt(0).toUpperCase() + m[2].slice(1), fontSize: m[2].length > 18 ? 10 : 12.5, bold: true, color: C.plum, margin: [0, 2, 0, 0] }], fillColor: '#fff', margin: [8, 6, 6, 6] }));
        while (cells.length % 3) cells.push({ text: '', fillColor: '#fff' });
        const body = [];
        for (let i = 0; i < cells.length; i += 3) body.push(cells.slice(i, i + 3));
        return box([{ text: heading(section.title), style: 'h2' }, {
            table: { widths: ['*', '*', '*'], body, dontBreakRows: true },
            layout: { hLineColor: () => C.line, vLineColor: () => C.line, hLineWidth: () => 0.8, vLineWidth: () => 0.8, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 },
        }], C.soft, null, true);
    }
    function sectionNode(s) {
        const kind = kindOf(s.title);
        if (kind === 'times') { const node = timesNode(s); if (node) return node; }
        const style = {
            emergency: [C.redSoft, C.red, C.red, undefined, C.red],
            alert: [C.ink, null, '#fff', '#fff', C.pinkOnDark],
            normal: [C.soft, null, C.ink, undefined, C.plum],
        }[kind] || [null, C.line, C.ink, undefined, C.plum];
        const [fill, border, titleColor, color, marker] = style;
        const size = JSON.stringify(s.blocks).length;
        return box([{ text: heading(s.title), style: 'h2', color: titleColor }, ...blockNodes(s.blocks, color, marker)], fill, border, size < 1600);
    }

    // { items: [{ title, body }], patientName, date } → pdfmake document; each text starts on its own page.
    async function doc({ items, patientName = '', date = '' }, fontSize) {
        const [logoData] = await Promise.all([logo(), loadLib()]);
        compact = fontSize < 10;
        const meta = [plain(patientName), date].filter(Boolean).join(' · ').toUpperCase();
        const content = items.flatMap((item, i) => {
            const g = parse(item.body);
            return [
                {
                    columns: [logoData ? { image: 'logo', fit: [120, 42], width: 130 } : { text: 'Piel Spa', style: 'title', width: 130 },
                        { text: meta, style: 'meta', alignment: 'right', margin: [0, 16, 0, 0] }],
                    margin: [0, 0, 0, 6], ...(i ? { pageBreak: 'before' } : {}),
                },
                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.8, lineColor: C.line }], margin: [0, 0, 0, 10] },
                { text: isCapitals(item.title) ? sentence(item.title) : plain(item.title), style: 'title', margin: [0, 0, 0, 6] },
                { stack: blockNodes(g.intro), margin: [0, 0, 0, 6] },
                ...g.sections.map(sectionNode),
            ];
        });
        content.push({
            text: [{ text: '¿Tienes dudas? ', bold: true, color: C.plum }, 'Escríbenos por WhatsApp al ', { text: PHONE, bold: true, link: 'https://wa.me/19295613388' },
                '. Estas indicaciones son generales: si tu médico te dio otras, sigue las de tu médico.'],
            fontSize: 9, color: C.muted, margin: [0, 4, 0, 0],
        });
        return {
            pageSize: 'LETTER',
            pageMargins: [44, 34, 44, 42],
            info: { title: plain(items[0]?.title) + ' · Piel Spa', author: 'Piel Spa' },
            images: logoData ? { logo: logoData } : {},
            content,
            footer: (page, pages) => ({
                columns: [{ text: 'PIEL SPA · PIEL-SPA.COM', style: 'meta', color: C.plum }, { text: `${page} / ${pages}`, style: 'meta', alignment: 'right' }],
                margin: [44, 14, 44, 0],
            }),
            defaultStyle: { font: 'Roboto', fontSize, color: C.ink, lineHeight: 1.18 },
            styles: {
                title: { fontSize: 20, italics: true, color: C.plum },
                h2: { fontSize: compact ? 12.5 : 14, italics: true, margin: [0, 0, 0, compact ? 2 : 4] },
                meta: { fontSize: 7.5, color: C.muted, characterSpacing: 1 },
                label: { fontSize: 7.5, bold: true, characterSpacing: 0.6 },
            },
        };
    }

    const fileName = items => (items.length > 1 ? 'Cuidados' : plain(items[0]?.title) || 'Cuidados')
        .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) + '-Piel-Spa.pdf';

    // Comfortable text size, or a slightly smaller one when that saves a page.
    async function make(input) {
        const pagesAt = async size => {
            const d = await doc(input, size);
            let pages = 0;
            const footer = d.footer;
            d.footer = (page, total) => { pages = total; return footer(page, total); };
            const pdf = window.pdfMake.createPdf(d);
            const blob = await new Promise(resolve => pdf.getBlob(resolve));
            return { blob, pages };
        };
        const normal = await pagesAt(10.5);
        if (normal.pages === 1) return normal.blob;
        const tight = await pagesAt(9.4);
        return tight.pages < normal.pages ? tight.blob : normal.blob;
    }

    window.CareGuide = {
        parse, html, whatsapp, fileName, blob: make,
        async download(input) {
            try {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(await make(input));
                link.download = fileName(input.items);
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 60000);
            } catch (e) { alert('No se pudo generar el PDF: ' + e.message); }
        },
    };
})();
