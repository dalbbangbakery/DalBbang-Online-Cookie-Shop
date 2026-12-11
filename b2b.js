(() => {
  const cfg = window.DALBBANG_CONFIG || {};
  const products = Array.isArray(window.DALBBANG_PRODUCTS) ? window.DALBBANG_PRODUCTS : [];
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => 'Rp' + Number(value || 0).toLocaleString('id-ID');
  const base = String(cfg.supabaseUrl || '').replace(/\/$/, '');
  let token = null, currentUser = null, partner = null, priceRows = [], cart = {};

  async function request(path, options = {}) {
    const response = await fetch(base + path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.supabaseAnonKey,
        Authorization: 'Bearer ' + (token || cfg.supabaseAnonKey),
        ...(options.method && options.method !== 'GET' ? {'Prefer':'return=representation'} : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const raw = await response.text();
    let data; try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    if (!response.ok) throw new Error(data?.message || data?.msg || data?.hint || 'Permintaan gagal (' + response.status + ').');
    return data;
  }
  async function auth(path, body) {
    const response = await fetch(base + '/auth/v1/' + path, {
      method:'POST', headers:{'Content-Type':'application/json',apikey:cfg.supabaseAnonKey}, body:JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || 'Autentikasi gagal.');
    return data;
  }
  function setStatus(id, message, bad = false) {
    const el = $('#' + id); if (el) { el.textContent = message; el.style.color = bad ? '#a33220' : ''; }
  }

  // Public-facing catalog keeps the approved five-design page intact.
  const grid = $('#b2bProductGrid');
  const bestSellers = new Set(['cookie-moonster','lemoonie-puff','lilac-halaya','smores-moon']);
  if (grid) grid.innerHTML = products.map(product => `
    <article class="b2b-product-card">
      <img src="./assets/products/${encodeURIComponent(product.image)}" alt="${esc(product.name)}" loading="lazy">
      <div>${bestSellers.has(product.id) ? '<span class="product-label">★ BEST SELLER</span>' : ''}
        <h3>${esc(product.name)}</h3><p>${esc(product.desc)}</p>
      </div>
    </article>`).join('');

  const phone = String(cfg.whatsappNumber || '').replace(/\D/g, '');
  const phoneLabel = $('#contactPhone'), whatsappCard = $('#contactWhatsapp');
  if (phoneLabel && phone) phoneLabel.textContent = '+' + phone;
  if (whatsappCard && phone) { whatsappCard.href = `https://wa.me/${phone}?text=${encodeURIComponent('Hello DalBbang! I would like to ask about B2B partnership.')}`; whatsappCard.target='_blank'; whatsappCard.rel='noopener'; }

  $('#b2bInquiryForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('button[type="submit"]');
    const data = new FormData(form);
    const businessName = String(data.get('name') || '').trim();
    const contactName = String(data.get('contactName') || '').trim();
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    if (password.length < 8) { setStatus('b2bFormStatus','Password minimal 8 karakter.',true); return; }
    button.disabled = true; setStatus('b2bFormStatus','Mengirim pendaftaran...');
    try {
      await auth('signup', {
        email, password,
        data: {
          account_type:'b2b_partner', business_name:businessName, contact_name:contactName,
          phone:String(data.get('phone') || '').trim(), business_type:String(data.get('businessType') || ''),
          city:String(data.get('location') || '').trim(), estimated_volume:String(data.get('volume') || ''),
          notes:String(data.get('notes') || '').trim()
        }
      });
      form.reset();
      setStatus('b2bFormStatus','Pendaftaran berhasil dibuat. Periksa email untuk verifikasi jika diminta. Admin DalBbang akan meninjau pengajuan; setelah disetujui, login untuk melihat pricelist dan melakukan pemesanan.');
    } catch (error) { setStatus('b2bFormStatus',error.message,true); }
    finally { button.disabled = false; }
  });

  async function login(email,password) {
    const session = await auth('token?grant_type=password',{email,password});
    token = session.access_token; currentUser = session.user;
    const rows = await request('/rest/v1/b2b_partners?select=*&user_id=eq.' + encodeURIComponent(currentUser.id));
    if (!rows.length) { token = null; currentUser = null; throw new Error('Akun ini belum memiliki pengajuan B2B. Daftar melalui formulir partnership.'); }
    partner = rows[0];
    try { sessionStorage.setItem('dalbbang_b2b_session',JSON.stringify({access_token:token,user:currentUser})); } catch {}
    await showPartner();
  }
  async function showPartner() {
    $('#partnerLoginView').hidden = true; $('#partnerDashboard').hidden = false;
    $('#partnerWelcome').textContent = 'Welcome, ' + partner.contact_name;
    $('#partnerBusinessName').textContent = partner.business_name + ' · ' + partner.email;
    $('#partnerPending').hidden = partner.status !== 'pending';
    $('#partnerRejected').hidden = !['rejected','suspended'].includes(partner.status);
    $('#partnerApprovedArea').hidden = partner.status !== 'approved';
    if (partner.status === 'approved') {
      await loadPricelist();
      await loadOrders();
    }
  }
  async function loadPricelist() {
    priceRows = await request('/rest/v1/b2b_pricelist?select=product_id,unit_price,min_quantity,active&active=eq.true&unit_price=not.is.null&order=product_id.asc');
    const productById = new Map(products.map(p => [p.id,p]));
    priceRows = priceRows.filter(row => productById.has(row.product_id)).map(row => ({...row,product:productById.get(row.product_id)}));
    $('#partnerPriceList').innerHTML = priceRows.length ? priceRows.map(row => `
      <div class="partner-price-row"><div><strong>${esc(row.product.name)}</strong><small>Minimum ${Number(row.min_quantity)} pcs per flavor</small></div><b>${money(row.unit_price)} / pcs</b></div>`).join('') : '<p>Pricelist belum dipublikasikan. Hubungi admin DalBbang.</p>';
    cart = {};
    $('#partnerOrderItems').innerHTML = priceRows.map(row => `
      <div class="partner-order-line"><div><strong>${esc(row.product.name)}</strong><small>${money(row.unit_price)} / pcs · min. ${row.min_quantity}</small></div>
      <label><span class="sr-only">Jumlah ${esc(row.product.name)}</span><input type="number" min="0" max="10000" step="1" value="0" data-product-id="${esc(row.product_id)}" aria-label="Jumlah ${esc(row.product.name)}"></label></div>`).join('') || '<p>Belum ada produk dalam pricelist.</p>';
    $('#partnerOrderItems').querySelectorAll('input').forEach(input => input.addEventListener('input', () => { cart[input.dataset.productId] = Math.max(0,Math.floor(Number(input.value)||0)); updateTotal(); }));
    updateTotal();
  }
  function selectedItems() {
    return priceRows.filter(row => Number(cart[row.product_id] || 0) > 0).map(row => ({product_id:row.product_id,quantity:Number(cart[row.product_id])}));
  }
  function updateTotal() {
    const total = priceRows.reduce((sum,row) => sum + Number(cart[row.product_id]||0)*Number(row.unit_price),0);
    if ($('#partnerOrderTotal')) $('#partnerOrderTotal').textContent = money(total);
  }
  async function loadOrders() {
    const rows = await request('/rest/v1/b2b_orders?select=order_code,items,total,status,created_at,admin_note&partner_user_id=eq.' + encodeURIComponent(currentUser.id) + '&order=created_at.desc&limit=30');
    $('#partnerOrders').innerHTML = rows.length ? rows.map(order => `
      <article class="partner-order-card"><strong>${esc(order.order_code || 'B2B Order')}</strong> · ${esc(order.status)}
      <p>${new Date(order.created_at).toLocaleString('id-ID')} · ${money(order.total)}</p>
      <p>${(Array.isArray(order.items)?order.items:[]).map(item=>`${esc(item.name)} × ${Number(item.quantity)}`).join(' · ')}</p>
      ${order.admin_note ? `<p>Catatan DalBbang: ${esc(order.admin_note)}</p>`:''}</article>`).join('') : '<p>Belum ada pesanan B2B.</p>';
  }
  $('#partnerLoginForm')?.addEventListener('submit', async event => {
    event.preventDefault(); const form=event.currentTarget, button=form.querySelector('button');
    button.disabled=true; setStatus('partnerLoginStatus','Memeriksa akun...');
    try { const data=new FormData(form); await login(String(data.get('email')).trim(),String(data.get('password'))); setStatus('partnerLoginStatus',''); }
    catch(error) { setStatus('partnerLoginStatus',error.message,true); }
    finally { button.disabled=false; }
  });
  $('#partnerLogout')?.addEventListener('click', () => {
    token=null; currentUser=null; partner=null; priceRows=[]; cart={};
    sessionStorage.removeItem('dalbbang_b2b_session');
    $('#partnerDashboard').hidden=true; $('#partnerLoginView').hidden=false;
    $('#partnerLoginForm').reset(); setStatus('partnerLoginStatus','Kamu sudah logout.');
  });
  $('#partnerOrderForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const items=selectedItems(), button=event.currentTarget.querySelector('button[type="submit"]');
    if (!items.length) { setStatus('partnerOrderStatus','Pilih minimal satu produk dan jumlah pesanan.',true); return; }
    for (const item of items) {
      const row=priceRows.find(p=>p.product_id===item.product_id);
      if (item.quantity < Number(row.min_quantity)) { setStatus('partnerOrderStatus',`${row.product.name} minimum ${row.min_quantity} pcs.`,true); return; }
    }
    button.disabled=true; setStatus('partnerOrderStatus','Mengirim pesanan...');
    try {
      const result=await request('/rest/v1/rpc/b2b_place_order',{method:'POST',body:{p_items:items,p_notes:String(new FormData(event.currentTarget).get('notes')||'')}});
      setStatus('partnerOrderStatus',`Pesanan ${result.order_code} berhasil dikirim. Total ${money(result.total)}. Admin akan meninjau pesanan sebelum diproses.`);
      event.currentTarget.reset(); $('#partnerOrderItems').querySelectorAll('input').forEach(input=>input.value='0'); cart={}; updateTotal(); await loadOrders();
    } catch(error) { setStatus('partnerOrderStatus',error.message,true); }
    finally { button.disabled=false; }
  });

  // Restore a still-valid login from this browser tab.
  try {
    const saved=JSON.parse(sessionStorage.getItem('dalbbang_b2b_session')||'null');
    if (saved?.access_token && saved?.user?.id) {
      token=saved.access_token; currentUser=saved.user;
      request('/rest/v1/b2b_partners?select=*&user_id=eq.'+encodeURIComponent(currentUser.id))
        .then(rows=>{if(!rows.length)throw new Error('No partner profile');partner=rows[0];return showPartner();})
        .catch(()=>{sessionStorage.removeItem('dalbbang_b2b_session');token=null;currentUser=null;});
    }
  } catch {}

  const year = $('#footerYear'); if (year) year.textContent = new Date().getFullYear();
})();
