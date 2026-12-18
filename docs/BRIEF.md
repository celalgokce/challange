1. Claude’a verilecek görev

Bu belgeyi tek kaynak kabul et. Artifact Systems Cloud & Career Day için “Yayını Durdur!” adlı Türkçe, gerçek zamanlı, QR girişli DevOps yarışmasını geliştir. Varsa verilen kaynak depoda mevcut tasarımı ve QR akışını koruyarak ilerle; depo verilmemişse aşağıdaki Worker + D1 mimarisiyle bağımsız bir proje oluştur. Soru bankasını kısaltma, seçenekleri yeniden yazma veya süre ve puan kurallarını değiştirme. İlk teslimde çalışır kod, veritabanı şeması, otomatik testler, operatör kılavuzu ve prova komutları ver. Önce yerelde, sonra ayrı bir deneme dağıtımında doğrula. Yetkim ve açık onayım gelmeden mevcut canlı Site’a dağıtım yapma, DNS değiştirme veya bir hesabın erişim bilgilerini isteme. Bu metinde hiçbir gerçek anahtar yok; sırları sadece ortam değişkeni olarak al.

Öncelik: Birinci turda güzel bir demo değil, 45 dakikayı şaşırmadan yürüten gerçek çok oyunculu uygulama. P0: oda, QR, 20 soru, tek/çoklu seçim, güvenilir sunucu saati, yeniden bağlanma, gizli ve sonradan açılan Top 10. P1: operatör konforu (telefon bağlantı göstergesi, sahne tam ekran, anonim CSV). Hesap açma, e-posta toplama, animasyon, puan grafikleri ve soru düzenleme panelini çıkar.

Mevcut durum: Şimdiki 10 soruluk sunucu paneli önceki dağıtımdır; bu brif onun yayınlanmış olduğu anlamına gelmez. URL kod deposu değildir. Mevcut kaynak açıkça verilirse yerel bir kopyada/yeni dalda başla. Mevcut barındırma ChatGPT Sites üzerinden yönetiliyor; başka bir Cloudflare hesabından görünür URL’yi devralabileceğini varsayma. Gerekirse yeni prova URL’si kullan ve etkinlik QR’ını sadece seçilen dağıtımdan üret.

2. Yarışma formatı ve sahne akışı

Hikâye: “Release tamamlandı ama kullanıcı uygulamaya erişemiyor. Bugün nöbetçi DevOps ekibi sizsiniz. Her yeni kanıttan sonra bir karar vereceksiniz.” İlk blok HTTP ve 502, ikinci blok Linux soketleri ve güvenli rollback, üçüncü blok Nginx düzeltmesi / çıktılar, dördüncü blok canary ve gerçek kullanıcı doğrulaması. Örnekler kurmacadır; öğrenci komutu gerçek bir sunucuda çalıştırmaz.

Katılım hedefi: 200–300 kişi. Her telefon bir oyuncu; sadece takma ad. Host bir laptopta kendi panelini kullanır. Projektör ayrı sahne penceresini gösterir. QR tarayıcıda açılır, öğrenci hesabı ya da uygulama kurulumu gerekmez.

45 dakika = 3 dakika katılım + 40 dakika cevap + 2 dakika kapanış. 00:00–03:00 QR ve kural; 03:00–43:00 20 soru × tam 120 saniye; 43:00–45:00 kısa kapanış. S01–S05 dakika 03–13; S06–S10 13–23; S11–S15 23–33; S16–S20 33–43. Açıklamalar tur aralarında yapılmaz; yarışma bittikten sonra yapılabilir. Erken cevaplamak yeni soruyu erken açmaz. Herkes aynı soruyu aynı zaman diliminde görür.

Sahne bitiş metni: “Yarışma tamamlandı. Sonuçlar kapanışta açıklanacak.” Puanlar, doğru seçenekler, çözüm ya da ilk 10 bu anda görünmez. Kapanış programda 15.45’te kalırsa operatör o saatte İlk 10’u yayına ver düğmesine basar. Bu saat uygulamaya otomatik tetikleyici olarak gömülmez. İlk 10’u paylaşmak, cevap açıklamalarını paylaşmakla aynı düğme değildir.

Sunucunun açılış cümlesi: “Her soruda iki dakikanız var. Bazılarında iki şık birden doğru; kaç seçim gerektiği ekranda yazıyor. Seçmek yetmiyor, ‘Yanıtı gönder’e basın. Hız puanı sadece tam doğru cevaba ekleniyor. Sonuçları kapanışta açacağız.”

3. Üç ekran ve tasarım

Sunucu paneli: /host

- Girişte sunucu anahtarını al; yalnızca sunucuda doğrula. Oda oluşturunca oda kodu, bağlantı, katılımcı sayısı ve ayrı Sahne ekranını aç bağlantısı görünsün.
- Canlı / prova odaları ayrı olsun. Etkinlik günü yeni oda oluştur. Başlatmadan önce bir iPhone ve bir Android telefondan QR ile bağlan. Sahne ekranının doğru odada olduğunu kontrol et.
- Yarışmayı başlat için yanlış tıklamaya karşı onay kutusu/modal; başlatma sonrası geri sayım otomatik. Sorular elle ilerletilmesin; varsayılan akışta duraklatma ya da erken soru atlama yok. Odayı erken kapama gerekiyorsa ayrı, sonuç vermeyen Provayı bitir akışı; asıl odada operatör yeni odayı açmadan önce değişimi katılımcılara açıkça duyurur.
- Yarışma sırasında soru numarası, zaman, o sorunun toplam yanıt sayısı ve bağlantı uyarısı görünür. Oyunculara cevap sızmasını önlemek için operatörde bile yarışma sırasında sıralamayı ve cevap dağılımını gösterme.
- Bitişten sonra sonuçları yalnızca operatör görebilir. İlk 10’u yayına ver onaylı ve tekrarlansa da sonuç değiştirmeyen bir işlem olsun. İsteğe bağlı: sadece takma ad ve puan içeren özel CSV. Pencere yenilense de oda ve süre kaybolmasın; operatör oturumunu aynı tarayıcıda güvenli çerezle geri alabilsin.

Projeksiyon: /screen?code=ODA_KODU

- Lobi: Artifact Systems logosu, etkinlik adı, “Yayını Durdur!”, okunabilir QR ve büyük oda kodu. QR bozulursa öğrenci doğrudan katılım adresinden kodu elle girebilsin.
- Soru: büyük “7 / 20”, aynı sunucu saatine bağlı sayaç, kısa kanıt alanı, soru, A–D seçenekleri ve belirgin “1 şık / 2 şık” göstergesi. Kod/loglar gerçek metin olarak, monospace ve satır kaydırmalı; dekoratif ekran görüntüsü olarak değil. Koyu lacivert ve mint, beyaz metin; cevabı yalnız renk üzerinden ayırt ettirme.
- Bitince yalnızca bekleme ekranı. Operatör açıkça yayınladığında 1–10, takma ad ve puan. İsimler HTML olarak işlenmez; anahtar, yönetim kontrolleri ve katılımcı kimlikleri sahnede hiç görünmez. Sahne penceresi host çerezine sahip tarayıcıda açılsa bile halka açık API’yi kullanır.

Öğrenci: /join?code=ODA_KODU

- Oda kodu + 2–24 karakter takma ad; ad, telefon, okul numarası veya e-posta isteme. Türkçe harfleri kabul et; harf, rakam, boşluk, alt çizgi ve kısa çizgiyle sınırla. Unicode NFKC, boşluk normalizasyonu ve tutarlı Türkçe küçük harf dönüşümüyle aynı odada çakışmayı önle.
- Tek seçimi radio, çoklu seçimi checkbox mantığıyla göster. Nihai buton seçilen şık sayısı beklenene eşitse açılır. İki şıklı soruda üçüncü şık seçilmez ya da seçilenlerden biri kaldırılana dek gönderim engellenir; seçim kilitlenene kadar değişebilir.
- Başarılı gönderim: “Yanıtın alındı.” Yanlış/boş sonucu, puan veya doğru şık dönüşü yok. Sayaç sıfırsa buton kapanır. Yeni soru geldiğinde eski işaretler temizlenir. Mobil erişilebilirlik: büyük dokunma alanı, görünür klavye odağı, metin etiketleri, 360 px genişlikte yatay sayfa kayması yok.
- Bağlantı koparsa “Bağlantı kesildi, tekrar deneniyor.” Gönderim cevabı kaybolursa yeniden bağlandığında kayıtlı seçim dönsün. Aynı tarayıcıdan QR’ı yeniden açınca takma ad/kimlik korunur ve açık soruya dönülür. Farklı cihazdan aynı adla oturum devralma yok. Lobi kapanınca yeni kayıt yok; önceden kayıtlı oyuncu geri dönebilir.

Marka girdileri: Celal’in mevcut Artifact logosu ve etkinlik görseli esas alınır. Logo dosyası yoksa “Artifact Systems” yazı yer tutucusu kullan; logoyu uydurma. Var olan renk paleti örneği: lacivert #11152E, kart #1D2548, mint #76DFC6, açık metin #F6F7FC. Ziyaretçiye üçüncü taraf font/CDN zorunluluğu verme. Font, QR çizimi ve logo aynı origin’den gelsin; sayfalara telemetri ekleme.

4. Zaman, gönderim ve puan sözleşmesi

Mutlak zaman: Oda başlangıcında sunucu serverStartMs kaydeder. Soru i, sıfır bazlı: openAt = serverStartMs + i × 120000; closeAt = openAt + 120000. Açılış dahil, kapanış hariç. Sunucu her durum sorgusunda bu takvimden o anki fazı hesaplar. Tarayıcı arka plana geçer, laptop uyur veya bir polling isteği kaçarsa oyun uzamaz. Browser saati yalnız görsel sayaç içindir; serverNow örneği ve monoton tarayıcı saatiyle düzelt. İlk sorudan önce lobi/geri sayım; yirminci sorunun kapanışında gizli bitiş durumu. Bir sonraki soru içeriğini önceden gönderme.

Puanlama: Tam doğru cevap için 1.000 taban. Hız bonusu = clamp(0, 300, floor(300 × (closeAt − receivedAt) / 120000)). Saniye 0’da 1.300, 30’da 1.225, 60’ta 1.150, 90’da 1.075, son kabul edilen milisaniyelerde 1.000. Süre dışında yanıt reddedilir; yanlış, boş veya eksik cevap 0’dır. Çoklu seçim bir kümedir: C+A, A+C ile eşdeğer; eksik/fazla şık veya doğruyla birlikte yanlış varsa tam doğru değildir. Aynı şıkkı iki kez göndermek geçersiz giriş. Server, istemcinin iddia ettiği süreye veya puana güvenmez.

Eşitlik: Toplam puanı azalan, tam doğru cevap adedini azalan, sadece tam doğru yanıtların süre toplamını artan sırada diz. Bunlar eşitse aynı dereceyi belirt; 10. sınırında listeyi sabit tutmak için sunucuya ilk katılım zamanı ve ardından oyuncu ID’si teknik sıralama olsun. Kapanışta ödül verilecekse son sınırdaki tam eşitlik için organizatör kuralı ayrıca duyurulur; uygulama kişisel veri toplamaz.

Yarış koşulları: Yanıtla birlikte roomId, questionIndex, benzersiz seçenek ID’leri gönderilir. Yalnız sunucuya ulaşan ilk geçerli cevap kaydedilir. (roomId, participantId, questionIndex) için benzersiz anahtar; aynı isteğin tekrarında ilk makbuzu dön. Bir işlemde insert doğrulanmadan skor yazma. Tercihen skorları değişmez yanıt kayıtlarından hesapla; 300 × 20 = en çok 6.000 yanıt. Değişebilir toplam tutacaksan insert ile aynı atomik işlemde güncelle. Kapanış sınırı, gizli faz ve mevcut soru sunucuda tekrar denetlenir. Gönderim ağda gecikip sınırı geçerse geçersizdir; şıkka dokunma anı sayılmaz.

5. Mimari, veri ve API

Önerilen yol: tek origin + Cloudflare Worker + D1

Mevcut kaynak erişilebiliyorsa önce ona uyum sağla. Sıfırdan kurulumda TypeScript veya mevcut saf JS; host, sahne ve öğrenci UI tek Worker ile servis edilir; D1 odaları ve cevapları tutar. Tek klasör ve küçük bir build yeter; Redis, ayrı WebSocket servisi ya da React zorunlu değil. İlk sürümde aynı origin polling kullan. Statik HTML tek başına farklı telefonlar arasında ortak süre, yanıt ve sıralama tutamaz. Yereldeki makineyi sınıfa sunucu yapmak, salon ağında telefonlar arası erişim veya proxy ayarı gerektirebileceği için ana plan olmasın.

Önerilen dosyalar: src/worker.ts (HTTP yönlendirme), src/game-clock.ts (saf zaman/faz fonksiyonları), src/scoring.ts (saf puan ve sıralama), src/question-bank.server.ts (yalnız Worker’a), src/db.ts (parametreli D1 sorguları), public/ (ekran HTML/CSS/JS ve marka), migrations/ (sürüm kontrollü SQL), tests/ (unit + uçtan uca), README.md (lokal/dağıtım/prova), .dev.vars.example (sahte değer). Public build çıktısında cevap anahtarının bulunmadığını test et.

Mantıksal veri modeli

- rooms: id, unique code, question_bank_version, state, start_at_ms, created_at_ms, expires_at_ms, published_at_ms, rev. Zaman alanları UTC epoch ms. Oda oluşturulunca bankayı sürümüyle sabitle.
- host_sessions: room_id, token_hash, expires_at_ms. Sunucu anahtarını DB’de tutma. Host oturumu ile öğrenci oturumunu ayrı sınırlarda doğrula.
- players: id, room_id, nickname, normalized_nickname, token_hash, joined_at_ms. UNIQUE(room_id, normalized_nickname). Sırları hiçbir loga yazma.
- answers: room_id, player_id, question_index, choices_json, received_at_ms, duration_ms, is_correct, points. UNIQUE(room_id, player_id, question_index). Sorgular için room_id/question_index ve room_id/player_id indeksleri.
- Sonuç kapanışta, bitmiş ve değişmeyen cevap kümesinden hesaplanır. Yayın anında tutarlı bir Top 10 çıkar; istenirse ayrı JSON snapshot kaydet. Sonuç saati için odanın yaşam süresi kapanışı rahatça kapsamalı; varsayılan 24 saat önerilir. Süre dolduktan sonra kayıt ve takma adların kaldırılması için idempotent temizleme; yalnızca erişimi kapatıp veriyi süresiz saklama.

HTTP sözleşmesi

- POST /api/host/session: ortam anahtarını doğrula; kısa ömürlü operatör oturumu aç. POST /api/host/rooms: oda oluştur ve QR URL’si ver.
- POST /api/host/rooms/:code/start: sadece host; lobby → running; eşzamanlı tekrarlar tek start_at üretir. POST /api/host/rooms/:code/publish: sadece host ve yalnız bitişten sonra; geri çağrılar aynı sonucu döndürür.
- GET /api/rooms/:code/state: halka açık; {phase, serverNow, startAt, questionIndex, question:{id, text, evidence, options, selectCount}, opensAt, closesAt}. Yalnız o anki soru. published dışında Top 10 alanı hiç yok. Host’a özel bilgiler ayrı GET /api/host/rooms/:code/state ile.
- POST /api/rooms/:code/join: yalnız lobi, takma ad doğrula, öğrenci oturumunu güvenli çerez veya rastgele cihaz belirteci ile bağla. POST /api/rooms/:code/answer: sunucuda saat, kimlik, indeks ve şık kontrolü; dönüş yalnız kayıt durumu ve kişinin kendi seçimleri. GET /api/rooms/:code/me: sadece o oyuncunun kayıt durumu; yayın öncesi doğruluk/puan yok.
- GET /api/rooms/:code/results: açıkça yayınlanmadıysa results_pending; yayınlandıysa sadece 1–10, takma ad ve puan. Cevap anahtarı ayrı server-only veri. Daha sonra çözüm göstermek istenirse ayrı yayın aksiyonu veya sunucu belgesi.

Gizlilik ve yük: POST isteklerinde sınırlandırılmış gövde, parametreli SQL, sunucuda rol kontrolü, güvenli ve tahmin edilemeyen oturum belirteçleri, host için Secure/HttpOnly/SameSite çerez, aynı origin ve Origin denetimi. Sunucu yetkisi sadece düğmenin gizlenmesine dayanmaz. Host girişini deneme sınırıyla koru; IP başına agresif bir sınıra güvenme çünkü sınıf aynı ağdan çıkabilir. Öğrenci 2–3 saniye jitter’lı polling; host ve sahne 1–2 saniye; sorunun bitiş sınırında yeniden senkronla, arka planda azalt. 300 öğrenci / ortalama 3 sn yaklaşık 100 durum isteği/sn; 40 dakikada kabaca 240 bin durum isteği edebilir. Bunu kotasız veya ücretsiz varsayma. Ortak durum okumasında her istekte ağır oyuncu/yanıt sorgusu çalıştırma; host sayaçları ayrı. Sınır yaklaşırsa oda durumunu kısa ömürlü ve sadece halka açık alanlardan oluşan bir kopya üzerinden dağıtmak, faz değişiminde sık ve arada daha seyrek sorgulamak veya tavanı küçük gruplarla prova etmek değerlendirilsin. Host ve kişisel yanıtlar her zaman no-store; özel içeriği cache’e koyma.

6. Geliştirme, yayın ve prova

1. İlk geçiş: Soru bankası + saf saat/puan fonksiyonları + test. Soru sayısı 20, seçenek sayısı 4, yalnız 4/8/10/14/18 çoklu, her soru 120 saniye. Sonraki turdaki sorular ifşa olmaz.
2. İkinci geçiş: Backend ve üç ekran. Gerçek QR, iki ayrı telefon, bir host, bir sahne; yerel SQLite/D1 ile doğrula. Otomatik testlerde sahte saatle 40 dakika beklemeden tüm oyun sonuna git.
3. Üçüncü geçiş: Ayrı deneme dağıtımı. Mevcut ChatGPT Sites proje kaynakları verildiyse aynı runtime ve D1 bağını koru; yalnız yetkili prova/yayın akışını kullan. Bağımsız dağıtım gerekiyorsa kendi Cloudflare hesabında Worker, D1 ve Wrangler kur; deneme veritabanı ile üretim veritabanını ayır. Uygulama alan adı sadece yarışmanın kendisi içindir; sorudaki Nginx vakasını gerçek host kurulumuyla karıştırma.
4. Bağımsız Wrangler sırası örneği: bağımlılıkları kilitle ve kur; D1 deneme DB’sini oluştur ve binding olarak ayarla; yerel migration uygula; geliştirme sunucusunda test et; uzak prova DB migration’ını uygula; HOST_SETUP_KEY sırrını secret store’a koy; prova Worker’ını yayınla; URL’yi iki cihazla doğrula. Komut ailesi: npx wrangler d1 migrations apply … --local / --remote, npx wrangler secret put HOST_SETUP_KEY, npx wrangler dev, npx wrangler deploy. Varsayılan üretim yerine prova ortamının seçili olduğunu her uzak komuttan önce kontrol et.
5. Teknik kapı: Repo verilmediyse mevcut URL’yi güncellediğini söyleme. Deneme çalışmadan son dakika üretim geçişi yapma. Baseline: önceki 10 soruluk sürümde 300 yerel kayıt/yanıt ve iki oyunculu canlı akış denenmişti; bunlar 20 soruluk yeni sürüm veya salon interneti için yük kanıtı değildir.
6. Sahada: Bir gönüllü host, Celal anlatıcı. Laptopta ekranları çoğaltmak yerine genişlet; projektöre yalnız sahne penceresini tam ekran taşı. Gösterilen URL’yi salonun arka sırasından iki telefonla okut; biri salon Wi-Fi, biri mobil veri. Bağlantı düşerse önce sahne ve host’un aynı oda kodunu kontrol et; öğrenciler aynı tarayıcıyla geri girsin. Yeni oda açarak mevcut skorları yanlışlıkla bırakma.
7. İnternet olmazsa: Bu bankadan güncel, yalnız projeksiyon için bir yerel kopya hazırla; 20 soru tek tek gösterilir, çoklu seçim için “iki harfi işaretleyin” denir. El oylaması veya kâğıt ile devam edilir. Güvenilir bireysel hız puanı ve İlk 10 sözü verme. Eski 10 soruluk PDF’yi 20 soruluk sürüm diye etiketleme.

Resmî teknik referanslar: Cloudflare D1 Worker API · D1 Wrangler komutları · Worker sırları · Nginx proxy_pass · Nginx komut seçenekleri · curl --resolve. Dağıtım öncesi hesap kotası ve fiyatlandırmasını resmî panelden kontrol et.

7. Kabul testleri

- Q01 başlangıcı ve Q20 kapanışı arasının 2.400 saniye olduğunu sahte saatle doğrula. İlk an kabul, tam 120.000 ms’de ret; host ekranı yenilense de zaman kaymasın.
- 15 tek seçim + 5 çoklu; tüm seçenekler A–D. Çoklu sorularda ters sıra kabul; eksik, fazla, tekrar eden veya geç gelen cevap puan almamalı.
- İki doğru oyuncudan hızlı olan daha çok puan alsın; yanlış ama hızlı oyuncu 0; eşitliğin deterministik olduğunu test et.
- Aynı oyuncunun eşzamanlı iki POST’u tek yanıt bırakmalı; bağlantı kesilip yeniden denendiğinde ilk makbuz gelmeli. Başkasının oda veya oturumuyla cevap verilememeli.
- Oyun sırasında sahne, öğrenci, ağ cevapları ve statik JS kaynaklarında cevap anahtarı, kişisel puan veya sıralama görünmemeli. Bitiş ile yayın arasında aynı gizlilik sürmeli. Misafir sonuç yayınlayamamalı, yetkili kişi süre dolmadan yayınlayamamalı.
- 300 sentetik katılımcıyla lobi ve aynı anda cevap piki; birkaç soru boyunca tekrar; hata oranı, yanıt gecikmesi, DB istekleri ve zaman sınırı izlenmeli. Yerel eşzamanlılık testi gerçek salon kapasitesi sayılmamalı. Prova trafiği doğrudan etkinliğin asıl odasına gönderilmemeli.
- 360 px telefon ve 16:9 projeksiyonda kodlar taşmasın. QR, elle oda kodu, yenileme, yeni sekme ve klavye kullanımı denensin. Kamusal ekran sadece takma adları göstersin.

8. Soru bankası · yarışmacı metinleri

Tüm sorular 120 saniye. Zorluk etiketleri brifte kalsın, oyuncuya gösterilmesin. Kanıt ve seçenekleri sırası gelmeden gönderme. Çoklu sorular açıkça “İki şık seç” der. Soru 10 alternatif bir release senaryosudur; S11 ana vakaya geri döner.

01 · İstek ve hata kodu

S01 · Kolay · Tek seçim

v2 yayına çıktı, kullanıcı “site açılmıyor” diyor. İlk kontrolün?

- A) RAM grafiğine bak
- B) Dışarıdan curl -sS -D - -o /dev/null https://app.example/ çalıştır
- C) Nginx’i yeniden başlat
- D) v2’yi tekrar dağıt

S02 · Orta · Tek seçim

İstek, kontrol ettiğin Nginx access log’unda ve cevap 502. Önce hangi kanıtı ararsın?

- A) Bölgenin günlük istek hacmi
- B) Tarayıcı önbelleği yaşı
- C) DNS kaydının değişim tarihi
- D) Aynı isteğin Nginx error log kaydı ve upstream adresi

S03 · Kolay · Tek seçim

Error log: connect() failed (111: Connection refused), hedef 127.0.0.1:8080. Kesin olarak ne biliyoruz?

- A) Proxy bu hedefe TCP bağlantısı kuramadı
- B) Backend sorguyu zamanında bitiremedi
- C) Veritabanı kapalı
- D) v2 işlemi kesin çöktü

S04 · Kolay · Çoklu (2 seçim)

Linux çıktısını oku. İki şık seç.

$ sudo ss -ltnp
LISTEN  0  511   0.0.0.0:443      users:(("nginx",pid=640))
LISTEN  0  128   127.0.0.1:3000   users:(("app",pid=812))

Yalnızca bu çıktıdan hangi iki çıkarımı yaparsın?

- A) Nginx, 443’te tüm IPv4 arayüzlerinde dinliyor.
- B) Uygulama, 3000’de yalnızca yerel IPv4 adresinde dinliyor.
- C) 443’e internetten kesin erişilebilir.
- D) Nginx’in istekleri 3000’e gönderdiği kesin.

S05 · Kolay · Tek seçim

ss çıktısında v2, 127.0.0.1:3000’de. 8080’de dinleyici yok. Nginx 8080’e gidiyor. En güçlü hipotez?

- A) TLS sonlandırma hatası
- B) Proxy hedefiyle uygulamanın portu uyuşmuyor
- C) İstek gövdesi sınırı düşük
- D) Yanıt süresi sınırı düşük

02 · Katmanı izole et ve güvenli dönüş seç

S06 · Orta · Tek seçim

curl http://127.0.0.1:3000/health → 200. Bu tek test neyi kanıtlar?

- A) Yerelden v2’nin sağlık uç noktasına erişilebildiğini
- B) Giriş akışının çalıştığını
- C) Dış DNS ve TLS’nin her kullanıcı için çalıştığını
- D) Nginx’in artık 3000’e yönlendirdiğini

S07 · Zor · Tek seçim

DNS’i değiştirmeden, belirli proxy IP’sinde aynı alan adı ve TLS davranışıyla test edeceksin. Hangisi?

- A) curl https://192.0.2.10/
- B) curl -H 'Host: app.example' https://192.0.2.10/
- C) curl --resolve app.example:443:192.0.2.10 https://app.example/
- D) curl http://192.0.2.10/

S08 · Orta · Çoklu (2 seçim)

Config ile çalışan sistemi ayır. İki şık seç.

Canlı Nginx hâlâ 8080’e gidiyor. v2’nin portu 3000 olmalı. Nginx’i değiştirmeden önce hangi iki kontrol farklı kanıt sağlar?

- A) sudo nginx -t ile 3000’in sağlıklı olduğunu doğrula.
- B) Servisin kullandığı config yoluyla sudo nginx -T çalıştırıp diskteki server ve location ayarlarını bul.
- C) curl -i http://127.0.0.1:3000/health ile v2’ye proxy olmadan erişimi dene.
- D) systemctl is-active nginx ile doğru upstream’in yüklendiğini doğrula.

S09 · Orta · Tek seçim

Hata sürüyor. v1 aynı veritabanıyla çalışabiliyor ve trafiği v1’e almak 30 saniye. Proxy düzeltmesini güvenle test etmek 5 dakika. İlk hamle?

- A) Trafiği v1’e dön, dışarıdan toparlanmayı doğrula; v2’yi ayrı test et
- B) v2’nin tamamında değişikliği şimdi uygula
- C) v2’ye daha çok trafik verip daha hızlı veri topla
- D) Değişiklik yapmadan destek bildirimlerini bekle

S10 · Zor · Çoklu (2 seçim)

Rollback güvenli değil. İki şık seç.

v2, v1’in ihtiyaç duyduğu veritabanı sütununu kaldırmış. Sadece giriş akışı bozuk. Ekipte yeni şemayla test edilmiş bir düzeltme var; giriş rotasını diğerlerinden bağımsız devre dışı bırakabiliyorsunuz. Hangileri uygulanabilir?

- A) Düzeltilmiş ve şemayla uyumlu sürümü önce küçük bir trafik diliminde dene.
- B) Veritabanına dokunmadan tüm trafiği v1’e çevir.
- C) Düzeltme doğrulanırken yalnızca bozuk giriş rotasını geçici olarak devre dışı bırak.
- D) Veri kaybı etkisini incelemeden eski yedeği üretime geri yükle.

03 · Uygula ve kanıtı yorumla

S11 · Orta · Tek seçim

v2 için onaylı port 3000. Nginx hedefini değiştirdin, henüz uygulamadın. Doğru sıra?

- A) Reload → nginx -t
- B) sudo nginx -t && sudo systemctl reload nginx → dışarıdan akışı test et
- C) nginx -t → olayı kapat
- D) Proxy’yi durdur → yapılandırmayı test et → yeniden başlat

S12 · Orta · Tek seçim

nginx -t başarılı. Bunun sınırı ne?

- A) 3000’e istek gönderip 200 döndüğünü ispatlar
- B) Canlı worker’ların yeni config’i kullandığını ispatlar
- C) Kullanıcı girişinin çalıştığını ispatlar
- D) Yapılandırmanın kontrolü geçtiğini gösterir; uygulama erişimini ve yeni ayarın devreye girdiğini ayrıca doğrularsın

S13 · Zor · Tek seçim

Basit bir prefix kuralında, rewrite yok: location /api/ { proxy_pass http://127.0.0.1:3000/; }. Dış istek /api/login. Backend’in beklediği yol /api/login, ama log’da /login var. En dar düzeltme?

- A) proxy_pass http://127.0.0.1:3000; kullan, sonra dışarıdan /api/login’i dene
- B) Sondaki / kalsın, timeout’u artır
- C) Host başlığını değiştir
- D) Yalnızca backend’in /health yolunu değiştir

S14 · Orta · Çoklu (2 seçim)

502 gitti, şimdi 504. İki şık seç.

Nginx: upstream timed out while reading response header
proxy_read_timeout 2s
Yerelden :3000/api/login → HTTP 200, ilk bayt 6,1 sn

Bunlardan hangi iki sonuç çıkar?

- A) Proxy’nin backend’e TCP bağlantısı kesin reddedilmiş.
- B) Ölçülen yolu yerelden çağırınca backend yanıt üretiyor ama ilk bayt 2 saniyeden geç geliyor.
- C) TLS sertifikasının süresi kesin dolmuş.
- D) Yavaşlığın uygulama kodundan mı, veritabanından mı kaynaklandığı henüz belli değil.

S15 · Zor · Tek seçim

Reload sonrası isteklerin bir kısmı 502. A proxy’si 3000’e gidiyor ve sağlıklı; B proxy’sinin log’u hâlâ 8080’i gösteriyor. İlk işlem?

- A) İki proxy’de de timeout artır
- B) B’yi geçici olarak trafikten al; aktif yapılandırmasını düzeltip doğrudan test et, sonra geri ekle
- C) A’nın portunu B ile eşitle
- D) Sadece uygulamayı yeniden başlat

04 · Yayılım kararı ve önleme

S16 · Zor · Tek seçim

v2 trafiğin %5’inde. Filonun toplam 5xx oranı %0,5’ten %0,9’a çıktı; v1 %0,5, v2 %8,5. Önceden belirlenen sürüm eşiği %2; v2’de yeterli istek var. Kararın?

- A) Toplam %2’nin altında, devam
- B) Sürüm oranlarının basit ortalamasını al
- C) v2’yi artırıp bir sonraki dilimde tekrar ölç
- D) v2 yayılımını durdur, güvenli geri dönüşü uygula

S17 · Orta · Tek seçim

v2’de 20 isteğin 1’i hatalı. Minimum örnek 200 istek; kritik işlev testi geçiyor, başka alarm yok. Ekip “%5 hata, kesin durdur” diyor. Bu kurala göre?

- A) Küçük dilimde kal ve veri topla; örnek tamamlanmadan yayılımı büyütme
- B) Tek hataya rağmen herkese aç
- C) Ölçümü sadece başarılı isteklerle yeniden hesapla
- D) %5’i kesin ve kalıcı hata oranı olarak raporla

S18 · Orta · Çoklu (2 seçim)

Olayı kapatır mısın?. İki şık seç.

Arıza kullanıcıların giriş yapmasını engelliyordu. Düzeltmeden sonra hangi iki kanıt birlikte en ikna edici?

- A) Nginx yeniden yükleme komutu başarılı döndü.
- B) Dış ağdan oturum açma tamamlanıyor ve kullanıcı hesabına ulaşıyor.
- C) Yeterli gerçek istek altında giriş rotasının 5xx oranı eski seviyesine dönmüş.
- D) Backend’in /health uç noktası 200 dönüyor.

S19 · Zor · Tek seçim

Yeni canary hızlı görünüyor. Son 5 dk v1 1.000 istek ve p95 240 ms; v2 50 istek ve p95 80 ms. v2 isteklerinin çoğu /health. En sağlam yorum?

- A) v2 üç kat hızlı
- B) Filonun ortalaması düştüyse v2 hızlıdır
- C) Yalnızca v2 trafiğini artırmak kıyas sorununu çözer
- D) Aynı kullanıcı yollarını, benzer istek karışımını ve yeterli örnekleri karşılaştırmadan hız sonucu çıkarılamaz

S20 · Zor · Tek seçim

Bir haftaya aynı port hatası dönmesin; ayrıca sorun kaçarsa tüm kullanıcıları etkilemesin istiyorsun. En güçlü kombinasyon?

- A) Kod incelemesi + haftalık CPU raporu
- B) Üretime benzer ortamda dış proxy üzerinden kritik akış testi + küçük trafik diliminde sürüm bazlı hata eşiği ve durdurma/geri alma
- C) Sadece nginx -t + daha uzun timeout
- D) Her dağıtımdan sonra yeniden başlatma + günlük erişilebilirlik ölçümü

9. Sadece sunucu ve backend için cevap anahtarı

1 B · 2 D · 3 A · 4 A+B · 5 B · 6 A · 7 C · 8 B+C · 9 A · 10 A+C · 11 B · 12 D · 13 A · 14 B+D · 15 B · 16 D · 17 A · 18 B+C · 19 D · 20 B.

- S01–05: Belirtiyi dışarıdan doğrula; hatayı aynı isteğin log’una bağla; bağlantı reddi ile timeout’u ayır; soket çıktısından yalnız dinleme durumunu çıkar. 8080/3000 uyuşmazlığı kanıtla desteklenir.
- S06–10: Yerel sağlık yanıtı sadece yerel erişim kanıtıdır. --resolve URL’nin host adını korur; --header ile yalnız HTTP Host değiştirmek, HTTPS URL’deki TLS adını değiştirmez. nginx -T diskteki config ve include’ları gösterir; 3000’e curl uygulamayı doğrudan kontrol eder. v1 ile DB uyumu varsa hızlı rollback, yoksa uyumlu düzeltme ve dar kapsamlı izolasyon.
- S11–15: Önce yapılandırmayı test et, sonra reload ve gerçek isteği doğrula. Basit prefix location’da URI’li proxy_pass öneki değiştirir; URI’siz örnekte orijinal yol korunur. 504’te log ve ilk bayt süresi gecikmeyi gösterir, kök nedeni değil. Tek proxy hatalıysa tüm filoyu değiştirme.
- S16–20: Sürüm bazlı eşik, toplam ortalamada gizlenen hatayı yakalar. Yetersiz örnekle yayılımı büyütme. Sağlık kontrolünün yerine gerçek giriş akışı ve gerçek hata oranı gerekir. Farklı iş yüklerinden p95 kıyaslanmaz. Uçtan uca test ve kademeli yayın kontrolü birbirini tamamlar.

10. Claude’un son teslim kontrolü

Çalışan giriş rotalarını, uygulanan veri tabanı migrasyonlarını, çalıştırılan testleri ve kanıtlarını, denenemeyen koşulları, prova URL’sini (yayın yetkisi verildiyse), üretime geçme/geri dönme adımlarını ve operatörün başlatma/açıklama sırasını bir README’de teslim et. Hiçbir gerçek anahtarı repo, ekran görüntüsü, yapılandırma örneği veya log içine yazma. Canlıya çıkış Celal’in ayrı kararıdır.