const cfg=window.DALBBANG_CONFIG||{};const $=s=>document.querySelector(s);let accessToken=null,user=null,adminProfile=null,showArchivedOrders=false;
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
async function api(path,{method="GET",body=null,headers={}}={}){const res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+path,{method,headers:{"Content-Type":"application/json","apikey":cfg.supabaseAnonKey,"Authorization":"Bearer "+(accessToken||cfg.supabaseAnonKey),...(method==="GET"?{"Prefer":"count=exact"}:{"Prefer":"return=representation"}),...headers},body:body?JSON.stringify(body):undefined});const txt=await res.text();let data;try{data=txt?JSON.parse(txt):null}catch{data=txt}if(!res.ok)throw new Error(data?.message||data?.hint||data?.details||"Permintaan gagal ("+res.status+")");return data}
function showMessage(msg,kind=""){const el=$("#dashboardMessage");el.textContent=msg;el.className="message "+kind}
async function signIn(email,password){const res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+"/auth/v1/token?grant_type=password",{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.supabaseAnonKey},body:JSON.stringify({email,password})});const data=await res.json();if(!res.ok)throw new Error(data.msg||data.message||"Email atau password tidak cocok.");accessToken=data.access_token;user=data.user;const rows=await api("/rest/v1/admin_users?select=display_name,role,active&user_id=eq."+encodeURIComponent(user.id));if(!rows?.length||!rows[0].active)throw new Error("Akun ini belum diberi akses Dashboard DalBbang. Hubungi pemilik.");adminProfile=rows[0];sessionStorage.setItem("dalbbang_admin_session",JSON.stringify({accessToken,user,adminProfile}));}
function signOut(){accessToken=null;user=null;adminProfile=null;sessionStorage.removeItem("dalbbang_admin_session");try{localStorage.removeItem("dalbbang_moonbbies_session")}catch(e){}$("#dashboardView").hidden=true;$("#loginView").hidden=false}

async function loadCommandCenter(){
 const sales=$("#ccSalesChart"),alerts=$("#ccInventoryAlerts"),tops=$("#ccTopProducts"),attention=$("#ccAttention");
 try{
  const range=Number($("#ccSalesRange")?.value||7);
  const [orders,products]=await Promise.all([
   api("/rest/v1/orders?select=id,order_code,created_at,order_status,payment_status,total,items&order=created_at.desc&limit=500"),
   api("/rest/v1/products?select=id,name,unit_price,stock,active,low_stock_threshold&order=name.asc")
  ]);
  const verified=orders.filter(o=>o.payment_status==="verified");
  $("#ccOrders").textContent=orders.length.toLocaleString("id-ID");
  $("#ccRevenue").textContent=rupiah(verified.reduce((s,o)=>s+Number(o.total||0),0));
  $("#ccPendingPayments").textContent=orders.filter(o=>["unpaid","pending_verification"].includes(o.payment_status)).length.toLocaleString("id-ID");
  $("#ccPendingOrders").textContent=orders.filter(o=>o.order_status==="pending_confirmation").length.toLocaleString("id-ID");
  const now=new Date(),first=new Date(now);first.setHours(0,0,0,0);first.setDate(first.getDate()-(range-1));
  const daily=Array.from({length:range},(_,i)=>{const d=new Date(first);d.setDate(first.getDate()+i);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;return {key,date:d,total:0}});
  const byDay=new Map(daily.map(x=>[x.key,x]));
  verified.forEach(o=>{const d=new Date(o.created_at);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;if(byDay.has(key))byDay.get(key).total+=Number(o.total||0)});
  const max=Math.max(1,...daily.map(x=>x.total));
  sales.innerHTML=`<div class="cc-chart cc-chart-range">${daily.map((x,i)=>`<div class="cc-bar-col"><div class="cc-bar-value">${x.total?rupiah(x.total):"—"}</div><div class="cc-bar-track"><div class="cc-bar" style="height:${Math.max(2,x.total/max*100)}%"></div></div><small>${range===7?x.date.toLocaleDateString("id-ID",{weekday:"short"}):i%Math.ceil(range/10)===0?x.date.toLocaleDateString("id-ID",{day:"2-digit",month:"short"}):""}</small></div>`).join("")}</div><p class="cc-period-note">Periode ${first.toLocaleDateString("id-ID")} – ${now.toLocaleDateString("id-ID")}. Data berdasarkan maksimal 500 pesanan terbaru.</p>`;
  const low=products.filter(p=>p.active&&p.stock!==null&&Number.isFinite(Number(p.stock))&&Number(p.stock)<=Number(p.low_stock_threshold??5)).sort((a,b)=>Number(a.stock)-Number(b.stock));
  const out=low.filter(p=>Number(p.stock)<=0),critical=low.filter(p=>Number(p.stock)>0);
  alerts.innerHTML=low.length?`<div class="cc-alert-summary"><b>${out.length} habis</b><b>${critical.length} stok menipis</b></div>`+low.map(p=>`<div class="cc-list-row"><b>${recapEsc(p.name)}</b><span class="${Number(p.stock)<=0?"cc-danger":"cc-warning"}">${Number(p.stock)<=0?"Habis":`Sisa ${Number(p.stock)}`}</span></div>`).join(""):'<p class="muted">Tidak ada stok rendah. Mantap!</p>';
  const counts={};
  verified.forEach(o=>recapItems(o).forEach(i=>{const n=String(i.name||i.id||"Produk");counts[n]=(counts[n]||0)+Number(i.quantity||0)}));
  const best=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5);
  tops.innerHTML=best.length?best.map(([n,q],i)=>`<div class="cc-list-row"><b>${i+1}. ${recapEsc(n)}</b><strong>${q} unit</strong></div>`).join(""):'<p class="muted">Belum ada penjualan terverifikasi.</p>';
  const pending=orders.filter(o=>o.order_status==="pending_confirmation").length,pay=orders.filter(o=>["unpaid","pending_verification"].includes(o.payment_status)).length;
  attention.innerHTML=`<div class="cc-list-row"><b>Menunggu konfirmasi pesanan</b><strong>${pending}</strong></div><div class="cc-list-row"><b>Menunggu pembayaran</b><strong>${pay}</strong></div><div class="cc-list-row"><b>Stok rendah / habis</b><strong>${low.length}</strong></div>`;
 }catch(e){[sales,alerts,tops,attention].forEach(el=>el.innerHTML=`<p class="message">${recapEsc(e.message)}</p>`);showMessage("Command Center gagal dimuat: "+e.message,"error");}
}

async function openDashboard(){if($("#staffNavOption"))$("#staffNavOption").hidden=adminProfile?.role!=="owner";if($("#giftsNavOption"))$("#giftsNavOption").hidden=adminProfile?.role!=="owner";if($("#eventsNavOption"))$("#eventsNavOption").hidden=adminProfile?.role!=="owner";$("#loginView").hidden=true;$("#dashboardView").hidden=false;$("#welcomeName").textContent="Halo, "+adminProfile.display_name+" · "+adminProfile.role;await loadModuleAccess();const permitted=adminProfile?.role==="owner"?["overview","orders","stock","vouchers","members","recap","community","reviews","moonshop","mail"]:Object.keys(modulePermissionMap).filter(k=>moduleAccess[k]);if(adminProfile?.role==="owner")permitted.push("gifts","events");const first=permitted[0]||"overview";await Promise.all([moduleAccess.orders||adminProfile?.role==="owner"?loadOrders():Promise.resolve(),moduleAccess.stock||adminProfile?.role==="owner"?Promise.all([loadProducts(),loadInventoryHistory()]):Promise.resolve(),moduleAccess.vouchers||adminProfile?.role==="owner"?loadVouchers():Promise.resolve(),moduleAccess.members||adminProfile?.role==="owner"?loadMembers():Promise.resolve()]);$("#managementSelect").value=first;switchManagementTab(first);}
function fmtDate(s){if(!s)return "—";return new Date(s).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})}
function statusLabel(s){return ({pending_confirmation:"Menunggu konfirmasi",confirmed:"Dikonfirmasi",rejected:"Ditolak",completed:"Selesai",unpaid:"Belum dibayar",pending_verification:"Menunggu verifikasi",verified:"Terverifikasi"})[s]||s}
async function canManageShipping(){
 if(adminProfile?.role==="owner")return true;
 try{return await api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:"shipping.manage"}})===true;}catch{return false;}
}
async function loadOrders(){
 const list=$("#ordersList");list.innerHTML='<p class="muted">Memuat pesanan...</p>';
 try{
  let rows;const archiveFilter=showArchivedOrders?"&archived_at=not.is.null":"&archived_at=is.null";
  try{rows=await api("/rest/v1/orders?select=*&order=created_at.desc&limit=200"+archiveFilter);}
  catch(primaryError){if(/archived_at|column .* does not exist|schema cache/i.test(primaryError.message)){rows=await api("/rest/v1/orders?select=*&order=created_at.desc&limit=200");showMessage("Kolom arsip belum tersedia. Pesanan ditampilkan tanpa filter arsip; jalankan migration v2.3.3.","error");}else throw primaryError;}
  const canShip=await canManageShipping();
  $("#pendingCount").textContent=rows.filter(x=>x.order_status==="pending_confirmation").length;
  $("#paymentCount").textContent=rows.filter(x=>["unpaid","pending_verification"].includes(x.payment_status)).length;
  $("#totalCount").textContent=rows.length;
  list.innerHTML=rows.length?rows.map(o=>{
   let items=[];try{items=Array.isArray(o.items)?o.items:JSON.parse(o.items)}catch{}
   const names=items.map(i=>(i.name||i.id)+" × "+i.quantity).join(" · ");
   const shipStatus=o.shipping_status||"pending_shipment";
   const shippingBlock=o.fulfillment_type==="out_of_town"?`<div class="shipping-admin">
    <div class="shipping-admin-heading"><b>Pengiriman luar kota</b><span class="pill ${shipStatus==="delivered"?"green":""}">${escAdmin(shippingStatusLabel(shipStatus))}</span></div>
    <div class="shipping-admin-meta">${o.shipping_carrier?escAdmin(shippingCarrierLabel(o.shipping_carrier)):"Kurir belum dipilih"}${o.tracking_number?" · Resi: <strong>"+escAdmin(o.tracking_number)+"</strong>": " · Belum ada nomor resi"}</div>
    ${canShip?`<div class="shipping-form">
      <label>Kurir<select data-shipping-carrier="${o.id}"><option value="jnt" ${o.shipping_carrier==="jnt"?"selected":""}>J&T Express</option><option value="shopee" ${o.shipping_carrier==="shopee"?"selected":""}>Shopee Express</option></select></label>
      <label>Nomor resi / AWB<input data-tracking-number="${o.id}" maxlength="100" value="${escAdmin(o.tracking_number||"")}" placeholder="Masukkan nomor resi"></label>
      <button class="secondary" data-save-shipping="${o.id}">Simpan resi</button>
    </div>`:""}
    ${o.tracking_url?`<a class="shipping-track-link" href="${escAdmin(o.tracking_url)}" target="_blank" rel="noopener">Buka halaman tracking ↗</a>`:""}
    ${o.shipping_last_checked_at?`<small class="muted">Pembaruan terakhir: ${fmtDate(o.shipping_last_checked_at)}</small>`:""}
   </div>`:"";
   return `<article class="order-card"><div class="order-top"><div><div class="order-code">${escAdmin(o.order_code)}</div><small>${fmtDate(o.created_at)}</small></div><div><span class="pill ${o.order_status==="confirmed"?"green":o.order_status==="rejected"?"red":""}">${statusLabel(o.order_status)}</span></div></div><div class="order-meta"><b>${escAdmin(o.customer_name)}</b> · ${escAdmin(o.customer_phone)}<br>Tanggal pesanan: ${escAdmin(o.scheduled_date||"—")}<br>${escAdmin(o.fulfillment_type||"—")} ${o.shipping_carrier?"· "+escAdmin(o.shipping_carrier):""}<br>${escAdmin(o.customer_address||"Alamat tidak diperlukan (pickup)")}<br>Pembayaran: ${escAdmin(o.payment_method?.toUpperCase()||"QRIS")} · ${statusLabel(o.payment_status)}</div><div class="order-items">${escAdmin(names||"Detail produk tidak tersedia")}</div><div class="order-total">${money(o.total)}</div>${shippingBlock}<div class="order-actions">${o.order_status==="pending_confirmation"?`<button class="confirm" data-confirm="${o.id}">Konfirmasi & kurangi stok</button><button data-reject="${o.id}">Tolak pesanan</button>`:""}${o.payment_method==="qris"&&o.payment_status!=="verified"?`<button class="verify" data-payment="${o.id}" data-value="verified">Tandai QRIS lunas</button>`:""}${o.payment_method==="cash"&&o.payment_status!=="verified"?`<button class="verify" data-payment="${o.id}" data-value="verified">Tandai cash diterima</button>`:""}${o.payment_status==="verified"?'<span class="pill green">Pembayaran beres</span>':""}${o.order_status==="confirmed"?`<button data-complete="${o.id}">Tandai selesai</button>`:""}${o.archived_at?`<button data-restore-order="${o.id}">Pulihkan dari arsip</button>${adminProfile?.role==="owner"?`<button class="danger" data-delete-permanent="${o.id}" data-code="${escAdmin(o.order_code)}">Hapus Permanen</button>`:""}`:`<button data-archive-order="${o.id}">Arsipkan pesanan</button>`}</div></article>`;
  }).join(""):'<p class="muted">Belum ada pesanan.</p>';
 }catch(e){list.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
function shippingCarrierLabel(v){return ({jnt:"J&T Express",shopee:"Shopee Express"})[v]||v||"—";}
function shippingStatusLabel(v){return ({pending_shipment:"Menunggu resi",ready_to_ship:"Siap dikirim",shipped:"Telah dikirim",in_transit:"Dalam perjalanan",out_for_delivery:"Sedang diantar",delivered:"Terkirim",failed:"Pengiriman bermasalah",returned:"Dikembalikan"})[v]||v||"Menunggu resi";}
async function loadProducts(){
 const list=$("#productsList");
 list.innerHTML='<p class="muted">Memuat inventaris...</p>';
 try{
  const rows=await api("/rest/v1/products?select=id,name,unit_price,stock,active,low_stock_threshold&order=name.asc");
  const canUpdate=adminProfile?.role==="owner"||await api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:"inventory.update"}})===true;
  const tracked=rows.filter(p=>p.active&&p.stock!==null);
  const low=tracked.filter(p=>Number(p.stock)>0&&Number(p.stock)<=Number(p.low_stock_threshold??5));
  const out=tracked.filter(p=>Number(p.stock)<=0);
  $("#inventorySummary").innerHTML=`<article><small>Produk aktif</small><b>${rows.filter(p=>p.active).length}</b></article><article><small>Total stok terpantau</small><b>${tracked.reduce((n,p)=>n+Number(p.stock||0),0)} pcs</b></article><article><small>Stok menipis</small><b>${low.length}</b></article><article><small>Stok habis</small><b>${out.length}</b></article>`;
  list.innerHTML=rows.map(p=>{
   const stock=p.stock===null?null:Number(p.stock);
   const threshold=Number(p.low_stock_threshold??5);
   const status=stock===null?"Belum dilacak":stock<=0?"Habis":stock<=threshold?"Menipis":"Aman";
   const statusClass=stock===null?"muted":stock<=0?"red":stock<=threshold?"orange":"green";
   return `<article class="product-row inventory-product" data-inventory-product="${escAdmin(p.id)}">
    <div class="inventory-product-head"><div><b>${escAdmin(p.name)}</b><small>${money(p.unit_price)} · ${p.active?"Aktif":"Nonaktif"}${p.id==="frosty-choco"?" · Seasonal · Voucher excluded":""}</small></div><span class="pill ${statusClass}">${status}</span></div>
    <div class="inventory-stats"><div><small>Stok tersedia</small><strong>${stock===null?"Tidak dibatasi":stock+" pcs"}</strong></div>
    <label><small>Batas minimum</small><input type="number" min="0" step="1" data-threshold="${escAdmin(p.id)}" value="${threshold}" ${canUpdate?"":"disabled"}></label></div>
    ${canUpdate?`<div class="inventory-actions">
     <label><small>Jenis perubahan</small><select data-movement-type="${escAdmin(p.id)}"><option value="stock_in">Stok masuk</option><option value="stock_out">Stok keluar</option><option value="adjustment">Penyesuaian (+/-)</option></select></label>
     <label><small>Jumlah</small><input type="number" step="1" data-movement-qty="${escAdmin(p.id)}" placeholder="Contoh: 10" required></label>
     <label class="inventory-reason"><small>Alasan</small><input type="text" maxlength="180" data-movement-reason="${escAdmin(p.id)}" placeholder="Contoh: Produksi batch baru"></label>
    </div>
    <div class="inventory-footer"><button type="button" data-save-movement="${escAdmin(p.id)}">Simpan perubahan stok</button><button type="button" class="secondary" data-save-threshold="${escAdmin(p.id)}">Simpan batas minimum</button></div>`:""}
   </article>`;
  }).join("")||'<p class="muted">Belum ada produk.</p>';
 }catch(e){list.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}

async function loadInventoryHistory(){
 const el=$("#inventoryHistoryList");if(!el)return;
 el.innerHTML='<p class="muted">Memuat riwayat...</p>';
 try{
  const rows=await api("/rest/v1/inventory_movements?select=id,product_id,movement_type,quantity_delta,stock_before,stock_after,reason,reference_type,reference_id,created_by,created_at&order=created_at.desc&limit=100");
  const labels={stock_in:"Stok masuk",stock_out:"Stok keluar",adjustment:"Penyesuaian",sale:"Pesanan"};
  el.innerHTML=rows.length?`<div class="inventory-history">${rows.map(x=>`<article class="inventory-history-row"><div><b>${escAdmin(labels[x.movement_type]||x.movement_type)} · ${escAdmin(x.product_id)}</b><small>${escAdmin(x.reason||"—")} · ${new Date(x.created_at).toLocaleString("id-ID")}</small></div><strong class="${Number(x.quantity_delta)>0?"green":"red"}">${Number(x.quantity_delta)>0?"+":""}${x.quantity_delta} pcs</strong><small>${x.stock_before??"—"} → ${x.stock_after}</small></article>`).join("")}</div>`:'<p class="muted">Belum ada riwayat perubahan stok.</p>';
 }catch(e){el.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}

// Monthly business recap. Revenue is counted only for orders with verified payment.
let recapRows=[],recapMonthKey="";
const recapEsc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function currentMonthKey(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
function rupiah(n){return "Rp"+Number(n||0).toLocaleString("id-ID");}
function recapItems(row){let v=row.items;try{if(typeof v==="string")v=JSON.parse(v);}catch{v=[];}return Array.isArray(v)?v:[];}
async function fetchMonthOrders(monthKey){
  const [year,month]=monthKey.split("-").map(Number);
  if(!year||!month||month<1||month>12)throw new Error("Pilih bulan rekapan yang valid.");
  const start=new Date(Date.UTC(year,month-1,1,-7)).toISOString();
  const end=new Date(Date.UTC(year,month,1,-7)).toISOString();
  const base="/rest/v1/orders?select=id,order_code,created_at,order_status,payment_status,total,items,fulfillment_type,shipping_carrier"
    +"&created_at=gte."+encodeURIComponent(start)
    +"&created_at=lt."+encodeURIComponent(end)
    +"&order=created_at.asc,id.asc";
  const all=[];let offset=0,pageSize=1000;
  while(true){
    const page=await api(base,{headers:{"Range":offset+"-"+(offset+pageSize-1)}});
    if(!Array.isArray(page))throw new Error("Format data pesanan tidak sesuai.");
    all.push(...page);
    if(page.length<pageSize)break;
    offset+=pageSize;
  }
  return all;
}
function renderRecap(rows,monthKey){
  const paid=rows.filter(o=>o.payment_status==="verified");
  const pending=rows.filter(o=>["unpaid","pending_verification"].includes(o.payment_status));
  const rejected=rows.filter(o=>o.order_status==="rejected"||o.payment_status==="rejected");
  const revenue=paid.reduce((s,o)=>s+Number(o.total||0),0);
  const avg=paid.length?Math.round(revenue/paid.length):0;
  $("#recapSummary").innerHTML=[
    ["Total pesanan",rows.length.toLocaleString("id-ID"),"Semua pesanan pada bulan ini"],
    ["Omzet terverifikasi",rupiah(revenue),"Hanya pembayaran berstatus terverifikasi"],
    ["Pesanan dibayar",paid.length.toLocaleString("id-ID"),"Pembayaran sudah diverifikasi"],
    ["Rata-rata transaksi",rupiah(avg),"Omzet terverifikasi ÷ pesanan dibayar"],
    ["Menunggu pembayaran",pending.length.toLocaleString("id-ID"),"Belum lunas / menunggu verifikasi"],
    ["Ditolak",rejected.length.toLocaleString("id-ID"),"Pesanan atau pembayaran ditolak"]
  ].map(([label,value,note])=>`<article><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`).join("");

  const productTotals=new Map(),fulfillmentTotals=new Map(),dailyTotals=new Map();
  for(const o of paid){
    const date=new Date(o.created_at).toLocaleDateString("sv-SE",{timeZone:"Asia/Jakarta"});
    dailyTotals.set(date,(dailyTotals.get(date)||0)+Number(o.total||0));
    const fulfillment=o.fulfillment_type==="out_of_town"?"Luar kota":o.fulfillment_type==="pickup"?"Pickup":"Delivery lokal";
    fulfillmentTotals.set(fulfillment,(fulfillmentTotals.get(fulfillment)||0)+1);
    for(const item of recapItems(o)){
      const name=item.name||item.product_name||item.id||"Produk";
      const qty=Math.max(0,Number(item.quantity||0));
      productTotals.set(String(name),(productTotals.get(String(name))||0)+qty);
    }
  }
  const topProducts=[...productTotals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8);
  $("#recapTopProducts").innerHTML=topProducts.length?topProducts.map(([name,qty],i)=>`<div class="recap-rank"><b>${i+1}. ${recapEsc(name)}</b><strong>${qty.toLocaleString("id-ID")} pcs</strong></div>`).join(""):'<p class="muted">Belum ada produk terjual dengan pembayaran terverifikasi.</p>';
  const fulfillment=[...fulfillmentTotals.entries()].sort((a,b)=>b[1]-a[1]);
  $("#recapFulfillment").innerHTML=fulfillment.length?fulfillment.map(([name,count])=>`<div class="recap-rank"><b>${recapEsc(name)}</b><strong>${count} pesanan</strong></div>`).join(""):'<p class="muted">Belum ada pengiriman terverifikasi.</p>';

  const days=Object.entries(dailyTotals).sort((a,b)=>a[0].localeCompare(b[0]));
  const max=Math.max(1,...days.map(x=>x[1]));
  $("#recapDaily").innerHTML=days.length?days.map(([date,value])=>`<div class="recap-day"><span>${new Date(date+"T12:00:00+07:00").toLocaleDateString("id-ID",{day:"2-digit",month:"short",timeZone:"Asia/Jakarta"})}</span><div class="recap-bar-track"><i style="width:${Math.max(2,value/max*100)}%"></i></div><b>${rupiah(value)}</b></div>`).join(""):'<p class="muted">Belum ada omzet terverifikasi pada bulan ini.</p>';
  $("#recapFootnote").textContent=`Periode ${monthKey}. Omzet, produk terlaris, tren harian, dan metode penerimaan dihitung dari pesanan dengan payment_status = verified. Pesanan arsip tetap ikut dihitung agar rekapan historis tidak berubah.`;
  $("#exportRecap").disabled=rows.length===0;
}
async function loadRecap(){
  const input=$("#recapMonth");if(!input)return;
  if(!input.value)input.value=currentMonthKey();
  const monthKey=input.value,button=$("#loadRecap");
  button.disabled=true;$("#recapSummary").innerHTML='<p class="muted">Menghitung rekapan...</p>';
  try{
    recapRows=await fetchMonthOrders(monthKey);recapMonthKey=monthKey;renderRecap(recapRows,monthKey);
    $("#recapStatus").textContent=`${recapRows.length.toLocaleString("id-ID")} pesanan ditemukan.`;
  }catch(e){$("#recapSummary").innerHTML=`<p class="message error">${recapEsc(e.message)}</p>`;$("#recapStatus").textContent="Rekapan gagal dimuat.";}
  finally{button.disabled=false;}
}
function exportRecapCsv(){
  if(!recapRows.length)return;
  const paid=recapRows.filter(o=>o.payment_status==="verified");
  const revenue=paid.reduce((s,o)=>s+Number(o.total||0),0);
  const lines=[["Periode",recapMonthKey],["Total pesanan",recapRows.length],["Pesanan dibayar",paid.length],["Omzet terverifikasi",revenue],[],["Order ID","Tanggal","Status pesanan","Status pembayaran","Metode penerimaan","Kurir","Total"]];
  for(const o of recapRows)lines.push([o.order_code,o.created_at,o.order_status,o.payment_status,o.fulfillment_type,o.shipping_carrier,Number(o.total||0)]);
  const csv=lines.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`DalBbang-Rekapan-${recapMonthKey}.csv`;a.click();URL.revokeObjectURL(url);
}
$("#loadRecap").addEventListener("click",loadRecap);
$("#recapMonth").value=currentMonthKey();
$("#exportRecap").addEventListener("click",exportRecapCsv);

$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;b.textContent="Memeriksa...";$("#loginMessage").textContent="";try{const d=new FormData(e.currentTarget);await signIn(d.get("email"),d.get("password"));await openDashboard()}catch(err){$("#loginMessage").textContent=err.message;signOut()}finally{b.disabled=false;b.textContent="Masuk ke dashboard"}});
$("#logoutButton").addEventListener("click",signOut);$("#refreshOrders").addEventListener("click",loadOrders);$("#refreshProducts").addEventListener("click",()=>Promise.all([loadProducts(),loadInventoryHistory()]));$("#refreshInventoryHistory")?.addEventListener("click",loadInventoryHistory);$("#refreshVouchers").addEventListener("click",loadVouchers);$("#refreshMembers").addEventListener("click",loadMembers);$("#refreshCommunity").addEventListener("click",loadCommunityModeration);$("#refreshProductReviews")?.addEventListener("click",loadProductReviews);$("#refreshMoonRedemptions")?.addEventListener("click",loadMoonRedemptions);
const modulePermissionMap={overview:"dashboard.view",orders:"orders.view",stock:"inventory.view",vouchers:"vouchers.view",members:"members.view",recap:"reports.view",community:"community.view",reviews:"reviews.moderate",moonshop:"moonshop.manage",mail:"mail.view"};
let moduleAccess={};
async function loadModuleAccess(){
 if(adminProfile?.role==="owner"){moduleAccess=Object.fromEntries(Object.keys(modulePermissionMap).map(k=>[k,true]));return;}
 moduleAccess={};
 await Promise.all(Object.entries(modulePermissionMap).map(async([tab,key])=>{
  try{const allowed=await api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:key}});moduleAccess[tab]=allowed===true;}catch{moduleAccess[tab]=false;}
 }));
 document.querySelectorAll("#managementSelect option").forEach(opt=>{
  if(opt.value==="staff"){opt.hidden=true;return;}
  if(modulePermissionMap[opt.value])opt.hidden=!moduleAccess[opt.value];
 });
 document.querySelectorAll("[data-go-tab]").forEach(btn=>{btn.hidden=!moduleAccess[btn.dataset.goTab];});
}
function switchManagementTab(tab){
 if(adminProfile?.role!=="owner"&&modulePermissionMap[tab]&&!moduleAccess[tab]){showMessage("Akun Staff belum memiliki permission untuk modul ini.","error");const fallback=Object.keys(modulePermissionMap).find(k=>moduleAccess[k])||"overview";$("#managementSelect").value=fallback;tab=fallback;}
 if(tab==="gifts"&&adminProfile?.role!=="owner"){showMessage("Hanya Owner yang dapat mengirim gift.","error");$("#managementSelect").value="overview";tab="overview";} if(tab==="events"&&adminProfile?.role!=="owner"){showMessage("Hanya Owner yang dapat mengelola Event Spotlight.","error");$("#managementSelect").value="overview";tab="overview";} if(tab==="staff"&&adminProfile?.role!=="owner"){showMessage("Hanya Owner yang dapat mengakses Staff & Permissions.","error");$("#managementSelect").value="overview";tab="overview";}
 ["overview","orders","stock","vouchers","members","recap","community","reviews","moonshop","mail","gifts","staff","events"].forEach(name=>{const panel=$("#"+name+"Tab");if(panel)panel.hidden=tab!==name;});
 if(tab==="recap")loadRecap();
 if(tab==="community")loadCommunityModeration();
 if(tab==="reviews")loadProductReviews();
 if(tab==="moonshop")loadMoonRedemptions();
 if(tab==="mail")loadMailCenter(); if(tab==="gifts")loadGiftCenter(); if(tab==="events")loadEvents();
 if(tab==="staff"){loadStaffPermissions();loadAuditActivity();}
 if(tab==="overview")loadCommandCenter();
}
$("#managementSelect").addEventListener("change",e=>switchManagementTab(e.target.value));
document.querySelectorAll("[data-go-tab]").forEach(b=>b.addEventListener("click",()=>{const tab=b.dataset.goTab;$("#managementSelect").value=tab;switchManagementTab(tab)}));
$("#refreshOverview").addEventListener("click",loadCommandCenter);
$("#ccSalesRange")?.addEventListener("change",loadCommandCenter);
$("#ordersList").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;try{b.disabled=true;if(b.dataset.saveShipping){
 const orderId=Number(b.dataset.saveShipping);
 const carrier=$(`[data-shipping-carrier="${orderId}"]`)?.value;
 const tracking=($(`[data-tracking-number="${orderId}"]`)?.value||"").trim();
 if(!carrier||!tracking)throw new Error("Pilih kurir dan masukkan nomor resi terlebih dahulu.");
 const result=await api("/rest/v1/rpc/admin_set_order_shipping",{method:"POST",body:{p_order_id:orderId,p_carrier:carrier,p_tracking_number:tracking}});
 showMessage(result?.message||"Nomor resi berhasil disimpan.","success");await loadOrders();
 }else if(b.dataset.confirm){const r=await api("/rest/v1/rpc/admin_confirm_order",{method:"POST",body:{p_order_id:Number(b.dataset.confirm)}});showMessage(r.message||"Pesanan dikonfirmasi.","success");await Promise.all([loadOrders(),loadProducts(),loadVouchers(),loadMembers()]);}else if(b.dataset.reject){await api("/rest/v1/orders?id=eq."+b.dataset.reject,{method:"PATCH",body:{order_status:"rejected"}});showMessage("Pesanan ditolak.");await loadOrders();}else if(b.dataset.payment){await api("/rest/v1/orders?id=eq."+b.dataset.payment,{method:"PATCH",body:{payment_status:b.dataset.value,payment_updated_at:new Date().toISOString()}});showMessage("Status pembayaran diperbarui.");await loadOrders();}else if(b.dataset.complete){await api("/rest/v1/orders?id=eq."+b.dataset.complete,{method:"PATCH",body:{order_status:"completed"}});showMessage("Pesanan ditandai selesai.");await loadOrders();}else if(b.dataset.archiveOrder){if(!confirm("Arsipkan pesanan ini? Data tidak dihapus permanen dan dapat dipulihkan."))return;await api("/rest/v1/orders?id=eq."+b.dataset.archiveOrder,{method:"PATCH",body:{archived_at:new Date().toISOString(),archived_by:user.id}});showMessage("Pesanan dipindahkan ke arsip.");await loadOrders();}else if(b.dataset.restoreOrder){await api("/rest/v1/orders?id=eq."+b.dataset.restoreOrder,{method:"PATCH",body:{archived_at:null,archived_by:null}});showMessage("Pesanan dipulihkan.");await loadOrders();}else if(b.dataset.deletePermanent){if(!showArchivedOrders)throw new Error("Buka tampilan arsip untuk menghapus pesanan.");if(adminProfile?.role!=="owner")throw new Error("Hanya Owner yang dapat menghapus pesanan permanen.");const code=b.dataset.code||("ID "+b.dataset.deletePermanent);if(!confirm("HAPUS PERMANEN "+code+"? Pesanan akan dihapus dari database dan tidak lagi masuk rekapan. Tindakan ini tidak dapat dibatalkan."))return;const result=await api("/rest/v1/rpc/owner_permanently_delete_archived_order",{method:"POST",body:{p_order_id:Number(b.dataset.deletePermanent)}});showMessage(result?.message||("Pesanan "+code+" berhasil dihapus permanen."),"success");await Promise.all([loadOrders(),loadRecap()]);}}catch(err){showMessage(err.message,"error");}finally{b.disabled=false;}});
$("#productsList").addEventListener("click",async e=>{
 const movementButton=e.target.closest("[data-save-movement]");
 const thresholdButton=e.target.closest("[data-save-threshold]");
 if(!movementButton&&!thresholdButton)return;
 const id=(movementButton||thresholdButton).dataset.saveMovement||(movementButton||thresholdButton).dataset.saveThreshold;
 const button=movementButton||thresholdButton;
 button.disabled=true;
 try{
  if(movementButton){
   const type=$(`[data-movement-type="${CSS.escape(id)}"]`).value;
   const raw=$(`[data-movement-qty="${CSS.escape(id)}"]`).value.trim();
   const reason=$(`[data-movement-reason="${CSS.escape(id)}"]`).value.trim();
   const qty=Number(raw);
   if(!raw||!Number.isInteger(qty)||qty===0){throw new Error("Jumlah harus bilangan bulat dan tidak boleh nol.");}
   if(type!=="adjustment"&&qty<1){throw new Error("Masukkan jumlah positif untuk stok masuk/keluar.");}
   if(!reason){throw new Error("Alasan perubahan stok wajib diisi.");}
   const result=await api("/rest/v1/rpc/admin_record_inventory_movement",{method:"POST",body:{p_product_id:id,p_movement_type:type,p_quantity:qty,p_reason:reason}});
   showMessage(result.message||"Perubahan stok berhasil disimpan.","success");
  }else{
   const raw=$(`[data-threshold="${CSS.escape(id)}"]`).value.trim();
   if(!raw||!Number.isInteger(Number(raw))||Number(raw)<0)throw new Error("Batas minimum harus angka bulat 0 atau lebih.");
   await api("/rest/v1/rpc/admin_set_product_low_stock_threshold",{method:"POST",body:{p_product_id:id,p_threshold:Number(raw)}});
   showMessage("Batas minimum stok berhasil diperbarui.","success");
  }
  await loadProducts();
 }catch(err){showMessage(err.message,"error");}
 finally{button.disabled=false;}
});
try{
  const saved=JSON.parse(sessionStorage.getItem("dalbbang_admin_session")||"null");
  const member=JSON.parse(localStorage.getItem("dalbbang_moonbbies_session")||"null");
  const session=saved||(member?.access_token?{accessToken:member.access_token,user:member.user}:null);
  if(session?.accessToken){
    accessToken=session.accessToken;user=session.user;
    if(session.adminProfile){adminProfile=session.adminProfile;openDashboard().catch(signOut);}
    else api("/rest/v1/admin_users?select=display_name,role,active&user_id=eq."+encodeURIComponent(user.id))
      .then(rows=>{if(!rows?.length||!rows[0].active)throw new Error("Akun ini tidak memiliki akses admin.");adminProfile=rows[0];sessionStorage.setItem("dalbbang_admin_session",JSON.stringify({accessToken,user,adminProfile}));return openDashboard();})
      .catch(()=>signOut());
  }
}catch{}

async function loadVouchers(){const list=$("#vouchersList");list.innerHTML='<p class="muted">Memuat voucher...</p>';try{let rows;try{rows=await api("/rest/v1/promos?select=*&deleted_at=is.null&order=created_at.desc&limit=100");}catch(primaryError){if(/deleted_at|column .* does not exist|schema cache/i.test(primaryError.message)){rows=await api("/rest/v1/promos?select=*&order=created_at.desc&limit=100");showMessage("Kolom arsip voucher belum tersedia. Voucher ditampilkan tanpa filter arsip; jalankan migration v2.3.3.","error");}else throw primaryError;}list.innerHTML=rows.length?rows.map(v=>{const now=Date.now(),notStarted=v.starts_at&&new Date(v.starts_at).getTime()>now,expired=v.expires_at&&new Date(v.expires_at).getTime()<=now,quotaFull=Number(v.used_count||0)>=Number(v.max_uses||0),effective=!v.active?"Nonaktif":notStarted?"Belum mulai":expired?"Kedaluwarsa":quotaFull?"Kuota habis":"Aktif";const usable=effective==="Aktif";return `<article class="order-card"><div class="order-top"><div><b>${escAdmin(v.code)}</b><div class="order-meta">${v.discount_type==="percent"?v.discount_value+"%":"Potongan "+money(v.discount_value)} · Kuota ${v.used_count}/${v.max_uses}<br>Minimum belanja ${money(v.min_subtotal)}<br>Berlaku: ${fmtDate(v.starts_at)} — ${v.expires_at?fmtDate(v.expires_at):"Tanpa tanggal akhir"}</div></div><span class="pill ${usable?"green":"red"}">${effective}</span></div><div class="order-actions"><button data-toggle-voucher="${v.id}" data-active="${v.active}">${v.active?"Nonaktifkan":"Aktifkan"}</button>${!v.active?`<button data-delete-voucher="${v.id}" data-code="${escAdmin(v.code)}">Hapus voucher</button>`:""}</div></article>`}).join(""):'<p class="muted">Belum ada voucher.</p>';}catch(e){list.innerHTML='<p class="message">'+e.message+'</p>';}}

let moonMemberRows=[];
let moonPointsPermissions={view:false,adjust:false};
async function checkMoonPointsPermissions(){
  if(adminProfile?.role==="owner"){moonPointsPermissions={view:true,adjust:true};return;}
  try{
    const [view,adjust]=await Promise.all([
      api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:"moon_points.view"}}),
      api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:"moon_points.adjust"}})
    ]);
    moonPointsPermissions={view:view===true,adjust:adjust===true};
  }catch{moonPointsPermissions={view:false,adjust:false};}
}
function renderMoonMembers(){
  const list=$("#membersList");if(!list)return;
  const q=String($("#moonMemberSearch")?.value||"").trim().toLowerCase();
  const rows=moonMemberRows.filter(m=>!q||String(m.display_name||"").toLowerCase().includes(q)||String(m.user_id||"").toLowerCase().includes(q)||String(m.phone_number||"").toLowerCase().includes(q));
  list.innerHTML=rows.length?rows.map(m=>`<article class="order-card moon-member-card"><div class="order-top"><div><b>${escAdmin(m.display_name)}</b><div class="order-meta">Terdaftar: ${fmtDate(m.created_at)}<br>Member ID: ${escAdmin(m.user_id)}${m.phone_number?"<br>WhatsApp: "+escAdmin(m.phone_number):""}</div></div><span class="pill green">${Number(m.points_balance||0).toLocaleString("id-ID")} MP</span></div>${moonPointsPermissions.adjust?`<button class="secondary moon-points-open" data-moon-points-open="${m.user_id}">Kelola Moon Points</button>`:""}${(moonPointsPermissions.view||moonPointsPermissions.adjust)?`<div class="moon-points-detail" id="moonPoints-${m.user_id}" hidden>${moonPointsPermissions.adjust?`<form class="moon-points-form" data-moon-points-form="${m.user_id}"><label>Perubahan poin (+ tambah / − kurangi)<input name="delta" type="number" step="1" required placeholder="Contoh: 50 atau -20"></label><label>Alasan perubahan (wajib)<input name="reason" maxlength="300" minlength="5" required placeholder="Contoh: Kompensasi pesanan #DB123"></label><button class="primary" type="submit">Simpan perubahan poin</button></form>`:""}${moonPointsPermissions.view?`<div class="moon-points-history" data-moon-points-history="${m.user_id}"><p class="muted">Buka riwayat untuk memuat transaksi.</p></div>`:""}</div>`:""}</article>`).join(""):'<p class="muted">Tidak ada MoonBbies yang cocok dengan pencarian.</p>';
}
async function loadMembers(){
  const list=$("#membersList");if(!list)return;list.innerHTML='<p class="muted">Memuat MoonBbies...</p>';
  try{
    await checkMoonPointsPermissions();
    const rows=await api("/rest/v1/moonbbie_profiles?select=user_id,display_name,phone_number,points_balance,created_at&order=created_at.desc&limit=500");
    moonMemberRows=rows;renderMoonMembers();
    const note=$("#moonPointsPermissionNote");if(note)note.textContent=moonPointsPermissions.adjust?"Kamu dapat mengelola saldo member sesuai permission.":moonPointsPermissions.view?"Akses hanya melihat saldo dan riwayat. Minta Owner memberikan moon_points.adjust untuk mengubah poin.":"Akses pengelolaan Moon Points belum diberikan kepada akun ini.";
  }catch(e){list.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
$("#moonMemberSearch")?.addEventListener("input",renderMoonMembers);
$("#membersList")?.addEventListener("click",async e=>{
  const b=e.target.closest("[data-moon-points-open]");if(!b)return;
  const id=b.dataset.moonPointsOpen,detail=$("#moonPoints-"+CSS.escape(id));if(!detail)return;
  detail.hidden=!detail.hidden;
  if(!detail.hidden&&moonPointsPermissions.view){
    const history=detail.querySelector("[data-moon-points-history]");history.innerHTML='<p class="muted">Memuat riwayat...</p>';
    try{
      const [adjustments,earned]=await Promise.all([
        api("/rest/v1/moonbbie_points_adjustments?select=id,points_delta,balance_before,balance_after,reason,actor_user_id,created_at&user_id=eq."+encodeURIComponent(id)+"&order=created_at.desc&limit=30"),
        api("/rest/v1/moonbbie_points_ledger?select=id,points,order_code,amount_basis,created_at&user_id=eq."+encodeURIComponent(id)+"&order=created_at.desc&limit=30")
      ]);
      const timeline=[...adjustments.map(x=>({...x,kind:"manual",sortAt:x.created_at})),...earned.map(x=>({...x,kind:"earned",sortAt:x.created_at}))].sort((a,b)=>new Date(b.sortAt)-new Date(a.sortAt)).slice(0,50);
      history.innerHTML='<h4>Riwayat transaksi Moon Points</h4>'+(timeline.length?timeline.map(x=>x.kind==="manual"?`<div class="moon-points-history-row"><b>${x.points_delta>0?"+":""}${x.points_delta} MP · Penyesuaian manual</b><span>${Number(x.balance_before).toLocaleString("id-ID")} → ${Number(x.balance_after).toLocaleString("id-ID")} MP</span><small>${escAdmin(x.reason)} · ${fmtDate(x.created_at)}</small></div>`:`<div class="moon-points-history-row"><b>+${Number(x.points).toLocaleString("id-ID")} MP · Pembayaran terverifikasi</b><span>${escAdmin(x.order_code||"Order")}</span><small>Dasar transaksi ${money(x.amount_basis)} · ${fmtDate(x.created_at)}</small></div>`).join(""):'<p class="muted">Belum ada transaksi poin.</p>');
    }catch(err){history.innerHTML='<p class="message">'+escAdmin(err.message)+'</p>';}
  }
});
$("#membersList")?.addEventListener("submit",async e=>{
  const form=e.target.closest("[data-moon-points-form]");if(!form)return;e.preventDefault();
  if(!moonPointsPermissions.adjust){showMessage("Kamu tidak memiliki izin moon_points.adjust.","error");return;}
  const fd=new FormData(form),delta=Number(fd.get("delta")),reason=String(fd.get("reason")||"").trim();
  if(!Number.isSafeInteger(delta)||delta===0){showMessage("Perubahan poin harus berupa bilangan bulat selain nol.","error");return;}
  if(reason.length<5||reason.length>300){showMessage("Alasan wajib 5–300 karakter.","error");return;}
  const button=form.querySelector('button[type="submit"]');button.disabled=true;
  try{
    const result=await api("/rest/v1/rpc/admin_adjust_moonbbie_points",{method:"POST",body:{p_user_id:form.dataset.moonPointsForm,p_delta:delta,p_reason:reason,p_request_id:crypto.randomUUID()}});
    showMessage(`Moon Points berhasil diperbarui: ${Number(result.balance_before).toLocaleString("id-ID")} → ${Number(result.balance_after).toLocaleString("id-ID")} MP.`,"success");
    await loadMembers();
    const card=$("#moonPoints-"+CSS.escape(form.dataset.moonPointsForm));if(card){card.hidden=false;const history=card.querySelector("[data-moon-points-history]");if(history)history.innerHTML='<p class="muted">Buka kembali detail untuk memuat riwayat terbaru.</p>';}
  }catch(err){showMessage(err.message,"error");}
  finally{button.disabled=false;}
});
$("#voucherForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const value=Number(f.get("discount_value"));const max=Number(f.get("max_uses"));if(f.get("discount_type")==="percent"&&value>100){showMessage("Diskon persen maksimal 100%.","error");return;}const starts=f.get("starts_at")?new Date(f.get("starts_at")).toISOString():new Date().toISOString();const expires=f.get("expires_at")?new Date(f.get("expires_at")).toISOString():null;const body={code:String(f.get("code")).trim().toUpperCase(),discount_type:f.get("discount_type"),discount_value:value,max_uses:max,used_count:0,min_subtotal:Number(f.get("min_subtotal")||0),starts_at:starts,expires_at:expires,active:true};const b=e.submitter;b.disabled=true;try{await api("/rest/v1/promos",{method:"POST",body});showMessage("Voucher "+body.code+" berhasil dibuat.","success");e.currentTarget.reset();await loadVouchers();}catch(err){showMessage(err.message,"error");}finally{b.disabled=false;}});
$("#vouchersList").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;b.disabled=true;try{if(b.dataset.toggleVoucher){await api("/rest/v1/promos?id=eq."+b.dataset.toggleVoucher,{method:"PATCH",body:{active:b.dataset.active!=="true"}});showMessage("Status voucher diperbarui.","success");}else if(b.dataset.deleteVoucher){if(!confirm("Sembunyikan voucher "+b.dataset.code+" dari dashboard? Catatan penggunaan historis tetap disimpan."))return;await api("/rest/v1/promos?id=eq."+b.dataset.deleteVoucher,{method:"PATCH",body:{active:false,deleted_at:new Date().toISOString(),deleted_by:user.id}});showMessage("Voucher diarsipkan. Riwayat pemakaiannya tetap aman.","success");}await loadVouchers();}catch(err){showMessage(err.message,"error");}finally{b.disabled=false;}});
$("#showArchivedOrders").addEventListener("change",e=>{showArchivedOrders=e.target.checked;loadOrders()});



async function loadProductReviews(){
 const el=$("#productReviewsList");if(!el)return;el.innerHTML='<p class="muted">Memuat review...</p>';
 try{
  const rows=await api("/rest/v1/moonbbie_product_reviews?select=*&order=created_at.desc&limit=200");
  const cards=await Promise.all(rows.map(async x=>{let photo="";if(x.photo_path){try{const signed=await api("/storage/v1/object/sign/moonbbie-reviews/"+x.photo_path,{method:"POST",body:{expiresIn:1800}});photo=cfg.supabaseUrl.replace(/\/$/,"")+"/storage/v1"+(signed.signedURL||signed.signedUrl);}catch{}}return `<article class="order-card"><div class="order-top"><div><b>${escAdmin(x.product_name)}</b><small> · ${escAdmin(x.user_id)} · Order ${x.order_id}</small></div><span class="pill ${x.status==="approved"?"green":x.status==="rejected"?"red":"yellow"}">${x.status}</span></div><p style="color:#bd8b2b">${"★".repeat(Number(x.rating))}${"☆".repeat(5-Number(x.rating))}</p><p>${escAdmin(x.review_text)}</p>${photo?`<img src="${photo}" alt="Foto review" style="max-width:280px;width:100%;border-radius:12px">`:""}${x.status==="pending"?`<div class="order-actions"><button class="primary" data-review-decision="${x.id}" data-decision="approved">Approve</button><button class="danger" data-review-decision="${x.id}" data-decision="rejected">Reject</button></div>`:""}</article>`;}));
  el.innerHTML=cards.join("")||'<p class="muted">Belum ada review.</p>';
 }catch(e){el.innerHTML=`<p class="message">${e.message}</p>`;}
}
async function loadMoonRedemptions(){
 const el=$("#moonRedemptionsList");if(!el)return;el.innerHTML='<p class="muted">Memuat redemption...</p>';
 try{
  const rows=await api("/rest/v1/moonbbie_point_redemptions?select=*&order=created_at.desc&limit=200");
  el.innerHTML=rows.length?rows.map(x=>`<article class="order-card"><div class="order-top"><div><b>${escAdmin(x.reward_name)}</b><small>Member: ${escAdmin(x.user_id)} · ${new Date(x.created_at).toLocaleString("id-ID")}</small></div><span class="pill ${x.status==="used"?"green":x.status==="rejected"?"red":x.status==="approved"?"green":"yellow"}">${x.status==="approved"?"Ready to Use":x.status==="used"?"Used":x.status}</span></div><p><b>${escAdmin(x.selected_product_name||x.reward_name)}</b> · ${Number(x.points_spent)} Moon Points · Redemption #${x.id}</p>${x.used_order_code?`<small>Used in order ${escAdmin(x.used_order_code)}</small>`:""}${x.status==="pending"?`<div class="order-actions">${x.selected_product_id?`<button class="primary" data-redemption-action="${x.id}" data-action="approved">Approve</button>`:""}<button class="danger" data-redemption-action="${x.id}" data-action="rejected">Reject & Refund</button></div>`:x.status==="approved"&&!x.selected_product_id?`<div class="order-actions"><button class="danger" data-redemption-action="${x.id}" data-action="rejected">Refund legacy reward</button></div>`:""}</article>`).join(""):'<p class="muted">Belum ada redemption Moon Shop.</p>';
 }catch(e){el.innerHTML=`<p class="message">${e.message}</p>`;}
}
$("#productReviewsList")?.addEventListener("click",async e=>{const b=e.target.closest("[data-review-decision]");if(!b)return;b.disabled=true;try{await api("/rest/v1/rpc/moderate_moonbbie_product_review",{method:"POST",body:{p_review_id:Number(b.dataset.reviewDecision),p_decision:b.dataset.decision}});showMessage("Status review diperbarui.","success");await loadProductReviews();}catch(err){showMessage(err.message,"error");b.disabled=false;}});
$("#moonRedemptionsList")?.addEventListener("click",async e=>{const b=e.target.closest("[data-redemption-action]");if(!b)return;const action=b.dataset.action;if(!confirm(action==="rejected"?"Tolak redemption dan kembalikan poin member?":"Setujui redemption ini?"))return;b.disabled=true;try{await api("/rest/v1/rpc/admin_update_moonbbie_redemption",{method:"POST",body:{p_redemption_id:Number(b.dataset.redemptionAction),p_action:action}});showMessage("Redemption diperbarui.","success");await loadMoonRedemptions();}catch(err){showMessage(err.message,"error");b.disabled=false;}});
$("#refreshProductReviews")?.addEventListener("click",loadProductReviews);
$("#refreshMoonRedemptions")?.addEventListener("click",loadMoonRedemptions);

async function loadCommunityModeration(){
 const list=$("#communityModerationList");if(!list)return;list.innerHTML='<p class="muted">Memuat kontribusi...</p>';
 try{
  const rows=await api("/rest/v1/moonbbie_community_entries?select=*&order=created_at.desc&limit=100");
  const cards=[];
  for(const x of rows){
   let image="";
   if(x.entry_type==="gallery"&&x.image_path){try{const s=await api("/storage/v1/object/sign/moonbbie-community/"+x.image_path,{method:"POST",body:{expiresIn:3600}});image=cfg.supabaseUrl.replace(/\/$/,"")+"/storage/v1"+(s.signedURL||s.signedUrl)}catch{}}
   cards.push(`<article class="order-card"><div class="order-top"><div><b>${x.entry_type==="testimonial"?"Testimoni":"Galeri"} · ${x.display_name}</b>${x.instagram_username?`<small> · @${String(x.instagram_username).replace(/^@/,"")}</small>`:""}<div class="order-meta">${new Date(x.created_at).toLocaleString("id-ID")} · Status: ${x.status}</div></div><span class="pill ${x.status==="approved"?"green":x.status==="rejected"?"red":"yellow"}">${x.status}</span></div>${image?`<img src="${image}" alt="Foto kontribusi" style="max-width:320px;width:100%;border-radius:12px;margin:12px 0">`:""}${x.rating?`<p style="color:#bd8b2b;font-size:1.2rem">${"★".repeat(x.rating)}</p>`:""}<p>${String(x.message||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}</p>${x.status==="pending"?`<div class="order-actions"><button class="primary" data-community-approve="${x.id}">Setujui</button><button class="danger" data-community-reject="${x.id}">Tolak</button></div>`:""}${x.moderation_note?`<small>Catatan: ${x.moderation_note}</small>`:""}</article>`);
  }
  list.innerHTML=cards.join("")||'<p class="muted">Belum ada kontribusi MoonBbies.</p>';
 }catch(e){list.innerHTML='<p class="message">'+e.message+'</p>'}
}
$("#communityModerationList").addEventListener("click",async e=>{
 const b=e.target.closest("button");if(!b)return;
 const approve=b.dataset.communityApprove,reject=b.dataset.communityReject,id=approve||reject;if(!id)return;
 const decision=approve?"approved":"rejected";
 if(!confirm(decision==="approved"?"Setujui kontribusi ini? Jika belum pernah mendapat voucher, member akan menerima voucher Rp5.000 yang berlaku 30 hari.":"Tolak kontribusi ini?"))return;
 b.disabled=true;
 try{const result=await api("/rest/v1/rpc/moderate_moonbbie_community_entry",{method:"POST",body:{p_entry_id:Number(id),p_decision:decision,p_note:null}});showMessage(result.message||"Moderasi berhasil.","success");await loadCommunityModeration();}
 catch(err){showMessage(err.message,"error");b.disabled=false}
});


// v2.9.1 Permission Foundation UI. Database RPC is authoritative.

let mailMembersCache=[];
async function loadMailVoucherOptions(){
 const select=$("#mailRewardCode");if(!select)return;
 try{
  const now=new Date().toISOString();
  const rows=await api("/rest/v1/promos?select=id,code,discount_type,discount_value,used_count,max_uses,min_subtotal,starts_at,expires_at,active&active=eq.true&starts_at=lte."+encodeURIComponent(now)+"&order=expires_at.asc.nullslast&limit=200");
  const valid=rows.filter(v=>v.active===true&&Number(v.used_count||0)<Number(v.max_uses||0)&&(!v.starts_at||new Date(v.starts_at)<=new Date())&&(!v.expires_at||new Date(v.expires_at)>new Date()));
  select.innerHTML='<option value="">Pilih voucher aktif</option>'+valid.map(v=>`<option value="${escAdmin(v.code)}">${escAdmin(v.code)} · ${v.discount_type==="percent"?Number(v.discount_value)+"%":"Rp"+Number(v.discount_value).toLocaleString("id-ID")} · kuota ${Number(v.used_count||0)}/${Number(v.max_uses||0)}</option>`).join("");
  if(!valid.length)select.innerHTML='<option value="">Tidak ada voucher yang sedang berlaku</option>';
 }catch(e){select.innerHTML='<option value="">Gagal memuat voucher: '+escAdmin(e.message)+'</option>';}
}
async function loadMailCenter(){
 const recipients=$("#mailRecipients"),history=$("#mailCampaignHistory");
 await loadMailVoucherOptions();
 try{
  const canSend=adminProfile?.role==="owner" || await api("/rest/v1/rpc/has_dalbbang_permission",{method:"POST",body:{p_permission:"mail.send"}})===true;
  $("#mailCampaignForm").hidden=!canSend;
  if(!canSend)$("#mailCampaignStatus").textContent="Akun Staff hanya memiliki akses melihat Mail Center. Minta Owner memberikan permission mail.send.";
  if(!mailMembersCache.length){
   mailMembersCache=await api("/rest/v1/moonbbie_profiles?select=user_id,display_name&order=display_name.asc&limit=1000");
   recipients.innerHTML=mailMembersCache.map(x=>`<option value="${x.user_id}">${escAdmin(x.display_name||"MoonBbie")} · ${String(x.user_id).slice(0,8)}</option>`).join("");
  }
  const rows=await api("/rest/v1/moonbbie_mail_campaigns?select=id,title,body,message_type,audience_type,reward_code,recipient_count,created_at&order=created_at.desc&limit=50");
  history.innerHTML=rows.length?rows.map(x=>`<article class="order-card"><div class="order-top"><b>${escAdmin(x.title)}</b><span class="pill green">${Number(x.recipient_count)} penerima</span></div><p>${escAdmin(x.body)}</p><div class="order-meta">${escAdmin(x.message_type)} · ${x.audience_type==="all"?"Semua MoonBbies":"Penerima terpilih"} · ${fmtDate(x.created_at)}${x.reward_code?" · Voucher "+escAdmin(x.reward_code):""}</div></article>`).join(""):'<p class="muted">Belum ada campaign terkirim.</p>';
 }catch(e){history.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
$("#mailAudience")?.addEventListener("change",e=>{$("#mailRecipientsWrap").hidden=e.target.value!=="selected";});
$("#mailCampaignForm select[name=messageType]")?.addEventListener("change",e=>{$("#mailVoucherWrap").hidden=e.target.value!=="voucher";});
$("#mailCampaignForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,fd=new FormData(form),status=$("#mailCampaignStatus"),button=$("#sendMailCampaign");
 const messageType=String(fd.get("messageType")),audienceType=String(fd.get("audienceType"));
 const userIds=[...$("#mailRecipients").selectedOptions].map(x=>x.value);
 if(audienceType==="selected"&&!userIds.length){status.textContent="Pilih minimal satu MoonBbie.";return;}
 if(messageType==="voucher"&&!String(fd.get("rewardCode")||"").trim()){status.textContent="Pilih voucher yang sedang aktif dan masih memiliki kuota.";return;}
 button.disabled=true;status.textContent="Mengirim pesan ke Mailbox...";
 try{
  const result=await api("/rest/v1/rpc/send_moonbbie_mail_campaign",{method:"POST",body:{
   p_title:String(fd.get("title")).trim(),p_body:String(fd.get("body")).trim(),p_message_type:messageType,
   p_audience_type:audienceType,p_user_ids:userIds,p_reward_code:String(fd.get("rewardCode")||"").trim()||null
  }});
  status.textContent="Berhasil dikirim ke "+(result.recipient_count||0)+" MoonBbies.";
  status.className="message success";form.reset();$("#mailRecipientsWrap").hidden=true;await loadMailCenter();
 }catch(err){status.textContent=err.message;status.className="message error";}
 finally{button.disabled=false;}
});
$("#refreshMailCenter")?.addEventListener("click",loadMailCenter);

const permissionCatalog=[
["dashboard.view","Dashboard","Melihat dashboard utama"],
["orders.view","Orders","Melihat daftar pesanan"],
["orders.update","Orders","Mengubah status dan detail operasional pesanan"],
["shipping.manage","Pengiriman","Memilih kurir dan mengelola nomor resi"],
["orders.archive","Orders","Mengarsipkan dan memulihkan pesanan"],
["payments.view","Payments","Melihat status pembayaran"],
["payments.verify","Payments","Memverifikasi pembayaran"],
["inventory.view","Inventory","Melihat stok produk"],
["inventory.update","Inventory","Mengubah stok dan status produk"],
["vouchers.view","Vouchers","Melihat voucher"],
["vouchers.create","Vouchers","Membuat voucher"],
["vouchers.update","Vouchers","Mengubah dan menonaktifkan voucher"],
["members.view","MoonBbies","Melihat data MoonBbies"],
["members.manage","MoonBbies","Mengelola data member"],
["community.view","Community","Melihat kontribusi Community"],
["mail.view","Mail Center","Melihat Mail Center"],
["mail.send","Mail Center","Mengirim pengumuman dan pesan ke MoonBbies"],
["mail.voucher.send","Mail Center","Mengirim voucher melalui Mail Center"],
["mail.manage","Mail Center","Mengelola campaign dan template pesan"],
["community.moderate","Community","Menyetujui atau menolak kontribusi"],
["reports.view","Reports","Melihat rekapan dan laporan"],
["reports.export","Reports","Mengunduh laporan"],
["moon_points.view","Moon Points","Melihat saldo dan riwayat Moon Points"],
["moon_points.adjust","Moon Points","Menambah atau mengurangi Moon Points"],
["reviews.moderate","Product Reviews","Menyetujui atau menolak review pelanggan"],
["moonshop.manage","Moon Shop","Mengelola redemption dan pemberian reward"]
];
let selectedStaffId=null;
async function loadStaffPermissions(){
 const list=$("#staffList"); if(!list)return;
 list.innerHTML='<p class="muted">Memuat Staff...</p>';
 try{
  const rows=await api("/rest/v1/admin_users?select=user_id,display_name,role,active&order=display_name.asc");
  const staff=rows.filter(x=>x.role==="staff");
  list.innerHTML=staff.length?staff.map(x=>`<button class="staff-select ${selectedStaffId===x.user_id?"active":""}" data-staff-id="${x.user_id}"><b>${escAdmin(x.display_name)}</b><small>${x.active?"Aktif":"Nonaktif"} · Staff</small></button>`).join(""):'<p class="muted">Belum ada akun Staff. Buat akun Auth terlebih dahulu, lalu Owner dapat mendaftarkannya sebagai Staff.</p>';
  if(selectedStaffId&&!staff.some(x=>x.user_id===selectedStaffId))selectedStaffId=null;
  if(!selectedStaffId&&staff.length)selectedStaffId=staff[0].user_id;
  if(selectedStaffId)await loadOneStaffPermissions();
  else {$("#permissionList").innerHTML="";$("#saveStaffPermissions").disabled=true;}
 }catch(e){list.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
function escAdmin(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function loadOneStaffPermissions(){
 const [users,grants]=await Promise.all([
  api("/rest/v1/admin_users?select=user_id,display_name,role,active&user_id=eq."+encodeURIComponent(selectedStaffId)),
  api("/rest/v1/admin_user_permissions?select=permission_key&user_id=eq."+encodeURIComponent(selectedStaffId))
 ]);
 const person=users[0]; if(!person||person.role!=="staff")throw new Error("Staff tidak ditemukan.");
 $("#permissionTitle").textContent="Permission: "+person.display_name;
 $("#permissionHint").textContent=person.active?"Pilih izin yang boleh digunakan Staff ini.":"Akun Staff sedang nonaktif.";
 const granted=new Set(grants.map(x=>x.permission_key));
 $("#permissionList").innerHTML=permissionCatalog.map(([key,group,desc])=>`<label class="permission-item"><input type="checkbox" value="${key}" ${granted.has(key)?"checked":""}><span><b>${group}</b><small>${desc}</small><code>${key}</code></span></label>`).join("");
 $("#saveStaffPermissions").disabled=!person.active;
}
$("#staffList")?.addEventListener("click",async e=>{
 const b=e.target.closest("[data-staff-id]");if(!b)return;
 selectedStaffId=b.dataset.staffId;
 document.querySelectorAll(".staff-select").forEach(x=>x.classList.toggle("active",x===b));
 try{await loadOneStaffPermissions();}catch(err){showMessage(err.message,"error");}
});
$("#refreshStaff")?.addEventListener("click",loadStaffPermissions);
$("#saveStaffPermissions")?.addEventListener("click",async()=>{
 if(!selectedStaffId)return;
 const permissions=[...$("#permissionList").querySelectorAll('input[type="checkbox"]:checked')].map(x=>x.value);
 const b=$("#saveStaffPermissions");b.disabled=true;
 try{
  const result=await api("/rest/v1/rpc/owner_set_admin_permissions",{method:"POST",body:{p_user_id:selectedStaffId,p_permissions:permissions}});
  showMessage("Permission Staff berhasil disimpan ("+(result.permission_count??permissions.length)+" izin).","success");
  await loadStaffPermissions();
 }catch(e){showMessage(e.message,"error");}
 finally{b.disabled=false;}
});


$("#registerStaff")?.addEventListener("click",async()=>{
 const name=$("#newStaffName").value.trim(),id=$("#newStaffUserId").value.trim();
 if(!name||!id){showMessage("Nama Staff dan User ID wajib diisi.","error");return;}
 const b=$("#registerStaff");b.disabled=true;
 try{
  const result=await api("/rest/v1/rpc/owner_register_admin_user",{method:"POST",body:{p_user_id:id,p_display_name:name}});
  showMessage(result.message||"Staff berhasil didaftarkan.","success");
  $("#newStaffName").value="";$("#newStaffUserId").value="";
  await loadStaffPermissions();
 }catch(e){showMessage(e.message,"error");}
 finally{b.disabled=false;}
});
async function loadAuditActivity(){
 const el=$("#auditLogList");if(!el)return;
 try{
  const rows=await api("/rest/v1/admin_audit_logs?select=id,actor_user_id,action,table_name,record_id,created_at&order=created_at.desc&limit=50");
  el.innerHTML=rows.length?rows.map(x=>`<article class="order-card"><b>${escAdmin(x.action)}</b><div class="order-meta">${escAdmin(x.table_name)} · ${escAdmin(x.record_id||"—")}<br>${new Date(x.created_at).toLocaleString("id-ID")}<br><small>${escAdmin(x.actor_user_id||"System")}</small></div></article>`).join(""):'<p class="muted">Belum ada aktivitas tercatat.</p>';
 }catch(e){el.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}


// MoonBbies Gift Center: Owner-only UI; database RPC enforces the same rule.
let giftMembersCache=[],giftProductsCache=[],giftPendingRequestId=null;
const giftReasonLabels={wrong_order:"Apology / Wrong Order",late_delivery:"Late Delivery",customer_appreciation:"Customer Appreciation",birthday:"Birthday Gift",special_reward:"Special Reward",other:"Other"};
async function loadGiftCenter(){
 const status=$("#giftStatus");if(status)status.textContent="";
 try{
  if(adminProfile?.role!=="owner")throw new Error("Hanya Owner yang dapat mengirim gift.");
  const [members,products]=await Promise.all([
   api("/rest/v1/moonbbie_profiles?select=user_id,display_name,phone_number&order=display_name.asc&limit=1000"),
   api("/rest/v1/products?select=id,name,stock,active&active=eq.true&order=name.asc")
  ]);
  giftMembersCache=members;giftProductsCache=products;renderGiftRecipients();renderGiftProducts();await loadGiftHistory();
 }catch(e){if(status)status.textContent=e.message;$("#giftHistoryList").innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
function renderGiftRecipients(){
 const q=String($("#giftMemberSearch")?.value||"").trim().toLowerCase(),rows=giftMembersCache.filter(m=>!q||[m.display_name,m.phone_number,m.user_id].some(v=>String(v||"").toLowerCase().includes(q)));
 const select=$("#giftRecipient"),previous=select.value;
 select.innerHTML='<option value="">Pilih MoonBbie...</option>'+rows.map(m=>`<option value="${escAdmin(m.user_id)}">${escAdmin(m.display_name||"MoonBbie")} · ${escAdmin(m.phone_number||String(m.user_id).slice(0,8))}</option>`).join("");
 if(rows.some(m=>m.user_id===previous))select.value=previous;
}
function renderGiftProducts(){
 const select=$("#giftProduct"),previous=select.value;
 select.innerHTML='<option value="">Pilih produk...</option>'+giftProductsCache.map(p=>`<option value="${escAdmin(p.id)}">${escAdmin(p.name)}${p.stock===null?" · stok tidak dibatasi":` · stok ${Number(p.stock)} pcs`}</option>`).join("");
 if(giftProductsCache.some(p=>String(p.id)===previous))select.value=previous;updateGiftStockNote();
}
function updateGiftStockNote(){
 // Gifts are Backpack entitlements, not stock reservations. Inventory is
 // handled later by the normal order confirmation workflow.
 $("#giftStockNote").textContent="Gift akan masuk ke My Backpack. Stok tidak berubah saat gift dikirim.";
 $("#sendGiftButton").disabled=false;
}
async function loadGiftHistory(){
 const list=$("#giftHistoryList");list.innerHTML='<p class="muted">Memuat riwayat gift...</p>';
 try{
  const rows=await api("/rest/v1/moonbbie_gifts?select=id,user_id,recipient_name,product_name,quantity,reason,note,created_at,created_by&order=created_at.desc&limit=100");
  list.innerHTML=rows.length?rows.map(g=>`<article class="order-card gift-history-card"><div class="order-top"><b>${escAdmin(g.recipient_name)}</b><span class="pill green">Sent · Rp0</span></div><div class="gift-history-product"><b>${escAdmin(g.product_name)} × ${Number(g.quantity)}</b></div><div class="order-meta">${escAdmin(giftReasonLabels[g.reason]||g.reason)} · ${fmtDate(g.created_at)}<br>Gift #${Number(g.id)} · Admin: ${escAdmin(String(g.created_by||"").slice(0,8))}${g.note?"<br>Catatan: "+escAdmin(g.note):""}</div></article>`).join(""):'<p class="muted">Belum ada gift yang dikirim.</p>';
 }catch(e){list.innerHTML='<p class="message">'+escAdmin(e.message)+'</p>';}
}
$("#giftMemberSearch")?.addEventListener("input",renderGiftRecipients);
$("#giftProduct")?.addEventListener("change",updateGiftStockNote);
$("#giftQuantity")?.addEventListener("input",updateGiftStockNote);
$("#refreshGifts")?.addEventListener("click",loadGiftCenter);
$("#giftForm")?.addEventListener("submit",async e=>{
 e.preventDefault();if(adminProfile?.role!=="owner"){showMessage("Hanya Owner yang dapat mengirim gift.","error");return;}
 const userId=$("#giftRecipient").value,productId=$("#giftProduct").value,quantity=Number($("#giftQuantity").value),reason=$("#giftReason").value,note=$("#giftNote").value.trim();
 if(!userId||!productId||!Number.isInteger(quantity)||quantity<1||quantity>20){$("#giftStatus").textContent="Penerima, produk, dan jumlah 1–20 wajib dipilih.";return;}
 const member=giftMembersCache.find(m=>m.user_id===userId),product=giftProductsCache.find(p=>String(p.id)===productId);
 if(!member||!product){$("#giftStatus").textContent="Penerima atau produk tidak ditemukan. Refresh data.";return;}
 if(!window.confirm(`Kirim ${product.name} × ${quantity} kepada ${member.display_name||"MoonBbie"}?\n\nTotal: Rp0\nAlasan: ${giftReasonLabels[reason]}\n\nStok produk terpantau akan dikurangi.`))return;
 const button=$("#sendGiftButton"),status=$("#giftStatus");button.disabled=true;status.textContent="Mengirim gift...";
 try{
  const result=await api("/rest/v1/rpc/admin_send_moonbbie_gift",{method:"POST",body:{p_user_id:userId,p_product_id:productId,p_quantity:quantity,p_reason:reason,p_note:note,p_request_id:(giftPendingRequestId||(giftPendingRequestId=crypto.randomUUID()))}});
  giftPendingRequestId=null;$("#giftNote").value="";$("#giftQuantity").value="1";await loadGiftCenter();status.textContent=result.message||"Gift berhasil dikirim.";status.className="message success";
 }catch(err){status.textContent=err.message;status.className="message error";}
 finally{button.disabled=false;updateGiftStockNote();}
});


// Owner-only Event Spotlight manager
const eventEsc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[c]));
function toLocalDateTime(value){if(!value)return "";const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
async function loadEvents(){const list=$("#eventsList");if(!list)return;if(adminProfile?.role!=="owner"){list.innerHTML='<p class="message">Hanya Owner yang dapat mengelola event.</p>';return;}list.innerHTML='<p class="muted">Memuat event...</p>';try{const rows=await api("/rest/v1/site_events?select=*&order=sort_order.asc,created_at.desc&limit=100");list.innerHTML=rows.length?rows.map(ev=>`<article class="order-card"><div class="order-top"><div><b>${eventEsc(ev.title)}</b><small>${eventEsc(ev.description||"")}</small></div><span class="pill ${ev.active?"green":"red"}">${ev.active?"Aktif":"Nonaktif"}</span></div><div class="order-meta">Tampil: ${fmtDate(ev.starts_at)} — ${ev.ends_at?fmtDate(ev.ends_at):"Tanpa batas akhir"}<br>Urutan: ${ev.sort_order||0}</div><div class="order-actions"><button type="button" data-event-edit="${ev.id}">Edit</button><button type="button" data-event-toggle="${ev.id}" data-active="${ev.active}">${ev.active?"Nonaktifkan":"Aktifkan"}</button><button type="button" class="danger" data-event-delete="${ev.id}">Hapus</button></div></article>`).join(""):'<p class="muted">Belum ada event. Tambahkan event pertama di formulir.</p>';window._dalbbangEvents=rows;}catch(e){list.innerHTML=`<p class="message">${eventEsc(e.message)}. Pastikan migration Event Spotlight sudah dijalankan.</p>`;}}
$("#refreshEvents")?.addEventListener("click",loadEvents);
$("#cancelEventEdit")?.addEventListener("click",()=>{const f=$("#eventForm");f.reset();f.elements.id.value="";f.elements.active.checked=true;f.elements.sort_order.value="0";$("#cancelEventEdit").hidden=true;$("#saveEventButton").textContent="+ Simpan event";$("#eventFormStatus").textContent="";});
$("#eventForm")?.addEventListener("submit",async e=>{e.preventDefault();if(adminProfile?.role!=="owner")return;const f=e.currentTarget,fd=new FormData(f),id=String(fd.get("id")||"");const title=String(fd.get("title")||"").trim();if(!title)return;const starts=new Date(fd.get("starts_at"));const ends=fd.get("ends_at")?new Date(fd.get("ends_at")):null;if(Number.isNaN(starts.getTime())||(ends&&ends<=starts)){$("#eventFormStatus").textContent="Tanggal selesai harus setelah tanggal mulai.";return;}const body={title,description:String(fd.get("description")||"").trim()||null,image_url:String(fd.get("image_url")||"").trim()||null,link_url:String(fd.get("link_url")||"").trim()||null,starts_at:starts.toISOString(),ends_at:ends?ends.toISOString():null,sort_order:Number(fd.get("sort_order")||0),active:fd.get("active")==="on"};const b=$("#saveEventButton");b.disabled=true;try{await api("/rest/v1/site_events"+(id?"?id=eq."+encodeURIComponent(id):""),{method:id?"PATCH":"POST",body});$("#eventFormStatus").textContent="Event berhasil disimpan.";$("#eventFormStatus").className="message success";f.reset();f.elements.id.value="";f.elements.active.checked=true;f.elements.sort_order.value="0";$("#cancelEventEdit").hidden=true;b.textContent="+ Simpan event";await loadEvents();}catch(err){$("#eventFormStatus").textContent=err.message;$("#eventFormStatus").className="message error";}finally{b.disabled=false;}});
$("#eventsList")?.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;const id=b.dataset.eventEdit||b.dataset.eventToggle||b.dataset.eventDelete;const ev=(window._dalbbangEvents||[]).find(x=>String(x.id)===String(id));if(!ev)return;if(b.dataset.eventEdit){const f=$("#eventForm");f.elements.id.value=ev.id;f.elements.title.value=ev.title||"";f.elements.description.value=ev.description||"";f.elements.image_url.value=ev.image_url||"";f.elements.link_url.value=ev.link_url||"";f.elements.starts_at.value=toLocalDateTime(ev.starts_at);f.elements.ends_at.value=toLocalDateTime(ev.ends_at);f.elements.sort_order.value=ev.sort_order||0;f.elements.active.checked=!!ev.active;$("#cancelEventEdit").hidden=false;$("#saveEventButton").textContent="Simpan perubahan";f.scrollIntoView({behavior:"smooth",block:"start"});return;}b.disabled=true;try{if(b.dataset.eventToggle){await api("/rest/v1/site_events?id=eq."+id,{method:"PATCH",body:{active:b.dataset.active!=="true"}});}else if(b.dataset.eventDelete){if(!confirm("Hapus event "+ev.title+"?"))return;await api("/rest/v1/site_events?id=eq."+id,{method:"DELETE"});}await loadEvents();}catch(err){showMessage("Event gagal diperbarui: "+err.message,"error");}finally{b.disabled=false;}});
