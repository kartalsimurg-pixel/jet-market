# GECEM SANAL MARKET

Mobil uyumlu market vitrini ve sepet/sipariş başlangıç uygulaması.

## Supabase bağlantısı
1. Bu klasörü GitHub deposuna yükleyin.
2. Vercel'de projeyi içe aktarın.
3. Vercel Project Settings > Environment Variables bölümüne ekleyin:
   - `VITE_SUPABASE_URL` = `https://vphynlvdlagoamhkhbjy.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = Supabase Publishable Key
4. Yeniden Deploy edin.

Publishable key tarayıcıda kullanılmak üzere tasarlanmıştır. `service_role` veya secret key'i asla siteye eklemeyin.

## Ürün ekleme
Supabase Table Editor > `products` tablosuna ürün ekleyin. Ürün için:
- `name`: ürün adı
- `price`: satış fiyatı
- `category_id`: categories tablosundaki kategori UUID'si
- `image_url`: herkese açık görsel URL'si (isteğe bağlı)
- `stock`: stok adedi
- `is_active`: true

## Önemli güvenlik notu
Bu ilk sürüm prototiptir. Mevcut açık sipariş INSERT politikaları nedeniyle müşteri tarayıcısı sipariş tutarı ve satır fiyatlarını değiştirebilir. Gerçek ödeme, stok düşme ve sipariş onayı öncesinde sipariş oluşturmayı sunucu tarafı Edge Function/RPC üzerinden doğrulayın; RLS politikalarını ayrıca gözden geçirin. Kart bilgisi bu uygulamada alınmaz.
