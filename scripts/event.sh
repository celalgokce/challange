#!/usr/bin/env bash
# Etkinlik modu: laptop + Cloudflare Quick Tunnel.
#   scripts/event.sh            → tünel + sunucu
#   NO_TUNNEL=1 scripts/event.sh → tünelsiz (yalnız aynı ağdaki cihazlar; LAN testi)
#
# - Sunucu caffeinate altında çalışır (laptop uyumaz), çökerse otomatik yeniden başlar
#   ve data/journal.jsonl dosyasından kaldığı yerden devam eder.
# - cloudflared ayrı süreçtir ve BİLEREK yeniden başlatılmaz: yeni tünel = yeni adres = geçersiz QR.
set -u
cd "$(dirname "$0")/.."

if [ -z "${YD_CAFFEINATED:-}" ] && command -v caffeinate >/dev/null 2>&1; then
  YD_CAFFEINATED=1 exec caffeinate -dims "$0" "$@"
fi

PORT=8080
ENV_FILE=.env.event
TUNNEL_LOG=data/cloudflared.log
SERVER_LOG=data/server.log
RED=$'\033[1;37;41m'; GREEN=$'\033[1;32m'; BOLD=$'\033[1m'; OFF=$'\033[0m'
mkdir -p data

big_warning() {
  printf '\n%s%s%s\n' "$RED" "############################################################" "$OFF"
  for line in "$@"; do printf '%s  %-56s  %s\n' "$RED" "$line" "$OFF"; done
  printf '%s%s%s\n\a' "$RED" "############################################################" "$OFF"
}

if [ -z "${NO_TUNNEL:-}" ] && ! command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared bulunamadı. Kurulum: brew install cloudflared"
  exit 1
fi
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT dolu. Önce çalışan sunucuyu kapatın (ikinci süreç aynı journal'ı bozar)."
  exit 1
fi

# Anahtarlar ilk çalıştırmada üretilir, ekrana yazdırılmaz; yeniden başlatmalarda aynı kalır
# (operatör çerezi geçerliliğini korur).
if [ ! -f "$ENV_FILE" ]; then
  ( umask 077
    { printf 'HOST_KEY=%s\n' "$(openssl rand -hex 24)"
      printf 'SESSION_SECRET=%s\n' "$(openssl rand -hex 48)"; } > "$ENV_FILE" )
  echo "$ENV_FILE oluşturuldu (anahtarlar bu dosyada; paylaşmayın)."
fi

echo "Derleniyor…"
npm run build --silent || { echo "Derleme başarısız."; exit 1; }

CF_PID=""; LOOP_PID=""; STOPPING=0
cleanup() {
  STOPPING=1
  [ -n "$LOOP_PID" ] && kill "$LOOP_PID" 2>/dev/null
  pkill -f "node --env-file=$ENV_FILE dist/server.js" 2>/dev/null
  [ -n "$CF_PID" ] && kill "$CF_PID" 2>/dev/null
  echo; echo "Durduruldu. Durum $PWD/data/journal.jsonl dosyasında; yeniden başlatınca geri yüklenir."
  exit 0
}
trap cleanup INT TERM

PUBLIC_URL=""
if [ -z "${NO_TUNNEL:-}" ]; then
  : > "$TUNNEL_LOG"
  cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" > "$TUNNEL_LOG" 2>&1 &
  CF_PID=$!
  echo "Tünel açılıyor…"
  for _ in $(seq 1 60); do
    PUBLIC_URL=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -1)
    [ -n "$PUBLIC_URL" ] && break
    kill -0 "$CF_PID" 2>/dev/null || break
    sleep 0.5
  done
  if [ -z "$PUBLIC_URL" ]; then
    big_warning "TÜNEL AÇILAMADI" "Ayrıntı: $TUNNEL_LOG" "İnternet bağlantısını kontrol edip yeniden deneyin."
    kill "$CF_PID" 2>/dev/null
    exit 1
  fi
  # Adres DNS'e yayılmadan açılırsa bu laptop "bulunamadı" yanıtını önbelleğe alır ve
  # dakikalarca açamaz. Sistem önbelleğine dokunmadan (1.1.1.1'e sorarak) yayılmayı bekle.
  if command -v dig >/dev/null 2>&1; then
    echo "Adresin DNS'e yayılması bekleniyor…"
    for _ in $(seq 1 30); do
      [ -n "$(dig +short +time=2 +tries=1 "${PUBLIC_URL#https://}" @1.1.1.1 2>/dev/null)" ] && break
      sleep 1
    done
    sleep 2
  fi
fi

# Sunucu döngüsü: çökerse 1 sn sonra yeniden başlat (journal'dan döner).
(
  trap 'exit 0' TERM
  while true; do
    NODE_ENV=production STORE=memory PORT=$PORT PUBLIC_BASE_URL="$PUBLIC_URL" \
      node --env-file="$ENV_FILE" dist/server.js >> "$SERVER_LOG" 2>&1
    code=$?
    printf '\n%s[%s] SUNUCU DURDU (kod %s). 1 sn sonra yeniden başlatılıyor; durum journal’dan dönecek.%s\n\a' \
      "$RED" "$(date +%H:%M:%S)" "$code" "$OFF"
    sleep 1
  done
) &
LOOP_PID=$!

for _ in $(seq 1 40); do
  curl -fsS "http://localhost:$PORT/healthz" >/dev/null 2>&1 && break
  sleep 0.25
done
if ! curl -fsS "http://localhost:$PORT/healthz" >/dev/null 2>&1; then
  big_warning "SUNUCU AÇILMADI" "Ayrıntı: $SERVER_LOG"
  cleanup
fi

if command -v pbcopy >/dev/null 2>&1; then
  grep '^HOST_KEY=' "$ENV_FILE" | cut -d= -f2- | tr -d '\n' | pbcopy
  KEY_NOTE="Operatör anahtarı panoya kopyalandı (ekrana yazdırılmadı)."
else
  KEY_NOTE="Operatör anahtarı: $ENV_FILE dosyasındaki HOST_KEY."
fi

echo
if [ -n "$PUBLIC_URL" ]; then
  printf '%s  Katılım adresi : %s%s\n' "$GREEN" "$PUBLIC_URL" "$OFF"
  printf '%s  Operatör       : %s/host%s\n' "$BOLD" "$PUBLIC_URL" "$OFF"
else
  printf '%s  TÜNELSİZ MOD: yalnız aynı ağdaki cihazlar bağlanabilir.%s\n' "$BOLD" "$OFF"
  printf '  Operatör       : http://localhost:%s/host\n' "$PORT"
fi
echo "  $KEY_NOTE"
echo "  Sunucu logu    : $SERVER_LOG"
echo "  Kapatmak için  : Ctrl+C  (yarışma sırasında KAPATMAYIN)"
echo

if [ -n "$CF_PID" ]; then
  wait "$CF_PID"
  [ "$STOPPING" = 1 ] && exit 0
  while true; do
    big_warning "TÜNEL KOPTU — cloudflared durdu" \
      "Telefonlar sunucuya ULAŞAMIYOR. Sunucu ve skorlar duruyor." \
      "Otomatik yeniden başlatılmadı: yeni tünel = yeni adres." \
      "Karar: Ctrl+C, sonra scripts/event.sh ve YENİ QR'ı gösterin." \
      "Oyuncular aynı tarayıcıda yeni adresten yeniden katılamaz;" \
      "oda lobideyse yeni adresle devam, değilse yeni oda açın."
    sleep 10
  done
else
  wait "$LOOP_PID"
fi
