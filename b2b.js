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

  const paymentAccounts = [
    { bank: 'SeaBank', number: '901110494572', holder: 'M. Rafli Alamsyah Ratu' },
    { bank: 'blu by BCA Digital', number: '000124844392', holder: 'M. Rafli Alamsyah Ratu' }
  ];
  function paymentInstructions(orderCode, total) {
    const phone = String(cfg.whatsappNumber || '').replace(/\\D/g, '');
    const message = `Halo DalBbang, saya ingin mengirim bukti transfer untuk pesanan B2B ${orderCode}. Total: ${money(total)}.`;
    const waLink = phone
      ? `<a class="b2b-payment-whatsapp" href="https://wa.me/${phone}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">Kirim bukti transfer via WhatsApp</a>`
      : `<p class="b2b-payment-help">Kirim bukti transfer ke WhatsApp resmi DalBbang dengan mencantumkan kode pesanan ${esc(orderCode)}.</p>`;
    return `<section class="b2b-payment-box" aria-label="Instruksi pembayaran">
      <h3>Instruksi Pembayaran</h3>
      <p>Pesanan <strong>${esc(orderCode)}</strong> tercatat. Silakan transfer sebesar <strong>${money(total)}</strong> ke salah satu rekening resmi DalBbang berikut.</p>
      <div class="b2b-payment-accounts">${paymentAccounts.map(account => `<div class="b2b-payment-account"><strong>${esc(account.bank)}</strong><b>${esc(account.number)}</b><span>a.n. ${esc(account.holder)}</span></div>`).join('')}</div>
      <p class="b2b-payment-warning">Pembayaran hanya diterima melalui salah satu dari dua rekening di atas. Setelah transfer, kirim bukti pembayaran melalui WhatsApp DalBbang dan sertakan kode pesanan.</p>
      ${waLink}
      <small>Status pesanan: Menunggu Pembayaran. Pesanan diproses setelah pembayaran diverifikasi admin.</small>
    </section>`;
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
    priceRows = await request('/rest/v1/b2b_pricelist?select=product_id,sku,starter_price,plus_price,bulk_price,super_bulk_price,active&active=eq.true&order=sku.asc');
    const productById = new Map(products.map(p => [p.id,p]));
    priceRows = priceRows.filter(row => productById.has(row.product_id)).map(row => ({...row,product:productById.get(row.product_id)}));
    const tierFields=[['Starter','starter_price','5–15 pcs'],['Plus','plus_price','20–45 pcs'],['Bulk','bulk_price','50–95 pcs'],['Super Bulk','super_bulk_price','100+ pcs']];
    $('#partnerPriceList').innerHTML = priceRows.length ? `<div class="partner-tier-table"><div class="partner-tier-head"><span>Produk</span>${tierFields.map(t=>`<b>${t[0]}<small>${t[2]}</small></b>`).join('')}</div>${priceRows.map(row=>`<div class="partner-price-row"><strong>${esc(row.product.name)}</strong>${tierFields.map(t=>`<span data-tier-label="${t[0]}">${row[t[1]]==null?'—':money(row[t[1]])}</span>`).join('')}</div>`).join('')}</div>` : '<p>Pricelist belum dipublikasikan. Hubungi admin DalBbang.</p>';
    cart = {};
    $('#partnerOrderItems').innerHTML = priceRows.map(row => `
      <article class="partner-order-line">
        <div class="partner-order-product">
          <img src="./assets/products/${encodeURIComponent(row.product.image)}" alt="${esc(row.product.name)}" loading="lazy">
          <div><strong>${esc(row.product.name)}</strong><small class="tier-live-price" data-price-label="${esc(row.product_id)}">Pilih jumlah untuk melihat tier harga.</small><b class="order-line-total" data-line-total="${esc(row.product_id)}">${money(0)}</b></div>
        </div>
        <div class="quantity-stepper" aria-label="Jumlah ${esc(row.product.name)}">
          <button type="button" class="quantity-step" data-product-id="${esc(row.product_id)}" data-step="-5" aria-label="Kurangi 5 ${esc(row.product.name)}">−</button>
          <output data-quantity="${esc(row.product_id)}" aria-live="polite">0</output>
          <button type="button" class="quantity-step" data-product-id="${esc(row.product_id)}" data-step="5" aria-label="Tambah 5 ${esc(row.product.name)}">+</button>
        </div>
      </article>`).join('') || '<p>Belum ada produk dalam pricelist.</p>';
    $('#partnerOrderItems').addEventListener('click', event => {
      const button = event.target.closest('button[data-product-id][data-step]');
      if (!button) return;
      const id = button.dataset.productId;
      cart[id] = Math.max(0, Math.min(10000, Number(cart[id] || 0) + Number(button.dataset.step)));
      updateTotal();
    });
    updateTotal();
  }
  function selectedItems() {
    return priceRows.filter(row => Number(cart[row.product_id] || 0) > 0).map(row => ({product_id:row.product_id,quantity:Number(cart[row.product_id])}));
  }
  function tierFor(qty) { if(qty>=100)return ['Super Bulk','super_bulk_price']; if(qty>=50)return ['Bulk','bulk_price']; if(qty>=20)return ['Plus','plus_price']; if(qty>=5)return ['Starter','starter_price']; return ['',null]; }
  function updateTotal() {
    let total = 0, totalQty = 0;
    priceRows.forEach(row => {
      const qty = Number(cart[row.product_id] || 0), tier = tierFor(qty);
      const price = tier[1] ? Number(row[tier[1]] || 0) : 0;
      const label = $(`[data-price-label="${row.product_id}"]`);
      const quantity = $(`[data-quantity="${row.product_id}"]`);
      const lineTotal = $(`[data-line-total="${row.product_id}"]`);
      if (quantity) quantity.textContent = String(qty);
      if (label) label.textContent = qty === 0 ? 'Harga mengikuti tier berdasarkan jumlah per varian.' :
        (tier[1] && row[tier[1]] != null ? `${tier[0]} · ${money(price)} / pcs` : 'Harga tier belum tersedia.');
      if (lineTotal) lineTotal.textContent = money(qty * price);
      total += qty * price;
      totalQty += qty;
    });
    if ($('#partnerOrderTotal')) $('#partnerOrderTotal').textContent = money(total);
    if ($('#partnerOrderQuantity')) $('#partnerOrderQuantity').textContent = `${totalQty} pcs`;
  }
  async function loadOrders() {
    const rows = await request('/rest/v1/b2b_orders?select=order_code,items,total,status,created_at,admin_note&partner_user_id=eq.' + encodeURIComponent(currentUser.id) + '&order=created_at.desc&limit=30');
    $('#partnerOrders').innerHTML = rows.length ? rows.map(order => `
      <article class="partner-order-card"><strong>${esc(order.order_code || 'B2B Order')}</strong> · ${esc(order.status === 'pending_confirmation' ? 'Menunggu Pembayaran' : order.status)}
      <p>${new Date(order.created_at).toLocaleString('id-ID')} · ${money(order.total)}</p>
      <p>${(Array.isArray(order.items)?order.items:[]).map(item=>`${esc(item.name)} × ${Number(item.quantity)}`).join(' · ')}</p>
      ${order.status === 'pending_confirmation' ? paymentInstructions(order.order_code || 'B2B Order', order.total) : ''}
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
    const form = event.currentTarget;
    const items = selectedItems();
    const button = form.querySelector('button[type="submit"]');
    if (!items.length) { setStatus('partnerOrderStatus','Pilih minimal satu produk dan jumlah pesanan.',true); return; }
    for (const item of items) {
      const row=priceRows.find(p=>p.product_id===item.product_id);
      if (item.quantity < 5 || item.quantity % 5 !== 0) { setStatus('partnerOrderStatus',`${row.product.name}: jumlah harus minimal 5 pcs dan kelipatan 5.`,true); return; }
      const tier=tierFor(item.quantity); if(!row[tier[1]]) { setStatus('partnerOrderStatus',`Harga ${tier[0]} untuk ${row.product.name} belum diatur admin.`,true); return; }
    }
    const totalQty=items.reduce((sum,item)=>sum+item.quantity,0);
    if(totalQty<35){setStatus('partnerOrderStatus',`Minimum total pesanan adalah 35 pcs. Saat ini ${totalQty} pcs.`,true);return;}
    const notes = String(new FormData(form).get('notes') || '');
    button.disabled=true;
    setStatus('partnerOrderStatus','Mengirim pesanan...');
    try {
      const result = await request('/rest/v1/rpc/b2b_place_order',{method:'POST',body:{p_items:items,p_notes:notes}});
      // The RPC has committed the order. Clear the captured form safely, then show payment details.
      form.reset();
      $('#partnerOrderItems')?.querySelectorAll('input').forEach(input=>input.value='0');
      cart={}; updateTotal();
      const status = $('#partnerOrderStatus');
      if (status) {
        status.innerHTML = paymentInstructions(result.order_code, result.total);
        status.style.color = '';
      }
      // A history refresh failure must not make a successfully-created order look like a failed checkout.
      try { await loadOrders(); } catch (historyError) {
        console.warn('B2B order saved, but order history could not refresh:', historyError);
      }
    } catch(error) {
      setStatus('partnerOrderStatus',error.message,true);
    } finally {
      button.disabled=false;
    }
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
