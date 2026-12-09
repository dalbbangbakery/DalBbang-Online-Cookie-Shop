/* Adds the same accessible collapsible header navigation to secondary pages. */
(() => {
  const header = document.querySelector('.site-header');
  const nav = header?.querySelector('.nav');
  if (!header || !nav || header.querySelector('.menu-toggle')) return;
  nav.id = nav.id || 'responsiveSiteNav';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'menu-toggle';
  toggle.setAttribute('aria-label', 'Buka menu');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', nav.id);
  toggle.textContent = '☰';
  header.insertBefore(toggle, nav);
  const close = () => {
    nav.classList.remove('nav-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Buka menu');
  };
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('nav-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', close));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
  window.addEventListener('resize', () => { if (window.innerWidth > 1080) close(); }, { passive:true });
})();
