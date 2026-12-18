// CEVAP ANAHTARI YALNIZ BU DOSYADADIR. public/ altına ya da herhangi bir public yanıta sızmamalı.
//
// Kaynak: brif bölüm 8 (yarışmacı metinleri) ve bölüm 9 (cevap anahtarı), harfi harfine
// (yazım hataları dahil). Bölüm başlıkları ve zorluk etiketleri oyuncuya gönderilmez.
// evidence: soru cümlesinden önce gelen bağlam, okunuş sırasıyla. Her satır parçalardan oluşur;
// code=true parçalar (komut/log/config) monospace, diğerleri normal fontla gösterilir.
// evidence + text art arda okunduğunda brifteki metin aynen elde edilir.

export interface EvidenceSpan {
  text: string;
  code: boolean;
}
export type EvidenceLine = EvidenceSpan[];

export interface ServerQuestion {
  id: string;
  /** Olay günlüğü satırı; soru metninin parçası değildir, ayrı gösterilir. */
  story: string;
  text: string;
  evidence: EvidenceLine[] | null;
  options: { id: string; text: string }[];
  /** Doğru şık kimlikleri. selectCount = correct.length. */
  correct: string[];
}

export interface PublicQuestion {
  id: string;
  story: string;
  text: string;
  evidence: EvidenceLine[] | null;
  options: { id: string; text: string }[];
  selectCount: number;
}

export const BANK_VERSION = "2026-12-18-v1";

export const QUESTIONS: ServerQuestion[] = [
  {
    id: "S01",
    story: "09:00 · v2 yayında. 09:03 · Destek kanalına ilk mesaj düştü: \"Site açılmıyor.\" Nöbet sende.",
    text: "v2 yayına çıktı, kullanıcı “site açılmıyor” diyor. İlk kontrolün?",
    evidence: null,
    options: [
      { id: "A", text: "RAM grafiğine bak" },
      { id: "B", text: "Dışarıdan curl -sS -D - -o /dev/null https://app.example/ çalıştır" },
      { id: "C", text: "Nginx’i yeniden başlat" },
      { id: "D", text: "v2’yi tekrar dağıt" },
    ],
    correct: ["B"],
  },
  {
    id: "S02",
    story: "09:05 · Dışarıdan attığın istek 502 döndü. İsteği Nginx access log'unda buldun.",
    text: "İstek, kontrol ettiğin Nginx access log’unda ve cevap 502. Önce hangi kanıtı ararsın?",
    evidence: null,
    options: [
      { id: "A", text: "Bölgenin günlük istek hacmi" },
      { id: "B", text: "Tarayıcı önbelleği yaşı" },
      { id: "C", text: "DNS kaydının değişim tarihi" },
      { id: "D", text: "Aynı isteğin Nginx error log kaydı ve upstream adresi" },
    ],
    correct: ["D"],
  },
  {
    id: "S03",
    story: "09:07 · Aynı isteğin error log kaydı artık önünde.",
    text: "Error log: connect() failed (111: Connection refused), hedef 127.0.0.1:8080. Kesin olarak ne biliyoruz?",
    evidence: null,
    options: [
      { id: "A", text: "Proxy bu hedefe TCP bağlantısı kuramadı" },
      { id: "B", text: "Backend sorguyu zamanında bitiremedi" },
      { id: "C", text: "Veritabanı kapalı" },
      { id: "D", text: "v2 işlemi kesin çöktü" },
    ],
    correct: ["A"],
  },
  {
    id: "S04",
    story: "09:09 · Sunucuya bağlandın; hangi süreç hangi portta dinliyor, ona bakıyorsun.",
    text: "Yalnızca bu çıktıdan hangi iki çıkarımı yaparsın?",
    evidence: [
      [{ text: "Linux çıktısını oku. İki şık seç.", code: false }],
      [{ text: "$ sudo ss -ltnp\nLISTEN  0  511   0.0.0.0:443      users:((\"nginx\",pid=640))\nLISTEN  0  128   127.0.0.1:3000   users:((\"app\",pid=812))", code: true }],
    ],
    options: [
      { id: "A", text: "Nginx, 443’te tüm IPv4 arayüzlerinde dinliyor." },
      { id: "B", text: "Uygulama, 3000’de yalnızca yerel IPv4 adresinde dinliyor." },
      { id: "C", text: "443’e internetten kesin erişilebilir." },
      { id: "D", text: "Nginx’in istekleri 3000’e gönderdiği kesin." },
    ],
    correct: ["A", "B"],
  },
  {
    id: "S05",
    story: "09:11 · Masada üç kanıt var: error log, soket listesi ve proxy hedefi.",
    text: "ss çıktısında v2, 127.0.0.1:3000’de. 8080’de dinleyici yok. Nginx 8080’e gidiyor. En güçlü hipotez?",
    evidence: null,
    options: [
      { id: "A", text: "TLS sonlandırma hatası" },
      { id: "B", text: "Proxy hedefiyle uygulamanın portu uyuşmuyor" },
      { id: "C", text: "İstek gövdesi sınırı düşük" },
      { id: "D", text: "Yanıt süresi sınırı düşük" },
    ],
    correct: ["B"],
  },
  {
    id: "S06",
    story: "09:14 · Proxy'yi atlayıp uygulamanın kendisini yokluyorsun.",
    text: "curl http://127.0.0.1:3000/health → 200. Bu tek test neyi kanıtlar?",
    evidence: null,
    options: [
      { id: "A", text: "Yerelden v2’nin sağlık uç noktasına erişilebildiğini" },
      { id: "B", text: "Giriş akışının çalıştığını" },
      { id: "C", text: "Dış DNS ve TLS’nin her kullanıcı için çalıştığını" },
      { id: "D", text: "Nginx’in artık 3000’e yönlendirdiğini" },
    ],
    correct: ["A"],
  },
  {
    id: "S07",
    story: "09:16 · Ekip, DNS'e dokunmadan proxy'yi doğrudan denemek istiyor.",
    text: "DNS’i değiştirmeden, belirli proxy IP’sinde aynı alan adı ve TLS davranışıyla test edeceksin. Hangisi?",
    evidence: null,
    options: [
      { id: "A", text: "curl https://192.0.2.10/" },
      { id: "B", text: "curl -H 'Host: app.example' https://192.0.2.10/" },
      { id: "C", text: "curl --resolve app.example:443:192.0.2.10 https://app.example/" },
      { id: "D", text: "curl http://192.0.2.10/" },
    ],
    correct: ["C"],
  },
  {
    id: "S08",
    story: "09:18 · Değişiklikten önce diskteki config ile çalışan sistemi ayırman gerek.",
    text: "Nginx’i değiştirmeden önce hangi iki kontrol farklı kanıt sağlar?",
    evidence: [
      [{ text: "Config ile çalışan sistemi ayır. İki şık seç.", code: false }],
      [{ text: "Canlı Nginx hâlâ 8080’e gidiyor. v2’nin portu 3000 olmalı.", code: false }],
    ],
    options: [
      { id: "A", text: "sudo nginx -t ile 3000’in sağlıklı olduğunu doğrula." },
      { id: "B", text: "Servisin kullandığı config yoluyla sudo nginx -T çalıştırıp diskteki server ve location ayarlarını bul." },
      { id: "C", text: "curl -i http://127.0.0.1:3000/health ile v2’ye proxy olmadan erişimi dene." },
      { id: "D", text: "systemctl is-active nginx ile doğru upstream’in yüklendiğini doğrula." },
    ],
    correct: ["B", "C"],
  },
  {
    id: "S09",
    story: "09:21 · Kullanıcılar hâlâ hata alıyor. Yönetici soruyor: \"İlk hamlen ne?\"",
    text: "Hata sürüyor. v1 aynı veritabanıyla çalışabiliyor ve trafiği v1’e almak 30 saniye. Proxy düzeltmesini güvenle test etmek 5 dakika. İlk hamle?",
    evidence: null,
    options: [
      { id: "A", text: "Trafiği v1’e dön, dışarıdan toparlanmayı doğrula; v2’yi ayrı test et" },
      { id: "B", text: "v2’nin tamamında değişikliği şimdi uygula" },
      { id: "C", text: "v2’ye daha çok trafik verip daha hızlı veri topla" },
      { id: "D", text: "Değişiklik yapmadan destek bildirimlerini bekle" },
    ],
    correct: ["A"],
  },
  {
    id: "S10",
    story: "Yan vaka · Aynı sabah, başka bir ekipte işler daha karışık: burada geri dönüş o kadar kolay değil.",
    text: "Hangileri uygulanabilir?",
    evidence: [
      [{ text: "Rollback güvenli değil. İki şık seç.", code: false }],
      [{ text: "v2, v1’in ihtiyaç duyduğu veritabanı sütununu kaldırmış. Sadece giriş akışı bozuk. Ekipte yeni şemayla test edilmiş bir düzeltme var; giriş rotasını diğerlerinden bağımsız devre dışı bırakabiliyorsunuz.", code: false }],
    ],
    options: [
      { id: "A", text: "Düzeltilmiş ve şemayla uyumlu sürümü önce küçük bir trafik diliminde dene." },
      { id: "B", text: "Veritabanına dokunmadan tüm trafiği v1’e çevir." },
      { id: "C", text: "Düzeltme doğrulanırken yalnızca bozuk giriş rotasını geçici olarak devre dışı bırak." },
      { id: "D", text: "Veri kaybı etkisini incelemeden eski yedeği üretime geri yükle." },
    ],
    correct: ["A", "C"],
  },
  {
    id: "S11",
    story: "09:26 · Ana vakaya dönüyoruz. Nginx düzeltmesi hazır; sıra onu güvenle uygulamakta.",
    text: "v2 için onaylı port 3000. Nginx hedefini değiştirdin, henüz uygulamadın. Doğru sıra?",
    evidence: null,
    options: [
      { id: "A", text: "Reload → nginx -t" },
      { id: "B", text: "sudo nginx -t && sudo systemctl reload nginx → dışarıdan akışı test et" },
      { id: "C", text: "nginx -t → olayı kapat" },
      { id: "D", text: "Proxy’yi durdur → yapılandırmayı test et → yeniden başlat" },
    ],
    correct: ["B"],
  },
  {
    id: "S12",
    story: "09:28 · Test komutu yeşil yandı. Ekipten biri \"tamamdır\" diyor. Gerçekten mi?",
    text: "nginx -t başarılı. Bunun sınırı ne?",
    evidence: null,
    options: [
      { id: "A", text: "3000’e istek gönderip 200 döndüğünü ispatlar" },
      { id: "B", text: "Canlı worker’ların yeni config’i kullandığını ispatlar" },
      { id: "C", text: "Kullanıcı girişinin çalıştığını ispatlar" },
      { id: "D", text: "Yapılandırmanın kontrolü geçtiğini gösterir; uygulama erişimini ve yeni ayarın devreye girdiğini ayrıca doğrularsın" },
    ],
    correct: ["D"],
  },
  {
    id: "S13",
    story: "09:31 · Sayfa açılıyor ama giriş isteği backend'e yanlış yolla ulaşıyor.",
    text: "En dar düzeltme?",
    evidence: [
      [{ text: "Basit bir prefix kuralında, rewrite yok: ", code: false }, { text: "location /api/ { proxy_pass http://127.0.0.1:3000/; }", code: true }, { text: ". Dış istek /api/login. Backend’in beklediği yol /api/login, ama log’da /login var.", code: false }],
    ],
    options: [
      { id: "A", text: "proxy_pass http://127.0.0.1:3000; kullan, sonra dışarıdan /api/login’i dene" },
      { id: "B", text: "Sondaki / kalsın, timeout’u artır" },
      { id: "C", text: "Host başlığını değiştir" },
      { id: "D", text: "Yalnızca backend’in /health yolunu değiştir" },
    ],
    correct: ["A"],
  },
  {
    id: "S14",
    story: "09:36 · Yol düzeldi, ama hata kodu değişti.",
    text: "Bunlardan hangi iki sonuç çıkar?",
    evidence: [
      [{ text: "502 gitti, şimdi 504. İki şık seç.", code: false }],
      [{ text: "Nginx: upstream timed out while reading response header\nproxy_read_timeout 2s\nYerelden :3000/api/login → HTTP 200, ilk bayt 6,1 sn", code: true }],
    ],
    options: [
      { id: "A", text: "Proxy’nin backend’e TCP bağlantısı kesin reddedilmiş." },
      { id: "B", text: "Ölçülen yolu yerelden çağırınca backend yanıt üretiyor ama ilk bayt 2 saniyeden geç geliyor." },
      { id: "C", text: "TLS sertifikasının süresi kesin dolmuş." },
      { id: "D", text: "Yavaşlığın uygulama kodundan mı, veritabanından mı kaynaklandığı henüz belli değil." },
    ],
    correct: ["B", "D"],
  },
  {
    id: "S15",
    story: "09:42 · Filoda iki proxy var ve hata yalnızca bazı isteklerde çıkıyor.",
    text: "Reload sonrası isteklerin bir kısmı 502. A proxy’si 3000’e gidiyor ve sağlıklı; B proxy’sinin log’u hâlâ 8080’i gösteriyor. İlk işlem?",
    evidence: null,
    options: [
      { id: "A", text: "İki proxy’de de timeout artır" },
      { id: "B", text: "B’yi geçici olarak trafikten al; aktif yapılandırmasını düzeltip doğrudan test et, sonra geri ekle" },
      { id: "C", text: "A’nın portunu B ile eşitle" },
      { id: "D", text: "Sadece uygulamayı yeniden başlat" },
    ],
    correct: ["B"],
  },
  {
    id: "S16",
    story: "10:05 · Düzeltilmiş v2, trafiğin küçük bir diliminde yeniden yayında.",
    text: "v2 trafiğin %5’inde. Filonun toplam 5xx oranı %0,5’ten %0,9’a çıktı; v1 %0,5, v2 %8,5. Önceden belirlenen sürüm eşiği %2; v2’de yeterli istek var. Kararın?",
    evidence: null,
    options: [
      { id: "A", text: "Toplam %2’nin altında, devam" },
      { id: "B", text: "Sürüm oranlarının basit ortalamasını al" },
      { id: "C", text: "v2’yi artırıp bir sonraki dilimde tekrar ölç" },
      { id: "D", text: "v2 yayılımını durdur, güvenli geri dönüşü uygula" },
    ],
    correct: ["D"],
  },
  {
    id: "S17",
    story: "10:20 · Bir sonraki canary diliminden ilk rakamlar geldi.",
    text: "v2’de 20 isteğin 1’i hatalı. Minimum örnek 200 istek; kritik işlev testi geçiyor, başka alarm yok. Ekip “%5 hata, kesin durdur” diyor. Bu kurala göre?",
    evidence: null,
    options: [
      { id: "A", text: "Küçük dilimde kal ve veri topla; örnek tamamlanmadan yayılımı büyütme" },
      { id: "B", text: "Tek hataya rağmen herkese aç" },
      { id: "C", text: "Ölçümü sadece başarılı isteklerle yeniden hesapla" },
      { id: "D", text: "%5’i kesin ve kalıcı hata oranı olarak raporla" },
    ],
    correct: ["A"],
  },
  {
    id: "S18",
    story: "10:40 · Olay kaydını kapatmak üzeresin; kanıtını seç.",
    text: "Düzeltmeden sonra hangi iki kanıt birlikte en ikna edici?",
    evidence: [
      [{ text: "Olayı kapatır mısın?. İki şık seç.", code: false }],
      [{ text: "Arıza kullanıcıların giriş yapmasını engelliyordu.", code: false }],
    ],
    options: [
      { id: "A", text: "Nginx yeniden yükleme komutu başarılı döndü." },
      { id: "B", text: "Dış ağdan oturum açma tamamlanıyor ve kullanıcı hesabına ulaşıyor." },
      { id: "C", text: "Yeterli gerçek istek altında giriş rotasının 5xx oranı eski seviyesine dönmüş." },
      { id: "D", text: "Backend’in /health uç noktası 200 dönüyor." },
    ],
    correct: ["B", "C"],
  },
  {
    id: "S19",
    story: "11:00 · Sıradaki sürümün canary'si; panoda çok güzel görünen bir grafik var.",
    text: "Yeni canary hızlı görünüyor. Son 5 dk v1 1.000 istek ve p95 240 ms; v2 50 istek ve p95 80 ms. v2 isteklerinin çoğu /health. En sağlam yorum?",
    evidence: null,
    options: [
      { id: "A", text: "v2 üç kat hızlı" },
      { id: "B", text: "Filonun ortalaması düştüyse v2 hızlıdır" },
      { id: "C", text: "Yalnızca v2 trafiğini artırmak kıyas sorununu çözer" },
      { id: "D", text: "Aynı kullanıcı yollarını, benzer istek karışımını ve yeterli örnekleri karşılaştırmadan hız sonucu çıkarılamaz" },
    ],
    correct: ["D"],
  },
  {
    id: "S20",
    story: "Ertesi gün · Postmortem toplantısı: bu hata bir daha dönmesin.",
    text: "Bir haftaya aynı port hatası dönmesin; ayrıca sorun kaçarsa tüm kullanıcıları etkilemesin istiyorsun. En güçlü kombinasyon?",
    evidence: null,
    options: [
      { id: "A", text: "Kod incelemesi + haftalık CPU raporu" },
      { id: "B", text: "Üretime benzer ortamda dış proxy üzerinden kritik akış testi + küçük trafik diliminde sürüm bazlı hata eşiği ve durdurma/geri alma" },
      { id: "C", text: "Sadece nginx -t + daha uzun timeout" },
      { id: "D", text: "Her dağıtımdan sonra yeniden başlatma + günlük erişilebilirlik ölçümü" },
    ],
    correct: ["B"],
  },
];

export function toPublicQuestion(q: ServerQuestion): PublicQuestion {
  return {
    id: q.id,
    story: q.story,
    text: q.text,
    evidence: q.evidence ? q.evidence.map((line) => line.map((s) => ({ text: s.text, code: s.code }))) : null,
    options: q.options.map((o) => ({ id: o.id, text: o.text })),
    selectCount: q.correct.length,
  };
}

/** Yapısal doğrulama; açılışta ve testte çalışır. Sorun varsa hata listesi döner. */
export function validateBank(questions: readonly ServerQuestion[], total: number): string[] {
  const errors: string[] = [];
  if (questions.length !== total) errors.push(`soru sayısı ${questions.length}, beklenen ${total}`);
  const ids = new Set<string>();
  questions.forEach((q, i) => {
    const tag = `soru ${i + 1}`;
    if (ids.has(q.id)) errors.push(`${tag}: tekrar eden id`);
    ids.add(q.id);
    if (!q.text.trim()) errors.push(`${tag}: boş metin`);
    if (typeof q.story !== "string" || !q.story.trim()) errors.push(`${tag}: boş story`);
    if (q.evidence && (q.evidence.length === 0 || q.evidence.some((l) => l.length === 0 || l.some((s) => !s.text)))) {
      errors.push(`${tag}: boş kanıt`);
    }
    const optIds = q.options.map((o) => o.id);
    if (optIds.join("") !== "ABCD") errors.push(`${tag}: şıklar A–D olmalı`);
    if (q.options.some((o) => !o.text.trim())) errors.push(`${tag}: boş şık`);
    if (q.correct.length < 1 || q.correct.length >= q.options.length) errors.push(`${tag}: doğru şık sayısı geçersiz`);
    if (new Set(q.correct).size !== q.correct.length) errors.push(`${tag}: tekrar eden doğru şık`);
    if (q.correct.some((c) => !optIds.includes(c))) errors.push(`${tag}: tanımsız doğru şık`);
  });
  return errors;
}
