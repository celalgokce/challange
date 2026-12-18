// Sahne ekranı: salt okunur, yalnız herkese açık uçları kullanır.
import { $, ServerClock, request, fmtRemaining, showOnly, cleanCode, renderTop10, renderEvidence, buildOption, ROOM_CODE_RE } from "/common.js";

const views = {
  lobby: $("vLobby"), countdown: $("vCountdown"), question: $("vQuestion"),
  finished: $("vFinished"), top: $("vTop"), error: $("vError"),
};
const clock = new ServerClock();
const code = cleanCode(new URLSearchParams(location.search).get("code"));
let state = null;
let shownQ = null;
let topShown = false;
let failures = 0;
let lastCountAt = 0;

$("fsBtn").addEventListener("click", () => document.documentElement.requestFullscreen?.().catch(() => {}));
document.addEventListener("fullscreenchange", () => { $("fsBtn").hidden = !!document.fullscreenElement; });

function render() {
  if (!state) return;
  const phase = state.phase;
  if (phase === "lobby") return showOnly(views, "lobby");
  if (phase === "countdown") { showOnly(views, "countdown"); return tick(); }
  if (phase === "finished") {
    if (!state.published) return showOnly(views, "finished");
    if (!topShown) { renderTop10($("topList"), state.top10); topShown = true; }
    return showOnly(views, "top");
  }
  if (state.questionIndex !== shownQ) {
    const q = state.question;
    shownQ = state.questionIndex;
    $("qProgress").textContent = `${shownQ + 1} / ${state.total}`;
    $("qBadge").textContent = `${q.selectCount} şık seç`;
    $("qBadge").classList.toggle("badge-multi", q.selectCount > 1);
    $("qStory").textContent = q.story;
    $("qText").textContent = q.text;
        renderEvidence($("qEvidence"), q.evidence);
    $("qOpts").replaceChildren(...q.options.map((o) => buildOption(o)));
  }
  showOnly(views, "question");
  tick();
}

function tick() {
  if (!state) return;
  if (state.phase === "countdown") $("countNum").textContent = fmtRemaining(state.startAt - clock.now());
  if (state.phase === "question") {
    const left = state.closesAt - clock.now();
    $("qTimer").textContent = fmtRemaining(left);
    $("qTimer").classList.toggle("urgent", left <= 10000);
  }
}

async function poll() {
  let delay = 1000;
  try {
    const r = await request("GET", `/api/rooms/${code}/state`);
    if (r.status === 404) {
      $("errText").textContent = "Oda bulunamadı.";
      return showOnly(views, "error");
    }
    if (r.status !== 200) throw new Error("state");
    clock.sample(r.data.serverNow, r.t0, r.t1);
    state = r.data;
    failures = 0;
    $("warn").hidden = true;
    if (state.phase === "lobby" && performance.now() - lastCountAt > 2000) {
      lastCountAt = performance.now();
      const c = await request("GET", `/api/rooms/${code}/count`);
      if (c.status === 200) $("count").textContent = String(c.data.playerCount);
    }
    render();
    if (state.published) delay = 15000;
    else if (state.phase === "finished") delay = 2000;
    // Soru sınırında bir sonraki soruyu gecikmesiz al.
    const edge = state.closesAt ?? state.opensAt;
    if (edge && edge > clock.now()) delay = Math.min(delay, edge - clock.now() + 50);
  } catch {
    if (++failures >= 3) $("warn").hidden = false;
  }
  setTimeout(poll, Math.max(250, delay));
}

if (ROOM_CODE_RE.test(code)) {
  $("qr").src = `/api/rooms/${code}/qr.svg`;
  $("roomCode").textContent = code;
  $("joinUrl").textContent = `${location.host}/join`;
  document.addEventListener("visibilitychange", () => { if (!document.hidden) clock.reset(); });
  setInterval(tick, 100);
  poll();
} else {
  $("errText").textContent = "Oda kodu eksik. Adres: /screen?code=ODAKODU";
  showOnly(views, "error");
}
