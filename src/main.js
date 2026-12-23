
import { createClient } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import "./style.css";

const env = import.meta.env;
const url = env.VITE_SUPABASE_URL;
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(url && key);
const db = configured ? createClient(url, key) : null;
const app = document.querySelector("#app");
const WHATSAPP = "905380457233";
const CART_STORAGE_KEY = "gecem-market-cart-v1";
function readSavedCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(x => x && x.id != null && Number(x.qty) > 0)
      .map(x => ({id:x.id,name:String(x.name || ""),price:Number(x.price) || 0,qty:Math.floor(Number(x.qty))})) : [];
  } catch { return []; }
}
let categories = [], products = [], cart = readSavedCart(), category = "all", search = "";
let map = null, marker = null, selectedCoords = null, deliveryKm = null, deliveryFee = 0, trackingTimer = null;

const money = n => new Intl.NumberFormat("tr-TR", {style:"currency",currency:"TRY"}).format(Number(n || 0));
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const total = () => cart.reduce((s,x) => s + x.price*x.qty, 0);
const deliveryPrice = km => km <= 5 ? 100 : 100 + Math.ceil(km - 5) * 10;
let storeCoords = null;
function updateDelivery() {
  const fee=document.querySelector("#delivery-fee"), distance=document.querySelector("#delivery-distance"), grand=document.querySelector("#grand-total");
  if(fee)fee.textContent=deliveryKm===null?"Konum seçilmedi":money(deliveryFee);
  if(distance)distance.textContent=deliveryKm===null?"Hesaplanmadı":deliveryKm.toFixed(1)+" km";
  if(grand)grand.textContent=money(total()+deliveryFee);
}
async function calculateDelivery(lat,lng) {
  deliveryKm=null;deliveryFee=0;updateDelivery();
  const status=document.querySelector("#map-status");
  try {
    if(!storeCoords) {
      const geo=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent("GAP Mahallesi, Batman Merkez, Batman, Türkiye"));
      const places=await geo.json();
      if(!places.length)throw new Error("Market adresi bulunamadı");
      storeCoords={lat:Number(places[0].lat),lng:Number(places[0].lon)};
    }
    const route=await fetch("https://router.project-osrm.org/route/v1/driving/"+storeCoords.lng+","+storeCoords.lat+";"+lng+","+lat+"?overview=false");
    const data=await route.json();
    if(data.code!=="Ok"||!data.routes?.length)throw new Error("Rota bulunamadı");
    deliveryKm=data.routes[0].distance/1000;
    deliveryFee=deliveryPrice(deliveryKm);
    updateDelivery();
    if(status)status.textContent="Yol mesafesi: "+deliveryKm.toFixed(1)+" km · Teslimat: "+money(deliveryFee);
  } catch(err) {
    deliveryKm=null;deliveryFee=0;updateDelivery();
    if(status)status.textContent="Yol mesafesi hesaplanamadı. Biraz sonra tekrar konum seçin.";
  }
}

function cartHtml() {
  if (!cart.length) return '<p class="empty">Sepetiniz henüz boş.</p>';
  return cart.map(x => '<div class="cart-line"><div><b>'+esc(x.name)+'</b><small>'+money(x.price)+' × '+x.qty+'</small></div><div class="line-actions"><b>'+money(x.price*x.qty)+'</b><button type="button" data-remove="'+esc(x.id)+'">Kaldır</button></div></div>').join("");
}

function saveCart() {
  try { localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)); }
  catch (error) { console.warn("Sepet kaydedilemedi:", error); }
}

function render() {
  saveCart();
  const shown = products.filter(p => p.is_active !== false &&
    (category === "all" || String(p.category_id) === String(category)) &&
    String(p.name || "").toLocaleLowerCase("tr-TR").includes(search.toLocaleLowerCase("tr-TR")));
  app.innerHTML =
    '<header class="top"><div class="top-inner"><a class="brand" href="#"><span>GECEM <b>SANAL MARKET</b></span></a><div class="header-actions"><button class="header-cart" id="top-cart" type="button">🛒 Sepetim (<span id="top-cart-count">'+cart.reduce((s,x)=>s+x.qty,0)+'</span>)</button></div></div></header>'+
    '<main><section class="hero"><div><p class="eyebrow">ALIŞVERİŞİN KOLAY YOLU</p><h1>İhtiyacın olan<br><span>kapında.</span></h1><p class="hero-copy">GECEM SANAL MARKET ile market alışverişini kolayca yap.</p></div><div class="hero-bag">🛒</div></section>'+
    '<section class="order-tracking" id="order-tracking"><div class="tracking-heading"><div><p class="eyebrow">SİPARİŞİN NEREDE?</p><h2>Sipariş Takibi</h2><p>Sipariş numaranı ve telefonunu girerek siparişinin durumunu anlık takip et.</p></div><span class="tracking-icon">⌖</span></div><form id="tracking-form" class="tracking-form"><input name="tracking_order_id" placeholder="Sipariş numarası (tam numara)" autocomplete="off" required><input name="tracking_phone" placeholder="Sipariş verirken kullandığın telefon" inputmode="tel" autocomplete="tel" required><button type="submit">Siparişimi Takip Et</button></form><div id="tracking-result" aria-live="polite"></div></section>'+
    '<section class="order-history" id="order-history"><div class="tracking-heading"><div><p class="eyebrow">ÖNCEKİ ALIŞVERİŞLERİN</p><h2>Geçmiş Siparişlerim</h2><p>Telefon numaranı girerek daha önce verdiğin siparişleri görüntüle.</p></div><span class="tracking-icon">▤</span></div><form id="history-form" class="tracking-form history-form"><input name="history_phone" placeholder="Sipariş verirken kullandığın telefon" inputmode="tel" autocomplete="tel" required><button type="submit">Geçmiş Siparişleri Göster</button></form><div id="history-result" aria-live="polite"></div></section>'+
    (!configured ? '<div class="notice">Supabase bağlantısı henüz yapılandırılmadı. Lütfen biraz sonra tekrar deneyin.</div>' : '')+
    '<section class="section-head"><div><p class="eyebrow">GECEM SANAL MARKET</p><h2>Kategoriler</h2></div></section>'+
    '<nav class="categories" id="categories"><button data-category="all" class="'+(category==="all"?"selected":"")+'">Tümü</button>'+
    categories.map(c => '<button data-category="'+esc(c.id)+'" class="'+(String(category)===String(c.id)?"selected":"")+'">'+esc(c.name)+'</button>').join("")+'</nav>'+
    '<section class="section-head products-head"><div><p class="eyebrow">ALIŞVERİŞE BAŞLA</p><h2>Ürünler</h2></div><input id="search" type="search" placeholder="Ürün ara..." value="'+esc(search)+'"></section>'+
    '<section class="products">'+(shown.length ? shown.map(p => {
      const inCart=cart.find(x=>String(x.id)===String(p.id));
      const quantityControl=inCart
        ? '<div class="product-quantity"><button type="button" data-dec="'+esc(p.id)+'" aria-label="Azalt">−</button><span>'+inCart.qty+'</span><button type="button" data-inc="'+esc(p.id)+'" aria-label="Arttır">+</button></div>'
        : '<button data-add="'+esc(p.id)+'">Ekle +</button>';
      return '<article class="product"><div class="product-image">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.name)+'">':'<span>🛍️</span>')+'</div>'+
      '<div class="product-info"><h3>'+esc(p.name)+'</h3>'+
      '<div class="product-bottom"><b>'+money(p.price)+'</b>'+quantityControl+'</div></div></article>';
    }).join("") : '<div class="empty">'+(configured?"Henüz ürün bulunamadı.":"Ürünleri görmek için Supabase bağlantısı gerekli.")+'</div>')+'</section></main>'+

    '<div class="modal-backdrop" id="backdrop" hidden><section class="cart-modal" role="dialog" aria-modal="true" aria-label="Sepetim">'+
    '<div class="modal-title"><h2>Sepetim</h2><button id="close-cart" class="icon-btn" type="button">✕</button></div>'+
    '<div id="cart-lines">'+cartHtml()+'</div><div class="delivery-summary"><div><span>Ürün toplamı</span><b>'+money(total())+'</b></div><div><span>Teslimat (<small id="delivery-distance">Hesaplanmadı</small>)</span><b id="delivery-fee">Konum seçilmedi</b></div><div class="cart-total"><span>Genel toplam</span><b id="grand-total">'+money(total())+'</b></div></div>'+
    '<form id="checkout"><h3>Teslimat bilgileri</h3><input name="customer_name" placeholder="Adınız soyadınız" required maxlength="120" autocomplete="name">'+
    '<input name="phone" placeholder="Telefon numaranız" required maxlength="30" inputmode="tel" autocomplete="tel">'+
    '<label for="customer-address">Teslimat adresi</label><textarea id="customer-address" name="address" placeholder="Haritadan konum seçin veya adresinizi yazın" required maxlength="1000"></textarea>'+
    '<div class="map-actions"><button id="find-location" type="button">Konumumu bul</button><small>Haritaya dokunarak teslimat noktasını seçin.</small></div>'+
    '<div id="delivery-map"></div><p id="map-status" class="small">Harita yükleniyor...</p>'+
    '<label for="payment-method">Ödeme yöntemi</label><select id="payment-method" name="payment_method"><option value="Kapıda nakit">Kapıda nakit</option><option value="Kapıda kart">Kapıda kart</option></select>'+
    '<button class="submit" type="submit" '+(cart.length?"":"disabled")+'>Siparişi tamamla</button><p class="small">Siparişiniz doğrudan Gecem Sanal Market sistemine kaydedilir.</p></form>'+
    '</section></div><div id="toast" class="toast" role="status"></div><footer><a class="footer-whatsapp" href="https://wa.me/'+WHATSAPP+'" target="_blank" rel="noreferrer">WhatsApp ile iletişim</a><p><a href="/admin.html">Yönetici girişi</a></p><p>© '+new Date().getFullYear()+' GECEM SANAL MARKET · İyi alışverişler.</p></footer>';

  document.querySelectorAll(".product-image img").forEach(img => {
    img.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.textContent = "🛍️";
      fallback.setAttribute("aria-label", "Ürün görseli yüklenemedi");
      img.replaceWith(fallback);
    }, { once: true });
  });

  document.querySelectorAll("[data-category]").forEach(b => b.onclick = () => {category=b.dataset.category;render();});
  document.querySelectorAll("[data-add]").forEach(b => b.onclick = () => add(b.dataset.add));
  document.querySelectorAll("[data-inc]").forEach(b => b.onclick = () => add(b.dataset.inc));
  document.querySelectorAll("[data-dec]").forEach(b => b.onclick = () => decrease(b.dataset.dec));
  document.querySelector("#search").oninput = e => {search=e.target.value;render();const i=document.querySelector("#search");i.focus();i.setSelectionRange(search.length,search.length);};
  document.querySelector("#top-cart").onclick = openCart;
  document.querySelector("#close-cart").onclick = closeCart;
  document.querySelector("#backdrop").onclick = e => {if(e.target.id==="backdrop")closeCart();};
  document.querySelector("#checkout").onsubmit = sendOrder;
  document.querySelector("#tracking-form").onsubmit = lookupOrderTracking;
  document.querySelector("#history-form").onsubmit = lookupOrderHistory;
  document.querySelectorAll("[data-remove]").forEach(b => b.onclick = () => {cart=cart.filter(x=>String(x.id)!==b.dataset.remove);render();openCart();});
}

function add(id) {
  const p=products.find(x=>String(x.id)===String(id)); if(!p)return;
  const found=cart.find(x=>String(x.id)===String(id));
  if(found)found.qty++;else cart.push({id:p.id,name:p.name,price:Number(p.price),qty:1});
  render();toast("Ürün sepete eklendi.");
}
function decrease(id) {
  const found=cart.find(x=>String(x.id)===String(id)); if(!found)return;
  if(found.qty<=1)cart=cart.filter(x=>String(x.id)!==String(id));else found.qty--;
  render();
}
function openCart(){document.querySelector("#backdrop").hidden=false;if(!map) {if(window.L)setupMap();} else setTimeout(()=>map.invalidateSize(),150);}
function closeCart(){document.querySelector("#backdrop").hidden=true;}
function toast(msg){const e=document.querySelector("#toast");e.textContent=msg;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2600);}
async function lookupOrderTracking(e) {
  e?.preventDefault();
  const form=document.querySelector("#tracking-form"), result=document.querySelector("#tracking-result");
  if(!form||!result)return;
  const orderId=String(form.elements.tracking_order_id.value||"").trim();
  const phone=String(form.elements.tracking_phone.value||"").trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    result.innerHTML='<p class="tracking-error">Lütfen sipariş numarasının tamamını girin.</p>';return;
  }
  result.innerHTML='<p class="tracking-loading">Sipariş bilgisi kontrol ediliyor...</p>';
  const {data,error}=await db.rpc("track_market_order",{p_order_id:orderId,p_phone:phone});
  if(error) { console.error(error);result.innerHTML='<p class="tracking-error">Takip bilgisi şu anda alınamadı. Biraz sonra tekrar deneyin.</p>';return; }
  if(!data) { result.innerHTML='<p class="tracking-error">Sipariş bulunamadı. Sipariş numarasını ve telefon numaranı kontrol et.</p>';return; }
  renderTrackingResult(data);
  if(trackingTimer)clearInterval(trackingTimer);
  if(!["Teslim Edildi","İptal"].includes(data.status)) trackingTimer=setInterval(()=>refreshTracking(orderId,phone),15000);
}
async function lookupOrderHistory(e) {
  e?.preventDefault();
  const form=document.querySelector("#history-form"), result=document.querySelector("#history-result");
  if(!form||!result||!db)return;
  const phone=String(form.elements.history_phone.value||"").trim();
  const digits=phone.replace(/\\D/g,"");
  if(digits.length<10){result.innerHTML='<p class="tracking-error">Lütfen geçerli telefon numaranı gir.</p>';return;}
  result.innerHTML='<p class="tracking-loading">Geçmiş siparişlerin aranıyor...</p>';
  const {data,error}=await db.rpc("track_market_orders_by_phone",{p_phone:phone});
  if(error){console.error(error);result.innerHTML='<p class="tracking-error">Geçmiş siparişler şu anda alınamadı. Biraz sonra tekrar dene.</p>';return;}
  renderOrderHistory(Array.isArray(data)?data:[]);
}
function renderOrderHistory(orders) {
  const result=document.querySelector("#history-result");if(!result)return;
  if(!orders.length){result.innerHTML='<p class="tracking-error">Bu telefon numarasıyla kayıtlı sipariş bulunamadı.</p>';return;}
  result.innerHTML='<div class="history-list">'+orders.map(order=>{
    const items=(order.items||[]).map(item=>'<div class="tracking-item"><span>'+esc(item.name||"Ürün")+' × '+esc(item.quantity)+'</span><b>'+money(Number(item.unit_price)*Number(item.quantity))+'</b></div>').join("");
    const status=String(order.status||"");
    const statusClass=status==="Teslim Edildi"?"delivered":status==="İptal"?"cancelled":"";
    return '<article class="history-card"><div class="history-card-top"><div><small>SİPARİŞ TARİHİ</small><b>'+new Date(order.created_at).toLocaleString("tr-TR")+'</b></div><span class="tracking-status '+statusClass+'">'+esc(status)+'</span></div><div class="history-order-id">Sipariş No: '+esc(order.id)+'</div><div class="tracking-items">'+items+'</div><div class="history-card-bottom"><span>'+esc(order.payment_method||"")+'</span><b>'+money(order.total_amount)+'</b></div></article>';
  }).join("")+'</div>';
}

async function refreshTracking(orderId,phone) {
  const {data,error}=await db.rpc("track_market_order",{p_order_id:orderId,p_phone:phone});
  if(!error&&data) {
    renderTrackingResult(data);
    if(["Teslim Edildi","İptal"].includes(data.status)&&trackingTimer){clearInterval(trackingTimer);trackingTimer=null;}
  }
}
function renderTrackingResult(order) {
  const result=document.querySelector("#tracking-result");if(!result)return;
  const steps=["Yeni Sipariş","Onaylandı","Hazırlanıyor","Yola Çıktı","Teslim Edildi"];
  const cancelled=order.status==="İptal", current=steps.indexOf(order.status);
  const timeline=cancelled
    ? '<div class="tracking-cancelled">✕ Sipariş iptal edildi</div>'
    : '<ol class="tracking-steps">'+steps.map((step,i)=>'<li class="'+(i<current?"completed":i===current?"current":"")+'"><span class="step-dot">'+(i<current?"✓":i+1)+'</span><span>'+step+'</span></li>').join("")+'</ol>';
  const items=(order.items||[]).map(item=>'<div class="tracking-item"><span>'+esc(item.name||"Ürün")+' × '+esc(item.quantity)+'</span><b>'+money(Number(item.unit_price)*Number(item.quantity))+'</b></div>').join("");
  result.innerHTML='<div class="tracking-card"><div class="tracking-card-head"><div><small>SİPARİŞ NUMARASI</small><b>#'+esc(order.id)+'</b></div><span class="tracking-status '+(cancelled?"cancelled":order.status==="Teslim Edildi"?"delivered":"")+'">'+esc(order.status)+'</span></div>'+timeline+'<div class="tracking-meta"><span>Sipariş tarihi</span><b>'+new Date(order.created_at).toLocaleString("tr-TR")+'</b></div><div class="tracking-items"><b>Sipariş içeriği</b>'+items+'</div><div class="tracking-total"><span>Toplam tutar</span><b>'+money(order.total_amount)+'</b></div><p class="tracking-refresh-note">'+(cancelled||order.status==="Teslim Edildi"?"Sipariş süreci tamamlandı.":"Durum 15 saniyede bir otomatik güncellenir.")+'</p></div>';
}


function choosePoint(lat,lng) {
  selectedCoords={lat,lng};
  calculateDelivery(lat,lng);
  if(marker)marker.setLatLng([lat,lng]);else marker=window.L.marker([lat,lng]).addTo(map);
  const status=document.querySelector("#map-status");
  status.textContent="Konum seçildi, adres getiriliyor...";
  fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat="+encodeURIComponent(lat)+"&lon="+encodeURIComponent(lng),{headers:{"Accept-Language":"tr"}})
    .then(r=>{if(!r.ok)throw new Error("Adres bulunamadı");return r.json();})
    .then(d=>{if(d.display_name)document.querySelector("#customer-address").value=d.display_name;status.textContent="Teslimat konumu seçildi.";})
    .catch(()=>{document.querySelector("#customer-address").value=lat.toFixed(6)+", "+lng.toFixed(6);status.textContent="Koordinat seçildi. Açık adresi kontrol edin.";});
}

function setupMap() {
  if(!window.L)return;
  map=window.L.map("delivery-map").setView([37.25,38.5],8);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:"&copy; OpenStreetMap"}).addTo(map);
  map.on("click",e=>choosePoint(e.latlng.lat,e.latlng.lng));
  document.querySelector("#find-location").onclick=async()=>{
    const status=document.querySelector("#map-status");
    status.textContent="Konum izni isteniyor...";
    try {
      let coords;
      if(Capacitor.isNativePlatform()) {
        const permission=await Geolocation.requestPermissions();
        if(permission.location!=="granted" && permission.coarseLocation!=="granted") {
          status.textContent="Konum izni verilmedi. Telefon Ayarları > Uygulamalar > Gecem Sanal Market > İzinler bölümünden Konum iznini açın.";
          return;
        }
        const position=await Geolocation.getCurrentPosition({enableHighAccuracy:true,timeout:20000});
        coords=position.coords;
      } else {
        if(!navigator.geolocation) throw new Error("Bu cihaz konum özelliğini desteklemiyor.");
        const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0}));
        coords=position.coords;
      }
      map.setView([coords.latitude,coords.longitude],16);
      choosePoint(coords.latitude,coords.longitude);
    } catch(error) {
      console.error("Konum alınamadı:",error);
      status.textContent=error?.code===1
        ? "Konum izni reddedildi. Telefon Ayarları > Uygulamalar > Gecem Sanal Market > İzinler bölümünden Konum iznini açın."
        : "Konum alınamadı. Telefonun konumunu açıp tekrar deneyin veya haritadan konum seçin.";
    }
  };
  setTimeout(()=>map.invalidateSize(),250);
}

function loadLeaflet() {
  const css=document.createElement("link");css.rel="stylesheet";css.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";css.textContent += ".delivery-summary{padding:12px 0;border-top:1px solid #edf0f4}.delivery-summary>div{display:flex;justify-content:space-between;gap:12px;padding:6px 0}.delivery-summary small{color:#788198}.cart-total{font-weight:700;border-top:1px solid #edf0f4;margin-top:5px;padding-top:10px}";
document.head.appendChild(css);
  const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  script.onload=()=>{if(!document.querySelector("#backdrop").hidden)setupMap();};
  script.onerror=()=>{const s=document.querySelector("#map-status");if(s)s.textContent="Harita yüklenemedi. Adresi elle yazabilirsiniz.";};
  document.head.appendChild(script);
}

async function sendOrder(e) {
  e.preventDefault();
  if(!cart.length)return toast("Sepetiniz boş.");
  if(deliveryKm===null)return toast("Teslimat ücretini hesaplamak için haritadan konum seçin.");
  const form=e.currentTarget, data=new FormData(form);
  const name=String(data.get("customer_name")||"").trim(), phone=String(data.get("phone")||"").trim(), address=String(data.get("address")||"").trim();
  if(!name||!phone||!address)return toast("Lütfen teslimat bilgilerini doldurun.");
  if(phone.replace(/\\D/g,"").length<10)return toast("Sipariş takibi için telefon numaranızı başında 0 ile birlikte en az 10 rakam girin.");
  const button=form.querySelector('button[type="submit"]'); button.disabled=true; button.textContent="Sipariş kaydediliyor...";
  try {
    const {data:orderId,error}=await db.rpc("place_market_order",{
      p_customer_name:name,p_phone:phone,
      p_address:address+(selectedCoords?" | Konum: https://www.google.com/maps?q="+selectedCoords.lat+","+selectedCoords.lng:""),
      p_payment_method:String(data.get("payment_method")||"Kapıda nakit"),
      p_delivery_fee:deliveryFee,
      p_items:cart.map(x=>({product_id:x.id,quantity:x.qty}))
    });
    if(error)throw error;
    cart=[];saveCart();closeCart();render();toast("Siparişiniz alındı! Tam sipariş numaranız takip alanına eklendi.");
    const trackingForm=document.querySelector("#tracking-form");
    if(trackingForm){trackingForm.elements.tracking_order_id.value=String(orderId);trackingForm.elements.tracking_phone.value=phone;document.querySelector("#order-tracking")?.scrollIntoView({behavior:"smooth",block:"center"});lookupOrderTracking();}
  } catch(error) {
    console.error("Sipariş kaydedilemedi:",error);toast("Sipariş kaydedilemedi. Lütfen tekrar deneyin.");
    button.disabled=false;button.textContent="Siparişi tamamla";
  }
}

async function load() {
  render();
  if(!configured){return;}
  try {
    const results=await Promise.all([
      db.from("categories").select("id,name").order("name"),
      db.from("products").select("id,category_id,name,description,price,image_url,is_active").eq("is_active",true).order("name")
    ]);
    categories=results[0].data||[];products=results[1].data||[];
    render();
    if(results[0].error||results[1].error){console.error(results[0].error||results[1].error);toast("Ürünler yüklenemedi. Supabase tablo ve erişim ayarlarını kontrol edin.");}
  } catch(error) {
    console.error(error);
    toast("Supabase bağlantısı kurulamadı. Proje ayarlarını kontrol edin.");
  }
}

const css=document.createElement("style");
css.textContent="#delivery-map{height:250px;width:100%;border-radius:12px;border:1px solid #dce1eb;z-index:1}#checkout{display:grid;gap:10px}#checkout input,#checkout textarea,#checkout select{width:100%;padding:12px;border:1px solid #dce1eb;border-radius:11px;font:inherit}#checkout textarea{min-height:78px}#checkout label{font-size:13px;font-weight:700}.map-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.map-actions button{background:#14264b;color:white;border:0;border-radius:9px;padding:10px 13px}.map-actions small,.small{font-size:11px;color:#788198}.cart-line{display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #edf0f4}.cart-line small{display:block;color:#788198;margin-top:4px}.line-actions{text-align:right}.line-actions button{display:block;border:0;background:none;color:#bd3942;padding:5px 0}";
document.head.appendChild(css);
loadLeaflet();
load();
