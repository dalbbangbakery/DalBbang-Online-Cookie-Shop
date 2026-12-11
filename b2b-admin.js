(() => {
 const cfg=window.DALBBANG_CONFIG||{},products=window.DALBBANG_PRODUCTS||[];
 const $=s=>document.querySelector(s),money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
 let token=null,user=null,profile=null;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function api(path,{method='GET',body=null,prefer='return=representation'}={}) {
  const r=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+path,{method,headers:{'Content-Type':'application/json',apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+(token||cfg.supabaseAnonKey),...(method==='GET'?{}:{Prefer:prefer})},body:body?JSON.stringify(body):undefined});
  const t=await r.text();let d;try{d=t?JSON.parse(t):null}catch{d=t}if(!r.ok)throw new Error(d?.message||d?.hint||d?.details||'Request gagal ('+r.status+')');return d;
 }
 async function login(email,password){
  const r=await fetch(cfg.supabaseUrl.replace(/\/$/,'')+'/auth/v1/token?grant_type=password',{method:'POST',headers:{'Content-Type':'application/json',apikey:cfg.supabaseAnonKey},body:JSON.stringify({email,password})});
  const d=await r.json();if(!r.ok)throw new Error(d.msg||d.message||'Email atau password tidak cocok.');
  token=d.access_token;user=d.user;
  const rows=await api('/rest/v1/admin_users?select=display_name,role,active&user_id=eq.'+encodeURIComponent(user.id));
  if(!rows.length||!rows[0].active||rows[0].role!=='owner'){token=null;throw new Error('Akun ini tidak memiliki akses admin B2B.');}
  profile=rows[0];sessionStorage.setItem('dalbbang_b2b_admin',JSON.stringify({token,user,profile}));
  $('#loginView').hidden=true;$('#dashboard').hidden=false;$('#adminWelcome').textContent='Halo, '+profile.display_name+' · '+profile.role;
  await Promise.all([loadApplications(),loadPrices(),loadOrders()]);
 }
 function status(message,bad=false){$('#globalStatus').textContent=message;$('#globalStatus').style.color=bad?'#a33220':'';}
 async function loadApplications(){
  const rows=await api('/rest/v1/b2b_partners?select=*&order=created_at.desc&limit=200');
  $('#pendingCount').textContent=rows.filter(x=>x.status==='pending').length;
  $('#applicationsList').innerHTML=rows.length?rows.map(x=>`<article class="application"><div class="application-head"><div><h3>${esc(x.business_name)}</h3><div class="meta">${esc(x.contact_name)} · ${esc(x.email)}<br>WhatsApp: ${esc(x.phone)}<br>${esc(x.business_type)} · ${esc(x.city)}<br>Estimasi: ${esc(x.estimated_volume)}<br>Daftar: ${new Date(x.created_at).toLocaleString('id-ID')}</div></div><span class="status">${esc(x.status)}</span></div>${x.notes?`<p>${esc(x.notes)}</p>`:''}${x.admin_note?`<p>Catatan admin: ${esc(x.admin_note)}</p>`:''}<div class="actions">${x.status==='pending'?`<button class="approve" data-partner="${x.user_id}" data-status="approved">Approve</button><button class="reject" data-partner="${x.user_id}" data-status="rejected">Reject</button>`:''}${x.status!=='suspended'?`<button class="secondary" data-partner="${x.user_id}" data-status="suspended">Suspend</button>`:`<button class="approve" data-partner="${x.user_id}" data-status="approved">Aktifkan</button>`}</div></article>`).join(''):'<p class="empty">Belum ada pengajuan B2B.</p>';
  $('#applicationsList').querySelectorAll('[data-partner]').forEach(btn=>btn.addEventListener('click',async()=>{
   const id=btn.dataset.partner,next=btn.dataset.status;
   const note=next==='rejected'?prompt('Catatan penolakan (opsional):')||'':'';
   btn.disabled=true;
   try{await api('/rest/v1/b2b_partners?user_id=eq.'+encodeURIComponent(id),{method:'PATCH',body:{status:next,admin_note:note,approved_by:next==='approved'?user.id:null,approved_at:next==='approved'?new Date().toISOString():null,updated_at:new Date().toISOString()}});status('Status partner diperbarui.');await loadApplications();}
   catch(e){status(e.message,true);btn.disabled=false;}
  }));
 }
 async function loadPrices(){
  const skuOrder=['original-cookie','kleponmoon','lemoonie-puff','velvimoon-crush','matchijeuu','cookie-moonster','milky-moon','smores-moon','moonlight-noir','midnight-berry','moonlit-earl','cavana-krakana','nutterly-crunch','berry-harvest','tiramicoos','lilac-halaya'];
  const skuById=Object.fromEntries(skuOrder.map((id,i)=>[id,'CK'+String(i+1).padStart(3,'0')]));
  const [rows]=await Promise.all([api('/rest/v1/b2b_pricelist?select=*&order=sku.asc')]);
  const map=new Map(rows.map(x=>[x.product_id,x]));
  const ordered=[...products].sort((a,b)=>(skuById[a.id]||'ZZZ').localeCompare(skuById[b.id]||'ZZZ'));
  $('#priceEditor').innerHTML=`<div class="price-tier-head"><span>Produk / SKU internal</span><span>Starter<br><small>5–15 pcs</small></span><span>Plus<br><small>20–45 pcs</small></span><span>Bulk<br><small>50–95 pcs</small></span><span>Super Bulk<br><small>100+ pcs</small></span><span>Aktif</span></div>`+ordered.map(p=>{const row=map.get(p.id)||{};return `<div class="price-row" data-product="${esc(p.id)}" data-sku="${skuById[p.id]||''}"><div class="price-product"><strong>${esc(p.name)}</strong><small>${skuById[p.id]||'SKU belum dipetakan'} · Retail ${money(p.price)}</small></div>${['starter_price','plus_price','bulk_price','super_bulk_price'].map((field,i)=>`<label><span>${['Starter','Plus','Bulk','Super Bulk'][i]}</span><input type="number" min="0" step="500" data-field="${field}" value="${row[field]??''}" placeholder="Rp"></label>`).join('')}<label class="active-price"><input type="checkbox" data-field="active" ${row.active===false?'':'checked'}> Aktif</label></div>`}).join('')+'<div class="actions"><button id="savePrices">Simpan Pricelist</button></div>';
  $('#savePrices').addEventListener('click',async()=>{
   const button=$('#savePrices');button.disabled=true;
   try{
    const payload=[...$('#priceEditor').querySelectorAll('.price-row')].map(row=>{
     const item={product_id:row.dataset.product,sku:row.dataset.sku,active:row.querySelector('[data-field="active"]').checked,updated_at:new Date().toISOString(),updated_by:user.id};
     ['starter_price','plus_price','bulk_price','super_bulk_price'].forEach(field=>{const value=row.querySelector(`[data-field="${field}"]`).value;item[field]=value===''?null:Number(value)});
     return item;
    });
    await api('/rest/v1/b2b_pricelist?on_conflict=product_id',{method:'POST',body:payload,prefer:'resolution=merge-duplicates,return=representation'});
    status('Empat tier pricelist berhasil disimpan. Harga partner mengikuti kuantitas per varian.');
   }catch(e){status(e.message,true)}finally{button.disabled=false}
  });
 }
 async function loadOrders(){
  const rows=await api('/rest/v1/b2b_orders?select=*&order=created_at.desc&limit=200');
  $('#ordersList').innerHTML=rows.length?rows.map(x=>`<article class="order-card"><div class="application-head"><div><h3>${esc(x.order_code||'B2B Order')}</h3><div class="meta">${esc(x.business_name)} · ${esc(x.contact_name)} · ${esc(x.phone)}<br>${new Date(x.created_at).toLocaleString('id-ID')}</div></div><span class="status">${esc(x.status)}</span></div><pre>${(Array.isArray(x.items)?x.items:[]).map(i=>`${esc(i.name)} × ${i.quantity} (${esc(i.tier||'')}) @ ${money(i.unit_price)} = ${money(i.line_total)}`).join('\\n')}</pre><strong>Total: ${money(x.total)}</strong>${x.notes?`<p>Catatan partner: ${esc(x.notes)}</p>`:''}<div class="order-controls"><select data-order-status="${x.id}">${['pending_confirmation','confirmed','processing','completed','cancelled'].map(s=>`<option value="${s}" ${x.status===s?'selected':''}>${s}</option>`).join('')}</select><input data-order-note="${x.id}" placeholder="Catatan admin" value="${esc(x.admin_note||'')}"><button data-save-order="${x.id}">Simpan</button></div></article>`).join(''):'<p class="empty">Belum ada pesanan B2B.</p>';
  $('#ordersList').querySelectorAll('[data-save-order]').forEach(btn=>btn.addEventListener('click',async()=>{
   const id=btn.dataset.saveOrder;btn.disabled=true;
   try{await api('/rest/v1/b2b_orders?id=eq.'+id,{method:'PATCH',body:{status:$(`[data-order-status="${id}"]`).value,admin_note:$(`[data-order-note="${id}"]`).value,updated_at:new Date().toISOString()}});status('Status pesanan diperbarui.');await loadOrders();}
   catch(e){status(e.message,true);btn.disabled=false}
  }));
 }
 document.querySelectorAll('nav [data-tab]').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('nav [data-tab]').forEach(x=>x.classList.toggle('active',x===btn));document.querySelectorAll('.tab').forEach(x=>x.hidden=x.id!==btn.dataset.tab+'Tab')}));
 $('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const d=new FormData(e.currentTarget),b=e.currentTarget.querySelector('button');b.disabled=true;$('#loginStatus').textContent='Memeriksa akses...';try{await login(d.get('email'),d.get('password'));}catch(err){$('#loginStatus').textContent=err.message;}finally{b.disabled=false}});
 $('#logout').addEventListener('click',()=>{token=null;user=null;profile=null;sessionStorage.removeItem('dalbbang_b2b_admin');$('#dashboard').hidden=true;$('#loginView').hidden=false});
 $('#refreshApplications').addEventListener('click',()=>loadApplications().catch(e=>status(e.message,true)));
 $('#refreshPrices').addEventListener('click',()=>loadPrices().catch(e=>status(e.message,true)));
 $('#refreshOrders').addEventListener('click',()=>loadOrders().catch(e=>status(e.message,true)));
 try{const s=JSON.parse(sessionStorage.getItem('dalbbang_b2b_admin')||'null');if(s?.token&&s?.user){token=s.token;user=s.user;profile=s.profile;api('/rest/v1/admin_users?select=display_name,role,active&user_id=eq.'+encodeURIComponent(user.id)).then(rows=>{if(!rows.length||!rows[0].active||rows[0].role!=='owner')throw new Error('Session tidak valid');profile=rows[0];$('#loginView').hidden=true;$('#dashboard').hidden=false;$('#adminWelcome').textContent='Halo, '+profile.display_name+' · '+profile.role;return Promise.all([loadApplications(),loadPrices(),loadOrders()]);}).catch(()=>{sessionStorage.removeItem('dalbbang_b2b_admin');token=null;});}}catch{}
})();