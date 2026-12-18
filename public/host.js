// Operatör ekranı. Düğmeleri gizlemek güvenlik değildir: her uç sunucuda çerezle doğrulanır.
import { $, ServerClock, request, fmtRemaining, cleanCode, ROOM_CODE_RE } from "/common.js";

const API = "/api/host";
const clock = new ServerClock();
const PHASE_TR = { lobby: "Lobi", countdown: "Geri sayım", question: "Yarışma sürüyor", finished: "Bitti" };
let code = null;
let st = null;
let pollTimer = null;
let resultsFor = null;

const mem = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* yoksay */ } },
};

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = !msg;
}

function showLogin() {
  clearTimeout(pollTimer);
  $("vLogin").hidden = false;
  $("vDash").hidden = true;
  $("logoutBtn").hidden = true;
}

async function call(method, path, body) {
  const r = await request(method, API + path, body);
  if (r.status === 401) {
    showLogin();
    throw new Error("unauthorized");
  }
  return r;
}

// ---------- giriş ----------

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  showError($("loginError"), "");
  try {
    const r = await request("POST", `${API}/session`, { key: $("key").value });
    $("key").value = "";
    if (r.status === 200) return boot();
    showError($("loginError"), r.status === 429 ? "Çok fazla hatalı deneme. Bir dakika bekleyin." : "Anahtar hatalı.");
  } catch {
    showError($("loginError"), "Bağlantı kurulamadı.");
  }
});

$("logoutBtn").addEventListener("click", async () => {
  try { await request("POST", `${API}/logout`, {}); } catch { /* yoksay */ }
  showLogin();
});

// ---------- odalar ----------

async function loadRooms() {
  const r = await call("GET", "/rooms");
  if (r.status !== 200) return [];
  const list = $("roomList");
  list.replaceChildren();
  for (const room of r.data.rooms) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-ghost btn-sm";
    const when = new Date(room.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    btn.textContent = `${room.code} · ${room.kind === "live" ? "Canlı" : "Prova"} · ${PHASE_TR[room.phase]}${room.published ? " · yayında" : ""} · ${when}`;
    btn.addEventListener("click", () => selectRoom(room.code));
    li.append(btn);
    list.append(li);
  }
  return r.data.rooms;
}

async function createRoom(kind) {
  showError($("dashError"), "");
  try {
    const r = await call("POST", "/rooms", { kind });
    if (r.status === 201) {
      await selectRoom(r.data.code);
      loadRooms();
    } else {
      showError($("dashError"), "Oda oluşturulamadı.");
    }
  } catch { /* 401 ya da ağ */ }
}
$("newLive").addEventListener("click", () => createRoom("live"));
$("newRehearsal").addEventListener("click", () => createRoom("rehearsal"));

async function selectRoom(c) {
  code = c;
  st = null;
  resultsFor = null;
  mem.set("yd_op_room", c);
  $("roomCard").hidden = false;
  $("roomCode").textContent = c;
  $("qr").src = `/api/rooms/${c}/qr.svg`;
  $("resultTable").hidden = true;
  await poll();
}

$("openScreen").addEventListener("click", () => {
  if (code) window.open(`/screen?code=${code}`, "yd_screen", "noopener");
});

// ---------- durum ----------

async function poll() {
  clearTimeout(pollTimer);
  if (!code) return;
  const asked = code;
  try {
    const r = await call("GET", `/rooms/${asked}/state`);
    if (asked !== code) return;
    if (r.status === 200) {
      clock.sample(r.data.serverNow, r.t0, r.t1);
      const phaseChanged = st && st.phase !== r.data.phase;
      st = r.data;
      $("offline").hidden = true;
      if (phaseChanged) loadRooms().catch(() => {});
      render();
    } else if (r.status === 404) {
      $("roomCard").hidden = true;
      code = null;
      return;
    } else {
      throw new Error("state");
    }
  } catch (e) {
    if (e.message === "unauthorized") return;
    $("offline").hidden = false;
  }
  const slow = st && st.phase === "finished" && (st.published || st.aborted);
  pollTimer = setTimeout(poll, slow ? 10000 : 2000);
}

function isLocalAddress(hostname) {
  const h = hostname.replace(/^\[|\]$/g, "");
  if (h.endsWith(".trycloudflare.com")) return false;
  return (
    h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "::1" ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h) || /^fe80:/i.test(h)
  );
}

function fmtUptime(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h} sa ${m} dk` : m ? `${m} dk ${s} sn` : `${s} sn`;
}

function renderSystem() {
  let bad = true;
  try { bad = isLocalAddress(new URL(st.publicBase).hostname); } catch { /* geçersiz adres: uyar */ }
  $("addrBox").hidden = false;
  $("addrBox").classList.toggle("bad", bad);
  $("addrUrl").textContent = st.publicBase;
  $("addrWarn").hidden = !bad;
  $("sysBox").hidden = false;
  $("sysUptime").textContent = fmtUptime(st.system.uptimeSec);
  $("sysJournalBox").hidden = st.system.journalLines === null;
  $("sysJournal").textContent = String(st.system.journalLines ?? "");
  $("sysErr").textContent = String(st.system.errors60s);
  $("sysErrBox").classList.toggle("bad", st.system.errors60s > 0);
}

function render() {
  renderSystem();
  const live = st.kind === "live";
  $("roomKind").textContent = live ? "Canlı oda (soru başına 120 sn)" : "Prova odası (soru başına 10 sn)";
  $("joinLink").textContent = st.joinUrl;
  $("joinLink").href = st.joinUrl;
  $("statPhase").textContent = st.aborted ? "Prova bitirildi" : PHASE_TR[st.phase];
  $("statPlayers").textContent = String(st.playerCount);
  const inQ = st.phase === "question";
  const timed = inQ || st.phase === "countdown";
  $("statQBox").hidden = !inQ;
  $("statAnsBox").hidden = !inQ;
  $("statTimeBox").hidden = !timed;
  if (inQ) {
    $("statQ").textContent = `${st.questionIndex + 1} / ${st.total}`;
    $("statAns").textContent = `${st.answerCount} / ${st.playerCount}`;
  }
  $("startBtn").hidden = st.phase !== "lobby";
  $("endRehearsalBtn").hidden = live || st.phase === "finished";

  const fin = st.phase === "finished";
  $("finBox").hidden = !fin;
  if (fin) {
    const ready = st.canPublish || st.published;
    $("finNote").textContent = st.aborted
      ? "Prova erken bitirildi; sonuç üretilmez."
      : st.published
        ? "İlk 10 yayında. Sahne ekranı ve telefonlar sonucu gösteriyor."
        : ready
          ? "Yarışma tamamlandı. Sonuçlar yalnız bu ekranda; sahnede henüz görünmüyor."
          : "Son yanıtlar işleniyor…";
    $("publishBtn").hidden = !st.canPublish || st.published;
    $("csvLink").hidden = !st.canPublish;
    $("csvLink").href = `${API}/rooms/${st.code}/export.csv`;
    $("csvLink").setAttribute("download", `sonuclar-${st.code}.csv`);
    if (st.results && resultsFor !== st.code) {
      resultsFor = st.code;
      const body = $("resultBody");
      body.replaceChildren();
      for (const row of st.results) {
        const tr = document.createElement("tr");
        for (const v of [row.rank, row.nickname, row.points.toLocaleString("tr-TR"), row.correctCount]) {
          const td = document.createElement("td");
          td.textContent = String(v);
          tr.append(td);
        }
        body.append(tr);
      }
      $("resultTable").hidden = false;
    }
  }
  tick();
}

function tick() {
  if (!st) return;
  const target = st.phase === "countdown" ? st.startAt : st.phase === "question" ? st.closesAt : null;
  if (target !== null) $("statTime").textContent = fmtRemaining(target - clock.now());
}
setInterval(tick, 200);

// ---------- başlat ----------

function startGate() {
  $("startConfirm").disabled = !($("startCheck").checked && cleanCode($("startCode").value) === code);
}
$("startBtn").addEventListener("click", () => {
  $("startCheck").checked = false;
  $("startCode").value = "";
  $("startDlgPlayers").textContent = String(st?.playerCount ?? 0);
  showError($("startError"), "");
  startGate();
  $("startDlg").showModal();
});
$("startCheck").addEventListener("change", startGate);
$("startCode").addEventListener("input", (e) => { e.target.value = cleanCode(e.target.value); startGate(); });
$("startCancel").addEventListener("click", () => $("startDlg").close());
$("startForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("startConfirm").disabled = true;
  try {
    const r = await call("POST", `/rooms/${code}/start`, { confirm: cleanCode($("startCode").value) });
    if (r.status === 200) {
      $("startDlg").close();
      return poll();
    }
    showError($("startError"), r.status === 409 ? "Oda lobide değil; başlatılamaz." : "Başlatılamadı.");
  } catch {
    showError($("startError"), "Bağlantı sorunu. Tekrar deneyin; başlatma iki kez işlenmez.");
  }
  startGate();
});

$("endRehearsalBtn").addEventListener("click", async () => {
  $("endRehearsalBtn").disabled = true;
  try { await call("POST", `/rooms/${code}/end-rehearsal`, {}); } catch { /* yoksay */ }
  $("endRehearsalBtn").disabled = false;
  poll();
});

// ---------- yayın ----------

$("publishBtn").addEventListener("click", () => {
  $("pubCheck").checked = false;
  $("pubConfirm").disabled = true;
  showError($("pubError"), "");
  $("pubDlg").showModal();
});
$("pubCheck").addEventListener("change", () => { $("pubConfirm").disabled = !$("pubCheck").checked; });
$("pubCancel").addEventListener("click", () => $("pubDlg").close());
$("pubForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("pubConfirm").disabled = true;
  try {
    const r = await call("POST", `/rooms/${code}/publish`, {});
    if (r.status === 200) {
      $("pubDlg").close();
      return poll();
    }
    showError($("pubError"), "Yayınlanamadı. Yarışma bitmiş olmalı.");
  } catch {
    showError($("pubError"), "Bağlantı sorunu. Tekrar deneyin; yayın iki kez işlenmez.");
  }
  $("pubConfirm").disabled = !$("pubCheck").checked;
});

// ---------- açılış: çerez geçerliyse oturum ve son oda geri gelir ----------

async function boot() {
  let rooms;
  try {
    rooms = await loadRooms();
  } catch (e) {
    if (e.message !== "unauthorized") {
      $("offline").hidden = false;
      setTimeout(boot, 2000);
    }
    return;
  }
  $("offline").hidden = true;
  $("vLogin").hidden = true;
  $("vDash").hidden = false;
  $("logoutBtn").hidden = false;
  const last = mem.get("yd_op_room");
  if (last && ROOM_CODE_RE.test(last) && rooms.some((r) => r.code === last)) selectRoom(last);
}
boot();
