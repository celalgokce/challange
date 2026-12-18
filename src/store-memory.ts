import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, truncateSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { AnswerDoc, PlayerDoc, RoomDoc, TopEntry } from "./types.js";
import { answerId, type Store } from "./store.js";

interface RoomData {
  room: RoomDoc;
  nicks: Map<string, string>;
  players: Map<string, PlayerDoc>;
  answers: Map<string, AnswerDoc>;
}

type JournalEntry =
  | { op: "room"; room: RoomDoc }
  | { op: "start"; code: string; startAt: number }
  | { op: "abort"; code: string }
  | { op: "publish"; code: string; publishedAt: number; top10: TopEntry[] }
  | { op: "join"; code: string; nickKey: string; player: PlayerDoc }
  | { op: "answer"; code: string; answer: AnswerDoc };

const clone = <T>(v: T): T => structuredClone(v);

/**
 * Tüm durum TEK süreç belleğinde durur; birden fazla süreç/instance ile KULLANILAMAZ.
 * journalPath verilirse her yazma, yanıt dönmeden önce dosyaya senkron eklenir ve fsync edilir;
 * açılışta journal baştan oynatılarak durum geri yüklenir (süreç çökerse aynı odadan devam).
 */
export class MemoryStore implements Store {
  private rooms = new Map<string, RoomData>();
  private loginWindow = { id: -1, count: 0 };
  private fd: number | null = null;
  private lines = 0;
  /** Açılışta atlanan bozuk journal satırı sayısı. */
  skipped = 0;

  constructor(opts: { journalPath?: string } = {}) {
    if (!opts.journalPath) return;
    const path = opts.journalPath;
    mkdirSync(dirname(path), { recursive: true });
    if (existsSync(path)) {
      const raw = readFileSync(path);
      // Çökme anında yarım kalmış son satır varsa at; yoksa sonraki kayıt ona yapışır.
      const lastNl = raw.lastIndexOf(0x0a);
      if (lastNl !== raw.length - 1) truncateSync(path, lastNl + 1);
      for (const line of raw.subarray(0, lastNl + 1).toString("utf8").split("\n")) {
        if (!line) continue;
        this.lines++;
        try {
          this.apply(JSON.parse(line) as JournalEntry);
        } catch {
          this.skipped++;
        }
      }
    }
    this.fd = openSync(path, "a", 0o600); // takma ad ve oturum özetleri içerir
  }

  /** Önce kalıcı kayıt (append + fsync), sonra bellek. Hepsi senkron: araya başka istek giremez. */
  private commit(entry: JournalEntry) {
    if (this.fd !== null) {
      writeSync(this.fd, JSON.stringify(entry) + "\n");
      fsyncSync(this.fd);
      this.lines++;
    }
    this.apply(entry);
  }

  private apply(e: JournalEntry) {
    if (e.op === "room") {
      if (!this.rooms.has(e.room.code)) {
        this.rooms.set(e.room.code, { room: clone(e.room), nicks: new Map(), players: new Map(), answers: new Map() });
      }
      return;
    }
    const r = this.rooms.get(e.code);
    if (!r) throw new Error("room not found");
    switch (e.op) {
      case "start":
        if (r.room.state === "lobby") {
          r.room.state = "running";
          r.room.startAt = e.startAt;
        }
        break;
      case "abort":
        if (r.room.publishedAt === null) {
          r.room.state = "finished";
          r.room.aborted = true;
        }
        break;
      case "publish":
        if (r.room.publishedAt === null) {
          r.room.state = "finished";
          r.room.publishedAt = e.publishedAt;
          r.room.top10 = clone(e.top10);
        }
        break;
      case "join":
        if (!r.nicks.has(e.nickKey)) {
          r.nicks.set(e.nickKey, e.player.playerId);
          r.players.set(e.player.playerId, clone(e.player));
        }
        break;
      case "answer": {
        const id = answerId(e.answer.playerId, e.answer.qIndex);
        if (!r.answers.has(id)) r.answers.set(id, clone(e.answer));
        break;
      }
    }
  }

  stats() {
    return { journalLines: this.fd === null ? null : this.lines };
  }

  summary() {
    let players = 0;
    let answers = 0;
    for (const r of this.rooms.values()) {
      players += r.players.size;
      answers += r.answers.size;
    }
    return { rooms: this.rooms.size, players, answers, journalLines: this.lines, skipped: this.skipped };
  }

  close() {
    if (this.fd !== null) closeSync(this.fd);
    this.fd = null;
  }

  async createRoom(room: RoomDoc) {
    if (this.rooms.has(room.code)) return false;
    this.commit({ op: "room", room });
    return true;
  }
  async getRoom(code: string) {
    const r = this.rooms.get(code);
    return r ? clone(r.room) : null;
  }
  async listRooms(limit: number) {
    return [...this.rooms.values()]
      .map((r) => clone(r.room))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }
  async startRoom(code: string, startAt: number) {
    const r = this.rooms.get(code);
    if (!r) return null;
    if (r.room.state === "lobby") this.commit({ op: "start", code, startAt });
    return clone(r.room);
  }
  async abortRoom(code: string) {
    const r = this.rooms.get(code);
    if (!r) return null;
    if (r.room.publishedAt === null && !r.room.aborted) this.commit({ op: "abort", code });
    return clone(r.room);
  }
  async publishRoom(code: string, publishedAt: number, top10: TopEntry[]) {
    const r = this.rooms.get(code);
    if (!r) return null;
    if (r.room.publishedAt === null) this.commit({ op: "publish", code, publishedAt, top10 });
    return clone(r.room);
  }
  async joinPlayer(code: string, nickKey: string, player: PlayerDoc) {
    const r = this.rooms.get(code);
    if (!r) throw new Error("room not found");
    if (r.nicks.has(nickKey)) return "taken" as const;
    this.commit({ op: "join", code, nickKey, player });
    return "ok" as const;
  }
  async getPlayer(code: string, playerId: string) {
    const p = this.rooms.get(code)?.players.get(playerId);
    return p ? clone(p) : null;
  }
  async listPlayers(code: string) {
    return [...(this.rooms.get(code)?.players.values() ?? [])].map(clone);
  }
  async countPlayers(code: string) {
    return this.rooms.get(code)?.players.size ?? 0;
  }
  async createAnswer(code: string, answer: AnswerDoc) {
    const r = this.rooms.get(code);
    if (!r) throw new Error("room not found");
    const existing = r.answers.get(answerId(answer.playerId, answer.qIndex));
    if (existing) return { created: false, answer: clone(existing) };
    this.commit({ op: "answer", code, answer });
    return { created: true, answer: clone(answer) };
  }
  async getAnswer(code: string, playerId: string, qIndex: number) {
    const a = this.rooms.get(code)?.answers.get(answerId(playerId, qIndex));
    return a ? clone(a) : null;
  }
  async listAnswers(code: string) {
    return [...(this.rooms.get(code)?.answers.values() ?? [])].map(clone);
  }
  async countAnswers(code: string, qIndex: number) {
    let n = 0;
    for (const a of this.rooms.get(code)?.answers.values() ?? []) if (a.qIndex === qIndex) n++;
    return n;
  }
  async hostLoginFailures(windowId: number) {
    return this.loginWindow.id === windowId ? this.loginWindow.count : 0;
  }
  async addHostLoginFailure(windowId: number) {
    if (this.loginWindow.id !== windowId) this.loginWindow = { id: windowId, count: 0 };
    this.loginWindow.count++;
  }
}
