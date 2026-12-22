
import { createClient } from "@supabase/supabase-js";
import "./style.css";

const env = import.meta.env;
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(supabaseUrl && supabaseKey);
const supabase = configured ? createClient(supabaseUrl, supabaseKey) : null;

const app = document.querySelector("#app");
let products = [];
let cart = [];
let activeCategory = "Tümü";

const money = n => new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY"
}).format(Number(n || 0));

app.innerHTML = `
<header class="top">
  <div class="top-inner">
    <a class="brand" href="#">JET <b>MARKET</b></a>
    <a class="whatsapp" href="https://wa.me/905380457233">WhatsApp</a>
  </div>
</header>
<main>
  <section class="hero">
    <div>
      <p class="eyebrow">ALIŞVERİŞİN KOLAY YOLU</p>
      <h1>İhtiyacın olan<br><span>kapında.</span></h1>
      <p>JET MARKET ile market alışverişini kolayca yap.</p>
    </div>
    <div class="hero-bag">🛒</div>
  </section>

  <h2>Kategoriler</h2>
  <nav id="categories" class="categories"></nav>

  <h2>Ürünler</h2>
  <section id="products" class="products"></section>
</main>
<footer>© ${new Date().getFullYear()} JET MARKET</footer>
`;

async function load() {
  if (!configured) {
    document.querySelector("#products").textContent =
      "Supabase bağlantısı yapılmadı.";
    return;
  }

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("name");

  if (error) {
    document.querySelector("#products").textContent =
      "Ürünler yüklenemedi.";
    console.error(error);
    return;
  }

  products = data || [];
  showCategories();
  showProducts();
}

function showCategories() {
  const categories = [
    "Tümü",
    ...new Set(products.map(p => p.category || "Diğer"))
  ];

  document.querySelector("#categories").innerHTML =
    categories.map(category => `
      <button class="category-btn ${activeCategory === category ? "active" : ""}"
        data-category="${category}">
        ${category}
      </button>
    `).join("");

  document.querySelectorAll("[data-category]").forEach(button => {
    button.onclick = () => {
      activeCategory = button.dataset.category;
      showCategories();
      showProducts();
    };
  });
}

function showProducts() {
  const filtered = activeCategory === "Tümü"
    ? products
    : products.filter(p => (p.category || "Diğer") === activeCategory);

  document.querySelector("#products").innerHTML = filtered.length
    ? filtered.map(p => `
      <article class="product">
        <div class="product-image">
          ${p.image_url ? `<img src="${p.image_url}" alt="${p.name}">` : "🛍️"}
        </div>
        <div class="product-info">
          <small>${p.category || "Diğer"}</small>
          <h3>${p.name}</h3>
          <div class="product-bottom">
            <b>${money(p.price)}</b>
            <button data-add="${p.id}">Ekle +</button>
          </div>
        </div>
      </article>
    `).join("")
    : "<p>Bu kategoride henüz ürün bulunmuyor.</p>";

  document.querySelectorAll("[data-add]").forEach(button => {
    button.onclick = () => {
      const product = products.find(p => p.id === button.dataset.add);
      if (!product) return;
      cart.push(product);
      alert(product.name + " sepete eklendi. Sepet: " + cart.length + " ürün");
    };
  });
}
const courierSection = document.createElement("section");
courierSection.className = "couriers";
courierSection.innerHTML = `
  <h2>Kuryelerimiz</h2>
  <div class="courier-list">
    <div class="courier-card">🛵 <b>Metin</b></div>
    <div class="courier-card">🛵 <b>Ferhat</b></div>
  </div>
`;
app.appendChild(courierSection);
load();
