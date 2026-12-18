# Görev: "Yayını Durdur!" canlı DevOps yarışması — Cloud Run + Firestore

Bu gece bitmesi gereken, sabah 150 kişiyle canlı kullanılacak bir uygulama yazıyorsun. Öncelik sırası: **doğruluk > dayanıklılık > sadelik > görünüm**. Güzel demo değil, 45 dakikayı şaşırmadan yürüten gerçek çok oyunculu uygulama istiyorum. Kapsam dışına çıkma.

## Kaynaklar (repo kökünde)
- `docs/BRIEF.md` — tek kaynak brif. **Soru bankası (bölüm 8), cevap anahtarı (bölüm 9), zaman/puan/eşitlik sözleşmesi (bölüm 4) birebir uygulanacak.** Soru metinlerini, şıkları, sırayı, süreyi, puan formülünü değiştirme. Mimari bölümü (Worker + D1) **geçersiz**; onun yerine bu dosyadaki Cloud Run + Firestore mimarisi geçerli.
- `public/brand/` — `partner-strip-dark.png` (Artifact × IEEE × AÜ şeridi, koyu zemin), `artifact-logo-dark.png`, `artifact-mark.png`. Logo uydurma, yeniden çizme; bu dosyaları kullan.

## Sabit kararlar
- **Runtime:** Node 22, TypeScript, Fastify, `@google-cloud/firestore`, sunucu tarafında SVG QR için `qrcode`. Frontend: build gerektirmeyen saf HTML/CSS/JS (`public/`). React yok, CDN yok, üçüncü taraf font yok, telemetri yok.
- **Cloud Run:** region `europe-west3`, `--min-instances=1 --max-instances=3 --cpu=2 --memory=2Gi --concurrency=250 --no-cpu-throttling --cpu-boost --timeout=60`.
- **max-instances=3 olduğu için süreç belleğinde paylaşılan oyun durumu tutmak YASAK.** Tüm kalıcı durum Firestore'da (Native mode, `europe-west3`). Instance'lar stateless; yalnız kısa ömürlü okuma cache'i tutabilirler.
- Sırlar Secret Manager'dan env olarak gelir: `HOST_KEY` (sunucu giriş anahtarı), `SESSION_SECRET` (HMAC). Repo, log, örnek dosyada gerçek değer yok; `.env.example` sahte değerlerle.

## Güvenlik: QR okutan kişi yönetici ekranını ASLA görmemeli
- QR yalnızca `https://<host>/join?code=ODA` adresini kodlar. `/host` hiçbir public sayfada, QR'da, HTML'de, JS'te linklenmez.
- `/host` girişi `HOST_KEY` ile; sunucuda `crypto.timingSafeEqual` ile doğrula. Başarılıysa **HMAC imzalı, stateless** host oturum çerezi ver (`__Host-host`, Secure, HttpOnly, SameSite=Strict, 12 saat). Stateless olmalı ki 3 instance'ın hepsi doğrulayabilsin.
- Tüm `/api/host/*` uçları çerezi sunucuda doğrular; düğme gizlemeye güvenme. Origin header kontrolü yap. Host girişine deneme sınırı koy (Firestore'da anahtar başına sayaç; IP'ye agresif sınır koyma, salon aynı NAT'tan çıkıyor).
- `/screen` halka açık, salt okunur; host çerezine sahip tarayıcıda açılsa bile yalnız public API'yi kullanır. Sahnede anahtar, yönetim kontrolü, katılımcı ID'si görünmez.
- Tüm sayfalarda `X-Robots-Tag: noindex`, sıkı CSP (`default-src 'self'`), `Referrer-Policy: no-referrer`. Takma adlar her yerde `textContent` ile basılır, asla `innerHTML`.
- Cevap anahtarı yalnız `src/question-bank.server.ts` içinde. Public API yalnız açık olan sorunun `{id, text, evidence, options, selectCount}` alanlarını döner; sıradaki soruyu önceden göndermez. Test: `public/` ve tüm public yanıtlar cevap anahtarı içermez.

## Firestore veri modeli
- `rooms/{code}`: `kind: "live"|"rehearsal"`, `questionMs` (live=120000, rehearsal=10000), `state: lobby|running|finished`, `startAt`, `createdAt`, `publishedAt`, `top10` (yayın snapshot'ı), `bankVersion`.
- `rooms/{code}/nicks/{normalizedNick}` → `{playerId}`: takma ad tekilliği için `create()`.
- `rooms/{code}/players/{playerId}`: `nickname`, `tokenHash`, `joinedAt`.
- `rooms/{code}/answers/{playerId}_{qIndex}`: `choices` (sıralı), `receivedAt`, `durationMs`, `isCorrect`, `points`. **Doküman ID'si tekilliği garanti eder:** `create()` kullan, `ALREADY_EXISTS` gelirse mevcut kaydı oku ve ilk makbuzu dön.
- Skor hiçbir yerde değişebilir toplam olarak tutulmaz; yayında answers koleksiyonundan (en fazla 150×20=3000 doküman) hesaplanır.

## Zaman ve faz (bölüm 4, birebir)
- Start: transaction içinde `lobby→running`, `startAt = now + 10000` (10 sn otomatik geri sayım). Eşzamanlı tekrarlar aynı `startAt`'ı döner.
- Soru i: `openAt = startAt + i*questionMs`, `closeAt = openAt + questionMs`; açılış dahil, kapanış hariç. Faz her istekte `Date.now()` ile hesaplanır (`src/game-clock.ts`, saf fonksiyonlar). 20. sorunun kapanışında `finished` (gizli bitiş).
- Yanıt kabulü sunucu saatiyle: `receivedAt` sunucuda alınır. Süre dışı → ret. İstemcinin süre/puan iddiasına güvenme.
- Puan (`src/scoring.ts`, saf): tam doğru = `1000 + clamp(0,300,floor(300*(closeAt-receivedAt)/questionMs))`; yanlış/eksik/fazla = 0. Çoklu seçim küme karşılaştırması; tekrar eden şık geçersiz girdi (400).
- Sıralama: toplam ↓, tam doğru adedi ↓, tam doğruların `durationMs` toplamı ↑; eşitse aynı derece; teknik sıra için `joinedAt` ↑, sonra `playerId`.

## Ölçeklenebilir okuma yolu
- `GET /api/rooms/:code/state` en sıcak uç (150 kişi × ~2.5 sn). Oda dokümanını instance başına **1 sn TTL** cache'ten oku; yanıtı oda dokümanı + saatten hesapla. Bu uçta oyuncu/yanıt sorgusu YOK.
- Yanıt: `{phase, serverNow, startAt, questionIndex, total:20, question, opensAt, closesAt, published}`; `top10` yalnız `publishedAt` varsa.
- Oyuncu oturumu doğrulaması için player dokümanını instance başına 30 sn cache'le.
- Host sayaçları (katılımcı sayısı, mevcut sorunun yanıt sayısı) Firestore `count()` aggregation ile, yalnız host ucunda, 2 sn cache.
- Kişisel ve host yanıtları `Cache-Control: no-store`.

## API
- `POST /api/host/session` {key} → çerez. `POST /api/host/logout`.
- `POST /api/host/rooms` {kind} → `{code, joinUrl, screenUrl, qrSvgUrl}`. Oda kodu 6 karakter, karışmayan alfabe (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`).
- `GET /api/host/rooms` (son odalar), `GET /api/host/rooms/:code/state`.
- `POST /api/host/rooms/:code/start` (onay gerektirir, yalnız lobby).
- `POST /api/host/rooms/:code/publish` (yalnız finished; idempotent; ilk çağrıda top10 snapshot'ı transaction ile yazılır, sonrakiler aynısını döner).
- `POST /api/host/rooms/:code/end-rehearsal` (yalnız rehearsal odası; sonuç üretmez).
- `GET /api/host/rooms/:code/export.csv` (yalnız finished; sadece sıra, takma ad, puan).
- `GET /api/rooms/:code/qr.svg` (public, join URL'sini kodlar).
- `GET /api/rooms/:code/state`, `POST /api/rooms/:code/join` {nickname}, `POST /api/rooms/:code/answer` {questionIndex, choices}, `GET /api/rooms/:code/me`.
- Join: yalnız lobby (kayıtlı oyuncu her zaman geri dönebilir). Takma ad 2–24 karakter, Türkçe harf, rakam, boşluk, `_`, `-`. NFKC + boşluk sadeleştirme + `toLocaleLowerCase('tr-TR')` ile normalize et. Oturum: 32 bayt rastgele token → `__Host-p_{code}` çerezi (HttpOnly, Secure, SameSite=Lax) + localStorage yedeği (header ile gönderilir). Farklı cihazdan aynı adla devralma yok.
- Answer dönüşü yalnız `{status:"recorded"|"duplicate", choices}`; doğruluk ve puan yok. `/me` yayın öncesi doğruluk ve puan içermez.
- Tüm POST gövdeleri ≤ 4 KB, şema doğrulamalı (Fastify JSON schema).

## Ekranlar (marka: zemin `#15123D`, kart `#1F2B4C`, mint `#44AE9E`, koyu teal `#008C83`, metin `#F6F7FC`; font: `Futura, "Century Gothic", "Avenir Next", system-ui, sans-serif`; kod: `ui-monospace, Menlo, Consolas, monospace`)

**/screen?code=** (projektör, 16:9, tam ekran düğmesi)
- Lobi: üstte `partner-strip-dark.png`, büyük "Yayını Durdur!", alt başlık "Artifact Cloud & Career Day", **büyük QR** (ekran yüksekliğinin ~%45'i, beyaz kenar boşluklu), büyük oda kodu ve kısa join adresi, canlı katılımcı sayısı.
- Geri sayım, ardından soru: büyük "7 / 20", büyük sayaç (sunucu saatine bağlı), kanıt alanı (`evidence` varsa monospace, satır kaydırmalı, gerçek metin), soru, A–D şıkları (harf + metin; ayrımı yalnız renkle yapma), belirgin "1 şık seç" / "2 şık seç" rozeti. Doğru cevap hiç gösterilmez.
- Bitiş: yalnız "Yarışma tamamlandı. Sonuçlar kapanışta açıklanacak."
- Yayın sonrası: İlk 10 tek ekranda (derece, takma ad, puan), büyük ve okunur.
- 1–2 sn polling; `serverNow` ile saat ofseti hesapla, `performance.now()` ile ilerlet.

**/join?code=** (öğrenci telefonu; 360 px'te yatay kayma yok)
- Oda kodu alanı (URL'den dolu), takma ad, "Katıl". Lobi bekleme ekranı.
- Soru: soru ve kanıt, büyük dokunma alanlı şıklar (tekli: radio davranışı; çoklu: checkbox, beklenenden fazla seçim engelli), "Yanıtı gönder" yalnız seçim sayısı = `selectCount` iken aktif. Başarı: "Yanıtın alındı." Süre bitince buton kapanır, yeni soruda seçimler temizlenir.
- Bağlantı koparsa "Bağlantı kesildi, tekrar deneniyor."; tekrar bağlanınca `/me` ile kayıtlı seçimi geri getir. Aynı tarayıcıda QR yeniden açılınca kaldığı yerden devam eder.
- Polling: 2–3 sn + jitter; `closesAt`'a 1,5 sn kala ve açılışta hemen senkron; `visibilitychange` ile arka planda yavaşla, öne gelince anında senkron.

**/host** (yalnız operatör laptopu)
- Anahtar ile giriş. "Canlı oda oluştur" / "Prova odası oluştur (10 sn soru)". Oda kodu, join linki, QR önizleme, "Sahne ekranını aç" (`/screen?code=` yeni pencere), katılımcı sayısı.
- "Yarışmayı başlat": onay modalı (kutucuk + oda kodunu yazdırma).
- Yarışma sırasında: soru no, kalan süre, o sorunun toplam yanıt sayısı, bağlantı uyarısı. **Sıralama ve cevap dağılımı yok.**
- Bitişte: sonuç tablosu yalnız burada; "İlk 10'u yayına ver" (onaylı, idempotent); CSV indir.
- Sayfa yenilense de çerez ile oturum ve son oda geri gelir.

## Testler (`npm test`, hepsi yeşil olmadan deploy yok)
1. Saf birim testleri: Q01 başlangıcı ile Q20 kapanışı arası 2.400.000 ms; ilk ms kabul, tam 120.000 ms ret; puan tablosu 0/30/60/90/119.999 sn → 1300/1225/1150/1075/1000; A+C ≡ C+A; eksik, fazla, tekrar eden, geç cevaplar 0 ya da ret; 15 tekli + 5 çoklu (4, 8, 10, 14, 18); eşitlik deterministik.
2. Uçtan uca (Firestore emulator; `gcloud emulators firestore start`, yoksa aynı arayüzü uygulayan in-memory store ile): sahte saatle tam oyun; eşzamanlı iki aynı POST tek kayıt bırakır, ikinci istek ilk makbuzu alır; başka odanın veya oturumun tokenıyla cevap verilemez; misafir yayınlayamaz; yetkili kişi bitişten önce yayınlayamaz; public yanıtlarda ve `public/` altında cevap anahtarı yok.
3. `scripts/load.mjs <baseUrl> <roomCode> <n>`: n sanal oyuncu katılır, gerçekçi polling yapar, her soruda cevap piki üretir; p50/p95/p99 gecikme ve hata oranını basar. Hedef: 300 oyuncuda hata %0, p95 < 300 ms. **Yalnız prova odasına karşı çalıştırılır.**

## Teslim
- `Dockerfile` (distroless veya node:22-slim, non-root), `README.md`:
  1. `gcloud services enable run.googleapis.com firestore.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com`
  2. `gcloud firestore databases create --location=europe-west3`
  3. Servis hesabı `yayini-durdur-sa` (roles/datastore.user, roles/secretmanager.secretAccessor)
  4. `HOST_KEY` ve `SESSION_SECRET` secret'larını oluşturma (değeri `openssl rand` ile, terminale yazdırmadan)
  5. Tam `gcloud run deploy yayini-durdur --source . --region europe-west3 --service-account ... --allow-unauthenticated --min-instances=1 --max-instances=3 --cpu=2 --memory=2Gi --concurrency=250 --no-cpu-throttling --cpu-boost --set-secrets=HOST_KEY=...:latest,SESSION_SECRET=...:latest --set-env-vars=PUBLIC_BASE_URL=...`
  6. Duman testi: prova odası → iki telefon → hızlı tam oyun → yayın
  7. Yük testi komutu (prova odası)
  8. Etkinlik operatör sırası: yeni canlı oda → sahne penceresi projektörde tam ekran → iki telefonla QR testi (Wi-Fi ve mobil veri) → açılış cümlesi → başlat → 40 dk → bitiş → 15.45'te "İlk 10'u yayına ver"
  9. Geri dönüş: Cloud Run önceki revizyona trafik (`gcloud run services update-traffic --to-revisions=...=100`)
- Health endpoint `GET /healthz`. Yapılandırılmış JSON log (sır, token, takma ad loglama; yalnız oda kodu, olay tipi, gecikme).

## Çalışma şekli
- Önce saf modüller ve testler, sonra API ve emulator testleri, sonra üç ekran, en son Dockerfile ve README. Her adımda testleri koş.
- Belirsizlikte brifteki kurala uy; brif ile bu dosya çelişirse bu dosya kazanır (yalnız mimari ve barındırma konusunda).
- Deploy komutlarını kendin çalıştırma; README'ye yaz, ben çalıştıracağım. Bitince: çalışan uçların listesi, koşulan testler ve sonuçları, denenemeyen koşullar.
