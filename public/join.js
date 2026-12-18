import { $, ServerClock, request, fmtRemaining, showOnly, cleanCode, renderTop10, renderEvidence, buildOption, ROOM_CODE_RE } from "/common.js";

const views = {
  join: $("vJoin"), lobby: $("vLobby"), countdown: $("vCountdown"), question: $("vQuestion"), finished: $("vFinished"),
};
const clock = new ServerClock();
const NICK_RE = /^[A-Za-zÇĞİÖŞÜçğıöşü0-9 _-]{2,24}$/;

let code = cleanCode(new URLSearchParams(location.search).get("code"));
let token = null;
let nickname = null;
let joined = false;
let state = null;
let online = true;
let needRestore = true; // açılışta ve her bağlantı kopmasından sonra /me ile eşitle
let restored = null; // {questionIndex, choices}
let shownQ = null;
let selected = new Set();
let recorded = null;
let sending = false;
let note = "";
let pollTimer = null;
let syncing = false;
let feedback = null; // kapanmış sorular için kişisel sonuç (sunucudan)
let phaseKey = null;
let sessionEpoch = 0; // her başarılı katılımda artar; eski /me yanıtları yeni oturumu ezemez

const mem = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* özel mod */ } },
};
const authHeaders = () => (token ? { "X-Player-Token": token } : {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setOnline(v) {
  online = v;
  $("offline").hidden = v;
}

// ---------- katılım ----------

$("code").value = code;
$("code").addEventListener("input", (e) => { e.target.value = cleanCode(e.target.value); });

function joinError(msg) {
  $("joinError").textContent = msg;
  $("joinError").hidden = !msg;
}

$("joinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const c = cleanCode($("code").value);
  const nick = $("nick").value.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!ROOM_CODE_RE.test(c)) return joinError("Oda kodu 6 karakter olmalı.");
  if (!NICK_RE.test(nick)) return joinError("Takma ad 2–24 karakter olmalı: harf, rakam, boşluk, _ ve -.");
  joinError("");
  if (c !== code) {
    code = c;
    token = mem.get(`yd_tok_${code}`);
    history.replaceState(null, "", `/join?code=${code}`);
  }
  $("joinBtn").disabled = true;
  try {
    const r = await request("POST", `/api/rooms/${code}/join`, { nickname: nick }, authHeaders());
    if (r.status === 200 || r.status === 201) {
      sessionEpoch++;
      token = r.data.token;
      nickname = r.data.nickname;
      joined = true;
      mem.set(`yd_tok_${code}`, token);
      needRestore = true; // sunucudaki kayıtla (varsa mevcut seçimle) eşitle
      sync();
    } else if (r.status === 409 && r.data?.error === "nickname_taken") {
      joinError("Bu takma ad alınmış, başka bir ad dene.");
    } else if (r.status === 409) {
      joinError("Yarışma başladı; yeni katılım kapalı.");
    } else if (r.status === 404) {
      joinError("Bu kodla bir oda bulunamadı.");
    } else if (r.status === 400) {
      joinError("Takma ad geçersiz.");
    } else {
      joinError("Katılım başarısız, tekrar dene.");
    }
  } catch {
    joinError("Bağlantı kurulamadı, tekrar dene.");
  } finally {
    $("joinBtn").disabled = false;
    render();
  }
});

// ---------- sunucuyla eşitleme ----------

async function restore() {
  const epoch = sessionEpoch;
  const r = await request("GET", `/api/rooms/${code}/me`, undefined, authHeaders());
  // İstek yoldayken kullanıcı katıldıysa bu yanıt eski oturuma aittir; yok say, yeniden sor.
  if (epoch !== sessionEpoch) return;
  if (r.status === 200) {
    joined = true;
    nickname = r.data.nickname;
    feedback = r.data.feedback ?? null;
    restored = r.data.choices ? { questionIndex: r.data.questionIndex, choices: r.data.choices } : null;
    needRestore = false;
  } else if (r.status === 401) {
    joined = false;
    needRestore = false;
  } else if (r.status !== 404) {
    throw new Error("me");
  }
}

async function sync() {
  clearTimeout(pollTimer);
  if (!ROOM_CODE_RE.test(code) || syncing) return;
  syncing = true;
  let missing = false;
  try {
    const r = await request("GET", `/api/rooms/${code}/state`);
    if (r.status === 404) {
      missing = true;
    } else if (r.status !== 200) {
      throw new Error("state");
    } else {
      clock.sample(r.data.serverNow, r.t0, r.t1);
      state = r.data;
      // Soru değişince bir kez /me: kapanan sorunun sonucu gelir.
      const key = `${state.phase}:${state.questionIndex}`;
      if (key !== phaseKey) {
        if (phaseKey !== null && joined) needRestore = true;
        phaseKey = key;
      }
      if (needRestore) await restore();
    }
    setOnline(true);
  } catch {
    setOnline(false);
    needRestore = true;
  }
  syncing = false;
  if (missing) {
    state = null;
    joined = false;
    joinError("Bu kodla bir oda bulunamadı.");
    render();
    return; // geçersiz kodda yoklama durur; form yeniden gönderilince başlar
  }
  render();
  schedule();
}

function schedule() {
  clearTimeout(pollTimer);
  let delay;
  if (!online) delay = 1500;
  else if (document.hidden) delay = 10000;
  else if (state?.phase === "finished") delay = state.published ? 30000 : 5000 + Math.random() * 2000;
  else delay = 2000 + Math.random() * 1000;
  if (online && state && clock.ready) {
    const now = clock.now();
    // Kapanışa 1,5 sn kala ve bir sonraki açılışta (sürü etkisine karşı küçük serpme ile) hemen eşitle.
    const edge = state.closesAt ?? state.opensAt;
    const targets = [];
    if (state.closesAt) targets.push(state.closesAt - 1500);
    if (edge) targets.push(edge + 60 + Math.random() * 300);
    for (const t of targets) if (t > now) delay = Math.min(delay, t - now);
  }
  pollTimer = setTimeout(sync, Math.max(400, delay));
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    clock.reset();
    sync();
  }
});
window.addEventListener("online", () => sync());

// ---------- ekran ----------

const VERDICT_TR = new Map([["correct", "Doğru ✓"], ["wrong", "Yanlış ✗"], ["none", "Yanıt yok –"]]);

function renderFeedback(el, finished) {
  const fb = feedback;
  el.hidden = !fb;
  if (!fb) return;
  el.className = `fb fb-${fb.last}`;
  const head = finished && fb.closedCount === state.total ? "Son soru" : `Soru ${fb.lastIndex + 1}`;
  el.textContent = `${head}: ${VERDICT_TR.get(fb.last)} · Şu ana kadar ${fb.correctCount} / ${fb.closedCount} doğru`;
}

function render() {
  const phase = state?.phase;
  $("barNick").textContent = joined && nickname ? nickname : "";
  if (!joined) {
    showOnly(views, "join");
    if (state && phase !== "lobby" && !$("joinError").textContent) joinError("Yarışma başladı; yeni katılım kapalı.");
    return;
  }
  if (!state || phase === "lobby") {
    $("lobbyNick").textContent = nickname ?? "";
    return showOnly(views, "lobby");
  }
  if (phase === "countdown") {
    showOnly(views, "countdown");
    return tick();
  }
  if (phase === "finished") {
    shownQ = null;
    const pub = state.published;
    $("finTitle").textContent = pub ? "İlk 10" : "Yarışma tamamlandı.";
    $("finMsg").hidden = pub;
    $("finTop").hidden = !pub;
    renderFeedback($("fbFin"), true);
    if (pub) renderTop10($("finTop"), state.top10);
    return showOnly(views, "finished");
  }
  if (state.questionIndex !== shownQ) buildQuestion();
  if (restored && restored.questionIndex === shownQ) {
    recorded = restored.choices;
    selected = new Set(recorded);
  }
  restored = null;
  // Şerit yalnız bir önceki sorunun sonucunu gösterir; eski veri kalmışsa gizle.
  if (feedback && feedback.closedCount !== shownQ) $("fbQ").hidden = true;
  else renderFeedback($("fbQ"), false);
  showOnly(views, "question");
  tick();
}

function buildQuestion() {
  const q = state.question;
  shownQ = state.questionIndex;
  selected = new Set(); // yeni soruda seçimler temizlenir
  recorded = null;
  sending = false;
  note = "";
  $("qProgress").textContent = `${shownQ + 1} / ${state.total}`;
  $("qBadge").textContent = `${q.selectCount} şık seç`;
  $("qBadge").classList.toggle("badge-multi", q.selectCount > 1);
  $("qStory").textContent = q.story;
  $("qText").textContent = q.text;
    renderEvidence($("qEvidence"), q.evidence);
  const box = $("qOpts");
  box.replaceChildren();
  box.setAttribute("role", q.selectCount > 1 ? "group" : "radiogroup");
  for (const opt of q.options) {
    const btn = buildOption(opt, "button");
    btn.type = "button";
    btn.setAttribute("role", q.selectCount > 1 ? "checkbox" : "radio");
    btn.addEventListener("click", () => pick(opt.id));
    box.append(btn);
  }
  window.scrollTo(0, 0);
}

function timeUp() {
  return !state || state.phase !== "question" || clock.now() >= state.closesAt;
}

function pick(id) {
  if (recorded || sending || timeUp()) return;
  const need = state.question.selectCount;
  note = "";
  if (need === 1) selected = new Set([id]);
  else if (selected.has(id)) selected.delete(id);
  else if (selected.size < need) selected.add(id);
  else note = `En fazla ${need} şık seçebilirsin.`; // beklenenden fazla seçim engelli
  tick();
}

$("sendBtn").addEventListener("click", async () => {
  if (recorded || sending || timeUp() || selected.size !== state.question.selectCount) return;
  const qi = shownQ;
  const choices = [...selected];
  sending = true;
  note = "";
  tick();
  let done = false;
  // POST idempotent: bağlantı koparsa aynı yanıt güvenle yeniden gönderilir.
  for (let attempt = 0; attempt < 5 && !done && shownQ === qi; attempt++) {
    try {
      const r = await request("POST", `/api/rooms/${code}/answer`, { questionIndex: qi, choices }, authHeaders());
      if (r.status === 200) {
        if (shownQ === qi) {
          recorded = r.data.choices;
          selected = new Set(recorded);
        }
        done = true;
      } else if (r.status === 409) {
        note = "Süre doldu, yanıt alınamadı.";
        done = true;
      } else if (r.status === 401) {
        joined = false;
        done = true;
      } else if (r.status >= 500) {
        throw new Error("server");
      } else {
        note = "Yanıt gönderilemedi.";
        done = true;
      }
    } catch {
      note = "Bağlantı sorunu, yeniden deneniyor…";
      tick();
      await sleep(600 * (attempt + 1));
    }
  }
  if (shownQ === qi) {
    sending = false;
    if (!done) note = "Yanıt gönderilemedi. Tekrar dene.";
    render();
  }
});

function tick() {
  if (!state || !joined) return;
  if (state.phase === "countdown") {
    $("countNum").textContent = fmtRemaining(state.startAt - clock.now());
    return;
  }
  if (state.phase !== "question" || shownQ === null) return;
  const left = state.closesAt - clock.now();
  const up = left <= 0;
  $("qTimer").textContent = fmtRemaining(left);
  $("qTimer").classList.toggle("urgent", left <= 10000);
  const locked = !!recorded || sending || up;
  for (const btn of $("qOpts").children) {
    const on = selected.has(btn.dataset.id);
    btn.setAttribute("aria-checked", on ? "true" : "false");
    btn.classList.toggle("on", on);
    btn.disabled = locked;
  }
  const need = state.question.selectCount;
  $("sendBtn").disabled = locked || selected.size !== need;
  $("sendBtn").textContent = sending ? "Gönderiliyor…" : "Yanıtı gönder";
  const status = $("qStatus");
  status.classList.toggle("ok", !!recorded);
  if (recorded) status.textContent = "Yanıtın alındı.";
  else if (up) status.textContent = note || "Süre doldu.";
  else if (note) status.textContent = note;
  else if (need > 1) status.textContent = `${selected.size} / ${need} şık seçildi`;
  else status.textContent = "";
}

setInterval(tick, 200);

// ---------- açılış ----------

if (ROOM_CODE_RE.test(code)) {
  token = mem.get(`yd_tok_${code}`);
  sync();
} else {
  render();
}
