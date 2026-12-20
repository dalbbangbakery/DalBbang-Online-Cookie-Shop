const body=document.body;
const $=s=>document.querySelector(s);
const grid=$("#productGrid"), cartItemsEl=$("#cartItems");
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
const escAdmin=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const products=window.DALBBANG_PRODUCTS||[];
const config=window.DALBBANG_CONFIG||{};
let cart={}, activeFilter="all", appliedPromo=null, submittedOrder=null;
let selectedBackpackReward=null, selectedBackpackRewardId=null;
let wishlistIds=new Set();
const CHECKOUT_STORAGE_KEY="dalbbang_checkout_v24";
// Keep a one-time compatibility path for carts saved by v2.1.
const LEGACY_CHECKOUT_STORAGE_KEY="dalbbang_checkout_v22";
const OLDER_CHECKOUT_STORAGE_KEY="dalbbang_checkout_v21";
let inventoryReady=false;
// Do not allow startup UI updates to overwrite persisted checkout before restore finishes.
let checkoutStateReady=false;
function saveCheckoutState(){
  if(!checkoutStateReady)return;
  const form=$("#checkoutForm"); if(!form)return;
  const fields={}; new FormData(form).forEach((v,k)=>{fields[k]=v});
  const payment=document.querySelector('input[name="paymentMethod"]:checked');
  try{localStorage.setItem(CHECKOUT_STORAGE_KEY,JSON.stringify({cart,fields,promoInput:$("#promoInput")?.value||"",paymentMethod:payment?.value||"qris",appliedPromo,checkoutOpen:!form.hidden,submittedOrder,selectedBackpackRewardId:selectedBackpackReward?.id||selectedBackpackRewardId||null,savedAt:Date.now()}));}catch(e){}
}
function restoreCheckoutState(){
  try{
    const raw=localStorage.getItem(CHECKOUT_STORAGE_KEY)||localStorage.getItem(LEGACY_CHECKOUT_STORAGE_KEY)||localStorage.getItem(OLDER_CHECKOUT_STORAGE_KEY);
    if(!raw){checkoutStateReady=true;return;}
    const saved=JSON.parse(raw);
    if(!saved||typeof saved!=="object")throw new Error("Saved checkout data is invalid.");
    if(saved.cart&&typeof saved.cart==="object"){
      const valid={}; Object.entries(saved.cart).forEach(([id,qty])=>{const product=products.find(p=>p.id===id);const n=Math.floor(Number(qty));if(product&&Number.isFinite(n)&&n>0)valid[id]=Number.isInteger(product.stock)&&product.stock!==null?Math.min(n,product.stock):Math.min(n,99)});cart=valid;
    }
    if(saved.appliedPromo)appliedPromo=saved.appliedPromo;
    selectedBackpackRewardId=saved.selectedBackpackRewardId||null;
    submittedOrder=saved.submittedOrder||null;
    if(saved.promoInput!==undefined)$("#promoInput").value=saved.promoInput;
    Object.entries(saved.fields||{}).forEach(([k,v])=>{const el=$(`[name="${CSS.escape(k)}"]`);if(el)el.value=v});
    const radio=document.querySelector(`input[name="paymentMethod"][value="${saved.paymentMethod||"qris"}"]`);if(radio)radio.checked=true;
    if(saved.checkoutOpen||submittedOrder){$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;}
    if(submittedOrder){const status=$("#checkoutStatus");if(status)status.textContent=`Pesanan ${submittedOrder.order_code} sudah tercatat. Detail checkout tetap disimpan di perangkat ini. Selesaikan pembayaran/kirim bukti melalui WhatsApp. Jangan tekan buat pesanan lagi untuk order yang sama.`;const submit=$("#submitOrder");if(submit){submit.disabled=true;submit.textContent="Pesanan sudah tercatat";}const resume=$("#newOrderButton");if(resume)resume.hidden=false;}
    checkoutStateReady=true;
  }catch(e){
    // Keep saving disabled if restore fails; never replace a possibly recoverable record with blanks.
    console.warn("Checkout restore failed; preserving stored data.",e);
    checkoutStateReady=false;
  }
}
function clearCheckoutState(){submittedOrder=null;try{localStorage.removeItem(CHECKOUT_STORAGE_KEY);localStorage.removeItem(LEGACY_CHECKOUT_STORAGE_KEY);localStorage.removeItem(OLDER_CHECKOUT_STORAGE_KEY)}catch(e){}}
function startFreshOrder(){if(!confirm("Mulai pesanan baru? Data checkout dan keranjang yang tersimpan akan dibersihkan."))return;cart={};appliedPromo=null;selectedBackpackReward=null;selectedBackpackRewardId=null;submittedOrder=null;clearCheckoutState();const form=$("#checkoutForm");if(form)form.reset();$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=false;$("#cartFoot").hidden=false;$("#newOrderButton").hidden=true;$("#checkoutStatus").textContent="";$("#submitOrder").disabled=false;renderProducts();renderCart();saveCheckoutState();}
// Restore synchronously before attaching any autosave behavior or running UI initialization.
restoreCheckoutState();
window.addEventListener("pagehide",saveCheckoutState);
window.addEventListener("beforeunload",saveCheckoutState);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")saveCheckoutState()});


const MEMBER_SESSION_KEY="dalbbang_moonbbies_session";
let memberSession=null,memberMode="login";
let checkoutSavedAddresses=[];
let guestReminderConfirmed=false;
function memberHeaders(token=memberSession?.access_token||config.supabaseAnonKey){return {"Content-Type":"application/json","apikey":config.supabaseAnonKey,"Authorization":"Bearer "+token};}
function setMemberMessage(message){const el=$("#memberAuthMessage");if(el)el.textContent=message||"";}
function openMemberModal(){ $("#memberModal").hidden=false;const onProfile=location.hash==="#profile";$("#memberModal").classList.toggle("member-page-mode",onProfile);$("#memberBackdrop").hidden=onProfile;document.body.classList.toggle("member-open",!onProfile); }
function closeMemberModal(){ if(location.hash==="#profile"){location.hash="#home";return;}$("#memberModal").hidden=true;$("#memberBackdrop").hidden=true;document.body.classList.remove("member-open"); }
function setMemberMode(mode){
  memberMode=mode;
  document.querySelectorAll("[data-member-mode]").forEach(b=>b.classList.toggle("active",b.dataset.memberMode===mode));
  const signup=mode==="signup";
  $("#memberNameField").hidden=!signup;
  $("#memberPhoneField").hidden=!signup;
  $("#memberIdentifierField").hidden=signup;
  $("#memberEmailField").hidden=!signup;
  $("#memberAuthForm [name='identifier']").required=!signup;
  $("#memberAuthForm [name='email']").required=signup;
  $("#memberAuthForm [name='password']").minLength=signup?8:0;
  $("#memberAuthForm [name='password']").autocomplete=signup?"new-password":"current-password";
  $("#memberAuthSubmit").textContent=signup?"Buat akun MoonBbies":"Login MoonBbies";
  $("#memberTitle").textContent=signup?"Join the MoonBbies ♡":"A little more moonlight ♡";
  setMemberMessage("");
}
async function memberAuthRequest(path,body){
  const res=await fetch(config.supabaseUrl.replace(/\/$/,"")+path,{method:"POST",headers:{"Content-Type":"application/json","apikey":config.supabaseAnonKey},body:JSON.stringify(body)});
  const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.msg||data.message||data.error_description||"Autentikasi belum berhasil.");return data;
}
function saveMemberSession(session){memberSession=session;try{localStorage.setItem(MEMBER_SESSION_KEY,JSON.stringify(session));}catch(e){}if(typeof renderCart==="function")renderCart();if(!$("#checkoutForm")?.hidden)loadCheckoutSavedAddresses();}
async function refreshMemberSession(){
  if(!memberSession?.refresh_token)return false;
  const refreshed=await memberAuthRequest("/auth/v1/token?grant_type=refresh_token",{refresh_token:memberSession.refresh_token});
  if(!refreshed.access_token)return false;saveMemberSession(refreshed);return true;
}
function clearMemberSession(){memberSession=null;wishlistIds=new Set();selectedBackpackReward=null;selectedBackpackRewardId=null;saveCheckoutState();renderProducts();renderCart();try{localStorage.removeItem(MEMBER_SESSION_KEY)}catch(e){}$("#memberAuthView").hidden=false;$("#memberAccountView").hidden=true;$("#memberPhoneView").hidden=true;$("#memberRecoveryView").hidden=true;$("#memberResetView").hidden=true;$("#memberButtonLabel").textContent="My Profile";}

async function loadMemberWishlist(){
 const el=$("#memberWishlist");
 if(!el||!memberSession?.user?.id)return;
 el.innerHTML='<p class="member-intro">Memuat wishlist...</p>';
 try{
  const r=await memberApi("/rest/v1/moonbbie_wishlist?select=product_id&user_id=eq."+encodeURIComponent(memberSession.user.id)+"&order=created_at.desc");
  const rows=await r.json().catch(()=>[]);
  if(!r.ok)throw new Error(rows.message||"Wishlist belum dapat dimuat.");
  wishlistIds=new Set(rows.map(x=>String(x.product_id)));
  renderProducts();
  const saved=products.filter(p=>wishlistIds.has(String(p.id)));
  el.innerHTML=saved.length?saved.map(p=>`<article class="wishlist-item">
    <img src="./assets/products/${encodeURIComponent(p.image)}" alt="${escAdmin(p.name)}" loading="lazy">
    <div class="wishlist-item-info"><b>${escAdmin(p.name)}</b><small>${money(p.price)}</small><p>${escAdmin(p.desc||"")}</p>
      <div class="wishlist-item-actions"><button type="button" class="add-button" data-wishlist-add="${escAdmin(String(p.id))}">Add to cart</button><button type="button" class="wishlist-remove" data-wishlist-remove="${escAdmin(String(p.id))}">Remove</button></div>
    </div></article>`).join(""):'<div class="wishlist-empty"><span>♡</span><b>Wishlist kamu masih kosong</b><p>Simpan cookies favoritmu dengan menekan ikon hati pada produk.</p></div>';
 }catch(e){
  el.innerHTML=`<p class="member-intro">${escAdmin(e.message||"Wishlist belum dapat dimuat.")}</p>`;
 }
}
async function toggleWishlist(productId){
 if(!memberSession?.access_token){openMemberModal();setMemberMode("login");setMemberMessage("Login MoonBbie untuk menyimpan cookies ke Wishlist.");return;}
 const id=String(productId),exists=wishlistIds.has(id);
 try{
  if(exists){
   const r=await memberApi("/rest/v1/moonbbie_wishlist?user_id=eq."+encodeURIComponent(memberSession.user.id)+"&product_id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{"Prefer":"return=minimal"}});
   if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.message||"Tidak dapat menghapus dari Wishlist.");}
   wishlistIds.delete(id);
  }else{
   const p=products.find(x=>String(x.id)===id);if(!p)throw new Error("Produk tidak ditemukan.");
   const r=await memberApi("/rest/v1/moonbbie_wishlist",{method:"POST",headers:{"Prefer":"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify({user_id:memberSession.user.id,product_id:id})});
   if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.message||"Tidak dapat menyimpan ke Wishlist.");}
   wishlistIds.add(id);
  }
  renderProducts();
  if(document.querySelector('[data-account-panel="wishlist"]:not([hidden])'))await loadMemberWishlist();
 }catch(e){alert(e.message||"Wishlist gagal diperbarui.");}
}
document.addEventListener("click",e=>{
 const toggle=e.target.closest("[data-wishlist-toggle]");
 if(toggle){e.preventDefault();toggleWishlist(toggle.dataset.wishlistToggle);return;}
 const remove=e.target.closest("[data-wishlist-remove]");
 if(remove){e.preventDefault();toggleWishlist(remove.dataset.wishlistRemove);return;}
 const add=e.target.closest("[data-wishlist-add]");
 if(add){e.preventDefault();changeQty(add.dataset.wishlistAdd,1);return;}
});
const MEMBERSHIP_TIERS=[
 {key:"new_moon",name:"New Moon",threshold:0,multiplier:1,emblem:"☾",benefits:["Moon Points multiplier 1.0x"]},
 {key:"crescent_moon",name:"Crescent Moon",threshold:300000,multiplier:1.25,emblem:"☽",benefits:["Moon Points multiplier 1.25x"]},
 {key:"half_moon",name:"Half Moon",threshold:750000,multiplier:1.5,emblem:"◐",benefits:["Moon Points multiplier 1.5x","Birthday Free Cookie"]},
 {key:"full_moon",name:"Full Moon",threshold:1500000,multiplier:2,emblem:"●",benefits:["Moon Points multiplier 2.0x","Birthday Free Cookie"]}
];
function getJakartaQuarterWindow(){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit"}).formatToParts(new Date());
 const year=Number(parts.find(p=>p.type==="year").value),month=Number(parts.find(p=>p.type==="month").value);
 const quarter=Math.floor((month-1)/3)+1,startMonth=(quarter-1)*3+1;
 const pad=n=>String(n).padStart(2,"0");
 const startDate=`${year}-${pad(startMonth)}-01`;
 const endYear=startMonth===10?year+1:year,endMonth=startMonth===10?1:startMonth+3;
 const endDate=`${endYear}-${pad(endMonth)}-01`;
 return {year,quarter,startDate,endDate,startIso:`${startDate}T00:00:00+07:00`,endIso:`${endDate}T00:00:00+07:00`};
}
async function loadMembershipProgress(){
 const ids=["memberLifetimeSpend","memberMembershipLevel","memberMembershipProgress","memberMembershipProgressFill","memberMembershipProgressBar","memberMembershipProgressStart","memberMembershipProgressTarget","memberMembershipNextName","memberMembershipRemaining","memberMembershipNextBenefits","memberMembershipBenefits","memberMembershipNextBenefitsList","memberMembershipEmblem","memberMembershipDataNote","memberMembershipNextTier","memberMembershipBadge"];
 if(!memberSession?.user?.id||!$("#memberLifetimeSpend"))return;
 try{
  const period=getJakartaQuarterWindow();
  const params=new URLSearchParams({
   select:"total,payment_status,order_status,created_at",
   member_user_id:"eq."+memberSession.user.id,
   payment_status:"eq.verified",
   created_at:"gte."+period.startIso,
   and:"(created_at.lt."+period.endIso+")",
   order:"created_at.asc",
   limit:"2000"
  });
  const r=await memberApi("/rest/v1/orders?"+params.toString());
  const rows=await r.json();if(!r.ok)throw new Error(rows.message||"Quarterly spending belum dapat dimuat.");
  const spend=rows.filter(o=>!/(cancelled|canceled|rejected|refunded)/i.test(String(o.order_status||""))).reduce((sum,o)=>sum+Math.max(0,Number(o.total)||0),0);
  const tierIndex=MEMBERSHIP_TIERS.reduce((idx,t,i)=>spend>=t.threshold?i:idx,0);
  const current=MEMBERSHIP_TIERS[tierIndex],next=MEMBERSHIP_TIERS[tierIndex+1]||null;
  const levelEl=$("#memberMembershipLevel"),progressEl=$("#memberMembershipProgress"),emblem=$("#memberMembershipEmblem");
  const quarterLabel=`Q${period.quarter} ${period.year}`;
  const nextQuarter=period.quarter===4?1:period.quarter+1,nextYear=period.quarter===4?period.year+1:period.year;
  const nextQuarterLabel=`Q${nextQuarter} ${nextYear}`;
  const badge=$("#memberMembershipBadge");if(badge)badge.textContent=`${quarterLabel} → ${nextQuarterLabel}`;
  if(levelEl)levelEl.textContent=current.name;
  if(progressEl)progressEl.textContent=next?`Transaksi terverifikasi pada ${quarterLabel} menentukan tier ${nextQuarterLabel}. Target berikutnya: ${next.name}.`:`Kamu mencapai tier tertinggi berdasarkan transaksi ${quarterLabel}.`;
  if(emblem)emblem.textContent=current.emblem;
  $("#memberLifetimeSpend").textContent=money(spend);
  const start=current.threshold,end=next?next.threshold:current.threshold;
  const progress=next?Math.max(0,Math.min(100,((spend-start)/(end-start))*100)):100;
  $("#memberMembershipProgressFill").style.width=progress+"%";
  $("#memberMembershipProgressBar").setAttribute("aria-valuenow",String(Math.round(progress)));
  $("#memberMembershipProgressStart").textContent=current.name;
  $("#memberMembershipProgressTarget").textContent=next?next.name+" · "+money(next.threshold):"Top Membership";
  $("#memberMembershipNextTier").hidden=!next;
  if(next){$("#memberMembershipNextName").textContent=next.name;$("#memberMembershipRemaining").textContent=money(Math.max(0,next.threshold-spend))+" lagi";$("#memberMembershipNextBenefits").textContent="Moon Points multiplier "+next.multiplier.toLocaleString("id-ID")+"x";}
  $("#memberMembershipBenefits").innerHTML=current.benefits.map(x=>"<li>"+escAdmin(x)+"</li>").join("");
  $("#memberMembershipNextBenefitsList").innerHTML=(next?next.benefits:["Seluruh benefit tier tertinggi"]).map(x=>"<li>"+escAdmin(x)+"</li>").join("");
  $("#memberMembershipDataNote").textContent=`Perhitungan tier ${nextQuarterLabel} berdasarkan transaksi dengan pembayaran terverifikasi selama ${quarterLabel} (${period.startDate} sampai sebelum ${period.endDate}, WIB). Tier resmi diperbarui oleh Membership Engine setelah kuartal ini ditutup.`;
 }catch(err){
  $("#memberMembershipDataNote").textContent="Progress membership belum dapat dimuat: "+(err.message||"coba lagi nanti");
 }
}
function applyCustomerRoute(){
 const route=(location.hash||"#home").slice(1);
 const allowed=["home","cookies","story","moon-shop","profile"];
 const active=allowed.includes(route)?route:"home";
 document.body.dataset.route=active;
 const profile=active==="profile";
 const modal=$("#memberModal");
 if(profile){
  modal.hidden=false;modal.classList.add("member-page-mode");$("#memberBackdrop").hidden=true;document.body.classList.remove("member-open");
  if(memberSession?.access_token){setMemberRecoveryView("memberAccountView");loadMemberAccount().catch(e=>setMemberMessage(e.message));}
  else{setMemberRecoveryView("memberAuthView");setMemberMode("login");}
 }else{
  if(modal.classList.contains("member-page-mode")){modal.hidden=true;modal.classList.remove("member-page-mode");}
  if(!modal.hidden){$("#memberBackdrop").hidden=false;document.body.classList.add("member-open");}
 }
 if(active==="moon-shop")window.scrollTo({top:0,behavior:"instant"});
}
window.addEventListener("hashchange",applyCustomerRoute);
async function loadMemberAccount(){
  if(!memberSession?.access_token)return;
  const ensure=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/ensure_moonbbie_profile",{method:"POST",headers:memberHeaders(),body:JSON.stringify({p_display_name:memberSession.user?.user_metadata?.display_name||memberSession.user?.email?.split("@")[0]||"MoonBbie",p_phone_number:memberSession.user?.user_metadata?.phone_number||""})});
  if(!ensure.ok){const e=await ensure.json().catch(()=>({}));throw new Error(e.message||"Profil MoonBbies belum bisa dimuat.");}
  const [profileRes,ledgerRes]=await Promise.all([
    fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/moonbbie_profiles?select=display_name,phone_number,points_balance,avatar_url,avatar_choice,birth_date,membership_level&user_id=eq."+encodeURIComponent(memberSession.user.id),{headers:memberHeaders()}),
    fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/moonbbie_points_ledger?select=points,amount_basis,created_at,order_code&user_id=eq."+encodeURIComponent(memberSession.user.id)+"&order=created_at.desc&limit=30",{headers:memberHeaders()})
  ]);
  const profiles=await profileRes.json().catch(()=>[]),ledger=await ledgerRes.json().catch(()=>[]);
  if(!profileRes.ok)throw new Error(profiles.message||"Tidak dapat membaca profil member.");
  const profile=profiles[0]||{display_name:"MoonBbie",points_balance:0};
  if(!profile.phone_number){$("#memberAuthView").hidden=true;$("#memberAccountView").hidden=true;$("#memberPhoneView").hidden=false;return;}
  $("#memberAuthView").hidden=true;$("#memberPhoneView").hidden=true;$("#memberAccountView").hidden=false;
  $("#memberPointsBalance").textContent=Number(profile.points_balance||0).toLocaleString("id-ID")+" MP";
  $("#memberWelcome").textContent="Welcome, "+profile.display_name+"!";
  $("#memberLedger").innerHTML=ledgerRes.ok&&ledger.length?ledger.map(x=>`<div class="member-ledger-row"><span><b>+${Number(x.points).toLocaleString("id-ID")} MP</b><small>${x.order_code||"Pesanan"} · ${new Date(x.created_at).toLocaleDateString("id-ID")}</small></span><strong>${money(x.amount_basis)}</strong></div>`).join(""):'<p>Belum ada Moon Points. Selesaikan pembelian pertamamu untuk mulai mengumpulkan poin!</p>';
  $("#memberAuthView").hidden=true;$("#memberPhoneView").hidden=true;$("#memberRecoveryView").hidden=true;$("#memberResetView").hidden=true;$("#memberAccountView").hidden=false;$("#memberButtonLabel").textContent="My Profile";
  const pf=$("#memberProfileForm");if(pf){pf.elements.displayName.value=profile.display_name||"";pf.elements.phoneNumber.value=profile.phone_number||"";pf.elements.email.value=memberSession.user?.email||"";if(pf.elements.birthDate)pf.elements.birthDate.value=profile.birth_date||"";const levelNames={new_moon:"New Moon",crescent_moon:"Crescent Moon",half_moon:"Half Moon",full_moon:"Full Moon"};const levelEl=$("#memberMembershipLevel"),levelSub=$("#memberMembershipProgress");if(levelEl)levelEl.textContent=levelNames[profile.membership_level]||"New Moon";if(levelSub)levelSub.textContent="Membership dievaluasi setiap kuartal.";pf.dataset.avatarUrl=profile.avatar_url||"";pf.dataset.avatarChoice=profile.avatar_choice||"";const preview=$("#memberAvatarPreview");if(preview){preview.innerHTML=profile.avatar_url?`<img src="${escAdmin(profile.avatar_url)}" alt="Foto profil">`:escAdmin(profile.avatar_choice||"🌙");}}
  await Promise.all([loadMemberOrders(),loadMemberAddresses(),loadMemberWishlist(),loadMemberReviews(),loadMoonShopMember(),loadMemberBackpack(),loadMembershipProgress()]);if(selectedBackpackRewardId)await restoreSelectedBackpackReward();
}

document.addEventListener("click",e=>{
 const button=e.target.closest("[data-toggle-password]");
 if(!button)return;
 const wrap=button.closest(".password-input-wrap");
 const input=wrap?.querySelector("input");
 if(!input)return;
 const reveal=input.type==="password";
 input.type=reveal?"text":"password";
 button.setAttribute("aria-pressed",String(reveal));
 button.setAttribute("aria-label",reveal?"Sembunyikan password":"Tampilkan password");
 button.title=reveal?"Sembunyikan password":"Tampilkan password";
 button.textContent=reveal?"◉":"👁";
});
function memberApi(path,options={}){
 return fetch(config.supabaseUrl.replace(/\/$/,"")+path,{...options,headers:{...memberHeaders(),...(options.headers||{}),"Content-Type":"application/json"}});
}
function showMemberAccountTab(name){
 document.querySelectorAll("[data-account-tab]").forEach(b=>b.classList.toggle("active",b.dataset.accountTab===name));
 document.querySelectorAll("[data-account-panel]").forEach(p=>p.hidden=p.dataset.accountPanel!==name);
}


let approvedReviewSummaryCache=null,approvedReviewSummaryPromise=null;
async function loadApprovedProductReviewSummaries(){
 const paint=()=>document.querySelectorAll("[data-product-review-summary]").forEach(el=>{const a=approvedReviewSummaryCache?.[String(el.dataset.productReviewSummary)];el.innerHTML=a?`<small class="product-review-summary-text">★ ${(a.sum/a.count).toFixed(1)} · ${a.count} review</small>`:"";});
 if(approvedReviewSummaryCache){paint();return;}
 if(approvedReviewSummaryPromise){await approvedReviewSummaryPromise;paint();return;}
 approvedReviewSummaryPromise=(async()=>{
  const r=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/moonbbie_product_reviews?select=product_id,rating&status=eq.approved&limit=1000",{headers:{"apikey":config.supabaseAnonKey}});
  if(!r.ok)return;const rows=await r.json(),agg={};
  rows.forEach(x=>{const k=String(x.product_id);agg[k]??={sum:0,count:0};agg[k].sum+=Number(x.rating);agg[k].count++});
  approvedReviewSummaryCache=agg;
 })();
 try{await approvedReviewSummaryPromise;paint()}catch{}finally{approvedReviewSummaryPromise=null;}
}

async function loadMemberReviews(){
 const el=$("#memberReviewList");if(!el||!memberSession?.user?.id)return;
 el.innerHTML='<p class="member-intro">Memuat pesanan...</p>';
 try{
  const r=await memberApi("/rest/v1/orders?select=id,order_code,order_status,payment_status,items,created_at&member_user_id=eq."+encodeURIComponent(memberSession.user.id)+"&order=created_at.desc&limit=100");
  const orders=await r.json();if(!r.ok)throw new Error(orders.message||"Pesanan belum dapat dimuat.");
  const existingR=await memberApi("/rest/v1/moonbbie_product_reviews?select=id,order_id,product_id,rating,review_text,status&user_id=eq."+encodeURIComponent(memberSession.user.id));
  const existing=await existingR.json();if(!existingR.ok)throw new Error(existing.message||"Review belum dapat dimuat.");
  const byKey=new Map(existing.map(x=>[String(x.order_id)+":"+String(x.product_id),x]));
  const eligible=orders.filter(o=>o.payment_status==="verified"&&o.order_status==="completed");
  el.innerHTML=eligible.length?eligible.map(o=>{
   const items=Array.isArray(o.items)?o.items:[];
   return `<article class="review-order"><b>${escAdmin(o.order_code||"Pesanan")}</b><small>${new Date(o.created_at).toLocaleDateString("id-ID")}</small>${items.map(it=>{
    const pid=String(it.product_id??it.id??it.productId??"");if(!pid)return "";
    const old=byKey.get(String(o.id)+":"+pid);
    return `<div class="review-product"><div><b>${escAdmin(products.find(p=>String(p.id)===pid)?.name||it.name||it.product_name||"Cookie")}</b>${old?`<span class="review-status">${escAdmin(old.status)} · ${"★".repeat(Number(old.rating||0))}</span>`:`<form class="product-review-form" data-review-order="${o.id}" data-review-product="${escAdmin(pid)}" data-review-name="${escAdmin(products.find(p=>String(p.id)===pid)?.name||it.name||it.product_name||"Cookie")}"><fieldset class="review-rating-field"><legend>Rating</legend><div class="review-star-picker" role="radiogroup" aria-label="Pilih rating 1 sampai 5"><input type="hidden" name="rating" value="" required><button type="button" class="review-star" data-rating-value="1" role="radio" aria-checked="false" aria-label="1 bintang">★</button><button type="button" class="review-star" data-rating-value="2" role="radio" aria-checked="false" aria-label="2 bintang">★</button><button type="button" class="review-star" data-rating-value="3" role="radio" aria-checked="false" aria-label="3 bintang">★</button><button type="button" class="review-star" data-rating-value="4" role="radio" aria-checked="false" aria-label="4 bintang">★</button><button type="button" class="review-star" data-rating-value="5" role="radio" aria-checked="false" aria-label="5 bintang">★</button></div><small class="review-rating-hint">Pilih 1 sampai 5 bintang</small></fieldset><label>Ceritakan pengalamanmu<textarea name="reviewText" rows="3" maxlength="1000" required placeholder="Bagaimana cookies-nya?"></textarea></label><label>Foto (opsional)<input type="file" name="reviewPhoto" accept="image/png,image/jpeg,image/webp"></label><button class="checkout-button" type="submit">Kirim Review</button><p class="member-message"></p></form>`}</div></div>`;
   }).join("")}</article>`;
  }).join(""):'<p class="member-intro">Review tersedia setelah pesanan berstatus selesai dan pembayaran terverifikasi.</p>';
 }catch(e){el.innerHTML=`<p class="member-message">${escAdmin(e.message)}</p>`;}
}
function populateMoonShopCookieOptions(){
 const select=$("#moonShopCookieSelect");if(!select)return;
 const available=products.filter(p=>p.active!==false&&!(Number.isInteger(p.stock)&&p.stock<=0));
 select.innerHTML='<option value="">Pilih cookie favoritmu</option>'+available.map(p=>`<option value="${escAdmin(p.id)}">${escAdmin(p.name)}${Number.isInteger(p.stock)?` · stok ${p.stock}`:""}</option>`).join("");
}
async function loadMoonShopMember(){
 const history=$("#moonShopMemberHistory");populateMoonShopCookieOptions();
 if(!history||!memberSession?.user?.id){if(history)history.innerHTML='<p>Login MoonBbie untuk melihat riwayat redemption.</p>';return;}
 try{
  const r=await memberApi("/rest/v1/moonbbie_point_redemptions?select=id,reward_name,selected_product_name,points_spent,status,created_at,used_order_code,used_at&user_id=eq."+encodeURIComponent(memberSession.user.id)+"&order=created_at.desc&limit=20");
  const rows=await r.json();if(!r.ok)throw new Error(rows.message||"Riwayat redemption belum dapat dimuat.");
  history.innerHTML="<h4>Recent Redemptions</h4>"+(rows.length?rows.map(x=>`<div class="member-ledger-row"><span><b>${escAdmin(x.selected_product_name||x.reward_name)}</b><small>${new Date(x.created_at).toLocaleString("id-ID")} · ${x.status==="approved"?(x.selected_product_name?"Ready to Use":"Legacy reward · hubungi Admin"):x.status==="used"?"Used":x.status==="pending"?"Menunggu persetujuan":x.status==="rejected"?"Ditolak":"Diproses"}</small></span><strong>−${Number(x.points_spent)} MP</strong></div>`).join(""):"<p>Belum ada penukaran.</p>");
 }catch(e){history.innerHTML=`<p class="member-message">${escAdmin(e.message)}</p>`;}
}
async function loadMemberBackpack(){
 const el=$("#memberBackpackItems");if(!el||!memberSession?.user?.id)return;
 el.innerHTML='<p>Memuat reward...</p>';
 try{
  const r=await memberApi("/rest/v1/moonbbie_point_redemptions?select=id,reward_name,selected_product_id,selected_product_name,points_spent,status,created_at,used_order_code,used_at&user_id=eq."+encodeURIComponent(memberSession.user.id)+"&status=in.(approved,used)&selected_product_id=not.is.null&order=created_at.desc&limit=100");
  const rows=await r.json();if(!r.ok)throw new Error(rows.message||"My Backpack belum dapat dimuat.");
  el.innerHTML=rows.length?rows.map(x=>{const ready=x.status==="approved";return `<article class="backpack-reward-card"><div class="backpack-reward-icon">🍪</div><div class="backpack-reward-copy"><b>${escAdmin(x.reward_name||"Free Cookie")}</b><strong>${escAdmin(x.selected_product_name||"Cookie pilihan")}</strong><small>Ditukar ${new Date(x.created_at).toLocaleDateString("id-ID")} · ${Number(x.points_spent)} MP</small><span class="backpack-status ${ready?"ready":"used"}">${ready?"Ready to Use":"Used"}</span>${ready?`<button type="button" class="checkout-button" data-use-backpack="${x.id}" data-product-id="${escAdmin(x.selected_product_id)}" data-product-name="${escAdmin(x.selected_product_name)}">Use Reward</button>`:`<small>Order: ${escAdmin(x.used_order_code||"-")}</small>`}</div></article>`;}).join(""):'<div class="backpack-empty"><span>🎒</span><b>Your backpack is waiting</b><p>Reward yang sudah disetujui Admin akan muncul di sini.</p></div>';
 }catch(e){el.innerHTML=`<p class="member-message">${escAdmin(e.message)}</p>`;}
}
async function restoreSelectedBackpackReward(){
 if(!selectedBackpackRewardId||!memberSession?.user?.id)return;
 try{
  const r=await memberApi("/rest/v1/moonbbie_point_redemptions?select=id,selected_product_id,selected_product_name,status&id=eq."+encodeURIComponent(selectedBackpackRewardId)+"&user_id=eq."+encodeURIComponent(memberSession.user.id)+"&limit=1");
  const rows=await r.json();const x=rows?.[0];
  if(!r.ok||!x||x.status!=="approved"||!cart[x.selected_product_id]){selectedBackpackReward=null;selectedBackpackRewardId=null;renderCart();saveCheckoutState();return;}
  selectedBackpackReward=x;renderCart();saveCheckoutState();
 }catch{selectedBackpackReward=null;selectedBackpackRewardId=null;renderCart();saveCheckoutState();}
}
async function redeemMoonCookie(){
 const msg=$("#moonShopMemberMessage"),btn=$("#redeemMoonCookie"),select=$("#moonShopCookieSelect");if(!memberSession){msg.textContent="Login MoonBbie diperlukan untuk menukar Moon Points.";return;}
 const productId=select?.value;if(!productId){msg.textContent="Pilih cookie yang ingin kamu tukarkan terlebih dahulu.";return;}
 const product=products.find(p=>p.id===productId);if(!product||product.active===false||(Number.isInteger(product.stock)&&product.stock<=0)){msg.textContent="Cookie ini sedang tidak tersedia. Pilih cookie lainnya.";return;}
 if(!confirm(`Tukarkan 200 Moon Points untuk ${product.name}?`))return;
 btn.disabled=true;msg.textContent="Memproses redemption...";
 try{const r=await memberApi("/rest/v1/rpc/redeem_moonbbie_free_cookie",{method:"POST",body:JSON.stringify({p_product_id:productId})});const data=await r.json();if(!r.ok)throw new Error(data.message||"Redemption gagal.");msg.textContent=`Permintaan ${product.name} berhasil dikirim. Setelah disetujui Admin, reward akan masuk ke My Backpack.`;await loadMemberAccount();await loadMoonShopMember();}
 catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}
}
async function useBackpackReward(id,productId,productName){
 if(!memberSession){alert("Login MoonBbie diperlukan.");return;}
 if(submittedOrder){alert("Pesanan sebelumnya sudah tercatat. Klik Mulai Pesanan Baru di keranjang sebelum menggunakan reward.");return;}
 const p=products.find(x=>String(x.id)===String(productId));if(!p||p.active===false||(Number.isInteger(p.stock)&&p.stock<=0)){alert("Cookie pilihan sedang tidak tersedia. Reward tetap aman di My Backpack.");return;}
 if(selectedBackpackReward&&String(selectedBackpackReward.id)!==String(id)){if(!confirm("Ganti reward yang sedang dipilih untuk checkout?"))return;}
 if(!cart[p.id]){if(Number.isInteger(p.stock)&&p.stock<1){alert("Stok cookie sudah habis.");return;}cart[p.id]=1;}selectedBackpackRewardId=String(id);selectedBackpackReward={id:String(id),selected_product_id:p.id,selected_product_name:productName||p.name,status:"approved"};resetPromo("Kode promo dihapus karena reward Backpack tidak dapat digabung dengan voucher promo.");renderProducts();renderCart();saveCheckoutState();openCart();
 const note=$("#checkoutStatus");if(note)note.textContent=`Reward ${productName||p.name} dipilih. Satu cookie akan gratis setelah pesanan berhasil dicatat.`;
}

document.addEventListener("click",e=>{
 const use=e.target.closest("[data-use-backpack]");if(use){useBackpackReward(use.dataset.useBackpack,use.dataset.productId,use.dataset.productName);return;}
 const star=e.target.closest(".review-star");if(!star)return;
 const picker=star.closest(".review-star-picker");if(!picker)return;
 const value=Number(star.dataset.ratingValue),hidden=picker.querySelector('input[name="rating"]');
 hidden.value=String(value);
 picker.querySelectorAll(".review-star").forEach(btn=>{
  const active=Number(btn.dataset.ratingValue)<=value;
  btn.classList.toggle("is-selected",active);
  btn.setAttribute("aria-checked",Number(btn.dataset.ratingValue)===value?"true":"false");
 });
 const hint=picker.parentElement.querySelector(".review-rating-hint");
 if(hint)hint.textContent=`${value}/5 bintang dipilih`;
});

document.addEventListener("submit",async e=>{
 const form=e.target.closest(".product-review-form");if(!form)return;e.preventDefault();
 const btn=form.querySelector("button[type=submit]"),msg=form.querySelector(".member-message"),fd=new FormData(form);
 if(!Number(fd.get("rating"))){msg.textContent="Pilih rating bintang terlebih dahulu.";return;}
 btn.disabled=true;msg.textContent="Mengirim review...";
 try{
  let photoPath=null;const file=fd.get("reviewPhoto");
  if(file&&file.size){
   if(file.size>5*1024*1024)throw new Error("Ukuran foto maksimal 5 MB.");
   const ext=(file.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"");
   photoPath=memberSession.user.id+"/"+form.dataset.reviewOrder+"/"+form.dataset.reviewProduct+"-"+Date.now()+"."+ext;
   const up=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/storage/v1/object/moonbbie-reviews/"+photoPath,{method:"POST",headers:{...memberHeaders(),"Content-Type":file.type||"image/jpeg","x-upsert":"false"},body:file});
   if(!up.ok){const err=await up.json().catch(()=>({}));throw new Error(err.message||"Foto gagal diunggah.");}
  }
  const r=await memberApi("/rest/v1/rpc/submit_moonbbie_product_review",{method:"POST",body:JSON.stringify({p_order_id:Number(form.dataset.reviewOrder),p_product_id:form.dataset.reviewProduct,p_product_name:form.dataset.reviewName,p_rating:Number(fd.get("rating")),p_review_text:String(fd.get("reviewText")||"").trim(),p_photo_path:photoPath})});
  const data=await r.json();if(!r.ok)throw new Error(data.message||"Review gagal dikirim.");
  msg.textContent="Review terkirim dan menunggu moderasi.";await loadMemberReviews();
 }catch(err){msg.textContent=err.message;}finally{btn.disabled=false;}
});
document.addEventListener("click",e=>{if(e.target.closest("#redeemMoonCookie"))redeemMoonCookie()});
async function loadMemberOrders(){
 const el=$("#memberOrders");if(!el||!memberSession?.user?.id)return;
 el.innerHTML='<p class="member-intro">Memuat pesanan...</p>';
 try{
  const r=await memberApi("/rest/v1/orders?select=*&member_user_id=eq."+encodeURIComponent(memberSession.user.id)+"&order=created_at.desc&limit=50");
  const rows=await r.json();if(!r.ok)throw new Error(rows.message||"Riwayat pesanan belum dapat dimuat.");
  el.innerHTML=rows.length?rows.map(o=>{
   const items=Array.isArray(o.items)?o.items:[];const label=({pending_confirmation:"Menunggu konfirmasi",confirmed:"Dikonfirmasi",rejected:"Ditolak",completed:"Selesai"})[o.order_status]||o.order_status||"Diproses";
   const stages=["pending_confirmation","confirmed","completed"];
   const current=stages.indexOf(o.order_status);
   const timeline=stages.map((st,i)=>`<span class="${i<=current?"done":""}">${({pending_confirmation:"Menunggu konfirmasi",confirmed:"Dikonfirmasi",completed:"Selesai"})[st]}</span>`).join("");
   return `<article class="member-order-card"><div><b>${escAdmin(o.order_code||("Order #"+o.id))}</b><small>${new Date(o.created_at).toLocaleDateString("id-ID")}</small></div><span class="member-order-status">${escAdmin(label)}</span><p>${items.map(x=>escAdmin(x.name||x.product_name||"Cookies")+" × "+Number(x.quantity||0)).join(", ")}</p><div class="member-order-foot"><b>${money(o.total||0)}</b><span>${escAdmin(o.payment_method||"")} · ${escAdmin(o.payment_status||"")}</span></div><div class="member-order-timeline">${timeline}</div>${o.customer_address?`<p>Alamat: ${escAdmin(o.customer_address)}</p>`:""}${o.tracking_number?`<div class="member-order-foot"><span>${escAdmin(o.shipping_carrier||"Kurir")} · Resi ${escAdmin(o.tracking_number)}</span><button type="button" data-copy-tracking="${escAdmin(o.tracking_number)}">Salin resi</button></div>`:""}</article>`;
  }).join(""):'<p class="member-intro">Belum ada pesanan yang terhubung dengan akun ini.</p>';
 }catch(e){el.innerHTML='<p class="member-message">'+escAdmin(e.message)+'</p>';}
}
async function loadMemberAddresses(){
 const el=$("#memberAddressList");if(!el||!memberSession)return;
 try{
  const r=await memberApi("/rest/v1/moonbbie_addresses?select=*&order=is_default.desc,created_at.desc");
  const rows=await r.json();if(!r.ok)throw new Error(rows.message||"Alamat belum dapat dimuat.");
  el.innerHTML=rows.length?rows.map(a=>`<article class="member-address-card"><div><b>${escAdmin(a.label)} ${a.is_default?'<span class="member-order-status">Utama</span>':''}</b><small>${escAdmin(a.recipient_name)} · ${escAdmin(a.phone_number)}</small></div><p>${escAdmin(a.full_address)}</p><div><button type="button" data-address-edit="${a.id}">Edit</button><button type="button" data-address-delete="${a.id}">Hapus</button></div></article>`).join(""):'<p class="member-intro">Belum ada alamat tersimpan.</p>';
 }catch(e){el.innerHTML='<p class="member-message">'+escAdmin(e.message)+'</p>';}
}
function setMemberRecoveryView(view){
 ["memberAuthView","memberPhoneView","memberAccountView","memberRecoveryView","memberResetView"].forEach(id=>$("#"+id).hidden=id!==view);
}
document.querySelectorAll("[data-account-tab]").forEach(b=>b.addEventListener("click",()=>{showMemberAccountTab(b.dataset.accountTab);if(b.dataset.accountTab==="wishlist")loadMemberWishlist();if(b.dataset.accountTab==="reviews")loadMemberReviews();if(b.dataset.accountTab==="backpack")loadMemberBackpack();}));
$("#memberForgotOpen")?.addEventListener("click",()=>{setMemberRecoveryView("memberRecoveryView");$("#memberRecoveryMessage").textContent="";});
$("#memberRecoveryBack")?.addEventListener("click",()=>{setMemberRecoveryView("memberAuthView");setMemberMode("login");});
$("#memberRecoveryForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const email=new FormData(e.currentTarget).get("email").trim().toLowerCase(),msg=$("#memberRecoveryMessage");
 try{
  const redirect=new URL("./?member=recovery",window.location.href).href;
  const r=await memberAuthRequest("/auth/v1/recover?redirect_to="+encodeURIComponent(redirect),{email});
  msg.textContent="Jika email terdaftar, tautan pemulihan akan dikirim. Periksa inbox dan folder spam.";
 }catch(err){msg.textContent="Permintaan belum berhasil. Periksa email dan coba lagi.";}
});
$("#memberResetForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget),pw=f.get("password"),confirm=f.get("confirmPassword"),msg=$("#memberResetMessage");
 if(pw.length<8){msg.textContent="Password minimal 8 karakter.";return;}if(pw!==confirm){msg.textContent="Konfirmasi password belum cocok.";return;}
 try{
  if(!memberSession?.access_token)throw new Error("Sesi pemulihan tidak ditemukan. Minta link baru.");
  const r=await memberApi("/auth/v1/user",{method:"PUT",body:JSON.stringify({password:pw})});
  const d=await r.json();if(!r.ok)throw new Error(d.message||"Password belum dapat diperbarui.");
  msg.textContent="Password berhasil diperbarui. Silakan login kembali.";
  clearMemberSession();setMemberMode("login");setMemberRecoveryView("memberAuthView");
 }catch(err){msg.textContent=err.message;}
});
$("#memberProfileForm")?.addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,msg=$("#memberProfileMessage"),b=f.querySelector("button[type=submit]");b.disabled=true;
 try{
  const avatarFile=f.elements.avatarFile.files[0];let avatarUrl=f.dataset.avatarUrl||null;
  const newEmail=f.elements.email.value.trim().toLowerCase();
  if(newEmail&&newEmail!==String(memberSession.user?.email||"").toLowerCase()){
   const emailUpdate=await memberApi("/auth/v1/user",{method:"PUT",body:JSON.stringify({email:newEmail})});
   const emailData=await emailUpdate.json().catch(()=>({}));if(!emailUpdate.ok)throw new Error(emailData.message||"Permintaan perubahan email belum berhasil. Verifikasi email baru diperlukan.");
   msg.textContent="Permintaan perubahan email dikirim. Periksa inbox email baru untuk verifikasi.";
  }
  if(avatarFile){
   if(avatarFile.size>2*1024*1024)throw new Error("Ukuran foto maksimal 2 MB.");
   if(!["image/jpeg","image/png","image/webp"].includes(avatarFile.type))throw new Error("Format foto harus JPG, PNG, atau WebP.");
   const ext=avatarFile.type==="image/png"?"png":avatarFile.type==="image/webp"?"webp":"jpg";
   const path=memberSession.user.id+"/avatar."+ext;
   const up=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/storage/v1/object/moonbbie-avatars/"+path,{method:"POST",headers:{...memberHeaders(),"Content-Type":avatarFile.type,"x-upsert":"true"},body:avatarFile});
   const ud=await up.json().catch(()=>({}));if(!up.ok)throw new Error(ud.message||"Foto belum berhasil diunggah.");
   avatarUrl=config.supabaseUrl.replace(/\/$/,"")+"/storage/v1/object/public/moonbbie-avatars/"+path+"?v="+Date.now();
   $("#memberAvatarPreview").innerHTML=`<img src="${escAdmin(avatarUrl)}" alt="Foto profil">`;f.dataset.avatarChoice="";
  }
  const r=await memberApi("/rest/v1/rpc/update_moonbbie_profile",{method:"POST",body:JSON.stringify({p_display_name:f.elements.displayName.value.trim(),p_phone_number:f.elements.phoneNumber.value.trim(),p_avatar_url:avatarUrl,p_avatar_choice:f.dataset.avatarChoice||null})});
  const d=await r.json();if(!r.ok)throw new Error(d.message||"Profil belum berhasil disimpan.");
  const birthDate=f.elements.birthDate?.value||"";if(birthDate){const br=await memberApi("/rest/v1/rpc/set_moonbbie_birth_date",{method:"POST",body:JSON.stringify({p_birth_date:birthDate})});const bd=await br.json().catch(()=>({}));if(!br.ok)throw new Error(bd.message||"Tanggal lahir belum berhasil disimpan.");}
  msg.textContent="Profil berhasil diperbarui.";await loadMemberAccount();
 }catch(err){msg.textContent=err.message;}finally{b.disabled=false;}
});
document.querySelectorAll("[data-avatar]").forEach(b=>b.addEventListener("click",()=>{const f=$("#memberProfileForm");f.dataset.avatarChoice=b.dataset.avatar;f.dataset.avatarUrl="";f.elements.avatarFile.value="";$("#memberAvatarPreview").textContent=b.dataset.avatar;$("#memberProfileMessage").textContent="Avatar dipilih. Klik Simpan Profil untuk menerapkan."; }));
$("#memberPasswordForm")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const form=e.currentTarget;
 const fields={current:form.elements.currentPassword.value,next:form.elements.newPassword.value,confirm:form.elements.confirmPassword.value};
 const msg=$("#memberPasswordMessage"),email=memberSession?.user?.email;
 if(fields.next!==fields.confirm){msg.textContent="Konfirmasi password belum cocok.";return;}
 if(fields.next.length<8){msg.textContent="Password minimal 8 karakter.";return;}
 try{
  const verified=await memberAuthRequest("/auth/v1/token?grant_type=password",{email,password:fields.current});
  if(!verified.access_token)throw new Error("Verifikasi password saat ini gagal. Silakan coba lagi.");
  const r=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{
   method:"PUT",headers:memberHeaders(verified.access_token),body:JSON.stringify({password:fields.next})
  });
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.message||d.msg||"Password belum dapat diubah.");
  form.elements.currentPassword.value="";
  form.elements.newPassword.value="";
  form.elements.confirmPassword.value="";
  msg.textContent="Password berhasil diubah.";
 }catch(err){msg.textContent=err.message||"Password saat ini tidak cocok.";}
});
$("#memberAddressForm")?.addEventListener("submit",async e=>{
 e.preventDefault();
 const form=e.currentTarget,fd=new FormData(form),id=fd.get("addressId"),msg=$("#memberAddressMessage");
 const body={p_address_id:id?Number(id):null,p_label:fd.get("label").trim(),p_recipient_name:fd.get("recipientName").trim(),p_phone_number:fd.get("phoneNumber").trim(),p_full_address:fd.get("fullAddress").trim(),p_is_default:fd.get("isDefault")==="on"};
 try{
  if(!memberSession?.access_token||!memberSession?.user?.id)throw new Error("Sesi MoonBbie tidak valid. Silakan login ulang.");
  const r=await memberApi("/rest/v1/rpc/save_moonbbie_address",{method:"POST",body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.message||d.details||d.hint||"Alamat belum berhasil disimpan.");
  form.elements.addressId.value="";
  form.elements.label.value="";
  form.elements.recipientName.value="";
  form.elements.phoneNumber.value="";
  form.elements.fullAddress.value="";
  form.elements.isDefault.checked=false;
  msg.textContent="Alamat berhasil disimpan.";
  await loadMemberAddresses();
 }catch(err){msg.textContent=err.message;}
});
$("#memberOrders")?.addEventListener("click",e=>{const b=e.target.closest("[data-copy-tracking]");if(b){navigator.clipboard?.writeText(b.dataset.copyTracking).then(()=>{b.textContent="Tersalin"}).catch(()=>{b.textContent=b.dataset.copyTracking});}});
$("#memberAddressList")?.addEventListener("click",async e=>{
 const del=e.target.closest("[data-address-delete]"),edit=e.target.closest("[data-address-edit]");if(!del&&!edit)return;
 try{
  const id=(del||edit).dataset.addressDelete||(del||edit).dataset.addressEdit;
  const r=await memberApi("/rest/v1/moonbbie_addresses?select=*&id=eq."+encodeURIComponent(id));
  const rows=await r.json();if(!r.ok||!rows.length)throw new Error("Alamat tidak ditemukan.");
  const a=rows[0];
  if(edit){const f=$("#memberAddressForm");f.elements.addressId.value=a.id;f.elements.label.value=a.label;f.elements.recipientName.value=a.recipient_name;f.elements.phoneNumber.value=a.phone_number;f.elements.fullAddress.value=a.full_address;f.elements.isDefault.checked=a.is_default;f.scrollIntoView({behavior:"smooth",block:"center"});}
  else if(confirm("Hapus alamat ini?")){const d=await memberApi("/rest/v1/moonbbie_addresses?id=eq."+encodeURIComponent(id),{method:"DELETE"});if(!d.ok)throw new Error("Alamat belum dapat dihapus.");await loadMemberAddresses();}
 }catch(err){$("#memberAddressMessage").textContent=err.message;}
});
function handleMemberRecoveryReturn(){
 const hash=new URLSearchParams(window.location.hash.replace(/^#/,""));
 const params=new URLSearchParams(window.location.search);
 if(params.get("member")==="recovery"&&hash.get("access_token")&&hash.get("type")==="recovery"){
  const session={access_token:hash.get("access_token"),refresh_token:hash.get("refresh_token"),user:{id:null}};
  saveMemberSession(session);setMemberRecoveryView("memberResetView");
  fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{headers:memberHeaders(session.access_token)}).then(r=>r.json()).then(user=>{session.user=user;saveMemberSession(session);}).catch(()=>{});
  history.replaceState(null,"",window.location.pathname+"?member=recovery");
 }
}

async function loadCheckoutSavedAddresses(){
 const wrap=$("#savedAddressCheckout"),select=$("#checkoutSavedAddress"),saveWrap=$("#saveAddressCheckoutWrap");
 if(!wrap||!select)return;
 checkoutSavedAddresses=[];
 if(!memberSession?.access_token||!memberSession?.user?.id){
  wrap.hidden=true;if(saveWrap)saveWrap.hidden=true;return;
 }
 try{
  const response=await memberApi("/rest/v1/moonbbie_addresses?select=id,label,recipient_name,phone_number,full_address,is_default&order=is_default.desc,created_at.desc");
  const rows=await response.json().catch(()=>[]);
  if(!response.ok)throw new Error(rows.message||rows.details||"Alamat tersimpan belum dapat dimuat.");
  if(!Array.isArray(rows))throw new Error("Format alamat tersimpan tidak valid.");
  checkoutSavedAddresses=rows;
  wrap.hidden=!rows.length;
  if(saveWrap)saveWrap.hidden=false;
  select.innerHTML='<option value="">Isi alamat baru</option>'+rows.map(a=>`<option value="${a.id}">${escAdmin(a.label)}${a.is_default?" · Utama":""}</option>`).join("");
  const chosen=rows.find(a=>a.is_default)||rows[0];
  const form=$("#checkoutForm");
  const hasExistingCheckoutDetails=!!(form.elements.customerName.value.trim()||form.elements.customerPhone.value.trim()||form.elements.customerAddress.value.trim());
  if(chosen&&!hasExistingCheckoutDetails){select.value=String(chosen.id);applyCheckoutSavedAddress(chosen);}
  else if(chosen){select.value="";}
 }catch(err){
  wrap.hidden=true;
  if(saveWrap)saveWrap.hidden=false;
  console.warn("Saved address checkout load failed:",err.message);
 }
}
function applyCheckoutSavedAddress(address){
 if(!address)return;
 const form=$("#checkoutForm");
 form.elements.customerName.value=address.recipient_name||"";
 form.elements.customerPhone.value=address.phone_number||"";
 form.elements.customerAddress.value=address.full_address||"";
 const save=$("#saveAddressToProfile"),label=$("#checkoutAddressLabel");
 if(save)save.checked=false;
 if(label)label.value="";
 saveCheckoutState();
}
$("#checkoutSavedAddress")?.addEventListener("change",e=>{
 const address=checkoutSavedAddresses.find(a=>String(a.id)===e.target.value);
 if(address)applyCheckoutSavedAddress(address);
 else{
  const form=$("#checkoutForm");
  form.elements.customerName.value=memberSession?.user?.user_metadata?.display_name||"";
  form.elements.customerPhone.value=memberSession?.user?.user_metadata?.phone_number||"";
  form.elements.customerAddress.value="";
 }
});
async function saveCheckoutAddressIfRequested(data){
 if(data.get("fulfillmentType")==="pickup"||!memberSession?.access_token||!$("#saveAddressToProfile")?.checked)return;
 const label=$("#checkoutAddressLabel").value.trim();
 if(!label)throw new Error("Isi label alamat yang ingin disimpan, misalnya Rumah atau Kantor.");
 const result=await memberApi("/rest/v1/rpc/save_moonbbie_address",{method:"POST",body:JSON.stringify({
  p_address_id:null,p_label:label,p_recipient_name:String(data.get("customerName")||"").trim(),
  p_phone_number:String(data.get("customerPhone")||"").trim(),p_full_address:String(data.get("customerAddress")||"").trim(),p_is_default:false
 })});
 const payload=await result.json().catch(()=>({}));
 if(!result.ok)throw new Error(payload.message||payload.details||"Alamat belum berhasil disimpan ke profil.");
 $("#saveAddressToProfile").checked=false;
}
function openGuestReminder(){ $("#guestReminderBackdrop").hidden=false;$("#guestReminderModal").hidden=false; }
function closeGuestReminder(){ $("#guestReminderBackdrop").hidden=true;$("#guestReminderModal").hidden=true; }
$("#guestReminderClose")?.addEventListener("click",closeGuestReminder);
$("#guestReminderBackdrop")?.addEventListener("click",closeGuestReminder);
$("#guestReminderContinue")?.addEventListener("click",()=>{
 guestReminderConfirmed=true;closeGuestReminder();$("#checkoutForm").requestSubmit();
});
$("#guestReminderLogin")?.addEventListener("click",()=>{
 closeGuestReminder();openMemberModal();setMemberMode("login");
 setMemberMessage("Login atau daftar terlebih dahulu. Keranjang dan detail checkout kamu tetap tersimpan.");
});
async function restoreMemberSession(){
  try{const saved=JSON.parse(localStorage.getItem(MEMBER_SESSION_KEY)||"null");if(!saved?.access_token||!saved?.user?.id)return;memberSession=saved;
    const res=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{headers:memberHeaders()});
    if(!res.ok){const refreshed=await refreshMemberSession();if(!refreshed){clearMemberSession();return;}}const userRes=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{headers:memberHeaders()});if(!userRes.ok){clearMemberSession();return;}const user=await userRes.json();memberSession.user=user;saveMemberSession(memberSession);await loadMemberAccount();
  }catch(e){console.warn("MoonBbies session could not be restored",e);}
}
$("#memberOpen").addEventListener("click",e=>{e.preventDefault();location.hash="#profile";});
$("#memberClose").addEventListener("click",closeMemberModal);$("#memberBackdrop").addEventListener("click",closeMemberModal);
$("#teamLoginLink")?.addEventListener("click",e=>{e.preventDefault();clearMemberSession();openMemberModal();setMemberMode("login");$("#memberTitle").textContent="DalBbang Team Login";setMemberMessage("Login menggunakan akun tim yang sudah terdaftar di dashboard.");});
document.querySelectorAll("[data-member-mode]").forEach(b=>b.addEventListener("click",()=>setMemberMode(b.dataset.memberMode)));
$("#memberAuthForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=new FormData(e.currentTarget),button=$("#memberAuthSubmit");
  button.disabled=true;
  setMemberMessage("Menghubungkan ke MoonBbies...");
  try{
    if(!supabaseReady())throw new Error("Koneksi Supabase belum tersedia.");
    let data;
    if(memberMode==="signup"){
      const displayName=String(form.get("displayName")||"").trim();
      const phoneNumber=String(form.get("phoneNumber")||"").trim();
      const email=String(form.get("email")||"").trim().toLowerCase();
      const password=String(form.get("password")||"");
      if(!displayName)throw new Error("Nama lengkap wajib diisi.");
      if(!phoneNumber)throw new Error("Nomor WhatsApp wajib diisi.");
      if(password.length<8)throw new Error("Password minimal 8 karakter.");
      const emailRedirect=new URL("./?member=verified",window.location.href).href;
      const signupEndpoint="/auth/v1/signup?redirect_to="+encodeURIComponent(emailRedirect);
      data=await memberAuthRequest(signupEndpoint,{email,password,data:{display_name:displayName,phone_number:phoneNumber}});
      if(!data.access_token){
        setMemberMode("login");
        setMemberMessage("Akun berhasil dibuat! Buka email dari Supabase untuk verifikasi, lalu login memakai nomor HP atau email dan password.");
        return;
      }
    }else{
      const identifier=String(form.get("identifier")||"").trim();
      const password=String(form.get("password")||"");
      const response=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/functions/v1/login-by-phone",{
        method:"POST",
        headers:{
          "Content-Type":"application/json",
          "apikey":config.supabaseAnonKey,
          "Authorization":"Bearer "+config.supabaseAnonKey
        },
        body:JSON.stringify({identifier,password})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||!result.access_token||!result.refresh_token){
        throw new Error(result.error||"Nomor HP/email atau password tidak cocok.");
      }
      data={access_token:result.access_token,refresh_token:result.refresh_token};
      const userResponse=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{
        headers:memberHeaders(data.access_token)
      });
      if(!userResponse.ok)throw new Error("Login berhasil, tetapi profil akun belum dapat dimuat. Coba lagi.");
      data.user=await userResponse.json();
    }
    saveMemberSession(data);
    const adminCheck=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/admin_users?select=active,role&user_id=eq."+encodeURIComponent(data.user.id),{headers:memberHeaders()});
    const adminRows=await adminCheck.json().catch(()=>[]);
    if(adminCheck.ok&&adminRows.some(x=>x.active)){window.location.href="./admin.html";return;}
    await loadMemberAccount();
    setMemberMessage("");
  }catch(err){
    setMemberMessage(err.message||"Login belum berhasil. Silakan coba lagi.");
  }finally{
    button.disabled=false;
  }
});

$("#memberGoogleLogin").addEventListener("click",()=>{
  if(!supabaseReady()){setMemberMessage("Koneksi Supabase belum tersedia.");return;}
  const redirect=window.location.origin+window.location.pathname;
  window.location.href=config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/authorize?provider=google&redirect_to="+encodeURIComponent(redirect);
});
$("#memberPhoneForm").addEventListener("submit",async e=>{
  e.preventDefault();const phone=String(new FormData(e.currentTarget).get("phoneNumber")||"").trim();const msg=$("#memberPhoneMessage");
  if(!phone){msg.textContent="Nomor WhatsApp wajib diisi.";return;}
  try{const res=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/ensure_moonbbie_profile",{method:"POST",headers:memberHeaders(),body:JSON.stringify({p_display_name:memberSession.user?.user_metadata?.display_name||memberSession.user?.email?.split("@")[0]||"MoonBbie",p_phone_number:phone})});const result=await res.json().catch(()=>({}));if(!res.ok)throw new Error(result.message||result.msg||result.details||result.hint||"Nomor WhatsApp belum tersimpan.");memberSession.user.user_metadata={...(memberSession.user.user_metadata||{}),phone_number:phone};saveMemberSession(memberSession);await loadMemberAccount();}catch(err){msg.textContent=err.message;}
});
function handleMemberEmailReturn(){
  const params=new URLSearchParams(window.location.search);
  if(params.get("member")==="verified"){
    openMemberModal();setMemberMode("login");
    setMemberMessage("Email MoonBbies berhasil dikonfirmasi! Sekarang login menggunakan nomor HP atau email dan password yang kamu daftarkan.");
    history.replaceState(null,"",window.location.pathname+window.location.hash);
  }
}
function restoreOAuthSession(){
  const hash=new URLSearchParams(window.location.hash.replace(/^#/,""));
  if(hash.get("type")==="recovery")return;
  const access_token=hash.get("access_token"),refresh_token=hash.get("refresh_token");
  if(!access_token)return;
  const session={access_token,refresh_token,user:{id:null,user_metadata:{}}};saveMemberSession(session);
  fetch(config.supabaseUrl.replace(/\/$/,"")+"/auth/v1/user",{headers:memberHeaders(access_token)}).then(r=>r.json()).then(async user=>{
    if(!user?.id)throw new Error("Login Google belum berhasil.");
    session.user=user;saveMemberSession(session);
    const adminCheck=await fetch(config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/admin_users?select=active,role&user_id=eq."+encodeURIComponent(user.id),{headers:memberHeaders(access_token)});
    const admins=await adminCheck.json().catch(()=>[]);
    if(adminCheck.ok&&admins.some(x=>x.active)){window.location.href="./admin.html";return;}
    openMemberModal();await loadMemberAccount();
    history.replaceState(null,"",window.location.pathname+window.location.search);
  }).catch(err=>{clearMemberSession();console.warn(err);});
}
$("#memberLogout").addEventListener("click",()=>{clearMemberSession();setMemberMode("login");setMemberMessage("Kamu sudah logout.");});

const supabaseReady=()=>config.supabaseUrl?.startsWith("https://")&&!config.supabaseUrl.includes("YOUR-PROJECT")&&config.supabaseAnonKey&&!config.supabaseAnonKey.includes("YOUR_SUPABASE");
async function rpc(name,args){
  if(!supabaseReady())throw new Error("Database promo belum dikonfigurasi.");
  const request=()=>fetch(`${config.supabaseUrl.replace(/\/$/,"")}/rest/v1/rpc/${name}`,{method:"POST",headers:{"Content-Type":"application/json","apikey":config.supabaseAnonKey,"Authorization":`Bearer ${memberSession?.access_token||config.supabaseAnonKey}`},body:JSON.stringify(args)});
  let res=await request();
  if(res.status===401&&memberSession?.refresh_token&&await refreshMemberSession())res=await request();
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
    return `<article class="product-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy">${p.tag?`<span class="product-tag">${p.tag}</span>`:""}</div><div class="product-info"><div class="product-title-row"><h3>${p.name}</h3><span class="product-price">${money(p.price)}</span><button type="button" class="wishlist-toggle ${wishlistIds.has(String(p.id))?"is-saved":""}" data-wishlist-toggle="${p.id}" aria-label="${wishlistIds.has(String(p.id))?"Hapus dari":"Simpan ke"} wishlist" aria-pressed="${wishlistIds.has(String(p.id))}">${wishlistIds.has(String(p.id))?"♥":"♡"}</button></div><p>${p.desc}</p><div class="product-review-summary" data-product-review-summary="${p.id}"></div>${p.stock!==null&&p.stock!==undefined?`<small class="stock-note ${soldOut?"sold-out":""}">${soldOut?"Sold out":"Sisa stok: "+p.stock}</small>`:""}${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}" ${atLimit?"disabled":""}>＋</button></div>`:`<button class="add-button" data-add="${p.id}" ${soldOut?"disabled":""}><span>＋</span> ${soldOut?"Sold out":"Add to cart"}</button>`}</div></article>`;
  }).join(""):`<div class="no-results"><span>🍪</span><b>Cookies belum ketemu</b><p>Coba kata kunci atau filter harga lainnya.</p></div>`;
  if(typeof loadApprovedProductReviewSummaries==="function")loadApprovedProductReviewSummaries();
  renderSeasonalProducts();
}

function renderSeasonalProducts(){
  const el=$("#seasonalProductGrid");if(!el)return;
  const featured=products.filter(p=>isSeasonalActive(p)&&p.active!==false);
  el.innerHTML=featured.map(p=>{
    const qty=cart[p.id]||0,soldOut=p.stock===0,atLimit=Number.isInteger(p.stock)&&qty>=p.stock;
    const stockLabel=p.stock===null||p.stock===undefined?"Stok sedang diperbarui":soldOut?"Sold out":"Sisa stok: "+p.stock+" pcs";
    return `<article class="product-card seasonal-card" style="--product-accent:${p.color}"><div class="product-image-wrap"><img class="product-image" src="./assets/products/${p.image}" alt="${p.name}" loading="lazy"><span class="product-tag seasonal-limited-label">LIMITED</span></div><div class="product-info"><div class="product-title-row"><h3>${p.name}</h3><div class="seasonal-price-stack"><span class="seasonal-old-price">${money(p.originalPrice)}</span><span class="seasonal-new-price">${money(p.price)}</span></div></div><p>${p.desc}</p><small class="stock-note ${soldOut?"sold-out":""}">${stockLabel}</small>${qty?`<div class="product-qty"><button data-product-qty="${p.id}" data-change="-1">−</button><b>${qty}</b><button data-product-qty="${p.id}" data-change="1" ${atLimit?"disabled":""}>＋</button></div>`:`<button class="add-button" data-add="${p.id}" ${soldOut?"disabled":""}><span>＋</span> ${soldOut?"Sold out":"Add to cart"}</button>`}</div></article>`;
  }).join("");
  const section=$("#seasonal-collection");if(section)section.hidden=featured.length===0;
}

function cartCount(){return Object.values(cart).reduce((a,b)=>a+b,0)}
function subtotalNow(){return products.reduce((sum,p)=>sum+p.price*(cart[p.id]||0),0)}
function voucherEligibleSubtotal(){return products.reduce((sum,p)=>sum+(p.voucherEligible===false?0:p.price*(cart[p.id]||0)),0)}
function isSeasonalActive(p){const now=Date.now();return !!p.seasonal&&now>=Date.parse(p.startsAt)&&now<Date.parse(p.endsAt)}
function discountNow(){const s=subtotalNow();const eligible=voucherEligibleSubtotal();let promo=appliedPromo?Math.min(eligible,appliedPromo.discount_type==="percent"?Math.floor(eligible*appliedPromo.discount_value/100):Number(appliedPromo.discount_value)):0;let reward=0;if(selectedBackpackReward){const p=products.find(x=>String(x.id)===String(selectedBackpackReward.selected_product_id));if(p&&(cart[p.id]||0)>0)reward=p.price;}return Math.min(s,promo+reward)}
function resetPromo(message="Kode promo dihapus karena keranjang berubah."){if(appliedPromo){appliedPromo=null;$("#promoFeedback").textContent=message;$("#promoFeedback").className="promo-feedback"}}
function renderCart(){
  const entries=products.filter(p=>cart[p.id]);
  $("#cartCount").textContent=cartCount();$("#floatingCartCount").textContent=cartCount();$("#floatingCart").hidden=entries.length===0;$("#cartEmpty").hidden=entries.length>0;cartItemsEl.hidden=entries.length===0;
  cartItemsEl.innerHTML=entries.map(p=>`<div class="cart-item"><img src="./assets/products/${p.image}" alt=""><div class="cart-item-info"><b>${p.name}</b><small>${money(p.price)} / pcs</small><div class="qty-control"><button data-qty="${p.id}" data-change="-1" aria-label="Kurangi ${p.name}">−</button><span>${cart[p.id]}</span><button data-qty="${p.id}" data-change="1" aria-label="Tambah ${p.name}">＋</button></div></div><strong>${money(p.price*cart[p.id])}</strong></div>`).join("");
  const sub=subtotalNow(),disc=discountNow(),total=Math.max(0,sub-disc);$("#cartSubtotal").textContent=money(sub);$("#goCheckout").disabled=!entries.length;$("#checkoutSubtotal").textContent=money(sub);$("#discountAmount").textContent="−"+money(disc);$("#discountRow").hidden=!disc;const rewardProduct=selectedBackpackReward?products.find(p=>String(p.id)===String(selectedBackpackReward.selected_product_id)):null;$("#discountLabel").textContent=selectedBackpackReward?"My Backpack Reward":"Diskon promo";const rewardNote=$("#checkoutRewardNote");if(rewardNote){rewardNote.hidden=!selectedBackpackReward;rewardNote.textContent=selectedBackpackReward?`🎒 ${selectedBackpackReward.selected_product_name||rewardProduct?.name||"Free Cookie"} dari My Backpack akan gratis 1 pcs setelah pesanan berhasil dicatat.`:"";}$("#checkoutTotal").textContent=money(total);const potential=Math.floor(total/1000);const pointsNote=$("#moonPointsPotential");if(pointsNote)pointsNote.textContent=potential>0?`🌙 Potensi +${potential.toLocaleString("id-ID")} Moon Points. ${memberSession?"Poin akan masuk setelah pembayaran diverifikasi.":"Login MoonBbies untuk mengumpulkan poin setelah pembayaran diverifikasi."} Poin dihitung dari total setelah diskon.`:"🌙 Login MoonBbies untuk mulai mengumpulkan Moon Points dari pesananmu.";
}
let cartScrollY=0;
function openCart(){
 if(!body.classList.contains("cart-open")){
  cartScrollY=window.scrollY||window.pageYOffset||0;
  body.dataset.cartScrollY=String(cartScrollY);
  body.classList.add("cart-open","cart-scroll-locked");
  body.style.top=`-${cartScrollY}px`;
 }
 $("#cartPanel").setAttribute("aria-hidden","false");
}
function closeCart(){
 if(body.classList.contains("cart-open")){
  const y=Number(body.dataset.cartScrollY||cartScrollY||0);
  body.classList.remove("cart-open","cart-scroll-locked");
  body.style.top="";delete body.dataset.cartScrollY;
  window.scrollTo(0,y);
 }
 $("#cartPanel").setAttribute("aria-hidden","true");
}
function setPromoFeedback(text,kind=""){const el=$("#promoFeedback");el.textContent=text;el.className="promo-feedback"+(kind?" "+kind:"")}
function changeQty(id,delta){const p=products.find(x=>x.id===id);const next=(cart[id]||0)+delta;if(delta>0&&p&&Number.isInteger(p.stock)&&next>p.stock)return;cart[id]=next;if(cart[id]<=0){delete cart[id];if(selectedBackpackReward&&String(selectedBackpackReward.selected_product_id)===String(id)){selectedBackpackReward=null;selectedBackpackRewardId=null;}}resetPromo();renderProducts();renderCart();saveCheckoutState()}
[grid,$("#seasonalProductGrid")].filter(Boolean).forEach(productGrid=>productGrid.addEventListener("click",e=>{const add=e.target.closest("[data-add]");if(add){changeQty(add.dataset.add,1);return}const qty=e.target.closest("[data-product-qty]");if(qty)changeQty(qty.dataset.productQty,Number(qty.dataset.change))}));
cartItemsEl.addEventListener("click",e=>{const b=e.target.closest("[data-qty]");if(b)changeQty(b.dataset.qty,Number(b.dataset.change))});
$("#filters").addEventListener("click",e=>{const b=e.target.closest("[data-filter]");if(!b)return;activeFilter=b.dataset.filter;$("#filters").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));renderProducts()});
$("#productSearch").addEventListener("input",renderProducts);
$("#cartOpen").addEventListener("click",openCart);$("#floatingCart").addEventListener("click",openCart);$("#cartClose").addEventListener("click",closeCart);$("#cartBackdrop").addEventListener("click",closeCart);
$("#backToCookies").addEventListener("click",()=>{closeCart();$("#cookies").scrollIntoView({behavior:"smooth"})});
$("#goCheckout").addEventListener("click",()=>{$("#checkoutForm").scrollTop=0;$("#cartItems").hidden=true;$("#cartEmpty").hidden=true;$("#cartFoot").hidden=true;$("#checkoutForm").hidden=false;$("#checkoutSubtotal").textContent=money(subtotalNow());$("#checkoutTotal").textContent=money(subtotalNow()-discountNow());loadCheckoutSavedAddresses();saveCheckoutState()});
$("#backCart").addEventListener("click",()=>{$("#checkoutForm").hidden=true;$("#cartItems").hidden=false;$("#cartEmpty").hidden=cartCount()>0;$("#cartFoot").hidden=false;saveCheckoutState()});
$("#applyPromo").addEventListener("click",async()=>{if(selectedBackpackReward){setPromoFeedback("Reward My Backpack tidak dapat digabung dengan kode promo.","error");return;}const code=$("#promoInput").value.trim().toUpperCase();if(!code){setPromoFeedback("Masukkan kode promo terlebih dahulu.","error");return}if(!cartCount()){setPromoFeedback("Isi keranjang dulu sebelum memakai promo.","error");return}if(!supabaseReady()){setPromoFeedback("Promo belum aktif: database belum disambungkan. Admin perlu menyelesaikan setup Supabase.","error");return}const btn=$("#applyPromo");btn.disabled=true;btn.textContent="Checking…";try{const result=await rpc("preview_promo",{p_code:code,p_subtotal:subtotalNow(),p_discountable_subtotal:voucherEligibleSubtotal()});if(!result.valid)throw new Error(result.message||"Kode promo tidak valid atau sudah tidak berlaku.");appliedPromo={code,discount_type:result.discount_type,discount_value:Number(result.discount_value)};setPromoFeedback(`${code} berhasil digunakan! Kamu hemat ${money(discountNow())}.`,"success");renderCart();saveCheckoutState()}catch(err){appliedPromo=null;setPromoFeedback(err.message||"Kode promo tidak dapat digunakan.","error");renderCart()}finally{btn.disabled=false;btn.textContent="Apply"}});
$("#promoInput").addEventListener("input",()=>{if(appliedPromo){appliedPromo=null;renderCart()}saveCheckoutState()});
$("#checkoutForm").addEventListener("input",saveCheckoutState);
$("#checkoutForm").addEventListener("change",saveCheckoutState);
function updatePaymentMethod(){const method=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";let isQris=method==="qris";const allowedCash=$("#fulfillmentType").value!=="out_of_town";$("#cashChoice").hidden=!allowedCash;if(!allowedCash&&!isQris){const qrisRadio=document.querySelector('input[name="paymentMethod"][value="qris"]');if(qrisRadio)qrisRadio.checked=true;isQris=true;}const qrisDetails=$("#qrisPaymentDetails"),cashDetails=$("#cashPaymentDetails");qrisDetails.hidden=!isQris;cashDetails.hidden=isQris;qrisDetails.style.display=isQris?"block":"none";cashDetails.style.display=isQris?"none":"block";const qris=isQris;if(submittedOrder){$("#submitOrder").disabled=true;$("#submitOrder").textContent="Pesanan sudah tercatat";}else{$("#submitOrder").disabled=qris&&!qrisImage.naturalWidth;$("#submitOrder").textContent=qris?"Lanjut ke WhatsApp untuk konfirmasi ↗":"Buat pesanan cash ↗";}saveCheckoutState()}
document.querySelectorAll('input[name="paymentMethod"]').forEach(el=>el.addEventListener("change",updatePaymentMethod));
function updateFulfillmentFields(){const type=$("#fulfillmentType").value;const isPickup=type==="pickup",isOut=type==="out_of_town",timeField=$("#scheduledTimeField");$("#addressField").hidden=isPickup;$("#customerAddress").required=!isPickup;$("#pickupInfo").hidden=!isPickup;$("#shippingField").hidden=!isOut;$("#shippingCarrier").required=isOut;if(timeField)timeField.hidden=isOut;scheduledTimeInput.required=!isOut;scheduledTimeInput.disabled=isOut;if(isOut){scheduledTimeInput.value="";scheduledTimeInput.setCustomValidity("");}else{const label=timeField?.firstChild;if(label&&label.nodeType===Node.TEXT_NODE)label.textContent=type==="local_delivery"?"Jam Pengantaran":"Jam Pengambilan";updatePickupTimeLimit();}updateShippingLink();updatePaymentMethod();saveCheckoutState()}
function updateShippingLink(){const carrier=$("#shippingCarrier").value;const link=$("#shippingLink");link.href=carrier==="shopee"?"https://id.shp.ee/n3VP13Ef":"https://jet.co.id/rates";link.textContent=carrier==="shopee"?"Buka checkout ongkir Shopee ↗":"Cek tarif J&T ↗"}
$("#fulfillmentType").addEventListener("change",updateFulfillmentFields);$("#shippingCarrier").addEventListener("change",updateShippingLink);
const localDateString=(d)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const todayLocal=localDateString(new Date());
$("#scheduledDate").min=todayLocal;
const scheduledTimeInput=$("#scheduledTime");
function minimumPickupTime(dateValue){
  const targetDate=dateValue||$("#scheduledDate").value||todayLocal;
  if(targetDate!==todayLocal)return "10:00";
  const min=new Date(Date.now()+45*60*1000);
  min.setSeconds(0,0);min.setMinutes(Math.ceil(min.getMinutes()/15)*15);
  const candidate=String(min.getHours()).padStart(2,"0")+":"+String(min.getMinutes()).padStart(2,"0");
  return candidate<"10:00"?"10:00":candidate;
}
function updatePickupTimeLimit(){
  if(!scheduledTimeInput||$("#fulfillmentType").value==="out_of_town")return;
  const date=$("#scheduledDate").value||todayLocal;
  const earliest=minimumPickupTime(date);
  const noMoreSlots=date===todayLocal&&earliest>"22:00";
  scheduledTimeInput.querySelectorAll("option").forEach(option=>{
    if(!option.value){option.disabled=false;return;}
    const t=option.value;
    option.disabled=t<earliest||t>"22:00";
    option.hidden=option.disabled;
  });
  if(scheduledTimeInput.value&&(scheduledTimeInput.value<earliest||scheduledTimeInput.value>"22:00"))scheduledTimeInput.value="";
  if(noMoreSlots)scheduledTimeInput.setCustomValidity("Jam operasional hari ini sudah tidak memiliki slot yang memenuhi jeda 45 menit. Pilih tanggal berikutnya.");
  else if(!scheduledTimeInput.value)scheduledTimeInput.setCustomValidity("Pilih jam antara 10.00 dan 22.00.");
  else scheduledTimeInput.setCustomValidity("");
  const help=$("#pickupTimeHelp");
  if(help)help.textContent=noMoreSlots?"Slot hari ini sudah habis. Pilih tanggal berikutnya.":date===todayLocal
    ?"Jam operasional 10.00–22.00. Paling cepat "+earliest+"; minimal 45 menit sebelumnya, interval 15 menit."
    :"Jam operasional 10.00–22.00. Pilihan setiap 15 menit; pemesanan minimal 45 menit sebelumnya.";
}
function validatePickupSchedule(){
  const date=$("#scheduledDate").value,time=scheduledTimeInput?.value;
  if(!date||!time)throw new Error("Pilih tanggal dan jam pengambilan.");
  if(date<todayLocal)throw new Error("Tanggal pengambilan tidak boleh di masa lalu.");
  if(time<"10:00"||time>"22:00")throw new Error("Jam operasional DalBbang adalah 10.00–22.00.");
  if(date===todayLocal&&time<minimumPickupTime(date))throw new Error("Waktu pengambilan minimal 45 menit dari sekarang. Silakan pilih jam berikutnya.");
  const [hh,mm]=time.split(":").map(Number);
  if(!Number.isInteger(hh)||!Number.isInteger(mm)||mm%15!==0)throw new Error("Pilih jam pengambilan dengan interval 15 menit.");
}
$("#scheduledDate").addEventListener("change",()=>{updatePickupTimeLimit();saveCheckoutState()});
scheduledTimeInput.addEventListener("input",()=>{updatePickupTimeLimit();saveCheckoutState()});
scheduledTimeInput.addEventListener("change",()=>{updatePickupTimeLimit();saveCheckoutState()});
updatePickupTimeLimit();
const qrisImage=$("#qrisImage");
function enableCheckout(){updatePaymentMethod()}
function handleQrisImageError(){
  // Retry once using a canonical URL based on the deployed site root. This
  // also bypasses stale browser/CDN cache after QRIS asset replacements.
  if(!qrisImage.dataset.canonicalRetry){
    qrisImage.dataset.canonicalRetry="1";
    const canonical=new URL("./assets/qris-dalbbang.webp",document.baseURI);
    canonical.searchParams.set("v","20261220-qris-fix");
    if(qrisImage.src!==canonical.href){qrisImage.src=canonical.href;return;}
  }
  if(document.querySelector('input[name="paymentMethod"]:checked')?.value==="qris"){
    $("#submitOrder").disabled=true;
    $("#submitOrder").textContent="QRIS belum dapat dimuat";
    $("#checkoutStatus").textContent="QRIS belum berhasil dimuat. Periksa koneksi atau hubungi admin DalBbang. Kamu masih bisa memilih Cash untuk pickup/delivery lokal.";
  }
}
qrisImage.addEventListener("load",enableCheckout);
qrisImage.addEventListener("error",handleQrisImageError);
// Always synchronize the checkout UI with the restored/default radio selection.
// Previously this only ran after the QR image's load event, leaving the button
// stale (sometimes showing the Cash action while QRIS was selected).
updatePaymentMethod();
if(qrisImage.complete){
  if(qrisImage.naturalWidth)enableCheckout();
  else handleQrisImageError();
}
window.addEventListener("pageshow",enableCheckout);
$("#checkoutForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!memberSession&&!guestReminderConfirmed){openGuestReminder();return;}
  guestReminderConfirmed=false;
  if(submittedOrder){$("#checkoutStatus").textContent="Pesanan ini sudah tercatat dengan Order ID "+submittedOrder.order_code+". Mulai pesanan baru jika ingin checkout lagi.";return;}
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
    await saveCheckoutAddressIfRequested(data);
    const result=await rpc(memberSession?(selectedBackpackReward?"create_member_order_with_backpack_reward":"create_member_order_with_promo"):"create_order_with_promo",{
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
      p_payment_method:document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris",
      p_scheduled_time:type==="out_of_town"?null:(data.get("scheduledTime")||null),
      ...(memberSession&&selectedBackpackReward?{p_backpack_reward_id:Number(selectedBackpackReward.id)}:{})
    });
    if(!result.success)throw new Error(result.message||"Pesanan belum berhasil dicatat.");
    const fulfillmentLabel=type==="pickup"?"Self pickup":type==="out_of_town"?"Pengiriman luar kota ("+(carrier==="jnt"?"J&T":"Shopee")+")":"Delivery lokal (gratis ongkir)";
    const itemLines=products.filter(p=>cart[p.id]).map(p=>"- "+p.name+" x"+cart[p.id]+" = "+money(p.price*cart[p.id]));
    const paymentMethod=document.querySelector('input[name="paymentMethod"]:checked')?.value||"qris";
    const zeroCookieTotal=Number(result.total)===0;
    const msg=[
      "Halo DalBbang! Aku MoonBbie, mau konfirmasi pesanan.",
      "Order ID: "+result.order_code,
      "Nama: "+data.get("customerName"),
      "WhatsApp: "+data.get("customerPhone"),
      (type==="out_of_town"?"Tanggal pengiriman: ":"Tanggal "+(type==="pickup"?"pengambilan: ":"pengantaran: "))+data.get("scheduledDate"),
      ...(type==="out_of_town"?[]:[(type==="pickup"?"Jam pengambilan: ":"Jam pengantaran: ")+data.get("scheduledTime")]),
      "Metode: "+fulfillmentLabel,
      "Pembayaran: "+(zeroCookieTotal?"Tidak ada pembayaran cookies (100% ditanggung reward My Backpack)":paymentMethod==="cash"?"Cash (bayar saat pickup/delivery lokal)":"QRIS (menunggu verifikasi)"),
      ...(address?["Alamat: "+address]:[]),
      ...(type==="pickup"?["Lokasi pickup: https://maps.app.goo.gl/5GjiQ2cvMRT4oFPK8"]:[]),
      ...(selectedBackpackReward?["Moon Shop Reward: "+(selectedBackpackReward.selected_product_name||"Free Cookie")+" (1 pcs gratis)"]:[]),
      "Pesanan:",...itemLines,
      "Subtotal: "+money(result.subtotal),
      ...(Number(result.discount)>0?["Diskon: -"+money(result.discount)]:[]),
      "Total pembayaran cookies: "+money(result.total),
      "Status pesanan: Menunggu konfirmasi admin.",
      ...(zeroCookieTotal?["Total cookies Rp0 karena menggunakan reward My Backpack.",...(type==="out_of_town"?["Ongkir luar kota dikonfirmasi terpisah oleh admin."]:[])]:paymentMethod==="qris"?["Status pembayaran: Menunggu verifikasi.","Aku akan melampirkan screenshot bukti pembayaran QRIS di chat ini."]:["Status pembayaran: Cash / Belum Dibayar."])
    ].join("\n");
    const wa="https://wa.me/"+(config.whatsappNumber||"").replace(/\D/g,"")+"?text="+encodeURIComponent(msg);
    $("#checkoutStatus").textContent="Pesanan "+result.order_code+" berhasil dicatat. Membuka WhatsApp DalBbang… "+(zeroCookieTotal?"Total cookie Rp0 karena reward My Backpack. Admin akan mengonfirmasi pesanan.":paymentMethod==="qris"?"Lampirkan screenshot bukti pembayaran QRIS di chat.":"Admin akan mengonfirmasi pesanan cash.");
    submittedOrder={order_code:result.order_code,created_at:new Date().toISOString(),payment_method:paymentMethod};
    selectedBackpackReward=null;selectedBackpackRewardId=null;
    saveCheckoutState();
    submit.disabled=true;submit.textContent="Pesanan sudah tercatat";
    $("#newOrderButton").hidden=false;
    renderProducts();renderCart();
    window.location.href=wa;
  }catch(err){
    $("#checkoutStatus").textContent=(err.message||"Ada kendala saat mencatat pesanan.")+" Jika baru memasang Dashboard v2.1, jalankan file dalbbang-v2.1-admin-inventory-payment.sql di Supabase SQL Editor.";
    submit.disabled=false;
    submit.textContent="Coba lagi";
  }
});

async function loadHomepageCommunityWall(){
  const host=$("#homeCommunityWall"); if(!host)return;
  const base=(config.supabaseUrl||"").replace(/\/$/,""),anon=config.supabaseAnonKey;
  if(!base||!anon){host.innerHTML='<p class="home-community-empty">Community Wall akan segera hadir.</p>';return;}
  const h={"apikey":anon,"Authorization":"Bearer "+anon,"Content-Type":"application/json"};
  const escHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  try{
    const res=await fetch(base+"/rest/v1/moonbbie_community_entries?select=id,entry_type,display_name,instagram_username,rating,message,image_path,created_at&status=eq.approved&order=created_at.desc&limit=9",{headers:h});
    if(!res.ok)throw new Error("Community Wall belum dapat dimuat.");
    const rows=await res.json();
    const cards=[];
    for(const x of rows){
      let image="";
      if(x.entry_type==="gallery"&&x.image_path){
        try{
          const sr=await fetch(base+"/storage/v1/object/sign/moonbbie-community/"+x.image_path,{method:"POST",headers:h,body:JSON.stringify({expiresIn:3600})});
          if(sr.ok){
            const signed=await sr.json(),u=signed.signedURL||signed.signedUrl||"";
            image=u?( /^https?:\/\//i.test(u)?u:base+(u.startsWith("/storage/v1/")?u:"/storage/v1"+(u.startsWith("/")?u:"/"+u)) ):"";
          }
        }catch(err){console.warn("Community image URL unavailable",err);}
      }
      const kind=x.entry_type==="testimonial"?"TESTIMONI":"MOONBBIE GALLERY";
      cards.push(`<article class="home-community-card">${image?`<img src="${escHtml(image)}" alt="Foto cookies dari ${escHtml(x.display_name)}" loading="lazy">`:""}<span class="home-community-kind">${kind}</span><div class="home-community-name">${escHtml(x.display_name||"MoonBbie")}${x.instagram_username?` <small>@${escHtml(String(x.instagram_username).replace(/^@/,""))}</small>`:""}</div>${x.rating?`<div class="home-community-stars">${"★".repeat(Math.max(0,Math.min(5,Number(x.rating)||0)))}</div>`:""}<p>${escHtml(x.message||"A sweet DalBbang moment ♡")}</p><time>${new Date(x.created_at).toLocaleDateString("id-ID")}</time></article>`);
    }
    host.innerHTML=cards.length?cards.join(""):'<p class="home-community-empty">Belum ada cerita yang dipublikasikan. Jadilah MoonBbie pertama yang berbagi momen manis!</p>';
  }catch(err){console.warn("Homepage Community Wall:",err);host.innerHTML='<p class="home-community-empty">Community Wall belum dapat dimuat saat ini.</p>';}
}

$("#newOrderButton")?.addEventListener("click",startFreshOrder);
$("#menuToggle").addEventListener("click",()=>{const opened=$("#nav").classList.toggle("nav-open");$("#menuToggle").setAttribute("aria-expanded",String(opened))});$("#nav").querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{$("#nav").classList.remove("nav-open");$("#menuToggle").setAttribute("aria-expanded","false")}));document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCart()});$("#year").textContent=new Date().getFullYear();async function loadInventory(){try{products.forEach(p=>p.active=false);const rows=await rpc("public_product_inventory",{});(rows||[]).forEach(row=>{const p=products.find(x=>x.id===row.id);if(p){p.stock=row.stock===null?null:Number(row.stock);p.active=row.active!==false;}});inventoryReady=true;renderProducts();populateMoonShopCookieOptions()}catch(e){products.forEach(p=>p.active=true);console.warn("Inventory not loaded; storefront will use catalog defaults.",e);renderProducts();populateMoonShopCookieOptions()}}
updatePickupTimeLimit();
restoreMemberSession().then(()=>{if(location.hash==="#profile")applyCustomerRoute();});
applyCustomerRoute();
handleMemberEmailReturn();
handleMemberRecoveryReturn();
restoreOAuthSession();
if(!supabaseReady())setPromoFeedback("Promo code akan aktif setelah database Supabase disambungkan.");renderProducts();renderCart();populateMoonShopCookieOptions();updateFulfillmentFields();loadInventory();loadHomepageCommunityWall();

document.addEventListener('DOMContentLoaded',loadApprovedProductReviewSummaries);


// DalBbang Event Spotlight: public events are managed from the Owner dashboard.
(async function initEventSpotlight(){
 const wrap=document.querySelector("#eventSpotlight");if(!wrap)return;
 try{const now=new Date().toISOString();const url=config.supabaseUrl.replace(/\/$/,"")+"/rest/v1/site_events?select=id,title,description,image_url,link_url,sort_order&active=eq.true&starts_at=lte."+encodeURIComponent(now)+"&or=(ends_at.is.null,ends_at.gt."+encodeURIComponent(now)+")&order=sort_order.asc,created_at.desc&limit=10";
 const res=await fetch(url,{headers:{apikey:config.supabaseAnonKey,Authorization:"Bearer "+config.supabaseAnonKey}});if(!res.ok)throw new Error("Event list unavailable");const events=await res.json();if(!Array.isArray(events)||!events.length){wrap.hidden=true;return;}
 let index=0,timer=null;const track=wrap.querySelector(".event-spotlight-track"),dots=wrap.querySelector(".event-spotlight-dots");
 track.innerHTML=events.map((ev,i)=>`<article class="event-slide${ev.image_url?' has-image':''}" data-event-slide aria-label="${escapeHtml(ev.title)}" aria-hidden="${i!==0}">${ev.image_url?`<img class="event-slide-image" src="${safeEventUrl(ev.image_url)}" alt="" ${i===0?'fetchpriority="high"':'loading="lazy"'} decoding="async">`:""}<div class="event-slide-copy"><span class="event-kicker">DALBBANG EVENT SPOTLIGHT</span><h3>${escapeHtml(ev.title)}</h3>${ev.description?`<p>${escapeHtml(ev.description)}</p>`:""}${ev.link_url?`<a class="event-slide-cta" href="${safeEventUrl(ev.link_url)}" target="_blank" rel="noopener">Lihat event <span aria-hidden="true">↗</span></a>`:""}</div></article>`).join("");
 track.appendChild(dots);
 const fitEventImages=()=>track.querySelectorAll(".event-slide-image").forEach(img=>{const mark=()=>img.closest(".event-slide")?.classList.toggle("is-portrait",img.naturalHeight>img.naturalWidth*1.15);if(img.complete)mark();else img.addEventListener("load",mark,{once:true});});
 fitEventImages();
 dots.innerHTML=events.length>1?events.map((_,i)=>`<button type="button" aria-label="Tampilkan event ${i+1}" aria-current="${i===0?'true':'false'}" data-event-dot="${i}"></button>`).join(""):"";
 const slides=[...track.querySelectorAll("[data-event-slide]")],dotButtons=[...dots.children];function show(n){index=(n+events.length)%events.length;slides.forEach((el,i)=>{el.classList.toggle("is-active",i===index);el.setAttribute("aria-hidden",String(i!==index));});dotButtons.forEach((el,i)=>{el.classList.toggle("is-active",i===index);el.setAttribute("aria-current",String(i===index));});}function stop(){clearInterval(timer);timer=null;}function restart(){stop();if(events.length>1&&!document.hidden&&!wrap.matches(":hover")&&!wrap.contains(document.activeElement)&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches)timer=setInterval(()=>show(index+1),5500)}
 dots.addEventListener("click",e=>{const b=e.target.closest("[data-event-dot]");if(!b)return;show(Number(b.dataset.eventDot));restart()});wrap.querySelector("[data-event-prev]").addEventListener("click",()=>{show(index-1);restart()});wrap.querySelector("[data-event-next]").addEventListener("click",()=>{show(index+1);restart()});wrap.addEventListener("mouseenter",stop);wrap.addEventListener("mouseleave",restart);wrap.addEventListener("focusin",stop);wrap.addEventListener("focusout",e=>{if(!wrap.contains(e.relatedTarget))restart()});document.addEventListener("visibilitychange",()=>document.hidden?stop():restart());show(0);restart();wrap.hidden=false;
 }catch(err){console.warn("DalBbang event spotlight could not load",err);wrap.hidden=true;}
})();
function escapeHtml(value){return String(value??"").replace(/[&<>\"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[c]));}
function safeEventUrl(value){try{const u=new URL(value,location.href);return ["http:","https:"].includes(u.protocol)?u.href:"#";}catch{return "#";}}
