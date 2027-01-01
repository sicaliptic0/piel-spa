// Left menu: every section gets an icon, and on a computer it folds to a narrow column.
// Folded, the name shows beside the icon on hover or keyboard focus. The choice is remembered.
(function () {
    'use strict';
    const ICONS = {
        'home-view': '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
        'today-view': '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
        'messages-view': '<path d="M4 5h16v11H9l-5 4z"/>',
        'patients-view': '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.500-6 6-6s6 2.500 6 6M16 5a3.500 3.500 0 010 6.500M18 14.500c2 .8 3 2.800 3 5.500"/>',
        'appointments-view': '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
        'payments-view': '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
        'accounting-view': '<path d="M4 20V4M4 20h16M8 16v-4M12.500 16V8M17 16v-6"/>',
        'products-view': '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
        'schedule-view': '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3 2"/>',
        'recommendations-view': '<path d="M12 20S4 15.500 4 9.500A4.300 4.300 0 0112 7.500a4.300 4.300 0 018 2C20 15.500 12 20 12 20z"/>',
    };
    const svg = d => `<svg class="m-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const KEY = 'admin-menu-folded', side = document.getElementById('admin-sidebar'), root = document.documentElement;
    const tip = document.createElement('div');
    tip.className = 'm-tip'; tip.setAttribute('aria-hidden', 'true'); document.body.append(tip);
    const hide = () => tip.classList.remove('on');
    const show = (el, text) => {
        if (!root.classList.contains('menu-folded') || innerWidth < 768) return;
        const box = el.getBoundingClientRect();
        tip.textContent = text; tip.style.left = `${box.right + 10}px`; tip.style.top = `${box.top + box.height / 2}px`;
        tip.classList.add('on');
    };
    const withTip = (el, text) => {
        el.addEventListener('mouseenter', () => show(el, text())); el.addEventListener('mouseleave', hide);
        el.addEventListener('focus', () => { if (el.matches(':focus-visible')) show(el, text()); }); el.addEventListener('blur', hide);
        el.addEventListener('click', hide);
    };

    side.querySelectorAll('.nav-link').forEach(link => {
        const view = /'([\w-]+-view)'/.exec(link.getAttribute('onclick'))?.[1];
        const name = link.querySelector('.nav-hint').previousElementSibling.textContent;
        link.insertAdjacentHTML('afterbegin', svg(ICONS[view] || '<circle cx="12" cy="12" r="6"/>'));
        link.tabIndex = 0; link.setAttribute('role', 'button');
        link.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); link.click(); } });
        withTip(link, () => {
            const badge = link.querySelector('[id$=badge]:not(.hidden)');
            return badge ? `${name} · ${badge.textContent.trim()}` : name;
        });
    });

    const out = side.querySelector('button[onclick^="logout"]');
    out.innerHTML = `${svg('<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>')}<span>Cerrar sesión</span>`;
    out.classList.add('m-out'); out.classList.remove('mt-auto');
    withTip(out, () => 'Cerrar sesión');

    const fold = document.createElement('button');
    fold.type = 'button'; fold.className = 'm-fold';
    fold.innerHTML = `${svg('<path d="M13 6l-6 6 6 6M19 6l-6 6 6 6"/>')}<span>Minimizar menú</span>`;
    out.before(fold);
    const set = folded => {
        root.classList.toggle('menu-folded', folded);
        fold.setAttribute('aria-expanded', !folded);
        fold.setAttribute('aria-label', folded ? 'Abrir menú' : 'Minimizar menú');
    };
    fold.addEventListener('click', () => {
        const folded = !root.classList.contains('menu-folded');
        set(folded);
        try { localStorage.setItem(KEY, folded ? '1' : ''); } catch { /* private mode: only for this visit */ }
    });
    withTip(fold, () => 'Abrir menú');
    let was = false;
    try { was = localStorage.getItem(KEY) === '1'; } catch { /* starts open */ }
    set(was);
})();
