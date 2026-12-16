/**
 * 友達との部屋（2〜6 人）。部屋の表は作らず、Supabase Realtime の放送だけでつなぐ。
 * 部屋主の端末がただ 1 つの正しい状態を持ち、変わるたびに全員へ配る。ほかの人は手だけを部屋主に送る。
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Action, State } from '../engine/shiritori';
import version from '../data/version.json';
import { client } from './client';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ABC[b % ABC.length]).join('');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
/** 語の番号で手を送るので、語のデータと点の決まりが同じ版どうしだけをつなぐ。点の決まりを変えたら頭の数字を上げる */
const EDITION = `8.${version.words}.${version.wide}`;
export const MAX_PLAYERS = 6;
/** これだけ通信が切れたら、代わりの CPU が打つ */
const AWAY_MS = 30_000;

export interface Member {
  id: string;
  name: string;
  here: boolean;
}
export interface RoomState {
  rev: number;
  host: string;
  members: Member[];
  /** 足した CPU の強さ */
  cpus: number[];
  /** 対局の席順に、人の番号。CPU は空 */
  seats: string[];
  game: State | null;
  gameNo: number;
  /** もう一局を望んでいる人 */
  ready: string[];
}
type Msg =
  | { t: 'hello'; from: string; name: string }
  | { t: 'bye'; from: string }
  | { t: 'act'; from: string; no: number; n: number; action: Action }
  | { t: 'ready'; from: string }
  | { t: 'room'; room: RoomState }
  | { t: 'full'; to: string }
  | { t: 'closed' };

export interface Handlers {
  onRoom: (r: RoomState) => void;
  onHostHere: (here: boolean) => void;
  onFail: (why: string) => void;
  deal: (sides: { name: string; cpu: number }[]) => State;
  apply: (s: State, a: Action) => State | null;
  cpuName: (level: number) => string;
}

function load<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export class Room {
  readonly me: string;
  private ch: RealtimeChannel;
  private r: RoomState | null = null;
  private key: string;
  private away = new Map<string, number>();
  private timers: number[] = [];
  private pending: { no: number; n: number; action: Action } | null = null;
  private tries = 0;
  private joined = false;
  private closed = false;

  constructor(
    code: string,
    readonly host: boolean,
    private name: string,
    private h: Handlers,
  ) {
    // ページを読み直しても同じ席に戻れるよう、自分の番号（部屋主は部屋ごと）をこのタブに残す
    const idKey = `sumitori.seat.${EDITION}.${code}`;
    this.key = `sumitori.room.${EDITION}.${code}`;
    this.me = load<string>(idKey) ?? crypto.randomUUID();
    sessionStorage.setItem(idKey, JSON.stringify(this.me));
    if (host) {
      this.r = load<RoomState>(this.key) ?? { rev: 0, host: this.me, members: [{ id: this.me, name, here: true }], cpus: [], seats: [], game: null, gameNo: 0, ready: [] };
      queueMicrotask(() => !this.closed && this.r && h.onRoom(this.r));
    }
    this.ch = client().channel(`sumitori${EDITION}-${code}`, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me } } });
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.receive(payload as Msg));
    this.ch.on('presence', { event: 'sync' }, () => {});
    this.ch.subscribe((status) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') {
        this.joined = true;
        void this.ch.track({ host });
        if (host) this.share();
        else this.hello();
      } else if (status === 'CHANNEL_ERROR' && !this.r) h.onFail('つながらなかった。通信を確かめて、もう一度。');
    });
    this.timers.push(window.setInterval(() => this.tick(), 2000));
  }

  private send(m: Msg): void {
    if (this.joined) void this.ch.send({ type: 'broadcast', event: 'm', payload: m });
  }
  private hello(): void {
    this.send({ t: 'hello', from: this.me, name: this.name });
  }
  /** 部屋主: 今の状態を全員へ */
  private share(): void {
    if (this.r) this.send({ t: 'room', room: this.r });
  }
  /** 部屋主: 状態を変えて、残して、配る */
  private commit(p: Partial<RoomState>): void {
    if (!this.r) return;
    this.r = { ...this.r, ...p, rev: this.r.rev + 1 };
    sessionStorage.setItem(this.key, JSON.stringify(this.r));
    this.h.onRoom(this.r);
    this.share();
  }
  private isHere(id: string): boolean {
    return id === this.me || id in this.ch.presenceState();
  }
  private awayFor(id: string): number {
    if (!this.joined || this.isHere(id)) {
      this.away.delete(id);
      return 0;
    }
    const t = this.away.get(id) ?? Date.now();
    this.away.set(id, t);
    return Date.now() - t;
  }

  private tick(): void {
    if (this.closed || !this.joined) return;
    if (!this.host) {
      if (!this.r || !this.r.members.some((m) => m.id === this.me)) {
        if (++this.tries > 8 && !this.r) {
          this.close();
          this.h.onFail('その部屋が見つからない。番号を確かめて、部屋主が部屋を開いたままか聞いてみて。');
          return;
        }
        this.hello();
        return;
      }
      this.h.onHostHere(this.awayFor(this.r.host) < 5000);
      this.sendAct(); // 届いたと分かるまで送り直す
      return;
    }
    const r = this.r!;
    const gone = new Set(r.members.filter((m) => this.awayFor(m.id) > AWAY_MS).map((m) => m.id));
    let members = r.members.map((m) => ({ ...m, here: this.awayFor(m.id) < 5000 }));
    if (!r.game || r.game.over) members = members.filter((m) => !gone.has(m.id));
    const game = this.seatCpus(r, (id) => gone.has(id), (id) => this.isHere(id) && members.some((m) => m.id === id && m.here));
    if (game !== r.game || JSON.stringify(members) !== JSON.stringify(r.members)) this.commit({ members, game });
    this.maybeStart();
  }
  /** いなくなった人の席を CPU に任せ、戻った人に返す */
  private seatCpus(r: RoomState, out: (id: string) => boolean, back: (id: string) => boolean): State | null {
    const g = r.game;
    if (!g || g.over) return g;
    let changed = false;
    const sides = g.sides.map((x, i) => {
      const id = r.seats[i];
      if (!id) return x;
      const cpu = out(id) ? 2 : back(id) ? 0 : x.cpu;
      if (cpu === x.cpu) return x;
      changed = true;
      return { ...x, cpu };
    });
    return changed ? { ...g, sides } : g;
  }

  private receive(m: Msg): void {
    if (this.closed) return;
    if (!this.host) {
      if (m.t === 'room') this.take(m.room);
      else if (m.t === 'full' && m.to === this.me) {
        this.close();
        this.h.onFail(`その部屋はもう${MAX_PLAYERS}人でいっぱい。`);
      } else if (m.t === 'closed') {
        this.close();
        this.h.onFail('部屋主が部屋を閉じた。');
      }
      return;
    }
    const r = this.r!;
    if (m.t === 'hello') {
      this.away.delete(m.from);
      const name = this.unique(m.name, m.from);
      const old = r.members.find((x) => x.id === m.from);
      if (!old && r.members.length + r.cpus.length >= MAX_PLAYERS) return this.send({ t: 'full', to: m.from });
      const members = old ? r.members.map((x) => (x.id === m.from ? { ...x, name, here: true } : x)) : [...r.members, { id: m.from, name, here: true }];
      this.commit({ members, game: this.seatCpus(r, () => false, (id) => id === m.from) });
    } else if (m.t === 'act') {
      const g = r.game;
      const x = g && m.no === r.gameNo && m.n === g.count && r.seats[g.turn] === m.from ? this.h.apply(g, m.action) : null;
      if (x) this.commit({ game: x });
      else this.share();
    } else if (m.t === 'ready') {
      if (r.ready.includes(m.from)) return;
      this.commit({ ready: [...r.ready, m.from] });
      this.maybeStart();
    } else if (m.t === 'bye') {
      const playing = r.game && !r.game.over;
      this.away.set(m.from, Date.now() - AWAY_MS);
      this.commit({
        members: playing ? r.members.map((x) => (x.id === m.from ? { ...x, here: false } : x)) : r.members.filter((x) => x.id !== m.from),
        game: this.seatCpus(r, (id) => id === m.from, () => false),
      });
      this.maybeStart();
    }
  }
  /** 客: 部屋主から届いた状態を受け取る。自分の手が届く前の古い盤なら、盤だけ手元のものを残す */
  private take(next: RoomState): void {
    if (this.r && next.rev < this.r.rev) return;
    const p = this.pending;
    if (p && next.gameNo === p.no && next.game && next.game.count <= p.n) next = { ...next, game: this.r!.game };
    else this.pending = null;
    this.r = next;
    this.h.onRoom(next);
  }
  private sendAct(): void {
    if (this.pending) this.send({ t: 'act', from: this.me, ...this.pending });
  }
  private unique(name: string, id: string): string {
    const taken = new Set(this.r!.members.filter((x) => x.id !== id).map((x) => x.name));
    const base = name.trim().slice(0, 10) || '客';
    let n = base;
    for (let i = 2; taken.has(n); i++) n = `${base}${i}`;
    return n;
  }

  act(action: Action): void {
    const g = this.r?.game;
    const x = g && this.h.apply(g, action);
    if (!g || !x) return;
    if (this.host) return this.commit({ game: x });
    this.pending = { no: this.r!.gameNo, n: g.count, action };
    this.r = { ...this.r!, game: x };
    this.h.onRoom(this.r);
    this.sendAct();
  }
  rename(name: string): void {
    this.name = name;
    if (this.host) this.commit({ members: this.r!.members.map((x) => (x.id === this.me ? { ...x, name: this.unique(name, this.me) } : x)) });
    else this.hello();
  }
  addCpu(level: number): void {
    const r = this.r!;
    if (this.host && r.members.length + r.cpus.length < MAX_PLAYERS) this.commit({ cpus: [...r.cpus, level] });
  }
  dropCpu(i: number): void {
    if (this.host) this.commit({ cpus: this.r!.cpus.filter((_, k) => k !== i) });
  }
  ready(): void {
    if (!this.host) return this.send({ t: 'ready', from: this.me });
    if (!this.r!.ready.includes(this.me)) this.commit({ ready: [...this.r!.ready, this.me] });
    this.maybeStart();
  }
  /** 終局のあと、その場にいる全員が「もう一局」を押したら始める */
  private maybeStart(): void {
    const r = this.r!;
    if (!r.game?.over || !r.ready.includes(this.me)) return;
    if (r.members.every((m) => !m.here || !r.seats.includes(m.id) || r.ready.includes(m.id))) this.start();
  }
  start(): void {
    if (!this.host) return;
    const r = this.r!;
    const people = r.members.filter((m) => m.here);
    const seen = new Map<string, number>();
    const all = [
      ...people.map((m) => ({ id: m.id, name: m.name, cpu: 0 })),
      ...r.cpus.map((cpu) => {
        const base = this.h.cpuName(cpu);
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return { id: '', name: n > 1 ? `${base}${n}` : base, cpu };
      }),
    ];
    if (all.length < 2) return;
    // 始める人を 1 局ごとに回す
    const k = r.gameNo % all.length;
    const order = [...all.slice(k), ...all.slice(0, k)];
    this.commit({ members: people, seats: order.map((x) => x.id), game: this.h.deal(order.map(({ name, cpu }) => ({ name, cpu }))), gameNo: r.gameNo + 1, ready: [] });
  }
  /** 自分から出る。部屋主が出ると部屋は閉じる */
  leave(): void {
    if (this.closed) return;
    this.send(this.host ? { t: 'closed' } : { t: 'bye', from: this.me });
    if (this.host) sessionStorage.removeItem(this.key);
    this.close();
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.timers.forEach(clearInterval);
    void client().removeChannel(this.ch);
  }
}
