# Yayını Durdur! — canlı DevOps yarışması

Canlı, QR girişli DevOps yarışması. Node 22, TypeScript, Fastify. Frontend build gerektirmeyen saf
HTML/CSS/JS (`public/`). İki çalışma modu var:

| Mod | Depo | Ne zaman |
|---|---|---|
| **Laptop + Cloudflare Quick Tunnel** (`scripts/event.sh`) | `STORE=memory` + `data/journal.jsonl` | Etkinlik sabahı (GCP faturalandırması açılamadığı için ana plan) |
| **Başka sunucu** (Linux VM ya da Docker) | `STORE=memory` + journal | Laptop'a bağımlı kalmak istemezsen; "Başka bir sunucuya deploy" bölümü |
| **Cloud Run + Firestore** | `STORE=firestore` (varsayılan) | Faturalandırma açılınca; adımlar aşağıda |

> **UYARI — memory modunda yalnız TEK process.** Tüm durum tek sürecin belleğinde ve tek journal
> dosyasındadır. Aynı anda ikinci bir sunucu süreci (ikinci terminal, ikinci laptop, Cloud Run'da
> `STORE=memory`) başlatmayın: süreçler birbirinin oyuncularını ve yanıtlarını görmez, journal bozulur.
> `scripts/event.sh` port doluysa bu yüzden başlamayı reddeder.

Soru bankası (20 soru) ve cevap anahtarı brifin 8. ve 9. bölümlerinden birebir
`src/question-bank.server.ts` dosyasına girilmiştir (`BANK_VERSION = 2026-12-18-v1`); `npm test`
anahtarı ve yapıyı (A–D şıklar, çoklular 4, 8, 10, 14, 18) doğrular.

## Mimari

- Instance'lar stateless. Tüm kalıcı durum Firestore'da; süreç belleğinde yalnız kısa ömürlü
  okuma önbelleği var (oda dokümanı 1 sn, oyuncu oturumu 30 sn, host sayaçları 2 sn).
- Faz her istekte `Date.now()` ve oda dokümanındaki `startAt` ile hesaplanır (`src/game-clock.ts`).
  Zamanlayıcı, arka plan işi, instance'lar arası mesajlaşma yok.
- Yanıt tekilliği doküman kimliğiyle (`answers/{playerId}_{qIndex}`, `create()`), takma ad
  tekilliği `nicks/{ad}` + oyuncu kaydının tek atomik yazımıyla sağlanır.
- Skor hiçbir yerde toplam olarak tutulmaz; bitişte `answers` koleksiyonundan hesaplanır.
- Cevap anahtarı yalnız `src/question-bank.server.ts` içindedir; public API yalnız açık olan
  sorunun `{id, text, evidence, options, selectCount}` alanlarını döner. `evidence`, soru cümlesinden
  önce gelen bağlam satırlarıdır: her satır `{text, code}` parçalarından oluşur; `code: true` parçalar
  (komut/log/config) monospace, düz senaryo metni normal fontla gösterilir.
- **memory modu:** her yazma (oda, başlat, katılım, yanıt, yayın) yanıt dönmeden önce
  `data/journal.jsonl` dosyasına senkron eklenir ve `fsync` edilir. Açılışta journal baştan oynatılır;
  süreç çökerse aynı oda, aynı `startAt`, aynı oturumlar ve seçimlerle devam eder. Journal takma adları ve
  oturum özetlerini içerir (`data/` git'e girmez); etkinlikten sonra silin.
- Çerezler HTTPS'te (`X-Forwarded-Proto`) `__Host-` önekli ve `Secure`; düz http'de (LAN testi) öneksiz ve
  `Secure`'suz. `PUBLIC_BASE_URL` verilmezse QR ve join linki istekteki `X-Forwarded-Host`/`Host` ile üretilir.

| Dosya | İçerik |
|---|---|
| `src/game-clock.ts`, `src/scoring.ts` | Saf zaman/faz, puan ve sıralama fonksiyonları |
| `src/app.ts` | Tüm HTTP uçları, başlıklar, önbellekler |
| `src/store.ts`, `store-firestore.ts`, `store-memory.ts` | Depo arayüzü ve iki uygulaması |
| `src/security.ts` | Host çerezi (HMAC), oyuncu tokenı, oda kodu |
| `public/` | `/join`, `/screen`, `/host` ekranları |
| `scripts/load.mjs` | Yük testi (yalnız prova odası) |

## Uçlar

Public: `GET /healthz`, `GET /join`, `GET /screen`,
`GET /api/rooms/:code/state`, `GET /api/rooms/:code/count` (sahne lobisindeki katılımcı sayısı),
`GET /api/rooms/:code/qr.svg`, `POST /api/rooms/:code/join`, `POST /api/rooms/:code/answer`,
`GET /api/rooms/:code/me`.

Operatör (çerez + Origin doğrulamalı): `GET /host`, `POST /api/host/session`, `POST /api/host/logout`,
`POST /api/host/rooms`, `GET /api/host/rooms`, `GET /api/host/rooms/:code/state`,
`POST /api/host/rooms/:code/start`, `POST /api/host/rooms/:code/publish`,
`POST /api/host/rooms/:code/end-rehearsal`, `GET /api/host/rooms/:code/export.csv`.

## Yerel geliştirme ve test

```sh
npm ci
npm test          # tip denetimi + birim + uçtan uca testler; hepsi yeşil olmadan deploy yok
npm run dev       # http://localhost:8080, memory + journal, sahte anahtarlar (package.json)
npm run event     # derlenmiş sunucu, STORE=memory, 0.0.0.0:8080, NODE_ENV=production (.env.event varsa okur)
```

Uçtan uca testler varsayılan olarak aynı `Store` arayüzünü uygulayan bellek içi depoyla koşar.
Gerçek Firestore istemcisiyle emulator'a karşı koşmak için:

```sh
gcloud components install cloud-firestore-emulator
gcloud emulators firestore start --host-port=127.0.0.1:8085      # ayrı terminal
FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npm test
```

## Etkinlik sabahı (laptop + tünel)

Ön koşul (bir kez): `brew install cloudflared`, `npm ci`, `npm test` yeşil.

1. Laptop **şarjda**, internete **telefon hotspot'u** ile bağlı (salon Wi-Fi'ına güvenme). Kapak açık kalsın.
2. `scripts/event.sh` — derler, tüneli açar, sunucuyu `caffeinate` altında başlatır ve tünel adresini
   büyük yazar. Operatör anahtarı panoya kopyalanır (ekrana yazılmaz; `.env.event` içinde durur).
   **Bu terminali yarışma bitene kadar kapatma.**
3. Tünel adresini **4G'deki bir telefonda** aç: katılım sayfası gelmeli.
4. Laptopta `<tünel adresi>/host` → anahtarı yapıştır → giriş. Üstteki adres kutusu `trycloudflare.com`
   adresini göstermeli; kırmızı "Bu adres telefonlardan açılmaz" uyarısı varsa QR yanlış adresi kodluyor, başlatma.
5. **Canlı oda oluştur** (eski prova odalarını kullanma).
6. **Sahne ekranını aç** → pencereyi projektöre taşı (ekranı çoğaltma, genişlet) → **Tam ekran**.
7. QR testi: iki telefon, biri salon Wi-Fi'ı biri mobil veri. İkisi de lobiye düşmeli, sayaç artmalı.
8. Açılış cümlesi → katılımcılar QR'ı okutur → **Yarışmayı başlat** (kutucuk + oda kodu). Yeni katılım kapanır.
9. 40 dakika. Operatör ekranında soru no, kalan süre, yanıt sayısı ve altta "Sistem" kutusu
   (çalışma süresi, journal satırı, son 60 sn hata) görünür.
10. Bitişte sahnede yalnız bekleme metni. **15.45'te "İlk 10'u yayına ver"** → sonra **CSV indir**.

Aksilikler:

- **Sunucu çökerse** `event.sh` 1 sn içinde yeniden başlatır; durum journal'dan döner, süre uzamaz.
  Telefonlar "Bağlantı kesildi, tekrar deneniyor." gösterip kendiliğinden devam eder; operatör oturumu geçerli kalır.
- **Tünel koparsa** (`cloudflared` durursa) terminalde büyük kırmızı uyarı çıkar ve tünel bilerek yeniden
  açılmaz: yeni tünel yeni adres demektir, eski QR ve telefonlardaki oturumlar o adrese bağlıdır.
  Lobideyken olduysa Ctrl+C → `scripts/event.sh` → yeni QR ile devam. Yarışma ortasında olduysa
  skorlar journal'da durur ama oyuncular geri dönemez; yeni oda açmak gerekir ve bunu salona duyurun.
- **Laptop/hotspot interneti giderse** sunucu saati işlemeye devam eder; bağlantı gelince herkes o anki soruya döner.
- Tünelsiz LAN denemesi: `NO_TUNNEL=1 scripts/event.sh` (yalnız aynı ağdaki cihazlar; operatör `http://localhost:8080/host`).

## Başka bir sunucuya deploy (laptop yerine)

Hangi yolu seçersen seç kural aynı: **tek süreç, tek kopya** (`STORE=memory`). Aşağıdaki iki yol da
laptop modundaki sunucunun aynısını çalıştırır; yalnız makine değişir. Etkinlikten önce o makinede
bir prova odasıyla tam oyun oynamadan kullanma.

### Yol A — Linux sunucu + `scripts/event.sh` (en az sürpriz)

Her zaman açık bir Ubuntu/Debian VM yeter (1 vCPU, 1 GB RAM). Alan adı ve açık port gerekmez; tünel dışarı doğru açılır.

```sh
# 1) Node 22, git, cloudflared
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git tmux
curl -fsSL -o /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
sudo dpkg -i /tmp/cloudflared.deb

# 2) Kod ve testler
git clone https://github.com/celalgokce/challange.git yayini-durdur && cd yayini-durdur
npm ci && npm test

# 3) Çalıştır (SSH kopsa da yaşasın diye tmux içinde)
tmux new -s yarisma
scripts/event.sh
# Ayrılmak: Ctrl+B sonra D   ·   Geri dönmek: tmux attach -t yarisma
```

`event.sh` tünel adresini ekrana yazar. Operatör anahtarı sunucuda `.env.event` içindedir (Linux'ta pano yok):

```sh
grep '^HOST_KEY=' .env.event | cut -d= -f2-
```

Sunucu çökerse betik yeniden başlatır ve `data/journal.jsonl` dosyasından döner. Tünel koparsa adres değişir
("Etkinlik sabahı → Aksilikler" bölümü burada da geçerli).

### Yol B — Docker (kendi alan adın varsa)

Sabit adres istiyorsan: Docker olan bir sunucu + sunucuya yönlenmiş bir alan adı. TLS'i Caddy otomatik alır.

```sh
# 1) Anahtarlar (bir kez; ekrana yazdırılmaz)
( umask 077; { printf 'HOST_KEY=%s\n' "$(openssl rand -hex 24)"; printf 'SESSION_SECRET=%s\n' "$(openssl rand -hex 48)"; } > .env.event )

# 2) İmaj ve konteyner — journal kalıcı volume'da, çökerse Docker yeniden başlatır
docker build -t yayini-durdur .
docker run -d --name yayini-durdur --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v yd-data:/app/data \
  --env-file .env.event -e STORE=memory -e PUBLIC_BASE_URL=https://<ALAN_ADI> \
  yayini-durdur

# 3) HTTPS (80 ve 443 açık olmalı)
sudo apt-get install -y caddy
sudo caddy reverse-proxy --from <ALAN_ADI> --to localhost:8080

# Kontrol / log / durdurma
curl -fsS https://<ALAN_ADI>/healthz
docker logs -f yayini-durdur
docker stop yayini-durdur        # durum yd-data volume'unda kalır
```

Alan adın yoksa 3. adım yerine tünel: `cloudflared tunnel --url http://localhost:8080` ve konteyneri
`PUBLIC_BASE_URL` olmadan başlat (adres istekten türetilir).

Dikkat:

- Aynı imajdan **ikinci konteyner başlatma**, replika/otomatik ölçekleme açma. Çok kopya gerekiyorsa tek doğru yol
  aşağıdaki Cloud Run + Firestore kurulumudur.
- Bu Docker imajı geliştirme makinesinde derlenip çalıştırılmadı (Docker kapalıydı); ilk kullanımda prova şart.
- Temiz başlangıç: `docker volume rm yd-data` (konteyner durmuşken). Yol A'da: `rm data/journal.jsonl`.

## Cloud Run + Firestore kurulumu ve deploy

Cloud Run yolu (faturalandırma açılınca). Aşağıdaki komutlar proje seçiliyken (`gcloud config set project <PROJE>`) çalıştırılır.

```sh
PROJECT_ID=$(gcloud config get-value project)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
REGION=europe-west3
SA=yayini-durdur-sa@$PROJECT_ID.iam.gserviceaccount.com
BASE_URL=https://yayini-durdur-$PROJECT_NUMBER.$REGION.run.app
```

**1. API'ler**

```sh
gcloud services enable run.googleapis.com firestore.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

**2. Firestore (Native mode)**

```sh
gcloud firestore databases create --location=europe-west3
```

**3. Servis hesabı**

```sh
gcloud iam service-accounts create yayini-durdur-sa --display-name="Yayini Durdur"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/datastore.user
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
```

**4. Sırlar** (değer terminale yazdırılmaz)

```sh
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create HOST_KEY --replication-policy=automatic --data-file=-
openssl rand -base64 48 | tr -d '\n' | gcloud secrets create SESSION_SECRET --replication-policy=automatic --data-file=-
```

Operatör giriş anahtarını ekrana basmadan panoya almak için (macOS):

```sh
gcloud secrets versions access latest --secret=HOST_KEY | pbcopy
```

**5. Deploy**

```sh
npm test && gcloud run deploy yayini-durdur --source . --region europe-west3 \
  --service-account "$SA" --allow-unauthenticated \
  --min-instances=1 --max-instances=3 --cpu=2 --memory=2Gi --concurrency=250 \
  --no-cpu-throttling --cpu-boost --timeout=60 \
  --set-secrets=HOST_KEY=HOST_KEY:latest,SESSION_SECRET=SESSION_SECRET:latest \
  --set-env-vars=PUBLIC_BASE_URL=$BASE_URL
```

`PUBLIC_BASE_URL` QR'ın kodladığı adresin köküdür. Deploy çıktısındaki "Service URL" farklıysa
(ya da özel alan adı kullanılacaksa) şu komutla düzeltin:

```sh
gcloud run services update yayini-durdur --region europe-west3 --update-env-vars=PUBLIC_BASE_URL=https://<gerçek-adres>
```

**6. Duman testi**

1. `$BASE_URL/host` → anahtarla giriş → **Prova odası oluştur (10 sn soru)**.
2. **Sahne ekranını aç**; iki telefonla QR'ı okut (biri Wi-Fi, biri mobil veri), farklı takma adlarla katıl.
3. **Yarışmayı başlat** → 10 sn geri sayım → 20 soru × 10 sn. Telefonlarda tekli/çoklu seçim, "Yanıtın alındı.",
   uçak moduna alıp geri gelince seçimin geri gelmesi, sayfayı yenileyince kaldığı yerden devamı kontrol edilir.
4. Bitişte sahnede yalnız "Yarışma tamamlandı. Sonuçlar kapanışta açıklanacak." görünmeli.
5. Operatör ekranında sonuç tablosu → **İlk 10'u yayına ver** → sahnede ve telefonlarda İlk 10 → **CSV indir**.

**7. Yük testi (yalnız prova odası)**

Operatör ekranında yeni bir prova odası oluşturun, kimse katılmadan:

```sh
HOST_KEY=$(gcloud secrets versions access latest --secret=HOST_KEY) node scripts/load.mjs "$BASE_URL" <PROVA_ODA_KODU> 300
# laptop modunda:
HOST_KEY=$(grep '^HOST_KEY=' .env.event | cut -d= -f2-) node scripts/load.mjs http://localhost:8080 <PROVA_ODA_KODU> 300
```

Betik odanın prova odası ve lobide olduğunu operatör anahtarıyla doğrular (canlı odayı reddeder),
300 oyuncuyu katar, yarışmayı kendisi başlatır, ~3,5 dakika sonra uç bazında p50/p95/p99 ve hata oranını basar.
Hedef: hata %0, p95 < 300 ms. Çıkış kodu 0 = geçti.

**8. Etkinlik günü operatör sırası (Cloud Run)**

1. `/host` → giriş → **Canlı oda oluştur** (eski prova odaları kullanılmaz).
2. **Sahne ekranını aç** → pencereyi projektöre taşı → **Tam ekran**.
3. İki telefonla QR testi: biri salon Wi-Fi'ı, biri mobil veri. İkisi de lobiye düşmeli, sayaç artmalı.
4. Açılış cümlesi; katılımcılar QR'ı okutur. Katılımcı sayısını operatör ekranından izle.
5. **Yarışmayı başlat** → kutucuğu işaretle, oda kodunu yaz → **Başlat**. Bundan sonra yeni katılım kapanır.
6. 40 dakika (20 × 2 dk). Operatör ekranı soru no, kalan süre ve yanıt sayısını gösterir; sıralama göstermez.
   Laptop bağlantısı kopsa da yarışma sunucu saatinde devam eder; sayfayı yenilemek güvenlidir.
7. Bitiş: sahnede "Yarışma tamamlandı." Sonuç tablosu yalnız operatör ekranında.
8. 15.45'te **İlk 10'u yayına ver** (onaylı; iki kez basılsa da aynı sonuç). Ardından **CSV indir**.

**9. Geri dönüş**

```sh
gcloud run revisions list --service yayini-durdur --region europe-west3
gcloud run services update-traffic yayini-durdur --region europe-west3 --to-revisions=<ÖNCEKİ_REVİZYON>=100
```

Durum Firestore'da olduğu için revizyon değişimi süren yarışmayı bozmaz; istemciler bir sonraki
yoklamada kaldıkları yerden devam eder.

## Güvenlik notları

- QR yalnız `/join?code=ODA` adresini kodlar. `/host` hiçbir public sayfada, QR'da ya da public JS'te geçmez (testle doğrulanır).
- Operatör oturumu: `__Host-host` çerezi (düz http'de `host_session`), HMAC-SHA256 imzalı, stateless, 12 saat, `Secure; HttpOnly; SameSite=Strict`.
  Anahtar karşılaştırması `crypto.timingSafeEqual` ile. Tüm `/api/host/*` uçları çerezi ve Origin'i sunucuda doğrular.
- Giriş deneme sınırı Firestore'da genel sayaçla: dakikada 20 hatalı deneme sonrası pencere bitene kadar `429`
  (IP'ye göre değil; salon tek NAT'tan çıkıyor). Operatörün etkinlikten önce giriş yapmış olması yeterli; çerez 12 saat geçerli.
- Oyuncu oturumu: 32 bayt rastgele token, `__Host-p_{ODA}` çerezi + `localStorage` yedeği; sunucuda yalnız özeti durur.
- Tüm yanıtlarda `X-Robots-Tag: noindex`, `Content-Security-Policy: default-src 'self'`, `Referrer-Policy: no-referrer`.
- Loglar yapılandırılmış JSON: rota kalıbı, oda kodu, olay tipi, durum, gecikme. Sır, token, takma ad loglanmaz.

## Bilinçli tasarım kararları

- **Yayın için 2 sn bekleme:** son sorunun kapanışından 2 sn sonra sonuç/yayın/CSV açılır; son anda kabul edilmiş
  yanıtların yazımı bitsin diye.
- **Eksik/fazla seçim** kaydedilir ve 0 puandır; **tekrar eden ya da tanımsız şık** `400` ile reddedilir.
- **Süre dışı yanıt** `409`; o soru için daha önce kayıt varsa (kopan bağlantının tekrarı) ilk makbuz döner.
- **Kişisel geri bildirim (brifin "yayın öncesi doğruluk yok" kuralından bilinçli sapma):** `/me`, yalnız
  **kapanmış** sorular için `feedback: {lastIndex, last: correct|wrong|none, correctCount, closedCount}` döner.
  Telefonda bir sonraki sorunun üstünde "Soru 7: Doğru ✓ · Şu ana kadar 5 / 7 doğru" şeridi olarak görünür.
  Açık sorunun doğruluğu, doğru şık, puan, süre ve sıra hiçbir zaman dönmez; sahne ekranı ve public state değişmedi.
  Soru kapanmadan gösterilmediği için salonda cevap yayılamaz; süre akışı (20 × 120 sn) aynıdır.
- **Eşitlikte derece** 1, 1, 3 biçimindedir; İlk 10, teknik sıradaki ilk 10 satırdır.
- **Prova bitirme** (`end-rehearsal`) odayı sonuç üretmeden kapatır; o oda yayınlanamaz.
