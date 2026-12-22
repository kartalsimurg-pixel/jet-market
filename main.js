import { createClient } from "@supabase/supabase-js";
import "./style.css";

const env = import.meta.env;
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(supabaseUrl && supabaseKey);

const supabase = configured ? createClient(supabaseUrl, supabaseKey) : null;
const app = document.querySelector("#app");
let categories = [];
let products = [];
let cart = [];
let activeCategory = "all";
let searchText = "";

const money = (n) => new Intl.NumberFormat("tr-TR", {
  style: "currency", currency: "TRY", maximumFractionDigits: 2
}).format(Number(n || 0));

function render() {
  const shown = products.filter(p =>
    p.is_active !== false &&
    (activeCategory === "all" || p.category_id === activeCategory) &&
    p.name.toLocaleLowerCase("tr-TR").includes(searchText.toLocaleLowerCase("tr-TR"))
  );

  app.innerHTML = `
    <header class="top">
      <div class="top-inner">
        <a class="brand" href="#"><span class="brand-mark">J</span><span>GECEM <b>SANAL MARKET</b></span></a>
        <a class="whatsapp" href="https://wa.me/905380457233" target="_blank" rel="noreferrer">WhatsApp</a>
      </div>
    </header>
    <main>
      <section class="hero">
        <div><p class="eyebrow">ALIŞVERİŞİN KOLAY YOLU</p><h1>İhtiyacın olan<br><span>kapında.</span></h1>
        <p class="hero-copy">GECEM SANAL MARKET ile market alışverişini kolayca yap.</p></div>
        <div class="hero-bag" aria-hidden="true">🛒</div>
      </section>
      ${!configured ? `<div class="notice">Site bağlantısı henüz yapılmadı. Önce .env dosyasına Supabase bilgileri eklenmeli.</div>` : ""}
      <section class="section-head"><div><p class="eyebrow">GECEM SANAL MARKET</p><h2>Kategoriler</h2></div></section>
      <nav class="categories" id="categories">
        <button class="${activeCategory === "all" ? "selected" : ""}" data-cat="all">Tümü</button>
        ${categories.map(c => `<button class="${activeCategory === c.id ? "selected" : ""}" data-cat="${c.id}">${escapeHtml(c.name)}</button>`).join("")}
      </nav>
      <section class="section-head products-head"><div><p class="eyebrow">ALIŞVERİŞE BAŞLA</p><h2>Ürünler</h2></div>
        <input id="search" type="search" placeholder="Ürün ara..." value="${escapeAttr(searchText)}" />
      </section>
      <section class="products">
        ${shown.length ? shown.map(p => `
          <article class="product">
            <div class="product-image">${p.image_url ? `<img src="${escapeAttr(p.image_url)}" alt="${escapeAttr(p.name)}">` : `<span>🛍️</span>`}</div>
            <div class="product-info"><h3>${escapeHtml(p.name)}</h3>
              ${p.description ? `<p>${escapeHtml(p.description)}</p>` : ""}
              <div class="product-bottom"><b>${money(p.price)}</b><button data-add="${p.id}" aria-label="${escapeAttr(p.name)} sepete ekle">Ekle +</button></div>
            </div>
          </article>`).join("") : `<div class="empty">Henüz ürün eklenmemiş. Yönetici panelinden ürün ekleyebilirsin.</div>`}
      </section>
    </main>
    <button class="cart-fab" id="open-cart">🛒 Sepetim <span>${cart.reduce((s,x)=>s+x.qty,0)}</span></button>
    <div class="modal-backdrop" id="backdrop" hidden>
      <section class="cart-modal" role="dialog" aria-modal="true" aria-label="Sepetim">
        <div class="modal-title"><h2>Sepetim</h2><button id="close-cart" class="icon-btn">✕</button></div>
        <div id="cart-lines">${cartMarkup()}</div>
        <div class="cart-total"><span>Ürünler toplamı</span><b>${money(cartTotal())}</b></div>
        <form id="checkout">
          <h3>Teslimat bilgileri</h3>
          <input name="customer_name" placeholder="Adınız soyadınız" required maxlength="120">
          <input name="phone" placeholder="Telefon numaranız" required maxlength="30">
          <textarea name="address" placeholder="Açık teslimat adresiniz" required maxlength="1000"></textarea>
          <select name="payment_method"><option value="Kapıda ödeme">Kapıda ödeme</option><option value="Nakit">Nakit</option></select>
          <button class="submit" type="submit" ${cart.length ? "" : "disabled"}>Siparişi gönder</button>
          <p class="small">Sipariş gönderildiğinde işletme tarafından onaylanır.</p>
        </form>
      </section>
    </div>
    <div id="toast" class="toast" role="status"></div>
    <footer>© ${new Date().getFullYear()} GECEM SANAL MARKET · İyi alışverişler.</footer>
  `;

  document.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => {
    activeCategory = b.dataset.cat; render();
  }));
  document.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => addToCart(b.dataset.add)));
  document.querySelector("#search").addEventListener("input", e => {
    searchText = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const input = document.querySelector("#search");
    input.focus(); input.setSelectionRange(pos, pos);
  });
  document.querySelector("#open-cart").addEventListener("click", () => {
    document.querySelector("#backdrop").hidden = false;
  });
  document.querySelector("#close-cart").addEventListener("click", closeCart);
  document.querySelector("#backdrop").addEventListener("click", e => {
    if (e.target.id === "backdrop") closeCart();
  });
  document.querySelector("#checkout").addEventListener("submit", submitOrder);
  document.querySelectorAll("[data-remove]").forEach(b => b.addEventListener("click", () => {
    cart = cart.filter(x => x.id !== b.dataset.remove); render();
    document.querySelector("#backdrop").hidden = false;
  }));
}

function cartMarkup() {
  if (!cart.length) return `<p class="empty">Sepetiniz henüz boş.</p>`;
  return cart.map(x => `<div class="cart-line"><div><b>${escapeHtml(x.name)}</b><small>${money(x.price)} × ${x.qty}</small></div>
    <div class="line-actions"><b>${money(x.price*x.qty)}</b><button data-remove="${x.id}" type="button">Kaldır</button></div></div>`).join("");
}
function cartTotal() { return cart.reduce((s,x)=>s + Number(x.price)*x.qty, 0); }
function addToCart(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  const existing = cart.find(x => x.id === id);
  if (existing) existing.qty += 1; else cart.push({id:p.id,name:p.name,price:Number(p.price),qty:1});
  render(); document.querySelector("#backdrop").hidden = true; toast("Ürün sepete eklendi.");
}
function closeCart() { document.querySelector("#backdrop").hidden = true; }
function toast(msg) {
  const el = document.querySelector("#toast"); el.textContent = msg; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}
async function submitOrder(e) {
  e.preventDefault();
  if (!configured) return toast("Önce Supabase bağlantısı yapılmalı.");
  if (!cart.length) return toast("Sepetiniz boş.");
  const form = new FormData(e.currentTarget);
  const orderId = crypto.randomUUID();
  const payload = {
    id: orderId,
    customer_name: String(form.get("customer_name")).trim(),
    phone: String(form.get("phone")).trim(),
    address: String(form.get("address")).trim(),
    total_amount: cartTotal(),
    delivery_fee: 0,
    status: "Yeni Sipariş",
    payment_method: String(form.get("payment_method"))
  };
  const button = e.currentTarget.querySelector("button[type=submit]");
  button.disabled = true; button.textContent = "Gönderiliyor...";
  const { error: orderError } = await supabase.from("orders").insert(payload);
  if (orderError) {
    button.disabled = false; button.textContent = "Siparişi gönder";
    return toast("Sipariş kaydedilemedi: " + orderError.message);
  }
  const rows = cart.map(x => ({
    order_id: orderId, product_id: x.id, quantity: x.qty, unit_price: x.price
  }));
  const { error: itemsError } = await supabase.from("order_items").insert(rows);
  if (itemsError) {
    button.disabled = false; button.textContent = "Siparişi gönder";
    return toast("Sipariş oluşturuldu ancak ürün detayları kaydedilemedi. İşletmeyle iletişime geçin.");
  }
  cart = []; render(); closeCart(); toast("Siparişiniz alındı. Teşekkür ederiz!");
}

function escapeHtml(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function escapeAttr(v) { return escapeHtml(v); }

async function load() {
  if (!configured) { render(); return; }
  const [catRes, prodRes] = await Promise.all([
    supabase.from("categories").select("id,name").order("name"),
    supabase.from("products").select("id,category_id,name,description,price,image_url,is_active").eq("is_active", true).order("name")
  ]);
  if (catRes.error || prodRes.error) {
    render();
    toast("Ürünler yüklenemedi. Supabase tablo ve erişim ayarlarını kontrol edin.");
    return;
  }
  categories = catRes.data || []; products = prodRes.data || []; render();
}
load();
