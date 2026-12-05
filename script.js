const body=document.body;
const $=s=>document.querySelector(s);
const grid=$("#productGrid"), cartItemsEl=$("#cartItems");
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
const products=window.DALBBANG_PRODUCTS||[];
const config=window.DALBBANG_CONFIG||{};
let cart={}, activeFilter="all", appliedPromo=null;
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
  const filtered=products.filter(p=>(activeFilter==="all"||String(p.price)===activeFilter)&&(`${p.name} ${p.desc}`.toLowerCase().includes(q)));
  $("#resultCount").textContent=`${filtered.length} dari ${products.length} cookies`;
  grid.innerHTML=filtered.length?filtered.map(p=>{
    const qty=cart[p.id]||0;
    return `<article class="product-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy">${p.tag?`<span class="product-tag">${p.tag}</span>`:""}<span class="product-price">${money(p.price)}</span></div><div class="product-info"><h3>${p.name}</h3><p>${p.desc}</p>${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}">＋</button></div>`:`<button class="add-button" data-add="${p.id}"><span>＋</span> Add to cart</button>`}</div></article>`;
  }).join(""):`<div class="no-results"><span>🍪</span><b>Cookies belum ketemu</b><p>Coba kata kunci atau filter harga lainnya.</p></div>`;
}
function cartCount(){return Object.values(cart).reduce((a,b)=>a+b,0)}
function subtotalNow(){return products.reduce((sum,p)=>sum+p.price*(cart[p.id]||0),0)}
function discountNow(){if(!appliedPromo)return 0;const s=subtotalNow();return Math.min(s,appliedPromo.discount_type==="percent"?Math.floor(s*appliedPromo.discount_value/100):Number(appliedPromo.discount_value))}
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
function changeQty(id,delta){cart[id]=(cart[id]||0)+delta;if(cart[id]<=0)delete cart[id];resetPromo();renderProducts();renderCart()}
grid.addEventListener("click",e=>{const add=e.target.closest("[data-add]");if(add){changeQty(add.dataset.add,1);return}const qty=e.target.closest("[data-product-qty]");if(qty)changeQty(qty.dataset.productQty,Number(qty.dataset.change))});
cartItemsEl.addEventListener("click",e=>{const b=e.target.closest("[data-qty]");if(b)changeQty(b.dataset.qty,Number(b.dataset.change))});
$("#filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;$("#filters").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));renderProducts()});
$("#productSearch").addEventListener("input",renderProducts);
$("#cartOpen").addEventListener("click",openCart);$("#floatingCart").addEventListener("click",openCart);$("#cartClose").addEventListener("click",closeCart);$("#cartBackdrop").addEventListener("click",closeCart);
$("#backToCookies").addEventListener("click",()=>{closeCart();$("#cookies").scrollIntoView({behavior:"smooth"})});
$("#goCheckout").addEventListener("click",()=>{$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;$("#checkoutSubtotal").textContent=money(subtotalNow());$("#checkoutTotal").textContent=money(subtotalNow()-discountNow())});
$("#backCart").addEventListener("click",()=>{$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=cartCount()>0;$("#cartFoot").hidden=false});
$("#applyPromo").addEventListener("click",async()=>{const code=$("#promoInput").value.trim().toUpperCase();if(!code){setPromoFeedback("Masukkan kode promo terlebih dahulu.","error");return}if(!cartCount()){setPromoFeedback("Isi keranjang dulu sebelum memakai promo.","error");return}if(!supabaseReady()){setPromoFeedback("Promo belum aktif: database belum disambungkan. Admin perlu menyelesaikan setup Supabase.","error");return}const btn=$("#applyPromo");btn.disabled=true;btn.textContent="Checking…";try{const result=await rpc("preview_promo",{p_code:code,p_subtotal:subtotalNow()});if(!result.valid)throw new Error(result.message||"Kode promo tidak valid atau sudah tidak berlaku.");appliedPromo={code,discount_type:result.discount_type,discount_value:Number(result.discount_value)};setPromoFeedback(`${code} berhasil digunakan! Kamu hemat ${money(discountNow())}.`,"success");renderCart()}catch(err){appliedPromo=null;setPromoFeedback(err.message||"Kode promo tidak dapat digunakan.","error");renderCart()}finally{btn.disabled=false;btn.textContent="Apply"}});
$("#promoInput").addEventListener("input",()=>{if(appliedPromo){appliedPromo=null;renderCart()}});
async function uploadPaymentProof(file){if(!file)throw new Error("Pilih bukti pembayaran terlebih dahulu.");if(file.size>5*1024*1024)throw new Error("Ukuran bukti pembayaran maksimal 5 MB.");const allowed={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};const ext=allowed[file.type];if(!ext)throw new Error("Format bukti pembayaran harus JPG, PNG, atau WebP.");const path=Date.now()+"-"+crypto.randomUUID()+"."+ext;const response=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/storage/v1/object/payment-proofs/"+path,{method:"POST",headers:{"apikey":config.supabaseAnonKey,"Authorization":"Bearer "+config.supabaseAnonKey,"Content-Type":file.type,"x-upsert":"false"},body:file});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.message||"Bukti pembayaran gagal diunggah. Coba lagi.");return path}
function updateFulfillmentFields(){const type=$("#fulfillmentType").value;const isPickup=type==="pickup";$("#addressField").hidden=isPickup;$("#customerAddress").required=!isPickup;$("#pickupInfo").hidden=!isPickup;$("#shippingField").hidden=type!=="out_of_town";$("#shippingCarrier").required=type==="out_of_town";updateShippingLink()}
function updateShippingLink(){const carrier=$("#shippingCarrier").value;const link=$("#shippingLink");link.href=carrier==="shopee"?"https://id.shp.ee/n3VP13Ef":"https://jet.co.id/rates";link.textContent=carrier==="shopee"?"Buka checkout ongkir Shopee ↗":"Cek tarif J&T ↗"}
$("#fulfillmentType").addEventListener("change",updateFulfillmentFields);$("#shippingCarrier").addEventListener("change",updateShippingLink);
const todayLocal=(()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")})();$("#scheduledDate").min=todayLocal;
const qrisImage=$("#qrisImage");qrisImage.addEventListener("load",()=>{qrisImage.hidden=false;$("#qrisPlaceholder").hidden=true;$("#submitOrder").disabled=false;$("#submitOrder").textContent="Kirim pesanan & bukti ke WhatsApp ↗"});qrisImage.addEventListener("error",()=>{qrisImage.hidden=true;$("#qrisPlaceholder").hidden=false;$("#submitOrder").disabled=true;$("#submitOrder").textContent="Menunggu QRIS resmi"});if(qrisImage.complete&&qrisImage.naturalWidth){qrisImage.hidden=false;$("#qrisPlaceholder").hidden=true;$("#submitOrder").disabled=false;$("#submitOrder").textContent="Kirim pesanan & bukti ke WhatsApp ↗"}updateFulfillmentFields();
$("#checkoutForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!cartCount())return;
  if(!supabaseReady()){
    $("#checkoutStatus").textContent="Database belum tersambung. Admin perlu menyelesaikan setup Supabase.";
    return;
  }
  const form=e.currentTarget,submit=e.submitter;
  const data=new FormData(form),file=$("#paymentProof").files[0];
  const type=data.get("fulfillmentType");
  const carrier=type==="out_of_town"?data.get("shippingCarrier"):null;
  const address=type==="pickup"?"":String(data.get("customerAddress")||"").trim();
  const items=products.filter(p=>cart[p.id]).map(p=>({id:p.id,quantity:cart[p.id]}));
  if(!file){$("#checkoutStatus").textContent="Pilih bukti pembayaran terlebih dahulu.";return}
  if(file.size>5*1024*1024){$("#checkoutStatus").textContent="Ukuran bukti pembayaran maksimal 5 MB.";return}
  submit.disabled=true;
  submit.textContent="Menyimpan pesanan…";
  $("#checkoutStatus").textContent="Menyimpan pesanan dan menyiapkan bukti pembayaran…";
  try{
    // Keep a private backup copy in Supabase, then share the original local file to WhatsApp.
    const proofPath=await uploadPaymentProof(file);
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
      p_payment_proof_path:proofPath
    });
    if(!result.success)throw new Error(result.message||"Pesanan belum berhasil dibuat.");
    const fulfillmentLabel=type==="pickup"?"Self pickup":type==="out_of_town"?"Pengiriman luar kota ("+(carrier==="jnt"?"J&T":"Shopee")+")":"Delivery lokal (gratis ongkir)";
    const itemLines=products.filter(p=>cart[p.id]).map(p=>"- "+p.name+" x"+cart[p.id]+" = "+money(p.price*cart[p.id]));
    const msg=[
      "Halo DalBbang! Aku MoonBbie, mau konfirmasi pesanan dan pembayaran QRIS.",
      "Order ID: "+result.order_code,
      "Nama: "+data.get("customerName"),
      "WhatsApp: "+data.get("customerPhone"),
      "Tanggal pesanan: "+data.get("scheduledDate"),
      "Metode: "+fulfillmentLabel,
      ...(address?["Alamat: "+address]:[]),
      "Pesanan:",...itemLines,
      "Subtotal: "+money(result.subtotal),
      ...(Number(result.discount)>0?["Diskon: -"+money(result.discount)]:[]),
      "Total cookies: "+money(result.total),
      "Status: Menunggu verifikasi pembayaran",
      "Bukti pembayaran QRIS aku lampirkan di chat ini."
    ].join("\n");
    const wa="https://wa.me/"+(config.whatsappNumber||"").replace(/\D/g,"")+"?text="+encodeURIComponent(msg);

    // Web Share API hands the selected image file to the device share sheet (choose WhatsApp there).
    let shared=false;
    if(navigator.share && navigator.canShare){
      try{
        const shareData={title:"Bukti pembayaran DalBbang "+result.order_code,text:msg,files:[file]};
        if(navigator.canShare({files:[file]})){
          await navigator.share(shareData);
          shared=true;
        }
      }catch(shareError){
        console.info("File share was not completed; showing WhatsApp fallback.",shareError);
      }
    }

    cart={};appliedPromo=null;renderProducts();renderCart();
    submit.disabled=true;
    submit.textContent="Pesanan sudah dicatat";
    if(shared){
      $("#checkoutStatus").textContent="Pesanan "+result.order_code+" berhasil dicatat. File bukti sudah dibagikan melalui menu berbagi perangkat. Pastikan memilih WhatsApp dan mengirim chat-nya.";
      form.reset();
      updateFulfillmentFields();
    }else{
      const status=$("#checkoutStatus");
      status.textContent="Pesanan "+result.order_code+" berhasil dicatat. Browser ini belum bisa mengirim file langsung. Tekan tautan WhatsApp di bawah, lalu lampirkan file bukti pembayaran yang tadi dipilih.";
      const link=document.createElement("a");
      link.href=wa;link.target="_blank";link.rel="noopener";link.textContent="Buka WhatsApp DalBbang ↗";
      status.append(document.createElement("br"),link);
      const help=document.createElement("small");
      help.className="field-help";
      help.textContent="WhatsApp tidak mengizinkan website menempelkan file otomatis lewat tautan biasa. Pilih file bukti yang sama saat WhatsApp terbuka.";
      status.append(document.createElement("br"),help);
    }
  }catch(err){
    $("#checkoutStatus").textContent=err.message||"Ada kendala saat mengirim pesanan. Coba lagi.";
    submit.disabled=false;
    submit.textContent="Kirim pesanan & bukti ke WhatsApp ↗";
  }
});
$("#menuToggle").addEventListener("click",()=>{const opened=$("#nav").classList.toggle("nav-open");$("#menuToggle").setAttribute("aria-expanded",String(opened))});$("#nav").querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{$("#nav").classList.remove("nav-open");$("#menuToggle").setAttribute("aria-expanded","false")}));document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});$("#year").textContent=new Date().getFullYear();if(!supabaseReady())setPromoFeedback("Promo code akan aktif setelah database Supabase disambungkan.");renderProducts();renderCart();
