import "./style.css";
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
const endpoint = url ? url.replace(/\/$/, "") + "/functions/v1/admin-portal" : "";
const root = document.querySelector("#admin-app");
const money = n => new Intl.NumberFormat("tr-TR", { style:"currency", currency:"TRY" }).format(Number(n || 0));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
let token = sessionStorage.getItem("gecem_admin_session") || "";
let poller = null;
async function api(action, data = {}, auth = true) {
  const headers = { "Content-Type":"application/json", apikey:key || "" };
  if (auth && token) headers.Authorization = "Bearer " + token;
  const response = await fetch(endpoint, { method:"POST", headers, body:JSON.stringify({ action, ...data }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "İşlem başarısız.");
  return result;
}
function stopPolling(){ if(poller){clearInterval(poller);poller=null;} }
function shell(title, body, message="") {
  root.innerHTML = '<main style="max-width:560px;margin:36px auto;padding:16px"><section style="background:white;padding:24px;border-radius:16px;box-shadow:0 8px 28px #14264b12"><h1>Gecem Sanal Market</h1><h2>'+title+'</h2>'+(message?'<p style="color:#b42318">'+esc(message)+'</p>':'')+body+'<p><a href="/">Mağazaya dön</a></p></section></main>';
}
function setupScreen(message="") {
  shell("Yönetici İlk Kurulum", '<p>Yönetici girişi Supabase kullanıcılarından bağımsız kurulacak. Kullanıcı adı <b>admin</b> olacak. Aşağıdaki tek kullanımlık kurulum kodunu ve kendin belirleyeceğin yeni şifreyi gir.</p><form id="setup-form" style="display:grid;gap:12px"><input name="setupCode" type="password" placeholder="Tek kullanımlık kurulum kodu" required autocomplete="off" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><input name="password" type="password" minlength="12" placeholder="Yeni yönetici şifresi (en az 12 karakter)" required autocomplete="new-password" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><input name="confirm" type="password" minlength="12" placeholder="Yeni şifreyi tekrar yaz" required autocomplete="new-password" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><button style="padding:13px;background:#14264b;color:white;border:0;border-radius:9px">Yönetici hesabını oluştur</button></form>',message);
  root.querySelector("#setup-form").onsubmit=async e=>{
    e.preventDefault(); const f=new FormData(e.currentTarget), password=String(f.get("password")), confirm=String(f.get("confirm")), b=e.currentTarget.querySelector("button");
    if(password!==confirm){setupScreen("Şifreler aynı değil.");return;}
    b.disabled=true;b.textContent="Kuruluyor...";
    try{const r=await api("setup",{setupCode:String(f.get("setupCode")),password},false);token=r.token;sessionStorage.setItem("gecem_admin_session",token);dashboard();}
    catch(err){setupScreen(err.message);}
  };
}
function login(message="") {
  stopPolling();
  shell("Yönetici Girişi", '<p>Supabase hesabından bağımsız yönetici girişi.</p><form id="login-form" style="display:grid;gap:12px"><input name="username" value="admin" placeholder="Kullanıcı adı" required autocomplete="username" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><input name="password" type="password" placeholder="Yönetici şifresi" required autocomplete="current-password" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><button style="padding:13px;background:#14264b;color:white;border:0;border-radius:9px">Giriş yap</button></form>',message);
  root.querySelector("#login-form").onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Kontrol ediliyor...";
    try{const r=await api("login",{username:String(f.get("username")),password:String(f.get("password"))},false);token=r.token;sessionStorage.setItem("gecem_admin_session",token);dashboard();}
    catch(err){login(err.message);}
  };
}
async function loadOrders(showNotice=false) {
  const el=root.querySelector("#orders");if(!el)return;
  try{
    const r=await api("orders");
    const ids=new Set((r.orders||[]).map(o=>String(o.id)));
    if(showNotice && window.Notification && Notification.permission==="granted" && [...ids].some(id=>!knownOrders.has(id))) new Notification("Gecem Sanal Market",{body:"Yeni sipariş geldi."});
    knownOrders=ids;
    const data=r.orders||[];
    if(!data.length){el.innerHTML="<p>Henüz sipariş yok.</p>";return;}
    el.innerHTML=data.map(o=>{
      const items=(o.order_items||[]).map(i=>{const p=Array.isArray(i.products)?i.products[0]:i.products;return "<li>"+esc(p?.name||"Ürün")+" × "+esc(i.quantity)+" — "+money(Number(i.unit_price)*Number(i.quantity))+"</li>";}).join("");
      return '<article style="background:white;border:1px solid #e3e8f0;border-radius:14px;padding:18px;margin:14px 0"><b>Sipariş #'+esc(String(o.id).slice(0,8))+'</b><small style="float:right">'+new Date(o.created_at).toLocaleString("tr-TR")+'</small><p><b>'+esc(o.customer_name)+'</b> · <a href="tel:'+esc(o.phone)+'">'+esc(o.phone)+'</a></p><p>'+esc(o.address)+'</p><ul>'+items+'</ul><p>Ödeme: '+esc(o.payment_method||"Belirtilmedi")+'</p><b>Toplam: '+money(o.total_amount)+' · Teslimat: '+money(o.delivery_fee)+'</b><p>Durum: <select data-id="'+esc(o.id)+'">'+["Yeni Sipariş","Onaylandı","Hazırlanıyor","Yola Çıktı","Teslim Edildi","İptal"].map(s=>'<option '+(o.status===s?"selected":"")+'>'+s+'</option>').join("")+'</select></p></article>';
    }).join("");
    el.querySelectorAll("[data-id]").forEach(s=>s.onchange=async()=>{s.disabled=true;try{await api("update_status",{id:s.dataset.id,status:s.value});}catch(err){alert("Durum güncellenemedi: "+err.message);await loadOrders();}finally{s.disabled=false;}});
  }catch(err){if(err.message.includes("Oturum süresi")){token="";sessionStorage.removeItem("gecem_admin_session");login(err.message);}else el.textContent="Siparişler alınamadı: "+err.message;}
}
let knownOrders=new Set();
async function dashboard(){
  stopPolling();
  root.innerHTML='<main style="max-width:900px;margin:24px auto;padding:16px"><header style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h1>Yönetici Paneli</h1><p>Bağımsız yönetici oturumu açık.</p></div><button id="logout">Çıkış</button></header><p style="display:flex;gap:10px;flex-wrap:wrap"><button id="notify">Bildirimleri aç</button><button id="refresh">Yenile</button></p><p id="notice">Siparişler otomatik yenilenir.</p><section id="orders">Siparişler yükleniyor...</section></main>';
  root.querySelector("#logout").onclick=async()=>{stopPolling();try{await api("logout");}catch{}token="";sessionStorage.removeItem("gecem_admin_session");login();};
  root.querySelector("#refresh").onclick=()=>loadOrders();
  root.querySelector("#notify").onclick=async()=>{if(!("Notification" in window)){root.querySelector("#notice").textContent="Bu cihaz bildirimleri desteklemiyor.";return;}const p=await Notification.requestPermission();root.querySelector("#notice").textContent=p==="granted"?"Bildirim izni açıldı.":"Bildirim izni verilmedi.";};
  await loadOrders();poller=setInterval(()=>loadOrders(true),20000);
}
async function start(){
  if(!endpoint||!key){root.textContent="Supabase bağlantısı yapılandırılmamış.";return;}
  try{
    const status=await api("status",{},false);
    if(!status.setupCompleted){setupScreen();return;}
    if(token){try{await api("orders");dashboard();return;}catch{token="";sessionStorage.removeItem("gecem_admin_session");}}
    login();
  }catch(err){login("Yönetici servisine bağlanılamadı: "+err.message);}
}
start();
