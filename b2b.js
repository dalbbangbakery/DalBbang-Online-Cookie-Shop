(() => {
  const products = Array.isArray(window.DALBBANG_PRODUCTS) ? window.DALBBANG_PRODUCTS : [];
  const grid = document.getElementById('b2bProductGrid');
  const bestSellers = new Set(['cookie-moonster','lemoonie-puff','lilac-halaya','smores-moon']);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[char]));
  if (grid) {
    grid.innerHTML = products.map(product => `
      <article class="b2b-product-card">
        <img src="./assets/products/${encodeURIComponent(product.image)}" alt="${esc(product.name)}" loading="lazy">
        <div>
          ${bestSellers.has(product.id) ? '<span class="product-label">★ BEST SELLER</span>' : ''}
          <h3>${esc(product.name)}</h3>
          <p>${esc(product.desc)}</p>
        </div>
      </article>
    `).join('');
  }

  const config = window.DALBBANG_CONFIG || {};
  const phone = String(config.whatsappNumber || '').replace(/\D/g, '');
  const phoneLabel = document.getElementById('contactPhone');
  const whatsappCard = document.getElementById('contactWhatsapp');
  if (phoneLabel && phone) phoneLabel.textContent = '+' + phone;
  if (whatsappCard && phone) {
    whatsappCard.href = `https://wa.me/${phone}?text=${encodeURIComponent('Hello DalBbang! I would like to ask about B2B partnership.')}`;
    whatsappCard.target = '_blank';
    whatsappCard.rel = 'noopener';
  }

  document.querySelectorAll('[data-pricelist]').forEach(link => {
    link.addEventListener('click', () => {
      const notes = document.querySelector('[name="notes"]');
      if (notes && !notes.value.trim()) notes.value = 'Please send me the B2B wholesale pricelist.';
    });
  });

  const form = document.getElementById('b2bInquiryForm');
  const status = document.getElementById('b2bFormStatus');
  form?.addEventListener('submit', event => {
    event.preventDefault();
    if (!phone) {
      if (status) status.textContent = 'WhatsApp contact is not configured yet. Please contact DalBbang through the main shop.';
      return;
    }
    const data = new FormData(form);
    const fields = [
      'Hello DalBbang! I am interested in a B2B partnership.',
      '',
      `Business / Contact Name: ${data.get('name')}`,
      `Business Type: ${data.get('businessType')}`,
      `City / Location: ${data.get('location')}`,
      `Estimated Order Volume: ${data.get('volume')}`,
      `Additional Notes: ${data.get('notes') || '-'}`,
      '',
      'Please share the wholesale pricelist and partnership details. Thank you!'
    ];
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(fields.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    if (status) status.textContent = 'Your inquiry is ready in WhatsApp. Press Send there to submit it to DalBbang.';
  });

  const year = document.getElementById('footerYear');
  if (year) year.textContent = new Date().getFullYear();
})();