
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
let selectedLocation = null;
let deliveryMap = null;
let deliveryMarker = null;
let activeCategory = "Tümü";
let cartOpen = false;

const money = n => new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY"
}).format(Number(n || 0));

app.innerHTML = `
<header class="top">
  <div class="top-inner">
    <a class="brand" href="#">JET <b>MARKET</b></a>
    <button id="cart-toggle" class="whatsapp">
      🛒 Sepetim (<span id="cart-count">0</span>)
    </button>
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

  <section id="cart-section" class="cart-section" hidden>
    <h2>🛒 Alışveriş Sepetim</h2>
    <div id="cart-items"></div>
    <div class="cart-total">
      Toplam: <strong id="cart-total">0 TL</strong>
    </div>
    <button id="checkout" class="checkout-btn">
      SİPARİŞİ TAMAMLA
    </button>
    <button id="cart-close" class="close-btn">Alışverişe devam et</button>
  </section>
</main>

<footer>© ${new Date().getFullYear()} JET MARKET</footer>
`;
const leafletCSS = document.createElement("link");
leafletCSS.rel = "stylesheet";
leafletCSS.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
document.head.appendChild(leafletCSS);

const leafletScript = document.createElement("script");
leafletScript.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

leafletScript.onload = () => {
  deliveryMap = L.map("delivery-map").setView([37.25, 38.5], 7);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap"
  }).addTo(deliveryMap);

  deliveryMap.on("click", async event => {
    const lat = event.latlng.lat;
    const lng = event.latlng.lng;

    selectedLocation = { lat, lng };

    if (deliveryMarker) {
      deliveryMarker.setLatLng(event.latlng);
    } else {
      deliveryMarker = L.marker(event.latlng).addTo(deliveryMap);
    }

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
        { headers: { "Accept-Language": "tr" } }
      );

      const data = await response.json();

      document.querySelector("#customer-address").value =
        data.display_name || `${lat}, ${lng}`;
    } catch (error) {
      document.querySelector("#customer-address").value =
        `${lat}, ${lng}`;
    }
  };

  document.querySelector("#find-location").onclick = () => {
    navigator.geolocation.getCurrentPosition(position => {
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      deliveryMap.setView([lat, lng], 17);
      deliveryMap.fire("click", {
        latlng: L.latLng(lat, lng)
      });
    }, () => alert("Konum izni verilmedi."));
  };

  setTimeout(() => deliveryMap.invalidateSize(), 300);
};

document.head.appendChild(leafletScript);
const style = document.createElement("style");
style.textContent = `
.cart-section {
  background: white;
  color: #14264b;
  padding: 20px;
  margin: 25px 0;
  border-radius: 14px;
  border: 1px solid #ddd;
}
.cart-section[hidden] { display: none; }
.cart-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid #eee;
}
.cart-item button {
  padding: 7px 11px;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
}
.cart-total {
  text-align: right;
  font-size: 20px;
  padding: 20px 0;
}
.checkout-btn {
  display: block;
  width: 100%;
  background: #159447;
  color: white;
  border: 0;
  padding: 16px;
  border-radius: 9px;
  font-weight: bold;
  cursor: pointer;
}
.close-btn {
  width: 100%;
  margin-top: 10px;
  padding: 12px;
  border: 1px solid #ddd;
  border-radius: 8px;
  background: white;
  cursor: pointer;
}
`;
document.head.appendChild(style);

function updateCart() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce(
    (sum, item) => sum + Number(item.product.price || 0) * item.quantity,
    0
  );

  document.querySelector("#cart-count").textContent = count;
  document.querySelector("#cart-total").textContent = money(total);

  const items = document.querySelector("#cart-items");

  if (!cart.length) {
    items.innerHTML = "<p>Sepetiniz şu anda boş.</p>";
  } else {
    items.innerHTML = cart.map(item => `
      <div class="cart-item">
        <div>
          <b>${item.product.name}</b><br>
          ${money(item.product.price)} × ${item.quantity}
        </div>
        <div>
          <button data-minus="${item.product.id}">−</button>
          <button data-plus="${item.product.id}">+</button>
          <button data-remove="${item.product.id}">🗑️</button>
        </div>
      </div>
    `).join("");
  }

  document.querySelectorAll("[data-minus]").forEach(button => {
    button.onclick = () => changeQuantity(button.dataset.minus, -1);
  });

  document.querySelectorAll("[data-plus]").forEach(button => {
    button.onclick = () => changeQuantity(button.dataset.plus, 1);
  });

  document.querySelectorAll("[data-remove]").forEach(button => {
    button.onclick = () => {
      cart = cart.filter(item =>
        String(item.product.id) !== button.dataset.remove
      );
      updateCart();
    };
  });
}

function changeQuantity(id, amount) {
  const item = cart.find(
    item => String(item.product.id) === String(id)
  );
  if (!item) return;

  item.quantity += amount;

  if (item.quantity <= 0) {
    cart = cart.filter(x => x !== item);
  }

  updateCart();
}

function addToCart(id) {
  const product = products.find(p => String(p.id) === String(id));
  if (!product) return;

  const existing = cart.find(
    item => String(item.product.id) === String(id)
  );

  if (existing) {
    existing.quantity++;
  } else {
    cart.push({ product, quantity: 1 });
  }

  updateCart();
  alert(product.name + " sepete eklendi.");
}

function showCart() {
  cartOpen = !cartOpen;
  document.querySelector("#cart-section").hidden = !cartOpen;

  if (cartOpen) {
    document.querySelector("#cart-section").scrollIntoView({
      behavior: "smooth"
    });
  }
}

function checkout() {
  if (!cart.length) {
    alert("Sepetiniz boş. Önce ürün ekleyin.");
    return;
  }

  const total = cart.reduce(
    (sum, item) =>
      sum + Number(item.product.price || 0) * item.quantity,
    0
  );

  let message = "🛒 JET MARKET SİPARİŞİ\n\n";

  cart.forEach(item => {
    message += `${item.product.name} x ${item.quantity} = ${
      money(Number(item.product.price || 0) * item.quantity)
    }\n`;
  });

  message += `\nTOPLAM: ${money(total)}`;
  message += "\n\nAd Soyad: ";
  message += "\nAdres: ";
  message += "\nTelefon: ";
  message += "\n\nSiparişimi tamamlamak istiyorum.";

  const url = "https://wa.me/905380457233?text=" +
    encodeURIComponent(message);

  window.location.href = url;
}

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
      <button class="category-btn ${
        activeCategory === category ? "active" : ""
      }" data-category="${category}">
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
    : products.filter(
        p => (p.category || "Diğer") === activeCategory
      );

  document.querySelector("#products").innerHTML = filtered.length
    ? filtered.map(p => `
      <article class="product">
        <div class="product-image">
          ${p.image_url
            ? `<img src="${p.image_url}" alt="${p.name}">`
            : "🛍️"}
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
    button.onclick = () => addToCart(button.dataset.add);
  });
}

document.querySelector("#cart-toggle").onclick = showCart;
document.querySelector("#cart-close").onclick = showCart;
document.querySelector("#checkout").onclick = checkout;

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

updateCart();
load();

