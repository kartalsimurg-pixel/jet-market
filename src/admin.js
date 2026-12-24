import "./style.css";
import "./admin.css";
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
const endpoint = url ? url.replace(/\/$/, "") + "/functions/v1/admin-portal" : "";
const root = document.querySelector("#admin-app");
const money = n => new Intl.NumberFormat("tr-TR", { style:"currency", currency:"TRY" }).format(Number(n || 0));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
let token = sessionStorage.getItem("gecem_admin_session") || "";
let poller = null, knownOrders = new Set(), ordersCache = [], map = null, markers = [], selectedCourierId = null;
const statuses = ["Yeni Sipariş","Onaylandı","Hazırlanıyor","Yola Çıktı","Teslim Edildi","İptal"];
const COURIERS_KEY = "gecem_admin_couriers";
const COURIERS_BACKUP_KEY = "gecem_admin_couriers_backup";
const readCouriers = () => {
  try {
    let raw = localStorage.getItem(COURIERS_KEY);
    if (!raw) {
      raw = localStorage.getItem(COURIERS_BACKUP_KEY);
      if (raw) localStorage.setItem(COURIERS_KEY, raw);
    }
    const list = JSON.parse(raw || "[]");
    if (!Array.isArray(list)) return [];
    let changed = false;
    list.forEach((c,i) => {
      if (!c.id) { c.id = "courier-" + i + "-" + String(c.name || "").toLowerCase().replace(/[^a-z0-9]+/g,"-"); changed = true; }
    });
    if (changed) saveCouriers(list);
    return list;
  } catch (error) {
    console.error("Kurye kayıtları okunamadı:", error);
    return [];
  }
};
const saveCouriers = list => {
  const raw = JSON.stringify(list);
  localStorage.setItem(COURIERS_KEY, raw);
  localStorage.setItem(COURIERS_BACKUP_KEY, raw);
  if (localStorage.getItem(COURIERS_KEY) !== raw || localStorage.getItem(COURIERS_BACKUP_KEY) !== raw) {
    throw new Error("Kurye kayıtları kalıcı olarak kaydedilemedi. Cihaz depolama alanını kontrol et.");
  }
  return true;
};
const readAssignments = () => { try { return JSON.parse(localStorage.getItem("gecem_order_courier_assignments") || "{}"); } catch { return {}; } };
const saveAssignments = value => localStorage.setItem("gecem_order_courier_assignments",JSON.stringify(value));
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
  root.innerHTML = '<main class="auth-wrap"><section class="auth-card"><div class="brand-mark">G</div><h1>Gecem Sanal Market</h1><h2>'+title+'</h2>'+(message?'<p class="error-msg">'+esc(message)+'</p>':'')+body+'<a class="back-link" href="./">Mağazaya dön</a></section></main>';
}
function setupScreen(message="") {
  shell("Yönetici İlk Kurulum", '<p>Yönetici girişi Supabase kullanıcılarından bağımsız kurulacak. Kullanıcı adı <b>admin</b> olacak. Tek kullanımlık kurulum kodunu ve kendin belirleyeceğin yeni şifreyi gir.</p><form id="setup-form" class="auth-form"><input name="setupCode" type="password" placeholder="Tek kullanımlık kurulum kodu" required autocomplete="off"><input name="password" type="password" minlength="12" placeholder="Yeni şifre (en az 12 karakter)" required autocomplete="new-password"><input name="confirm" type="password" minlength="12" placeholder="Yeni şifreyi tekrar yaz" required autocomplete="new-password"><button>Yönetici hesabını oluştur</button></form>',message);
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
  shell("Yönetici Girişi", '<p>Supabase hesabından bağımsız yönetici girişi.</p><form id="login-form" class="auth-form"><input name="username" value="admin" placeholder="Kullanıcı adı" required autocomplete="username"><input name="password" type="password" placeholder="Yönetici şifresi" required autocomplete="current-password"><button>Giriş yap</button></form>',message);
  root.querySelector("#login-form").onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Kontrol ediliyor...";
    try{const r=await api("login",{username:String(f.get("username")),password:String(f.get("password"))},false);token=r.token;sessionStorage.setItem("gecem_admin_session",token);dashboard();}
    catch(err){login(err.message);}
  };
}
function initMap(){
  const el=document.querySelector("#delivery-map"); if(!el || map || !window.L) return;
  map=L.map(el,{zoomControl:true}).setView([37.887,41.132],13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
  L.circle([37.887,41.132],{radius:1800,color:"#f4b400",fillColor:"#ffc928",fillOpacity:.12,weight:2}).addTo(map).bindPopup("Gecem Sanal Market · Batman Merkez");
  setTimeout(()=>map.invalidateSize(),250);
}
function refreshMap(){
  if(!map)return;
  markers.forEach(m=>map.removeLayer(m));markers=[];
  const assignments=readAssignments(),couriers=readCouriers();
  const activeOrders=ordersCache.filter(o=>!["Teslim Edildi","İptal"].includes(String(o.status||"")));
  let missing=0;
  activeOrders.forEach(o=>{
    const address=String(o.address||"");
    let lat=Number(o.latitude ?? o.lat ?? o.delivery_latitude);
    let lng=Number(o.longitude ?? o.lng ?? o.delivery_longitude);
    // Customer checkout stores the selected point in the address as a Google Maps URL.
    if((!Number.isFinite(lat)||!Number.isFinite(lng)||lat===0||lng===0)){
      const match=address.match(/[?&](?:q|query|ll)=(-?\\d+(?:\\.\\d+)?)[,%2C]+(-?\\d+(?:\\.\\d+)?)/i)
        || address.match(/@(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)/);
      if(match){lat=Number(match[1]);lng=Number(match[2]);}
    }
    if(Number.isFinite(lat)&&Number.isFinite(lng)&&lat>0&&lng>0&&lat<90&&lng<180){
      const courierId=assignments[String(o.id)]||"";
      const courier=couriers.find(c=>c.id===courierId);
      const popup='<div class="order-map-popup"><b>Sipariş #'+esc(String(o.id).slice(0,8))+'</b><br><b>'+esc(o.customer_name||"Müşteri")+'</b><br>'+esc(o.status||"Yeni Sipariş")+'<br>'+esc(courier?"Kurye: "+courier.name:"Kurye atanmadı")+'<br>'+esc(address.split(" | Konum:")[0]||"Adres belirtilmedi")+'</div>';
      const marker=L.marker([lat,lng]).addTo(map).bindPopup(popup);
      markers.push(marker);
    }else missing++;
  });
  const count=markers.length, info=document.querySelector("#map-hint");
  if(info)info.textContent=count
    ? count+" aktif sipariş haritada gösteriliyor."+ (missing?" "+missing+" siparişin konumu seçilmemiş.":"")
    : activeOrders.length
      ? "Aktif sipariş var ancak konum seçilmemiş. Müşterinin sipariş verirken haritadan nokta seçmesi gerekiyor."
      : "Şu anda aktif sipariş bulunmuyor.";
}
function renderStats(data){
  const today=new Date().toLocaleDateString("tr-TR");
  const todays=data.filter(o=>o.created_at&&new Date(o.created_at).toLocaleDateString("tr-TR")===today);
  const pending=data.filter(o=>!["Teslim Edildi","İptal"].includes(o.status));
  const delivered=data.filter(o=>o.status==="Teslim Edildi");
  const revenue=delivered.reduce((s,o)=>s+Number(o.total_amount||0),0);
  const stats=root.querySelector("#stats");
  if(stats)stats.innerHTML=[
    ["Bugünkü sipariş",todays.length,"calendar-days"],
    ["Bekleyen",pending.length,"clock-3"],
    ["Teslim edilen",delivered.length,"package-check"],
    ["Teslimat cirosu",money(revenue),"wallet"]
  ].map(x=>'<div class="stat-card"><span>'+x[0]+'</span><strong>'+x[1]+'</strong></div>').join("");
}
function renderOrders(data){
  const el=root.querySelector("#orders-list");if(!el)return;
  const filter=root.querySelector("#order-filter")?.value||"Aktif";
  const shown=filter==="Geçmiş"?data.filter(o=>o.status==="Teslim Edildi"):data.filter(o=>o.status!=="Teslim Edildi"&&(filter==="Aktif"||filter==="Tümü"||o.status===filter));
  if(!shown.length){el.innerHTML='<div class="empty-state"><div>🛍️</div><b>Bu bölümde sipariş yok</b><span>Yeni siparişler otomatik olarak burada görünecek.</span></div>';return;}
  el.innerHTML=shown.map(o=>{
    const items=(o.order_items||[]).map(i=>{const p=Array.isArray(i.products)?i.products[0]:i.products;return '<li><span>'+esc(p?.name||"Ürün")+' × '+esc(i.quantity)+'</span><b>'+money(Number(i.unit_price)*Number(i.quantity))+'</b></li>';}).join("");
    const assignments=readAssignments(), assignedId=assignments[String(o.id)]||"", couriers=readCouriers();
    const courierOptions='<option value="">Kurye seç</option>'+couriers.map(k=>'<option value="'+esc(k.id)+'" '+(k.id===assignedId?"selected":"")+'>'+esc(k.name)+'</option>').join("");
    const statusClass=o.status==="Teslim Edildi"?"done":o.status==="İptal"?"cancel":o.status==="Yola Çıktı"?"route":"pending";
    return '<article class="order-card"><div class="order-top"><div><span class="order-number">#'+esc(String(o.id).slice(0,8))+'</span><span class="status-pill '+statusClass+'">'+esc(o.status||"Yeni Sipariş")+'</span></div><time>'+new Date(o.created_at).toLocaleString("tr-TR")+'</time></div><h3>'+esc(o.customer_name||"Müşteri")+'</h3><div class="customer-line"><a href="tel:'+esc(o.phone)+'">☎ '+esc(o.phone||"Telefon yok")+'</a></div><div class="address-line">⌖ '+esc(o.address||"Adres belirtilmedi")+'</div><ul class="order-items">'+items+'</ul><div class="order-total"><span>Ödeme: '+esc(o.payment_method||"Belirtilmedi")+'</span><b>'+money(o.total_amount)+'</b></div><div class="order-bottom"><label>Durum<select data-id="'+esc(o.id)+'">'+statuses.map(s=>'<option '+(o.status===s?"selected":"")+'>'+s+'</option>').join("")+'</select></label><span>Teslimat '+money(o.delivery_fee)+'</span></div><div class="assign-row"><select class="assign-select" data-courier-select="'+esc(o.id)+'">'+courierOptions+'</select><button type="button" class="assign-button" data-assign="'+esc(o.id)+'">'+(assignedId?"Atamayı Güncelle":"Kuryeye Ata")+'</button></div></article>';
  }).join("");
  el.querySelectorAll("[data-id]").forEach(s=>s.onchange=async()=>{s.disabled=true;try{await api("update_status",{id:s.dataset.id,status:s.value});await loadOrders();}catch(err){alert("Durum güncellenemedi: "+err.message);await loadOrders();}finally{s.disabled=false;}});
  el.querySelectorAll("[data-assign]").forEach(b=>b.onclick=async()=>{const id=b.dataset.assign,select=el.querySelector('[data-courier-select="'+CSS.escape(id)+'"]'),courierId=select?.value;if(!courierId){alert("Önce bir kurye seç.");return;}const courier=readCouriers().find(k=>k.id===courierId);if(!courier)return;const assignments=readAssignments();assignments[id]=courierId;saveAssignments(assignments);b.disabled=true;try{const order=ordersCache.find(o=>String(o.id)===id);if(order&&order.status!=="Yola Çıktı"&&order.status!=="Teslim Edildi")await api("update_status",{id,status:"Yola Çıktı"});await loadOrders();renderCouriers();}catch(err){alert("Kurye atandı ancak sipariş durumu güncellenemedi: "+err.message);await loadOrders();}finally{b.disabled=false;}});
}
function renderCourierDetail(courierId){
  const panel=root.querySelector("#courier-detail");if(!panel)return;
  const courier=readCouriers().find(c=>c.id===courierId);if(!courier){panel.hidden=true;selectedCourierId=null;return;}
  selectedCourierId=courierId;
  const assignments=readAssignments();
  const assigned=ordersCache.filter(o=>assignments[String(o.id)]===courierId);
  const delivered=assigned.filter(o=>o.status==="Teslim Edildi").sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  const onRoad=assigned.filter(o=>o.status==="Yola Çıktı").length;
  const isCard=v=>/kredi|kart|card/i.test(String(v||""));
  const isCash=v=>/nakit|cash/i.test(String(v||""));
  const cardTotal=delivered.filter(o=>isCard(o.payment_method)).reduce((sum,o)=>sum+Number(o.total_amount||0),0);
  const cashTotal=delivered.filter(o=>isCash(o.payment_method)).reduce((sum,o)=>sum+Number(o.total_amount||0),0);
  panel.hidden=false;
  panel.innerHTML='<div class="courier-detail-head"><div class="courier-profile"><div class="courier-profile-avatar">'+esc((courier.name||"K").trim().slice(0,1).toLocaleUpperCase("tr-TR"))+'</div><div><span class="eyebrow">KURYE PERFORMANS KARTI</span><h2>'+esc(courier.name)+'</h2><span class="courier-status '+(courier.active?"is-active":"is-idle")+'">'+(courier.active?"● Görevde / Müsait":"● Şu an pasif")+'</span></div></div><button type="button" class="courier-detail-close" aria-label="Kapat">×</button></div><div class="courier-detail-stats"><div class="courier-stat-delivered"><span>Toplam teslimat</span><b>'+delivered.length+'</b><small>Teslim edilen paket</small></div><div><span>Yoldaki paket</span><b>'+onRoad+'</b><small>Aktif teslimat</small></div><div><span>Kredi kartı</span><b>'+money(cardTotal)+'</b><small>Teslim edilen siparişler</small></div><div><span>Nakit</span><b>'+money(cashTotal)+'</b><small>Teslim edilen siparişler</small></div></div><div class="courier-history-heading"><div><span class="eyebrow">SİPARİŞ KAYITLARI</span><h3 class="courier-history-title">Teslimat geçmişi</h3></div><span class="courier-history-count">'+delivered.length+' kayıt</span></div><div class="courier-history-list">'+(delivered.length?delivered.map(o=>'<article class="courier-history-card"><div><b>Sipariş #'+esc(String(o.id).slice(0,8))+'</b><time>'+new Date(o.created_at).toLocaleString("tr-TR")+'</time></div><span class="courier-payment-tag">'+esc(o.payment_method||"Ödeme belirtilmedi")+'</span><strong>'+money(o.total_amount)+'</strong></article>').join(""):'<div class="courier-empty courier-empty-detail"><b>Henüz teslimat kaydı yok</b><span>Bu kuryeye atanan ve teslim edilen siparişler burada listelenir.</span></div>')+'</div>';
  panel.querySelector(".courier-detail-close").onclick=()=>{panel.hidden=true;selectedCourierId=null;};
}
function renderCouriers(){
  const el=root.querySelector("#courier-list");if(!el)return;
  const list=readCouriers(), assignments=readAssignments();
  const assignedOrders=ordersCache.filter(o=>assignments[String(o.id)]);
  const activeCount=list.filter(c=>c.active).length;
  const deliveredTotal=assignedOrders.filter(o=>o.status==="Teslim Edildi").length;
  const counts=list.map(c=>({id:c.id,on:assignedOrders.filter(o=>assignments[String(o.id)]===c.id&&o.status==="Yola Çıktı").length,done:assignedOrders.filter(o=>assignments[String(o.id)]===c.id&&o.status==="Teslim Edildi").length}));
  el.innerHTML=list.length?list.map((c,i)=>'<div class="courier-row courier-name-only"><button type="button" class="courier-name-link" data-courier-detail="'+esc(c.id)+'">'+esc(c.name)+'</button></div>').join(""):'<div class="courier-empty">Henüz kurye eklenmedi.</div>';
  el.querySelectorAll("[data-courier-detail]").forEach(b=>b.onclick=()=>renderCourierDetail(b.dataset.courierDetail));
  el.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{const a=readCouriers();a[Number(b.dataset.toggle)].active=!a[Number(b.dataset.toggle)].active;saveCouriers(a);renderCouriers();});
  el.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{const a=readCouriers();a.splice(Number(b.dataset.remove),1);saveCouriers(a);renderCouriers();if(selectedCourierId&&!a.some(c=>c.id===selectedCourierId)){const p=root.querySelector("#courier-detail");if(p)p.hidden=true;selectedCourierId=null;}});
  if(selectedCourierId)renderCourierDetail(selectedCourierId);
}


const SETTINGS_KEY="gecem_admin_settings";
function readSettings(){try{return {...{theme:"light",notifications:true},...JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")};}catch{return {theme:"light",notifications:true};}}
function saveSettings(s){localStorage.setItem(SETTINGS_KEY,JSON.stringify(s));}
function applyAdminTheme(){document.body.classList.toggle("admin-night",readSettings().theme==="dark");}
function renderSettings(){
  const panel=root.querySelector("#settings-workspace");if(!panel||panel.hidden)return;
  const s=readSettings(),permission=("Notification" in window)?Notification.permission:"unsupported";
  panel.innerHTML='<header class="settings-head"><div><span class="eyebrow">YÖNETİM TERCİHLERİ</span><h2>Ayarlar</h2><p>Yönetim panelinin görünümünü ve bildirimlerini buradan düzenleyebilirsin.</p></div><button type="button" class="settings-close" id="settings-close" aria-label="Ayarları kapat">×</button></header><div class="settings-body"><section class="settings-card"><div class="settings-icon">◐</div><div class="settings-copy"><b>Gece modu</b><span>Yönetim panelini koyu renklere geçirir. Seçimin bu cihazda saklanır.</span></div><label class="settings-switch"><input id="setting-theme" type="checkbox" '+(s.theme==="dark"?"checked":"")+'><span></span></label></section><section class="settings-card"><div class="settings-icon">♢</div><div class="settings-copy"><b>Yeni sipariş bildirimleri</b><span>Yeni sipariş geldiğinde cihaz bildirimi gösterilir. Tarayıcı izni: '+(permission==="granted"?"Açık":permission==="denied"?"Engellendi":permission==="unsupported"?"Desteklenmiyor":"Henüz verilmedi")+'.</span></div><button type="button" class="settings-action" id="setting-notifications">'+(permission==="granted"?"Bildirimler açık":"Bildirimleri aç")+'</button></section><section class="settings-card settings-info"><div class="settings-icon">↻</div><div class="settings-copy"><b>Otomatik sipariş yenileme</b><span>Siparişler 20 saniyede bir otomatik kontrol edilir. Yönetim paneli açık olduğu sürece çalışır.</span></div><strong>20 sn</strong></section><section class="settings-card settings-info"><div class="settings-icon">▣</div><div class="settings-copy"><b>Kurye kayıtları</b><span>Kurye isimleri bu cihazın tarayıcı hafızasında saklanır. Tarayıcı verileri silinirse kayıtlar kaybolabilir; başka cihazlarla otomatik eşitlenmez.</span></div></section><section class="settings-card settings-info"><div class="settings-icon">G</div><div class="settings-copy"><b>Gecem Sanal Market</b><span>Yönetim paneli · Bu cihazdaki tercihler</span></div></section></div>';
  panel.querySelector("#settings-close").onclick=()=>{panel.hidden=true;};
  panel.querySelector("#setting-theme").onchange=e=>{const next=readSettings();next.theme=e.target.checked?"dark":"light";saveSettings(next);applyAdminTheme();};
  panel.querySelector("#setting-notifications").onclick=async()=>{if(!("Notification" in window)){alert("Bu cihaz bildirimleri desteklemiyor.");return;}const p=await Notification.requestPermission();const next=readSettings();next.notifications=p==="granted";saveSettings(next);renderSettings();};
}

function renderAccounting(){
  const panel=root.querySelector("#accounting-workspace");if(!panel||panel.hidden)return;
  const range=panel.querySelector("#accounting-range")?.value||"today";
  const now=new Date(), start=new Date(now);
  if(range==="today")start.setHours(0,0,0,0);
  else if(range==="7")start.setDate(start.getDate()-6),start.setHours(0,0,0,0);
  else if(range==="month")start.setDate(1),start.setHours(0,0,0,0);
  else start.setTime(0);
  const delivered=ordersCache.filter(o=>o.status==="Teslim Edildi"&&o.created_at&&new Date(o.created_at)>=start&&new Date(o.created_at)<=now);
  const cancelled=ordersCache.filter(o=>o.status==="İptal"&&o.created_at&&new Date(o.created_at)>=start&&new Date(o.created_at)<=now);
  const sum=(list,field)=>list.reduce((n,o)=>n+Number(o[field]||0),0);
  const revenue=sum(delivered,"total_amount"),delivery=sum(delivered,"delivery_fee"),productSales=Math.max(0,revenue-delivery);
  const isCard=v=>/kredi|kart|card/i.test(String(v||"")),isCash=v=>/nakit|cash/i.test(String(v||""));
  const card=delivered.filter(o=>isCard(o.payment_method)),cash=delivered.filter(o=>isCash(o.payment_method)),other=delivered.filter(o=>!isCard(o.payment_method)&&!isCash(o.payment_method));
  const moneyRows=delivered.slice().sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  const assignments=readAssignments(),couriers=readCouriers();
  const courierRows=couriers.map(k=>{const list=delivered.filter(o=>assignments[String(o.id)]===k.id);return {name:k.name,count:list.length,total:sum(list,"total_amount")};}).filter(x=>x.count).sort((a,b)=>b.count-a.count);
  panel.innerHTML='<div class="accounting-head"><div><span class="eyebrow">FİNANSAL YÖNETİM</span><h2>Muhasebe Özeti</h2><p>Teslim edilmiş siparişlerden hesaplanan gerçek tahsilat özeti.</p></div><div class="accounting-head-actions"><select id="accounting-range" aria-label="Tarih aralığı"><option value="today" '+(range==="today"?"selected":"")+'>Bugün</option><option value="7" '+(range==="7"?"selected":"")+'>Son 7 gün</option><option value="month" '+(range==="month"?"selected":"")+'>Bu ay</option><option value="all" '+(range==="all"?"selected":"")+'>Tüm zamanlar</option></select><button type="button" id="accounting-export">CSV Dışa Aktar</button><button type="button" class="accounting-close" id="accounting-close" aria-label="Muhasebeyi kapat">×</button></div></div><div class="accounting-content"><div class="accounting-kpis"><article class="accounting-kpi primary"><span>Toplam tahsilat</span><b>'+money(revenue)+'</b><small>'+delivered.length+' teslim edilmiş sipariş</small></article><article class="accounting-kpi"><span>Ürün satış tutarı</span><b>'+money(productSales)+'</b><small>Toplamdan teslimat ücreti çıkarıldı</small></article><article class="accounting-kpi"><span>Teslimat ücretleri</span><b>'+money(delivery)+'</b><small>Teslim edilmiş siparişlerden</small></article><article class="accounting-kpi"><span>İptal sipariş</span><b>'+cancelled.length+'</b><small>Seçili tarih aralığında</small></article></div><div class="accounting-columns"><section class="accounting-box"><div class="accounting-box-title"><div><span class="eyebrow">TAHSİLAT DAĞILIMI</span><h3>Ödeme yöntemleri</h3></div></div><div class="payment-breakdown"><div><span class="payment-icon cash">₺</span><span><b>Nakit</b><small>'+cash.length+' sipariş</small></span><strong>'+money(sum(cash,"total_amount"))+'</strong></div><div><span class="payment-icon card">▤</span><span><b>Kredi / banka kartı</b><small>'+card.length+' sipariş</small></span><strong>'+money(sum(card,"total_amount"))+'</strong></div><div><span class="payment-icon other">…</span><span><b>Diğer / belirtilmemiş</b><small>'+other.length+' sipariş</small></span><strong>'+money(sum(other,"total_amount"))+'</strong></div></div></section><section class="accounting-box"><div class="accounting-box-title"><div><span class="eyebrow">KURYE PERFORMANSI</span><h3>Teslimat özeti</h3></div></div>'+(courierRows.length?'<div class="accounting-courier-list">'+courierRows.map(k=>'<div><span>'+esc(k.name)+'</span><b>'+k.count+' paket</b><strong>'+money(k.total)+'</strong></div>').join("")+'</div>':'<div class="accounting-empty">Bu tarih aralığında kuryeye atanmış teslimat yok.</div>')+'<p class="accounting-footnote">Kurye tutarları sipariş toplamıdır; kurye hakedişi/maaşı olarak hesaplanmaz.</p></section></div><section class="accounting-box accounting-ledger"><div class="accounting-box-title"><div><span class="eyebrow">İŞLEM DÖKÜMÜ</span><h3>Teslim edilen siparişler</h3></div><span class="accounting-count">'+moneyRows.length+' kayıt</span></div>'+(moneyRows.length?'<div class="accounting-table-wrap"><table class="accounting-table"><thead><tr><th>Sipariş</th><th>Tarih</th><th>Müşteri</th><th>Ödeme</th><th>Teslimat</th><th>Toplam</th></tr></thead><tbody>'+moneyRows.map(o=>'<tr><td>#'+esc(String(o.id).slice(0,8))+'</td><td>'+new Date(o.created_at).toLocaleString("tr-TR")+'</td><td>'+esc(o.customer_name||"Müşteri")+'</td><td>'+esc(o.payment_method||"Belirtilmedi")+'</td><td>'+money(o.delivery_fee)+'</td><td><b>'+money(o.total_amount)+'</b></td></tr>').join("")+'</tbody></table></div>':'<div class="accounting-empty">Bu tarih aralığında teslim edilmiş sipariş bulunmuyor.</div>')+'</section><p class="accounting-disclaimer">Not: Bu özet yalnızca sistemde kayıtlı ve “Teslim Edildi” durumundaki siparişleri kapsar. Ürün alış maliyeti, işletme giderleri ve kurye ücretleri kayıtlı olmadığı için net kâr veya gider toplamı gösterilmez.</p></div>';
  panel.querySelector("#accounting-range").onchange=()=>renderAccounting();
  panel.querySelector("#accounting-close").onclick=()=>{panel.hidden=true;};
  panel.querySelector("#accounting-export").onclick=()=>{
    const rows=[["Sipariş","Tarih","Müşteri","Ödeme","Teslimat Ücreti","Toplam"]];
    moneyRows.forEach(o=>rows.push([String(o.id),new Date(o.created_at).toLocaleString("tr-TR"),o.customer_name||"Müşteri",o.payment_method||"Belirtilmedi",Number(o.delivery_fee||0),Number(o.total_amount||0)]));
    const csv="\uFEFF"+rows.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="gecem-muhasebe-"+new Date().toISOString().slice(0,10)+".csv";a.click();URL.revokeObjectURL(url);
  };
}

async function loadOrders(showNotice=false) {
  const el=root.querySelector("#orders-list");if(!el)return;
  try{
    const r=await api("orders"), data=r.orders||[], ids=new Set(data.map(o=>String(o.id)));
    if(showNotice && readSettings().notifications && window.Notification && Notification.permission==="granted" && [...ids].some(id=>!knownOrders.has(id))) new Notification("Gecem Sanal Market",{body:"Yeni sipariş geldi."});
    knownOrders=ids;ordersCache=data;renderStats(data);renderOrders(data);renderCouriers();renderAccounting();refreshMap();
    const note=root.querySelector("#last-updated");if(note)note.textContent="Son güncelleme: "+new Date().toLocaleTimeString("tr-TR");
  }catch(err){if(err.message.includes("Oturum süresi")){token="";sessionStorage.removeItem("gecem_admin_session");login(err.message);}else el.textContent="Siparişler alınamadı: "+err.message;}
}
async function dashboard(){
  stopPolling();map=null;markers=[];applyAdminTheme();
  root.innerHTML='<main class="admin-shell map-home"><header class="admin-header"><div class="admin-brand"><div class="admin-menu-wrap"><button type="button" class="brand-mark admin-menu-trigger" id="admin-menu-trigger" aria-label="Yönetim menüsünü aç" aria-expanded="false">G</button><nav class="admin-menu" id="admin-menu" hidden><button type="button" data-menu="couriers">Kuryeler</button><button type="button" data-menu="history">Geçmiş Siparişler</button><button type="button" data-menu="accounting">Muhasebe</button><button type="button" data-menu="settings">Ayarlar</button></nav></div><div><h1>Gecem Sanal Market</h1><span>Canlı sipariş ve kurye takip merkezi</span></div></div><div class="header-actions"><span class="live-indicator">● Canlı takip açık</span><button id="notify" class="soft-button">Bildirimleri aç</button><button id="refresh" class="soft-button">↻ Yenile</button><button id="logout" class="logout-button">Çıkış</button></div></header><section id="stats" class="stats-grid"></section><div class="map-stage"><div id="delivery-map"></div><div class="map-overlay-title"><b>BATMAN MERKEZ</b><span>Teslimat haritası</span></div><div class="map-hint" id="map-hint">Harita yükleniyor...</div><div class="map-legend"><span><i class="legend-dot market"></i> Market bölgesi</span><span><i class="legend-dot order"></i> Sipariş konumu</span></div><section class="orders-panel left-drawer"><div class="panel-heading"><div><span class="eyebrow">SİPARİŞ YÖNETİMİ</span><h2>Gelen siparişler</h2></div><div class="panel-controls"><select id="order-filter" class="filter-select"><option value="Aktif">Aktif Siparişler</option><option value="Geçmiş">Geçmiş Siparişler</option><option value="Tümü">Tüm Aktifler</option><option>Yeni Sipariş</option><option>Onaylandı</option><option>Hazırlanıyor</option><option>Yola Çıktı</option><option>İptal</option></select><button type="button" class="drawer-toggle" id="orders-toggle" aria-label="Sipariş panelini gizle">«</button></div></div><div id="orders-list" class="orders-list">Siparişler yükleniyor...</div></section><section class="courier-detail-panel" id="courier-detail" hidden></section><section class="accounting-workspace" id="accounting-workspace" hidden></section><section class="settings-workspace" id="settings-workspace" hidden></section><section class="couriers-panel right-drawer"><div class="panel-heading"><div><span class="eyebrow">SAHA EKİBİ</span><h2>👤 Kuryeler</h2></div><button type="button" class="drawer-toggle" id="couriers-toggle" aria-label="Kurye panelini gizle">»</button></div><form id="courier-form" class="courier-form"><input name="courierName" placeholder="Kurye adı soyadı" required maxlength="60"><button>+ Kurye Ekle</button></form><div id="courier-list"></div><p class="courier-note" id="courier-save-status"><span class="save-dot"></span> Kuryeler bu cihazda otomatik kaydedilir; sayfa yenilense de korunur.</p></section></div><footer class="admin-footer"><span id="last-updated">Bağlanıyor...</span><span>Gecem Sanal Market · Yönetim Paneli</span></footer></main>';
  const menuButton=root.querySelector("#admin-menu-trigger"), menu=root.querySelector("#admin-menu");
  menuButton.onclick=()=>{const open=menu.hidden;menu.hidden=!open;menuButton.setAttribute("aria-expanded",String(open));};
  menu.querySelectorAll("[data-menu]").forEach(item=>item.onclick=()=>{
    const choice=item.dataset.menu;menu.hidden=true;menuButton.setAttribute("aria-expanded","false");if(choice!=="accounting"){const accountingPanel=root.querySelector("#accounting-workspace");if(accountingPanel)accountingPanel.hidden=true;}if(choice!=="settings"){const settingsPanel=root.querySelector("#settings-workspace");if(settingsPanel)settingsPanel.hidden=true;}
    if(choice==="couriers"){
      const panel=root.querySelector(".right-drawer");
      panel.classList.remove("is-collapsed");
      panel.classList.add("menu-open");
      root.querySelector(".left-drawer").classList.add("menu-obscured");
      root.querySelector("#couriers-toggle").textContent="×";
      panel.setAttribute("aria-label","Kuryeler ekranı");
      setTimeout(()=>{panel.scrollIntoView({behavior:"smooth",block:"nearest"});map?.invalidateSize();},100);
    }else if(choice==="history"){
      const panel=root.querySelector(".left-drawer");panel.classList.remove("is-collapsed");panel.classList.add("menu-open");
      root.querySelector(".right-drawer").classList.remove("menu-open");
      root.querySelector(".left-drawer .panel-heading h2").textContent="Geçmiş Siparişler";
      root.querySelector(".left-drawer .eyebrow").textContent="SİPARİŞ ARŞİVİ";
      root.querySelector("#orders-toggle").textContent="×";
      root.querySelector("#orders-toggle").setAttribute("aria-label","Geçmiş sipariş ekranını kapat");
      root.querySelector("#order-filter").value="Geçmiş";renderOrders(ordersCache);
      setTimeout(()=>{panel.scrollIntoView({behavior:"smooth",block:"nearest"});map?.invalidateSize();},120);
    }else if(choice==="accounting"){
      root.querySelector(".left-drawer").classList.remove("menu-open","menu-obscured");root.querySelector(".right-drawer").classList.remove("menu-open");
      const panel=root.querySelector("#accounting-workspace");panel.hidden=false;renderAccounting();
    }else if(choice==="settings"){
      root.querySelector(".left-drawer").classList.remove("menu-open","menu-obscured");root.querySelector(".right-drawer").classList.remove("menu-open");
      const panel=root.querySelector("#settings-workspace");panel.hidden=false;renderSettings();
    }
  });
  document.addEventListener("click",e=>{if(!e.target.closest(".admin-menu-wrap")){menu.hidden=true;menuButton.setAttribute("aria-expanded","false");}},{once:false});
  root.querySelector("#logout").onclick=async()=>{stopPolling();try{await api("logout");}catch{}token="";sessionStorage.removeItem("gecem_admin_session");login();};
  root.querySelector("#refresh").onclick=()=>loadOrders();
  root.querySelector("#notify").onclick=async()=>{if(!("Notification" in window)){alert("Bu cihaz bildirimleri desteklemiyor.");return;}const p=await Notification.requestPermission();root.querySelector("#notify").textContent=p==="granted"?"Bildirimler açık":"Bildirim izni verilmedi";};
  root.querySelector("#order-filter").onchange=()=>renderOrders(ordersCache);
  root.querySelector("#orders-toggle").onclick=()=>{const panel=root.querySelector(".left-drawer"),btn=root.querySelector("#orders-toggle");if(panel.classList.contains("menu-open")){panel.classList.remove("menu-open");root.querySelector(".left-drawer .panel-heading h2").textContent="Gelen siparişler";root.querySelector(".left-drawer .eyebrow").textContent="SİPARİŞ YÖNETİMİ";root.querySelector("#order-filter").value="Aktif";renderOrders(ordersCache);btn.textContent="«";btn.setAttribute("aria-label","Sipariş panelini gizle");}else{const hidden=panel.classList.toggle("is-collapsed");btn.textContent=hidden?"Siparişler »":"«";btn.setAttribute("aria-label",hidden?"Sipariş panelini göster":"Sipariş panelini gizle");}setTimeout(()=>map?.invalidateSize(),220);};
  root.querySelector("#couriers-toggle").onclick=()=>{const panel=root.querySelector(".right-drawer");if(panel.classList.contains("menu-open")){panel.classList.remove("menu-open");root.querySelector(".left-drawer").classList.remove("menu-obscured");root.querySelector("#couriers-toggle").textContent="»";}else{const hidden=panel.classList.toggle("is-collapsed");root.querySelector("#couriers-toggle").textContent=hidden?"« Kuryeler":"»";}root.querySelector("#couriers-toggle").setAttribute("aria-label","Kurye panelini göster veya gizle");setTimeout(()=>map?.invalidateSize(),220);};
  root.querySelector("#courier-form").onsubmit=e=>{
    e.preventDefault();
    const form=e.currentTarget,input=form.elements.courierName,name=input.value.trim(),button=form.querySelector("button");
    if(!name)return;
    const list=readCouriers();
    if(list.some(c=>String(c.name).trim().toLocaleLowerCase("tr-TR")===name.toLocaleLowerCase("tr-TR"))){
      const status=root.querySelector("#courier-save-status");if(status)status.textContent="Bu kurye zaten kayıtlı.";return;
    }
    list.push({id:"courier-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),name,active:false,createdAt:new Date().toISOString()});
    button.disabled=true;
    try{
      saveCouriers(list);
      input.value="";
      renderCouriers();
      const status=root.querySelector("#courier-save-status");
      if(status){status.innerHTML='<span class="save-dot"></span> Kaydedildi · '+new Date().toLocaleTimeString("tr-TR")+' · Yenilemede korunacak';status.classList.add("is-saved");}
    }catch(error){
      const status=root.querySelector("#courier-save-status");if(status){status.textContent=error.message;status.classList.add("save-error");}
      alert(error.message);
    }finally{button.disabled=false;input.focus();}
  };
  const css=document.createElement("link");css.rel="stylesheet";css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";document.head.appendChild(css);
  const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";script.onload=()=>{initMap();refreshMap();};script.onerror=()=>{const m=document.querySelector("#map-hint");if(m)m.textContent="Harita servisine bağlanılamadı. Siparişler sol panelde görünür.";};document.head.appendChild(script);
  renderCouriers();await loadOrders();poller=setInterval(()=>loadOrders(true),20000);
}
async function start(){
  if(!endpoint||!key){root.textContent="Supabase bağlantısı yapılandırılmamış.";return;}
  try{const status=await api("status",{},false);if(!status.setupCompleted){setupScreen();return;}if(token){try{await api("orders");dashboard();return;}catch{token="";sessionStorage.removeItem("gecem_admin_session");}}login();}
  catch(err){login("Yönetici servisine bağlanılamadı: "+err.message);}
}
start();
