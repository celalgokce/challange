#!/usr/bin/env node
// Yük testi — YALNIZ PROVA ODASINA karşı çalışır.
//
//   HOST_KEY=... node scripts/load.mjs <baseUrl> <roomCode> <n>
//
// Betik operatör anahtarıyla giriş yapıp odanın gerçekten prova odası ve lobide olduğunu
// doğrular (canlı odaya sahte oyuncu sokmamak için), n sanal oyuncuyu katar, yarışmayı başlatır,
// gerçek istemci gibi yoklama yapar ve her soruda cevap piki üretir.
// Çıktı: uç bazında p50/p95/p99 gecikme ve hata oranı. Hedef: hata %0, p95 < 300 ms.

const [baseArg, codeArg, nArg] = process.argv.slice(2);
const HOST_KEY = process.env.HOST_KEY;
if (!baseArg || !codeArg || !nArg || !HOST_KEY) {
  console.error("Kullanım: HOST_KEY=... node scripts/load.mjs <baseUrl> <roomCode> <n>");
  process.exit(2);
}
const base = new URL(baseArg).origin;
const code = codeArg.toUpperCase();
const N = Number(nArg);
if (!Number.isInteger(N) || N < 1 || N > 2000) {
  console.error("n 1–2000 arasında tam sayı olmalı");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const stats = new Map(); // uç → {lat: number[], errors: number}

function record(name, ms, ok) {
  let s = stats.get(name);
  if (!s) stats.set(name, (s = { lat: [], errors: 0 }));
  s.lat.push(ms);
  if (!ok) s.errors++;
}

async function call(name, method, path, { body, headers = {}, okStatuses = [200] } = {}) {
  const t0 = performance.now();
  try {
    const res = await fetch(base + path, {
      method,
      headers: body ? { "Content-Type": "application/json", ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    const ms = performance.now() - t0;
    const ok = okStatuses.includes(res.status);
    if (name) record(name, ms, ok);
    let data = null;
    try { data = JSON.parse(text); } catch { /* gövde JSON değil */ }
    return { status: res.status, data, res, ok };
  } catch (e) {
    if (name) record(name, performance.now() - t0, false);
    return { status: 0, data: null, res: null, ok: false, error: e };
  }
}

// ---------- operatör: doğrula ----------
const login = await call(null, "POST", "/api/host/session", { body: { key: HOST_KEY }, headers: { Origin: base } });
if (login.status !== 200) {
  console.error(`Operatör girişi başarısız (HTTP ${login.status}).`);
  process.exit(2);
}
const hostCookie = login.res.headers.getSetCookie()[0].split(";")[0];
const hostHeaders = { Cookie: hostCookie, Origin: base };
const room = await call(null, "GET", `/api/host/rooms/${code}/state`, { headers: { Cookie: hostCookie } });
if (room.status !== 200) {
  console.error(`Oda okunamadı (HTTP ${room.status}).`);
  process.exit(2);
}
if (room.data.kind !== "rehearsal") {
  console.error("RET: Bu oda prova odası değil. Yük testi yalnız prova odasına karşı çalışır.");
  process.exit(2);
}
if (room.data.phase !== "lobby") {
  console.error("RET: Oda lobide değil. Yeni bir prova odası oluşturun.");
  process.exit(2);
}
const QMS = room.data.questionMs;
console.log(`Oda ${code} (prova, soru ${QMS / 1000} sn). ${N} sanal oyuncu katılıyor…`);

// ---------- oyuncular ----------
const run = Math.random().toString(36).slice(2, 6);
const players = [];
{
  let next = 0;
  const worker = async () => {
    while (next < N) {
      const i = next++;
      const r = await call("join", "POST", `/api/rooms/${code}/join`, {
        body: { nickname: `yuk-${run}-${String(i).padStart(4, "0")}` },
        okStatuses: [201],
      });
      if (r.ok) players.push({ token: r.data.token, answered: -1, sent: 0, recorded: 0 });
    }
  };
  await Promise.all(Array.from({ length: Math.min(30, N) }, worker));
}
console.log(`${players.length}/${N} oyuncu katıldı.`);
if (players.length === 0) process.exit(1);

let finished = 0;

async function playerLoop(p) {
  await sleep(rand(0, 2500)); // yoklamaları zamana yay
  let offset = 0;
  for (;;) {
    const t0 = performance.now();
    const r = await call("state", "GET", `/api/rooms/${code}/state`);
    let delay = rand(2000, 3000);
    if (r.ok) {
      const s = r.data;
      offset = s.serverNow - (performance.timeOrigin + (t0 + performance.now()) / 2);
      const now = performance.timeOrigin + performance.now() + offset;
      if (s.phase === "finished") break;
      if (s.phase === "question" && p.answered !== s.questionIndex) {
        p.answered = s.questionIndex;
        // Gerçek istemci gibi: soru değişince kapanan sorunun kişisel sonucu için /me.
        call("me", "GET", `/api/rooms/${code}/me`, { headers: { "X-Player-Token": p.token } });
        const left = s.closesAt - now;
        // Cevap piki: oyuncuların çoğu ilk saniyelerde, kalanı süreye yayılarak yanıtlar.
        const think = Math.random() < 0.6 ? rand(300, 2500) : rand(2500, Math.max(2600, left - 1500));
        if (think < left - 500) {
          const ids = s.question.options.map((o) => o.id).sort(() => Math.random() - 0.5);
          const body = { questionIndex: s.questionIndex, choices: ids.slice(0, s.question.selectCount) };
          setTimeout(async () => {
            p.sent++;
            const a = await call("answer", "POST", `/api/rooms/${code}/answer`, {
              body, headers: { "X-Player-Token": p.token },
            });
            if (a.ok && a.data.status === "recorded") p.recorded++;
          }, think);
        }
      }
      // Gerçek istemci gibi: kapanışa 1,5 sn kala ve açılışta hemen eşitle.
      const edge = s.closesAt ?? s.opensAt;
      for (const t of [s.closesAt ? s.closesAt - 1500 : null, edge ? edge + rand(60, 360) : null]) {
        if (t && t > now) delay = Math.min(delay, t - now);
      }
    } else {
      delay = 1500;
    }
    await sleep(Math.max(400, delay));
  }
  // Bitişte bir kez /me (yeniden bağlanma yolu).
  await call("me", "GET", `/api/rooms/${code}/me`, { headers: { "X-Player-Token": p.token } });
  finished++;
}

const loops = players.map(playerLoop);

// ---------- başlat ----------
const start = await call(null, "POST", `/api/host/rooms/${code}/start`, { body: { confirm: code }, headers: hostHeaders });
if (start.status !== 200) {
  console.error(`Başlatılamadı (HTTP ${start.status}).`);
  process.exit(1);
}
const totalMs = 10_000 + 20 * QMS;
console.log(`Başlatıldı. Yaklaşık ${Math.round(totalMs / 1000)} sn sürecek…`);

// Operatör ekranı da yoklar (count() sorguları dahil).
const hostPoll = setInterval(() => {
  call("host-state", "GET", `/api/host/rooms/${code}/state`, { headers: { Cookie: hostCookie } });
}, 2000);
const progress = setInterval(() => {
  const total = [...stats.values()].reduce((a, s) => a + s.lat.length, 0);
  process.stdout.write(`\r  istek: ${total}  biten oyuncu: ${finished}/${players.length}   `);
}, 1000);

await Promise.all(loops);
clearInterval(hostPoll);
clearInterval(progress);
await sleep(3000); // yoldaki yanıtlar

// ---------- rapor ----------
const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const f = (n) => n.toFixed(1).padStart(8);
console.log("\n\nuç            istek    hata      p50      p95      p99  (ms)");
const all = { lat: [], errors: 0 };
for (const [name, s] of [...stats.entries()].sort()) {
  all.lat.push(...s.lat);
  all.errors += s.errors;
  console.log(
    `${name.padEnd(12)} ${String(s.lat.length).padStart(6)} ${String(s.errors).padStart(7)} ${f(pct(s.lat, 50))} ${f(pct(s.lat, 95))} ${f(pct(s.lat, 99))}`,
  );
}
const errRate = all.lat.length ? (100 * all.errors) / all.lat.length : 100;
console.log(
  `${"TOPLAM".padEnd(12)} ${String(all.lat.length).padStart(6)} ${String(all.errors).padStart(7)} ${f(pct(all.lat, 50))} ${f(pct(all.lat, 95))} ${f(pct(all.lat, 99))}`,
);
const sent = players.reduce((a, p) => a + p.sent, 0);
const recorded = players.reduce((a, p) => a + p.recorded, 0);
console.log(`\nGönderilen yanıt: ${sent}, "recorded" dönen: ${recorded}`);
console.log(`Hata oranı: %${errRate.toFixed(3)}   p95: ${pct(all.lat, 95).toFixed(1)} ms`);

const pass = players.length === N && all.errors === 0 && pct(all.lat, 95) < 300 && sent === recorded;
console.log(pass ? "SONUÇ: GEÇTİ (hata %0, p95 < 300 ms)" : "SONUÇ: KALDI");
process.exit(pass ? 0 : 1);
