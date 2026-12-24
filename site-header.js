/* Shared responsive navigation across Cheaper Brothers public pages. */
(() => {
  'use strict';
  const header = document.querySelector('.cb-site-header');
  if (!header) return;
  const menu = header.querySelector('#mainNav');
  const toggle = header.querySelector('#hamburger');
  if (!menu || !toggle) return;

  // Inject dim backdrop scrim so the mobile drawer reads as a clean app sheet
  const scrim = document.createElement('div');
  scrim.className = 'cb-nav-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  document.body.appendChild(scrim);

  // Mirror top-bar contact links inside the mobile drawer (since top bar collapses to 1 line)
  const barRight = document.querySelector('.cb-bar-right');
  if (barRight && !menu.querySelector('.cb-drawer-contact')) {
    const contactWrap = document.createElement('div');
    contactWrap.className = 'cb-drawer-contact';
    const label = document.createElement('span');
    label.className = 'cb-drawer-contact-label';
    label.textContent = 'Direct Studio Contact';
    contactWrap.appendChild(label);

    barRight.querySelectorAll('a').forEach(src => {
      const link = document.createElement('a');
      link.href = src.getAttribute('href') || '#';
      if (src.target === '_blank') {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      const raw = src.textContent.trim();
      const cleaned = raw.replace(/^(TEL|EMAIL):\s*/i, '');
      link.textContent = cleaned || (src.getAttribute('aria-label') === 'Instagram' ? 'Instagram · @cheaperbrothers' : 'Contact');
      contactWrap.appendChild(link);
    });
    menu.appendChild(contactWrap);
  }

  const setOpen = (open) => {
    menu.classList.toggle('open', open);
    toggle.classList.toggle('is-open', open);
    scrim.classList.toggle('open', open);
    document.body.classList.toggle('cb-nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(!menu.classList.contains('open'));
  });
  scrim.addEventListener('click', () => setOpen(false));
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (menu.classList.contains('open') && !header.contains(event.target)) setOpen(false);
  });
  const desktop = window.matchMedia('(min-width: 1221px)');
  desktop.addEventListener('change', () => setOpen(false));
})();
