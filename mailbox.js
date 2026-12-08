(()=> {
const cfg=window.DALBBANG_CONFIG||{},$=s=>document.querySelector(s),KEY="dalbbang_moonbbies_session";
let session=null,activeFilter="all",cachedMessages=[],base=(cfg.supabaseUrl||"").replace(/\/$/,""),anon=cfg.supabaseAnonKey;
function headers(){return {"apikey":anon,"Authorization":"Bearer "+(session?.access_token||anon),"Content-Type":"application/json"}}
async function api(path,opts={}){let r=await fetch(base+path,{...opts,headers:{...headers(),...(opts.headers||{})}});let d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||d.msg||"Permintaan gagal ("+r.status+")");return d}
function status(t,err=false){const e=$("#mailboxStatus");e.textContent=t||"";e.className="mailbox-status"+(err?" error":"")}
async function ensureSession(){
 session=JSON.parse(localStorage.getItem(KEY)||"null");
 if(!session?.access_token)throw new Error("Login MoonBbies terlebih dahulu melalui halaman utama.");
 let r=await fetch(base+"/auth/v1/user",{headers:headers()});
 if(!r.ok&&session.refresh_token){
  const rr=await fetch(base+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{"Content-Type":"application/json","apikey":anon},body:JSON.stringify({refresh_token:session.refresh_token})});
  const refreshed=await rr.json().catch(()=>({}));
  if(rr.ok&&refreshed.access_token){session={...session,...refreshed};localStorage.setItem(KEY,JSON.stringify(session));r=await fetch(base+"/auth/v1/user",{headers:headers()});}
 }
 if(!r.ok)throw new Error("Sesi MoonBbies berakhir. Silakan login kembali.");
 const user=await r.json();session.user=user;
 $("#mailboxSession").textContent="Login sebagai "+(user.user_metadata?.display_name||user.email||"MoonBbie");
}
function date(v){return v?new Date(v).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}):"-"}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function loadVouchers(){
 const rows=await api("/rest/v1/moonbbie_reward_entitlements?select=id,reward_code,discount_amount,status,expires_at,redeemed_order_code,redeemed_at,created_at&user_id=eq."+encodeURIComponent(session.user.id)+"&order=created_at.desc");
 const el=$("#voucherList");
 if(!rows.length){el.innerHTML='<p class="mailbox-empty">Belum ada voucher. Kontribusikan testimoni atau foto cookies dan tunggu persetujuan tim DalBbang ♡</p>';return}
 el.innerHTML=rows.map(x=>{const expired=x.status==="available"&&new Date(x.expires_at)<=new Date();const state=expired?"expired":x.status;const label=state==="available"?"Tersedia":state==="redeemed"?"Sudah digunakan":"Kedaluwarsa";return `<article class="voucher-card ${state}"><div class="message-top"><b>Community Review Reward</b><span class="new-pill">${label}</span></div><h3>Diskon Rp${Number(x.discount_amount).toLocaleString("id-ID")}</h3><div class="voucher-code">${escapeHtml(x.reward_code)}</div><p class="voucher-meta">${state==="redeemed"?"Digunakan pada "+date(x.redeemed_at)+" · Order "+escapeHtml(x.redeemed_order_code||"-"):"Berlaku sampai "+date(x.expires_at)}</p>${state==="available"?'<div class="voucher-actions"><button class="mailbox-button" data-copy="'+escapeHtml(x.reward_code)+'">Copy code</button></div>':""}</article>`}).join("");
}
function renderMessages(){
 const rows=cachedMessages.filter(x=>{
  if(activeFilter==="all")return true;
  if(activeFilter==="order")return ["order","shipping"].includes(x.message_type);
  if(activeFilter==="points")return x.message_type==="points";
  if(activeFilter==="voucher")return ["voucher","community_reward","special_offer"].includes(x.message_type)||!!x.reward_code;
  if(activeFilter==="announcement")return ["announcement","birthday","membership","system"].includes(x.message_type);
  return true;
 });
 $("#messageList").innerHTML=rows.length?rows.map(x=>`<article class="message-card ${x.read_at?"":"unread"}"><div class="message-top"><h3>${escapeHtml(x.title)}</h3>${x.read_at?"":'<span class="new-pill">NEW</span>'}</div><p>${escapeHtml(x.body)}</p>${x.reward_code?`<div class="voucher-code">${escapeHtml(x.reward_code)}</div><div class="voucher-meta">Voucher · ${escapeHtml(x.reward_code)}</div>`:""}<div class="message-top"><small class="message-date">${date(x.created_at)}</small>${x.read_at?"":`<button class="mailbox-button secondary" data-read="${x.id}">Mark as read</button>`}</div></article>`).join(""):'<p class="mailbox-empty">Belum ada pesan dalam kategori ini.</p>';
}
async function loadMessages(){
 cachedMessages=await api("/rest/v1/moonbbie_mailbox_messages?select=id,message_type,title,body,reward_code,discount_amount,expires_at,read_at,created_at&user_id=eq."+encodeURIComponent(session.user.id)+"&order=created_at.desc&limit=100");
 const unread=cachedMessages.filter(x=>!x.read_at).length;$("#unreadCount").textContent=unread+" unread";
 renderMessages();
}
document.querySelectorAll("[data-mail-filter]").forEach(b=>b.addEventListener("click",()=>{
 activeFilter=b.dataset.mailFilter;
 document.querySelectorAll("[data-mail-filter]").forEach(x=>x.classList.toggle("active",x===b));
 renderMessages();
}));
document.addEventListener("click",async e=>{
 const copy=e.target.closest("[data-copy]");if(copy){try{await navigator.clipboard.writeText(copy.dataset.copy);status("Kode voucher berhasil disalin!","");}catch{status("Tidak dapat menyalin otomatis. Silakan salin kode secara manual.");}}
 const read=e.target.closest("[data-read]");if(read){read.disabled=true;try{await api("/rest/v1/rpc/mark_moonbbie_mailbox_read",{method:"POST",body:JSON.stringify({p_message_id:Number(read.dataset.read)})});await loadMessages();}catch(err){status(err.message,true);read.disabled=false;}}
});
async function init(){ $("#year").textContent=new Date().getFullYear();try{if(!base||!anon)throw new Error("Konfigurasi Supabase belum tersedia.");await ensureSession();await Promise.all([loadVouchers(),loadMessages()]);}catch(e){$("#mailboxSession").textContent=e.message;$("#voucherList").innerHTML='<p class="mailbox-empty">Login diperlukan untuk melihat reward.</p>';$("#messageList").innerHTML='<p class="mailbox-empty">Silakan login melalui halaman utama DalBbang.</p>';}}
init();
})();