// Üç ekranın ortak yardımcıları. Kişisel veri ya da yönetim işlevi içermez.

export const $ = (id) => document.getElementById(id);

export function showOnly(views, name) {
  for (const [key, el] of Object.entries(views)) el.hidden = key !== name;
}

/** Sunucu saatine kilitli saat: ofset serverNow ile ölçülür, performance.now() ile ilerler. */
export class ServerClock {
  constructor() {
    this.samples = [];
    this.offset = null;
  }
  sample(serverNow, t0, t1) {
    this.samples.push({ rtt: t1 - t0, offset: serverNow - (t0 + t1) / 2 });
    if (this.samples.length > 8) this.samples.shift();
    // En düşük gecikmeli ölçüm en güvenilir olandır.
    this.offset = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  }
  /** Sekme uyuduysa eski ölçümler geçersizdir; bir sonraki ölçüm tek başına kullanılır. */
  reset() {
    this.samples = [];
  }
  get ready() {
    return this.offset !== null;
  }
  now() {
    return performance.now() + (this.offset ?? 0);
  }
}

export async function request(method, url, body, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      signal: ctrl.signal,
    });
    const t1 = performance.now();
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data, t0, t1 };
  } finally {
    clearTimeout(timer);
  }
}

/** Kalan süre: 60 sn üstü "1:45", altı "45". */
export function fmtRemaining(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return String(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const ROOM_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export function cleanCode(raw) {
  return (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** İlk 10 listesini güvenli biçimde (textContent) kurar. */
export function renderTop10(listEl, top10) {
  listEl.replaceChildren();
  for (const row of top10 || []) {
    const li = document.createElement("li");
    const rank = document.createElement("span");
    rank.className = "t-rank";
    rank.textContent = `${row.rank}.`;
    const name = document.createElement("span");
    name.className = "t-name";
    name.textContent = row.nickname;
    const pts = document.createElement("span");
    pts.className = "t-pts";
    pts.textContent = row.points.toLocaleString("tr-TR");
    li.append(rank, name, pts);
    listEl.append(li);
  }
}

/**
 * Kanıt alanı: satırlar okunuş sırasıyla. Tamamı kod olan satır monospace blok,
 * düz metin normal font; karışık satırda kod parçaları satır içi monospace. Hepsi textContent.
 */
export function renderEvidence(box, evidence) {
  box.replaceChildren();
  box.hidden = !evidence || evidence.length === 0;
  for (const line of evidence || []) {
    if (line.every((s) => s.code)) {
      const pre = document.createElement("pre");
      pre.className = "ev-code";
      pre.textContent = line.map((s) => s.text).join("");
      box.append(pre);
      continue;
    }
    const p = document.createElement("p");
    p.className = "ev-text";
    for (const span of line) {
      const el = document.createElement(span.code ? "code" : "span");
      el.textContent = span.text;
      p.append(el);
    }
    box.append(p);
  }
}

/** Soru şıklarını kurar; her şık harf + metin taşır (ayrım yalnız renkle değil). */
export function buildOption(opt, tag = "div") {
  const el = document.createElement(tag);
  el.className = "opt";
  el.dataset.id = opt.id;
  const letter = document.createElement("span");
  letter.className = "opt-letter";
  letter.textContent = opt.id;
  const text = document.createElement("span");
  text.className = "opt-text";
  text.textContent = opt.text;
  el.append(letter, text);
  return el;
}
