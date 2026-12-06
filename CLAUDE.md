# foody — Claude için notlar

Kullanıcının kişisel tarif uygulaması (React + Vite + Dexie, GitHub Pages'te `/foody/`). Arayüz dili Türkçe. Tasarım: koyu "Sinema" teması, kalori ve makrolar renkli yuvarlak rozetlerde (`components/Badges.tsx`).

## Kullanıcı yeni tarif getirdiğinde

Kullanıcı tarifi Claude sohbetinde `AI_PROMPT` formatında (bkz. `src/lib/importer.ts`) JSON olarak hazırlatıp buraya yapıştırır.

0. **Bilmediğin bir şey varsa önce kullanıcıya sor (kalıcı kural, her tarif için):** bir malzemenin gramı belli değilse (adet, "orta boy", avuç, kaşık, "diş") ya da 100 g değeri/ürünü belli değilse (hangi yağ, hangi marka tereyağı/peynir, "su veya tavuk suyu" gibi seçenekler), tahminle ekleme. Önce kısa bir liste halinde sor; her soruya önerdiğin değeri **gram olarak** yaz ki kullanıcı "tamam" diyebilsin.
   - **Kafanı kullan, gereksiz soru sorma:** baharatlar (kekik, defne, kimyon, pul/toz biber, karabiber, tuz) ve su **0 kcal** sayılır, sorma. Ev tereyağı gibi genel ürünlerde genel değeri kullan. Sadece kaloriyi gerçekten değiştiren belirsizlikleri sor (ör. yağ miktarı, peynir/quark ürünü). Kullanıcı yağ olarak genelde **yağ spreyi** kullanıyor; tarif "az yağ" diyorsa önerin yağ spreyi olsun (10 sprey = 2 g).
   - **Ölçü her zaman gram** (sprey ürünlerde sprey sayısı). Kullanıcı gram tartıyor: kaşık, çay bardağı, adet, "orta boy", avuç, diş gibi ölçüleri ne soruda, ne tarifte, ne adımlarda, ne notlarda kullanma. Kaynak tarif böyle yazıyorsa grama çevir; adımlara miktarı gramla yaz ("Salçayı (30 g) ekle"). Tarif kendi porsiyon kalorisini veriyorsa (ör. "290 kcal") kendi hesabınla karşılaştırıp farkı da söyle.
1. Tarifi `src/seed-data.json` içindeki `tarifler` listesinin **sonuna** ekle ve benzersiz, değişmeyecek bir `"kod"` ver (ör. `"kakaolu-yulaf"`). Mevcut tariflerin `kod`'larını asla değiştirme.
2. Kontrol et: her malzemede gram ve `her_100g` var mı; toplam `kontrol_toplam` ile tutuyor mu (`npm test` dört tarif için bunu yapar; yenisi için hesaplayıp kullanıcıya söyle). `porsiyon` tarifin kaç porsiyonluk yapıldığıdır; uygulama "Kaç porsiyona böldün?" ile 1 porsiyonun gramını ve kalorisini verir. Köfte/dilim sayısıyla hesap yapılmaz (`birim` alanı kullanılmıyor).
3. Malzeme adı kuralı (kullanıcının isteği):
   - **Temel malzemeler genel adla** tutulur: makarna, tavuk göğsü, kıyma, pirinç, bulgur, yumurta, sebze/meyve, zeytinyağı, baharat. Marka nota yazılır, ada değil ("Makarna", not: "Barilla penne").
   - **Markaya/yağ oranına göre değişen ürünler tam adla** tutulur: peynir, quark, yoğurt, süt, krema, protein tozu, kakao, hazır soslar. Ad = ürün + yağ oranı + marka + market ("Speisequark %20 (Milbona, Lidl)", "Grana Padano (Milbona, Lidl)"). Farklı ürünler asla birleştirilmez ("Magerquark" ayrı).
   - Kullanıcının verdiği adı bu kurala uyuyorsa olduğu gibi kullan; uymuyorsa (ör. peynir genel adla gelmişse) değiştirmeden önce kullanıcıya sor.
   - Eşleştirme tam ada göre (`normName`: yalnız büyük/küçük harf ve boşluk farkı yok sayılır); aynı ad = aynı ürün = aynı 100 g değerleri.
   - **Yeni tarif eklerken eski tariflere ve kütüphanedeki değerlere dokunma**: sadece `tarifler` listesinin sonuna ekle. Cihazda da `syncSeed()` yalnızca ekler; var olan bir ürünün değerlerini değiştirmez (yeni tarifte aynı ada farklı değer gelirse kütüphanedeki kalır; bunu kullanıcıya söyle).
4. `src/lib/lib.test.ts`'deki tarif listesini ve tarif sayılarını yeni tarife göre güncelle. `npm test && npm run build` gerçekten geçmeden (çıktıyı `grep`e bağlayıp sonucu gizlemeden) commit etme; sonra commit ve `main`'e push (kullanıcı `main`'e doğrudan göndermeye izin verdi). Actions siteyi yayınlar.

Uygulama açılışta `syncSeed()` (`src/lib/seed.ts`) ile cihaza henüz gelmemiş tarifleri ekler; silinen tarif geri gelmez, kullanıcının düzenlemeleri ve malzeme değerleri ezilmez. Bu yüzden mevcut bir tarifi seed dosyasında değiştirmek cihazlardaki kopyayı **güncellemez**; kullanıcı onu uygulamadan düzenler.

**Kullanıcı eski bir tarifin değişmesini açıkça isterse** (ör. "köftedeki kıymayı %13 yap"): (1) `seed-data.json`'da o tarifi düzelt (yeni cihazlar için; `kontrol_toplam`'ı yeniden hesapla), (2) `src/lib/migrations.ts`'e benzersiz `id`'li tek seferlik bir düzeltme ekle (zaten kurulu cihazlar için; tam adla bulur, kullanıcının gramlarını, puanlarını, notlarını korur), (3) `lib.test.ts`'e eski haliyle başlayıp düzeltmeyi deneyen test ekle. Kullanıcı istemedikçe eski tariflere dokunma.

## Diğer

- Gezinme: geri/kapat/kaydet tuşları `useGoBack()` (`src/lib/hooks.ts`) kullanır; alt ekrandan (düzenle, puanla, pişirme) dönüşte yeni sayfa açma (`nav(-1)` ya da `replace`). Gezinmeye dokunduysan `npm run build`, `npx vite preview --port 4173` ve `node scripts/geri-testi.cjs` çalıştır; hepsi OK olmalı.

- Kullanıcının girdiği hiçbir şey kaybolmamalı: Porsiyonum gramları, puanlama formu ve notlar `plates` tablosunda (`usePlate()`), düzenleme/yapıştırma taslakları `meta`'da her değişiklikte cihaza yazılır. Yeni bir giriş alanı eklersen o da böyle kalıcı olmalı; `sessionStorage` ya da sadece React state'i kullanma. Değişiklikten sonra `node scripts/kalicilik-testi.cjs` çalıştır.
- Adımlar: tarif sayfasında her adımın altında o adımda geçen malzemelerin bu seferki miktarı görünür, pişirme modunda düzenlenir (`src/lib/steps.ts` adımda geçen malzemeyi Türkçe eklerine göre bulur). Ana sayfa, Dolabım ve tarif başlığı kaloriyi/porsiyonu kullanıcının Porsiyonum'daki gramlarına ve porsiyon sayısına göre gösterir (`currentPortion`). Bunlara dokunduysan `node scripts/adim-testi.cjs` çalıştır.
- Sprey ürünler (adında "sprey" geçen ya da Malzemeler'de "Sprey" işaretli): kullanıcı gram değil **sıkış sayısı** girer; oran Ayarlar'da (varsayılan 5 sprey = 1 g, `src/lib/spray.ts`). Veride gram saklanır, ekranda sprey gösterilir. Seed'de gram yazılır (sıkış/5), sıkış sayısı nota.
- Gramlar her zaman çiğ/kuru; "kuru/çiğ" etiketi kullanma.
- Kullanıcı verisi (fotoğraflar, puanlar, gram düzenlemeleri) cihazda IndexedDB'de; repoda değil.
- Logo `public/logo.svg`; değişince `npm run icons`.
