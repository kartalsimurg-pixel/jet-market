import { createClient } from "@supabase/supabase-js";
import "./style.css";
const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:key}=import.meta.env;
const db=url&&key?createClient(url,key):null;
const root=document.querySelector("#admin-app");
const money=n=>new Intl.NumberFormat("tr-TR",{style:"currency",currency:"TRY"}).format(Number(n||0));
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let channel=null;
function login(message=""){
 if(channel){db.removeChannel(channel);channel=null;}
 root.innerHTML='<main style="max-width:520px;margin:40px auto;padding:16px"><section style="background:white;padding:24px;border-radius:16px"><h1>Gecem Sanal Market</h1><h2>Yönetici Girişi</h2><p>Gelen siparişleri görmek için giriş yapın.</p>'+(message?'<p style="color:#b42318">'+esc(message)+'</p>':'')+'<form id="login" style="display:grid;gap:12px"><input name="username" type="text" placeholder="Kullanıcı adı" required autocomplete="username" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><input name="password" type="password" placeholder="Şifre" required autocomplete="current-password" style="padding:13px;border:1px solid #ccd2dc;border-radius:9px"><button style="padding:13px;background:#14264b;color:white;border:0;border-radius:9px">Giriş yap</button></form><p><a href="/">Mağazaya dön</a></p></section></main>';
 root.querySelector("#login").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const b=e.currentTarget.querySelector("button");b.disabled=true;b.textContent="Kontrol ediliyor...";const username=String(f.get("username")||"").trim().toLocaleLowerCase("tr-TR");if(username!=="admin"){login("Kullanıcı adı veya şifre hatalı.");return;}const {data,error}=await db.auth.signInWithPassword({email:"kartalsimurg@gmail.com",password:String(f.get("password"))});if(error){login("E-posta veya şifre hatalı.");return;}const check=await db.from("admin_users").select("full_name").eq("id",data.user.id).maybeSingle();if(check.error||!check.data){await db.auth.signOut();login("Bu hesap yönetici olarak yetkilendirilmemiş.");return;}dashboard(check.data.full_name||"Yönetici");};
}
async function dashboard(name){
 root.innerHTML='<main style="max-width:900px;margin:24px auto;padding:16px"><header style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h1>Yönetici Paneli</h1><p>Hoş geldin, '+esc(name)+'</p></div><button id="logout">Çıkış</button></header><p style="display:flex;gap:10px;flex-wrap:wrap"><button id="notify">Bildirimleri aç</button><button id="refresh">Yenile</button></p><p id="notice">Yeni siparişler bu ekrana anlık düşer.</p><section id="orders">Siparişler yükleniyor...</section></main>';
 root.querySelector("#logout").onclick=async()=>{if(channel)db.removeChannel(channel);await db.auth.signOut();login();};
 root.querySelector("#refresh").onclick=loadOrders;
 root.querySelector("#notify").onclick=async()=>{if(!("Notification" in window)){root.querySelector("#notice").textContent="Bu cihaz bildirimleri desteklemiyor.";return;}const p=await Notification.requestPermission();root.querySelector("#notice").textContent=p==="granted"?"Bildirim izni açıldı.":"Bildirim izni verilmedi.";};
 await loadOrders();
 channel=db.channel("gecem-admin-orders").on("postgres_changes",{event:"INSERT",schema:"public",table:"orders"},payload=>{const o=payload.new||{};if("Notification" in window&&Notification.permission==="granted")new Notification("Gecem Sanal Market",{body:"Yeni sipariş geldi! "+(o.customer_name||"")});root.querySelector("#notice").textContent="Yeni sipariş geldi! "+new Date().toLocaleTimeString("tr-TR");loadOrders();}).subscribe();
}
async function loadOrders(){
 const el=root.querySelector("#orders");if(!el)return;el.textContent="Siparişler yükleniyor...";
 const {data,error}=await db.from("orders").select("id,customer_name,phone,address,total_amount,delivery_fee,status,payment_method,created_at,order_items(quantity,unit_price,products(name))").order("created_at",{ascending:false}).limit(100);
 if(error){el.textContent="Siparişler alınamadı: "+error.message;return;}
 if(!data?.length){el.innerHTML="<p>Henüz sipariş yok.</p>";return;}
 el.innerHTML=data.map(o=>{const items=(o.order_items||[]).map(i=>{const p=Array.isArray(i.products)?i.products[0]:i.products;return "<li>"+esc(p?.name||"Ürün")+" × "+i.quantity+" — "+money(i.unit_price*i.quantity)+"</li>";}).join("");return '<article style="background:white;border:1px solid #e3e8f0;border-radius:14px;padding:18px;margin:14px 0"><b>Sipariş #'+esc(String(o.id).slice(0,8))+'</b><small style="float:right">'+new Date(o.created_at).toLocaleString("tr-TR")+'</small><p><b>'+esc(o.customer_name)+'</b> · <a href="tel:'+esc(o.phone)+'">'+esc(o.phone)+'</a></p><p>'+esc(o.address)+'</p><ul>'+items+'</ul><p>Ödeme: '+esc(o.payment_method||"Belirtilmedi")+'</p><b>Toplam: '+money(o.total_amount)+' · Teslimat: '+money(o.delivery_fee)+'</b><p>Durum: <select data-id="'+esc(o.id)+'">'+["Yeni Sipariş","Onaylandı","Hazırlanıyor","Yola Çıktı","Teslim Edildi","İptal"].map(s=>'<option '+(o.status===s?"selected":"")+'>'+s+'</option>').join("")+'</select></p></article>';}).join("");
 el.querySelectorAll("[data-id]").forEach(s=>s.onchange=async()=>{const {error}=await db.from("orders").update({status:s.value}).eq("id",s.dataset.id);if(error)alert("Durum güncellenemedi: "+error.message);});
}
if(!db){root.textContent="Supabase bağlantısı yapılandırılmamış."; }else{db.auth.getUser().then(async({data})=>{if(data.user){const a=await db.from("admin_users").select("full_name").eq("id",data.user.id).maybeSingle();if(a.data)dashboard(a.data.full_name||"Yönetici");else login();}else login();});}
