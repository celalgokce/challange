import { Firestore } from "@google-cloud/firestore";
import type { AnswerDoc, PlayerDoc, RoomDoc, TopEntry } from "./types.js";
import { answerId, type Store } from "./store.js";

const ALREADY_EXISTS = 6;
const isAlreadyExists = (e: unknown) => (e as { code?: number } | null)?.code === ALREADY_EXISTS;

/** Takma ad doküman kimliği; "__x__" gibi ayrılmış kalıplara düşmemesi için önekli. */
const nickDocId = (nickKey: string) => `n_${nickKey}`;

export class FirestoreStore implements Store {
  private db: Firestore;

  constructor(opts: { projectId?: string } = {}) {
    this.db = new Firestore({ ...opts, ignoreUndefinedProperties: true });
  }

  private room(code: string) {
    return this.db.collection("rooms").doc(code);
  }
  private loginDoc() {
    return this.db.collection("meta").doc("hostLogin");
  }

  async createRoom(room: RoomDoc) {
    try {
      await this.room(room.code).create(room);
      return true;
    } catch (e) {
      if (isAlreadyExists(e)) return false;
      throw e;
    }
  }

  async getRoom(code: string) {
    const snap = await this.room(code).get();
    return snap.exists ? (snap.data() as RoomDoc) : null;
  }

  async listRooms(limit: number) {
    const snap = await this.db.collection("rooms").orderBy("createdAt", "desc").limit(limit).get();
    return snap.docs.map((d) => d.data() as RoomDoc);
  }

  async startRoom(code: string, startAt: number) {
    const ref = this.room(code);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const room = snap.data() as RoomDoc;
      if (room.state !== "lobby") return room;
      tx.update(ref, { state: "running", startAt });
      return { ...room, state: "running" as const, startAt };
    });
  }

  async abortRoom(code: string) {
    const ref = this.room(code);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const room = snap.data() as RoomDoc;
      if (room.publishedAt !== null) return room;
      tx.update(ref, { state: "finished", aborted: true });
      return { ...room, state: "finished" as const, aborted: true };
    });
  }

  async publishRoom(code: string, publishedAt: number, top10: TopEntry[]) {
    const ref = this.room(code);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const room = snap.data() as RoomDoc;
      if (room.publishedAt !== null) return room;
      tx.update(ref, { state: "finished", publishedAt, top10 });
      return { ...room, state: "finished" as const, publishedAt, top10 };
    });
  }

  async joinPlayer(code: string, nickKey: string, player: PlayerDoc) {
    const room = this.room(code);
    const batch = this.db.batch();
    // İki create() tek atomik yazımdır: takma ad doluysa oyuncu da yazılmaz.
    batch.create(room.collection("nicks").doc(nickDocId(nickKey)), { playerId: player.playerId });
    batch.create(room.collection("players").doc(player.playerId), player);
    try {
      await batch.commit();
      return "ok" as const;
    } catch (e) {
      if (isAlreadyExists(e)) return "taken" as const;
      throw e;
    }
  }

  async getPlayer(code: string, playerId: string) {
    const snap = await this.room(code).collection("players").doc(playerId).get();
    return snap.exists ? (snap.data() as PlayerDoc) : null;
  }

  async listPlayers(code: string) {
    const snap = await this.room(code).collection("players").get();
    return snap.docs.map((d) => d.data() as PlayerDoc);
  }

  async countPlayers(code: string) {
    const snap = await this.room(code).collection("players").count().get();
    return snap.data().count;
  }

  async createAnswer(code: string, answer: AnswerDoc) {
    const ref = this.room(code).collection("answers").doc(answerId(answer.playerId, answer.qIndex));
    try {
      await ref.create(answer);
      return { created: true, answer };
    } catch (e) {
      if (!isAlreadyExists(e)) throw e;
      const snap = await ref.get();
      return { created: false, answer: snap.data() as AnswerDoc };
    }
  }

  async getAnswer(code: string, playerId: string, qIndex: number) {
    const snap = await this.room(code).collection("answers").doc(answerId(playerId, qIndex)).get();
    return snap.exists ? (snap.data() as AnswerDoc) : null;
  }

  async listAnswers(code: string) {
    const snap = await this.room(code).collection("answers").get();
    return snap.docs.map((d) => d.data() as AnswerDoc);
  }

  async countAnswers(code: string, qIndex: number) {
    const snap = await this.room(code).collection("answers").where("qIndex", "==", qIndex).count().get();
    return snap.data().count;
  }

  async hostLoginFailures(windowId: number) {
    const snap = await this.loginDoc().get();
    const d = snap.data() as { windowId: number; count: number } | undefined;
    return d && d.windowId === windowId ? d.count : 0;
  }

  async addHostLoginFailure(windowId: number) {
    const ref = this.loginDoc();
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const d = snap.data() as { windowId: number; count: number } | undefined;
      const count = d && d.windowId === windowId ? d.count + 1 : 1;
      tx.set(ref, { windowId, count });
    });
  }
}
