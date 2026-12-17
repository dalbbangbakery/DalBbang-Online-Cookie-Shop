const body=document.body;
const $=s=>document.querySelector(s);
const grid=$("#productGrid"), seasonalGrid=$("#seasonalProductGrid"), cartItemsEl=$("#cartItems");
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
const products=window.DALBBANG_PRODUCTS||[];
const config=window.DALBBANG_CONFIG||{};
let cart={}, activeFilter="all", appliedPromo=null;
const CHECKOUT_STORAGE_KEY="dalbbang_checkout_v21";
let inventoryReady=false;
function saveCheckoutState(){
  const form=$("#checkoutForm"); if(!form)return;
  const fields={}; new FormData(form).forEach((v,k)=>{fields[k]=v});
  const payment=document.querySelector('input[name="paymentMethod"]:checked');
  try{localStorage.setItem(CHECKOUT_STORAGE_KEY,JSON.stringify({cart,fields,paymentMethod:payment?.value||"qris",appliedPromo,checkoutOpen:!form.hidden}));}catch(e){}
}
function restoreCheckoutState(){
  try{const saved=JSON.parse(localStorage.getItem(CHECKOUT_STORAGE_KEY)||"null");if(!saved)return;
    if(saved.cart&&typeof saved.cart==="object")cart=saved.cart;
    if(saved.appliedPromo)appliedPromo=saved.appliedPromo;
    Object.entries(saved.fields||{}).forEach(([k,v])=>{const el=$(`[name="${CSS.escape(k)}"]`);if(el)el.value=v});
    const radio=document.querySelector(`input[name="paymentMethod"][value="${saved.paymentMethod||"qris"}"]`);if(radio)radio.checked=true;
    if(saved.checkoutOpen){$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;}
  }catch(e){}
}
function clearCheckoutState(){try{localStorage.removeItem(CHECKOUT_STORAGE_KEY)}catch(e){}}

const supabaseReady=()=>config.supabaseUrl?.startsWith("https://")&&!config.supabaseUrl.includes("YOUR-PROJECT")&&config.supabaseAnonKey&&!config.supabaseAnonKey.includes("YOUR_SUPABASE");
async function rpc(name,args){
  if(!supabaseReady())throw new Error("Database promo belum dikonfigurasi.");
  const res=await fetch(`${config.supabaseUrl.replace(/\/$/,"")}/rest/v1/rpc/${name}`,{method:"POST",headers:{"Content-Type":"application/json","apikey":config.supabaseAnonKey,"Authorization":`Bearer ${config.supabaseAnonKey}`},body:JSON.stringify(args)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.message||data.error||"Tidak dapat menghubungi database promo.");
  return data;
}
function renderProducts(){
  const q=$("#productSearch").value.trim().toLowerCase();
  const filtered=products.filter(p=>!p.seasonal&&p.active!==false&&(activeFilter==="all"||String(p.price)===activeFilter)&&(`${p.name} ${p.desc}`.toLowerCase().includes(q)));
  $("#resultCount").textContent=`${filtered.length} dari ${products.length} cookies`;
  grid.innerHTML=filtered.length?filtered.map(p=>{
    const qty=cart[p.id]||0;
    const soldOut=p.stock===0;const atLimit=Number.isInteger(p.stock)&&qty>=p.stock;
    return `<article class="product-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy">${p.tag?`<span class="product-tag">${p.tag}</span>`:""}<span class="product-price">${money(p.price)}</span></div><div class="product-info"><h3>${p.name}</h3><p>${p.desc}</p>${p.stock!==null&&p.stock!==undefined?`<small class="stock-note ${soldOut?"sold-out":""}">${soldOut?"Sold out":"Sisa stok: "+p.stock}</small>`:""}${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}" ${atLimit?"disabled":""}>＋</button></div>`:`<button class="add-button" data-add="${p.id}" ${soldOut?"disabled":""}><span>＋</span> ${soldOut?"Sold out":"Add to cart"}</button>`}</div></article>`;
  }).join(""):`<div class="no-results"><span>🍪</span><b>Cookies belum ketemu</b><p>Coba kata kunci atau filter harga lainnya.</p></div>`;
}
function seasonalIsActive(p){const now=Date.now();return p.seasonal&&now>=Date.parse(p.startsAt)&&now<=Date.parse(p.endsAt)}
function renderSeasonal(){const active=products.filter(p=>seasonalIsActive(p)&&p.active!==false);$("#seasonal").hidden=!active.length;seasonalGrid.innerHTML=active.map(p=>{const qty=cart[p.id]||0,soldOut=p.stock===0,atLimit=Number.isInteger(p.stock)&&qty>=p.stock;return `<article class="product-card seasonal-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy"><span class="product-tag">${p.tag}</span><span class="seasonal-price"><del>${money(p.originalPrice)}</del><b>${money(p.price)}</b></span></div><div class="product-info"><h3>${p.name}</h3><p>${p.desc}</p><small class="seasonal-exclusion">LIMITED TIME · VOUCHER EXCLUDED</small>${p.stock!==null&&p.stock!==undefined?`<small class="stock-note ${soldOut?"sold-out":""}">${soldOut?"Sold out":"Sisa stok: "+p.stock}</small>`:""}${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" ${atLimit?"disabled":""}>＋</button></div>`:`<button class="add-button" data-add="${p.id}" ${soldOut?"disabled":""}>＋ ${soldOut?"Sold out":"Add to cart"}</button>`}</div></article>`}).join("")}
function cartCount(){return Object.values(cart).reduce((a,b)=>a+b,0)}
function subtotalNow(){return products.reduce((sum,p)=>sum+p.price*(cart[p.id]||0),0)}
function discountableSubtotal(){return products.filter(p=>p.voucherEligible!==false).reduce((sum,p)=>sum+p.price*(cart[p.id]||0),0)}
function discountNow(){if(!appliedPromo)return 0;const s=discountableSubtotal();return Math.min(s,appliedPromo.discount_type==="percent"?Math.floor(s*appliedPromo.discount_value/100):Number(appliedPromo.discount_value))}
function resetPromo(message="Kode promo dihapus karena keranjang berubah."){if(appliedPromo){appliedPromo=null;$("#promoFeedback").textContent=message;$("#promoFeedback").className="promo-feedback"}}
function renderCart(){
  const entries=products.filter(p=>cart[p.id]);
  $("#cartCount").textContent=cartCount();$("#floatingCartCount").textContent=cartCount();$("#floatingCart").hidden=entries.length===0;$("#cartEmpty").hidden=entries.length>0;
  cartItemsEl.innerHTML=entries.map(p=>`<div class="cart-item"><img src="./assets/products/${p.image}" alt=""><div class="cart-item-info"><b>${p.name}</b><small>${money(p.price)} / pcs</small><div class="qty-control"><button data-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><span>${cart[p.id]}</span><button data-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}">＋</button></div></div><strong>${money(p.price*cart[p.id])}</strong></div>`).join("");
  const sub=subtotalNow(),disc=discountNow();$("#cartSubtotal").textContent=money(sub);$("#goCheckout").disabled=!entries.length;$("#checkoutSubtotal").textContent=money(sub);$("#discountAmount").textContent="−"+money(disc);$("#discountRow").hidden=!disc;$("#checkoutTotal").textContent=money(sub-disc);
}
function openCart(){body.classList.add("cart-open");$("#cartPanel").setAttribute("aria-hidden","false")}
function closeCart(){body.classList.remove("cart-open");$("#cartPanel").setAttribute("aria-hidden","true")}
function setPromoFeedback(text,kind=""){const el=$("#promoFeedback");el.textContent=text;el.className="promo-feedback"+(kind?" "+kind:"")}
function changeQty(id,delta){const p=products.find(x=>x.id===id);const next=(cart[id]||0)+delta;if(delta>0&&p&&Number.isInteger(p.stock)&&next>p.stock)return;cart[id]=next;if(cart[id]<=0)delete cart[id];resetPromo();renderProducts();renderSeasonal();renderCart();saveCheckoutState()}
grid.addEventListener("click",e=>{const add=e.target.closest("[data-add]");if(add){changeQty(add.dataset.add,1);return}const qty=e.target.closest("[data-product-qty]");if(qty)changeQty(qty.dataset.productQty,Number(qty.dataset.change))});
seasonalGrid.addEventListener("click",e=>{const add=e.target.closest("[data-add]");if(add){changeQty(add.dataset.add,1);return}const qty=e.target.closest("[data-product-qty]");if(qty)changeQty(qty.dataset.productQty,Number(qty.dataset.change))});
cartItemsEl.addEventListener("click",e=>{const b=e.target.closest("[data-qty]");if(b)changeQty(b.dataset.qty,Number(b.dataset.change))});
$("#filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;$("#filters").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));renderProducts()});
$("#productSearch").addEventListener("input",renderProducts);
$("#cartOpen").addEventListener("click",openCart);$("#floatingCart").addEventListener("click",openCart);$("#cartClose").addEventListener("click",closeCart);$("#cartBackdrop").addEventListener("click",closeCart);
$("#backToCookies").addEventListener("click",()=>{closeCart();$("#cookies").scrollIntoView({behavior:"smooth"})});
$("#goCheckout").addEventListener("click",()=>{$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;$("#checkoutSubtotal").textContent=money(subtotalNow());$("#checkoutTotal").textContent=money(subtotalNow()-discountNow());saveCheckoutState()});
$("#backCart").addEventListener("click",()=>{$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=cartCount()>0;$("#cartFoot").hidden=false;saveCheckoutState()});
$("#applyPromo").addEventListener("click",async()=>{const code=$("#promoInput").value.trim().toUpperCase();if(!code){setPromoFeedback("Masukkan kode promo terlebih dahulu.","error");return}if(!cartCount()){setPromoFeedback("Isi keranjang dulu sebelum memakai promo.","error");return}if(!supabaseReady()){setPromoFeedback("Promo belum aktif: database belum disambungkan. Admin perlu menyelesaikan setup Supabase.","error");return}const btn=$("#applyPromo");btn.disabled=true;btn.textContent="Checking…";try{const result=await rpc("preview_promo",{p_code:code,p_subtotal:subtotalNow(),p_discountable_subtotal:discountableSubtotal()});if(!result.valid)throw new Error(result.message||"Kode promo tidak valid atau sudah tidak berlaku.");appliedPromo={code,discount_type:result.discount_type,discount_value:Number(result.discount_value)};setPromoFeedback(`${code} berhasil digunakan! Produk seasonal tidak termasuk potongan. Kamu hemat ${money(discountNow())}.`,"success");renderCart();saveCheckoutState()}catch(err){appliedPromo=null;setPromoFeedback(err.message||"Kode promo tidak dapat digunakan.","error");renderCart()}finally{btn.disabled=false;btn.textContent="Apply"}});
$("#promoInput").addEventListener("input",()=>{if(appliedPromo){appliedPromo=null;renderCart()}saveCheckoutState()});
$("#checkoutForm").addEventListener("input",saveCheckoutState);
$("#checkoutForm").addEventListener("change",saveCheckoutState);
function updatePaymentMethod(){const method=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";const isQris=method==="qris";$("#qrisPaymentDetails").hidden=!isQris;$("#cashPaymentDetails").hidden=isQris;const allowedCash=$("#fulfillmentType").value!=="out_of_town";$("#cashChoice").hidden=!allowedCash;if(!allowedCash&&method==="cash"){document.querySelector('input[name="paymentMethod"][value="qris"]').checked=true;$("#qrisPaymentDetails").hidden=false;$("#cashPaymentDetails").hidden=true;}const qris=document.querySelector('input[name="paymentMethod"]:checked')?.value==="qris";$("#submitOrder").disabled=qris&&!qrisImage.naturalWidth;$("#submitOrder").textContent=qris?"Lanjut ke WhatsApp untuk konfirmasi ↗":"Buat pesanan cash ↗";saveCheckoutState()}
document.querySelectorAll('input[name="paymentMethod"]').forEach(el=>el.addEventListener("change",updatePaymentMethod));
function updateFulfillmentFields(){const type=$("#fulfillmentType").value;const isPickup=type==="pickup";$("#addressField").hidden=isPickup;$("#customerAddress").required=!isPickup;$("#pickupInfo").hidden=!isPickup;$("#shippingField").hidden=type!=="out_of_town";$("#shippingCarrier").required=type==="out_of_town";updateShippingLink();updatePaymentMethod()}
function updateShippingLink(){const carrier=$("#shippingCarrier").value;const link=$("#shippingLink");link.href=carrier==="shopee"?"https://id.shp.ee/n3VP13Ef":"https://jet.co.id/rates";link.textContent=carrier==="shopee"?"Buka checkout ongkir Shopee ↗":"Cek tarif J&T ↗"}
$("#fulfillmentType").addEventListener("change",updateFulfillmentFields);$("#shippingCarrier").addEventListener("change",updateShippingLink);
const todayLocal=(()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")})();$("#scheduledDate").min=todayLocal;
const qrisImage=$("#qrisImage");
function enableCheckout(){updatePaymentMethod()}
qrisImage.addEventListener("load",enableCheckout);
qrisImage.addEventListener("error",()=>{if(document.querySelector('input[name="paymentMethod"]:checked')?.value==="qris"){$("#submitOrder").disabled=true;$("#submitOrder").textContent="QRIS belum dapat dimuat";$("#checkoutStatus").textContent="Gambar QRIS belum berhasil dimuat. Muat ulang halaman atau hubungi admin DalBbang.";}});
if(qrisImage.complete && qrisImage.naturalWidth)enableCheckout();
$("#checkoutForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!cartCount())return;
  if(!supabaseReady()){
    $("#checkoutStatus").textContent="Database belum tersambung. Silakan hubungi admin DalBbang.";
    return;
  }
  const form=e.currentTarget,submit=$("#submitOrder");
  const data=new FormData(form);
  const type=data.get("fulfillmentType");
  const carrier=type==="out_of_town"?data.get("shippingCarrier"):null;
  const address=type==="pickup"?"":String(data.get("customerAddress")||"").trim();
  const items=products.filter(p=>cart[p.id]).map(p=>({id:p.id,quantity:cart[p.id]}));
  submit.disabled=true;
  submit.textContent="Menyimpan pesanan…";
  $("#checkoutStatus").textContent="Mencatat pesanan sebelum membuka WhatsApp…";
  try{
    const result=await rpc("create_order_with_promo",{
      p_customer_name:String(data.get("customerName")).trim(),
      p_customer_phone:String(data.get("customerPhone")).trim(),
      p_customer_address:address,
      p_order_note:String(data.get("orderNote")||"").trim(),
      p_items:items,
      p_promo_code:appliedPromo?.code||null,
      p_scheduled_date:data.get("scheduledDate"),
      p_fulfillment_type:type,
      p_shipping_carrier:carrier,
      p_payment_proof_path:null,
      p_payment_method:document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris"
    });
    if(!result.success)throw new Error(result.message||"Pesanan belum berhasil dicatat.");
    const fulfillmentLabel=type==="pickup"?"Self pickup":type==="out_of_town"?"Pengiriman luar kota ("+(carrier==="jnt"?"J&T":"Shopee")+")":"Delivery lokal (gratis ongkir)";
    const itemLines=products.filter(p=>cart[p.id]).map(p=>"- "+p.name+" x"+cart[p.id]+" = "+money(p.price*cart[p.id]));
    const paymentMethod=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";
    const msg=[
      "Halo DalBbang! Aku MoonBbie, mau konfirmasi pesanan.",
      "Order ID: "+result.order_code,
      "Nama: "+data.get("customerName"),
      "WhatsApp: "+data.get("customerPhone"),
      "Tanggal pesanan: "+data.get("scheduledDate"),
      "Metode: "+fulfillmentLabel,
      "Pembayaran: "+(paymentMethod==="cash"?"Cash (bayar saat pickup/delivery lokal)":"QRIS (menunggu verifikasi)"),
      ...(address?["Alamat: "+address]:[]),
      ...(type==="pickup"?["Lokasi pickup: https://maps.app.goo.gl/5GjiQ2cvMRT4oFPK8"]:[]),
      "Pesanan:",...itemLines,
      "Subtotal: "+money(result.subtotal),
      ...(Number(result.discount)>0?["Diskon: -"+money(result.discount)]:[]),
      "Total pembayaran cookies: "+money(result.total),
      "Status pesanan: Menunggu konfirmasi admin.",
      ...(paymentMethod==="qris"?["Status pembayaran: Menunggu verifikasi.","Aku akan melampirkan screenshot bukti pembayaran QRIS di chat ini."]:["Status pembayaran: Cash / Belum Dibayar."])
    ].join("\n");
    const wa="https://wa.me/"+(config.whatsappNumber||"").replace(/\D/g,"")+"?text="+encodeURIComponent(msg);
    $("#checkoutStatus").textContent="Pesanan "+result.order_code+" berhasil dicatat. Membuka WhatsApp DalBbang… "+(paymentMethod==="qris"?"Lampirkan screenshot bukti pembayaran QRIS di chat.":"Admin akan mengonfirmasi pesanan cash.");
    cart={};appliedPromo=null;clearCheckoutState();renderProducts();renderCart();
    window.location.href=wa;
  }catch(err){
    $("#checkoutStatus").textContent=(err.message||"Ada kendala saat mencatat pesanan.")+" Jika baru memasang Dashboard v2.1, jalankan file dalbbang-v2.1-admin-inventory-payment.sql di Supabase SQL Editor.";
    submit.disabled=false;
    submit.textContent="Coba lagi";
  }
});
$("#menuToggle").addEventListener("click",()=>{const opened=$("#nav").classList.toggle("nav-open");$("#menuToggle").setAttribute("aria-expanded",String(opened))});$("#nav").querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{$("#nav").classList.remove("nav-open");$("#menuToggle").setAttribute("aria-expanded","false")}));document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});$("#year").textContent=new Date().getFullYear();async function loadInventory(){try{products.forEach(p=>p.active=false);const rows=await rpc("public_product_inventory",{});(rows||[]).forEach(row=>{const p=products.find(x=>x.id===row.id);if(p){p.stock=row.stock===null?null:Number(row.stock);p.active=row.active!==false;}});inventoryReady=true;renderProducts();renderSeasonal()}catch(e){products.forEach(p=>p.active=true);console.warn("Inventory not loaded; storefront will use catalog defaults.",e);renderProducts();renderSeasonal()}}
restoreCheckoutState();
if(!supabaseReady())setPromoFeedback("Promo code akan aktif setelah database Supabase disambungkan.");renderProducts();renderSeasonal();renderCart();updateFulfillmentFields();loadInventory();
