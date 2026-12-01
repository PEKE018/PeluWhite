// ============================================================
//  CAPA DE MARCA / TEMA
// ============================================================
// Aplica window.ATELIER_CONFIG sobre la interfaz: variables CSS, textos,
// favicon, monograma, contacto, horarios y enlaces legales. La lógica de
// reservas no vive acá: app.js solo se ocupa del funcionamiento.
// ============================================================

(function () {
    'use strict';

    const CFG = window.ATELIER_CONFIG;
    if (!CFG) {
        console.error('[Marca] Falta config.js antes de site.js');
        return;
    }

    const { brand, theme, contact, hours, legal, demoMode, demo } = CFG;

    function $(id) { return document.getElementById(id); }
    function setText(id, value) {
        const el = $(id);
        if (el && value != null) el.textContent = value;
    }
    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // ---------- COLORES Y TIPOGRAFÍAS ----------
    function applyTheme() {
        const root = document.documentElement;
        const c = theme.colors;
        const vars = {
            '--bg': c.background,
            '--surface': c.surface,
            '--surface-soft': c.surfaceSoft,
            '--violet-deep': c.violetDeep,
            '--primary': c.primary,
            '--lavender': c.lavender,
            '--text': c.text,
            '--text-secondary': c.textSecondary,
            '--border': c.border,
            '--success': c.success,
            '--warning': c.warning,
            '--danger': c.danger,
            '--font-heading': theme.fonts.heading,
            '--font-body': theme.fonts.body,
            '--radius': theme.radius.card,
            '--radius-md': theme.radius.control
        };
        Object.keys(vars).forEach(key => root.style.setProperty(key, vars[key]));
    }

    // ---------- FAVICON GENERADO ----------
    function applyFavicon() {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="16" fill="${brand.faviconBackground}"/>
            <text x="32" y="42" text-anchor="middle" font-family="Georgia, serif"
                  font-size="26" letter-spacing="1" fill="${brand.faviconForeground}">${esc(brand.monogram)}</text>
        </svg>`;
        let link = document.querySelector('link[rel="icon"]');
        if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
        }
        link.type = 'image/svg+xml';
        link.href = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // ---------- TEXTOS DE MARCA ----------
    function applyBrand() {
        document.title = `${brand.name} — Turnos online`;
        document.querySelectorAll('[data-brand-name]').forEach(el => { el.textContent = brand.name; });
        document.querySelectorAll('[data-brand-descriptor]').forEach(el => { el.textContent = brand.descriptor; });
        document.querySelectorAll('[data-brand-monogram]').forEach(el => { el.textContent = brand.monogram; });
        document.querySelectorAll('[data-brand-tagline]').forEach(el => { el.textContent = brand.tagline; });
        document.querySelectorAll('[data-brand-description]').forEach(el => { el.textContent = brand.description; });

        setText('shop-name-display', brand.name);
        setText('header-sub', brand.descriptor);
        setText('hero-title', brand.name);
        setText('hero-tagline', brand.tagline);
        setText('hero-description', brand.description);
        setText('hero-eyebrow', brand.descriptor);
        setText('footer-shop-name', brand.name);
        setText('footer-author', brand.author);
        setText('admin-shop-name', brand.name);

        if (demoMode) {
            document.querySelectorAll('[data-demo-notice]').forEach(el => { el.textContent = demo.notice; });
            const hint = $('demo-password-hint');
            if (hint && demo.adminPassword) hint.textContent = `Demo: ${demo.adminPassword}`;
        }

        setText('hero-service-count', String(CFG.services.length));
        setText('hero-stylist-count', String(CFG.stylists.filter(s => s.active).length));

        const disclaimer = $('legal-disclaimer');
        if (disclaimer) disclaimer.textContent = legal.disclaimer;
    }

    // ---------- HORARIOS ----------
    function applyHours() {
        const rows = hours.map(block => {
            const closed = block.closed || !block.open || !block.close;
            const value = closed ? 'Cerrado' : `${block.open} – ${block.close} hs`;
            return `<div class="hours-row${closed ? ' is-closed' : ''}">
                <span class="hours-label">${esc(block.label)}</span>
                <span class="hours-value">${esc(value)}</span>
            </div>`;
        }).join('');
        document.querySelectorAll('[data-hours-list]').forEach(el => { el.innerHTML = rows; });
    }

    // ---------- CONTACTO ----------
    const ICONS = {
        instagram: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>',
        whatsapp: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L4 20l1.1-4a8.4 8.4 0 1 1 15.4-4.4Z"/><path d="M8.8 8.4c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.4c.1.3 0 .5-.2.7l-.4.4c-.1.2-.2.3 0 .6.5.8 1.2 1.5 2.2 1.9.3.1.4.1.6-.1l.5-.6c.2-.2.4-.2.6-.1l1.5.7c.3.1.4.3.4.5 0 .3-.1 1-.5 1.4-.4.4-1 .7-1.8.7-1 0-2.5-.4-4-1.7-1.6-1.5-2.4-3.2-2.5-4.2-.1-.8.2-1.4.6-1.8Z" fill="currentColor" stroke="none"/></svg>',
        mail: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/></svg>',
        pin: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>'
    };

    function contactCard(href, icon, label, value) {
        const tag = href ? 'a' : 'div';
        const attrs = href ? ` href="${esc(href)}" target="_blank" rel="noopener noreferrer"` : '';
        return `<${tag} class="contact-card"${attrs}>
            <span class="contact-icon">${ICONS[icon] || ''}</span>
            <span class="contact-info">
                <span class="contact-label">${esc(label)}</span>
                <span class="contact-value">${esc(value)}</span>
            </span>
        </${tag}>`;
    }

    function applyContact() {
        const cards = [
            contactCard(contact.whatsappUrl, 'whatsapp', 'WhatsApp', contact.whatsapp),
            contactCard(contact.instagramUrl, 'instagram', 'Instagram', contact.instagram),
            contactCard(contact.emailHref, 'mail', 'Email', contact.email),
            contactCard(null, 'pin', 'Dirección', `${contact.address} · ${contact.city}`)
        ].join('');
        document.querySelectorAll('[data-contact-cards]').forEach(el => { el.innerHTML = cards; });

        setText('contact-address', `${contact.address}, ${contact.city}`);
        setText('map-note', contact.mapNote || '');

        const mapFrame = $('map-frame');
        if (mapFrame) {
            if (contact.mapEmbedUrl) {
                mapFrame.innerHTML = `<iframe src="${esc(contact.mapEmbedUrl)}" title="Ubicación de ${esc(brand.name)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
            } else {
                mapFrame.innerHTML = `<div class="map-placeholder">
                    <span class="map-pin">${ICONS.pin}</span>
                    <p class="map-address">${esc(contact.address)}</p>
                    <p class="map-city">${esc(contact.city)}</p>
                    <span class="map-demo-tag">Ubicación ficticia de demostración</span>
                </div>`;
            }
        }

        const legalLinks = document.querySelectorAll('[data-legal-link]');
        legalLinks.forEach(link => {
            const target = link.getAttribute('data-legal-link');
            if (target) link.setAttribute('href', target);
        });
    }

    function applyDemoBanner() {
        document.body.classList.toggle('is-demo', !!demoMode);
        document.querySelectorAll('[data-demo-banner]').forEach(el => {
            el.classList.toggle('hidden', !demoMode);
        });
    }

    function init() {
        applyTheme();
        applyFavicon();
        applyBrand();
        applyHours();
        applyContact();
        applyDemoBanner();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
