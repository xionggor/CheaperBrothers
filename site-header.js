/* Shared responsive navigation across Cheaper Brothers public pages. */
(() => {
  'use strict';
  const header = document.querySelector('.cb-site-header');
  if (!header) return;
  const menu = header.querySelector('#mainNav');
  const toggle = header.querySelector('#hamburger');
  if (!menu || !toggle) return;

  const setOpen = (open) => {
    menu.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(!menu.classList.contains('open')));
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!header.contains(event.target)) setOpen(false);
  });
  const desktop = window.matchMedia('(min-width: 1221px)');
  desktop.addEventListener('change', () => setOpen(false));
})();
