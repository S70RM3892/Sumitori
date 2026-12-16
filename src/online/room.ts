/**
 * 友達との部屋（2〜6 人）。部屋の表は作らず、Supabase Realtime の放送だけでつなぐ。
 * 部屋主の端末が正しい状態を持ち、変わるたびに全員へ配る。ほかの人は手だけを部屋主に送る。
 * 部屋主の合図が途切れたら、残った人のうち先頭の人が、最後に受け取った状態から部屋主を引き継ぐ。
 * 部屋主が 2 人になったときは、better() で進んでいるほうが残り、もう一方は客になる。
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Range } from '../engine/dict';
import type { Action, State } from '../engine/shiritori';
import version from '../data/version.json';
import { client } from './client';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ABC[b % ABC.length]).join('');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
/** 語の番号で手を送るので、語のデータと点の決まりが同じ版どうしだけをつなぐ。点の決まりを変えたら頭の数字を上げる */
const EDITION = `10.${version.words}.${version.wide}`;
export const MAX_PLAYERS = 6;
/** これだけ通信が切れたら、代わりの CPU が打つ */
const AWAY_MS = 30_000;
/** 部屋主の合図の間隔と、これだけ途切れたら引き継ぐ時間。2 人め以降の候補は、順に遅らせる */
const BEAT_MS = 3000;
const LOST_MS = 10_000;
const STEP_MS = 4000;

export interface Member {
  id: string;
  name: string;
  here: boolean;
}
export interface RoomState {
  rev: number;
  host: string;
  /** 部屋主が代わった回数 */
  term: number;
  /** 札の範囲 */
  range: Range;
  members: Member[];
  /** 足した CPU の強さ */
  cpus: number[];
  /** 対局の席順に、人の番号。CPU は空 */
  seats: string[];
  game: State | null;
  gameNo: number;
  /** もう一局を望んでいる人 */
  ready: string[];
  /** 席にいるはずだが動かないので、CPU が代わっている人 */
  idle: string[];
}
type Beat = { host: string; term: number; rev: number };
type Msg =
  | { t: 'hello'; from: string; name: string }
  | { t: 'bye'; from: string }
  | { t: 'act'; from: string; no: number; n: number; action: Action }
  | { t: 'ready'; from: string }
  | { t: 'room'; room: RoomState }
  | { t: 'full'; to: string }
  /** 部屋主の合図 */
  | ({ t: 'beat' } & Beat)
  /** だれでも: 次の局を始める、止まっている番を CPU に任せる、戻ってきた */
  | { t: 'start'; from: string }
  | { t: 'skip'; from: string; no: number; n: number }
  | { t: 'back'; from: string };

export interface Handlers {
  onRoom: (r: RoomState) => void;
  onHostHere: (here: boolean) => void;
  onFail: (why: string) => void;
  deal: (sides: { name: string; cpu: number }[], range: Range) => State;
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

/** 対局が進んでいるほう、同じなら後から引き継いだほうを残す。どの端末で比べても同じ答えになる */
export function better(a: RoomState, b: RoomState): boolean {
  const key = (x: RoomState) => [x.gameNo, x.game?.count ?? 0, x.term];
  const p = key(a);
  const q = key(b);
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] > q[i];
  return a.host === b.host ? a.rev >= b.rev : a.host < b.host;
}

export class Room {
  readonly me: string;
  private ch: RealtimeChannel;
  /** 見せている状態。自分の手を先に当てていることがある */
  private r: RoomState | null = null;
  /** 部屋主から受け取った（部屋主なら自分で決めた）状態 */
  private base: RoomState | null = null;
  private heard = Date.now();
  private ticked = Date.now();
  private beatAt = 0;
  /** 最後に放送がサーバーに届いた時刻。届かないなら、切れているのは自分のほう */
  private reached = Date.now();
  private claiming = false;
  private key: string;
  private away = new Map<string, number>();
  private timers: number[] = [];
  private pending: { no: number; n: number; action: Action } | null = null;
  private tries = 0;
  private joined = false;
  private closed = false;

  constructor(
    code: string,
    creator: boolean,
    range: Range,
    private name: string,
    private h: Handlers,
  ) {
    // ページを読み直しても同じ席に戻れるよう、自分の番号（部屋主は部屋ごと）をこのタブに残す
    const idKey = `sumitori.seat.${EDITION}.${code}`;
    this.key = `sumitori.room.${EDITION}.${code}`;
    this.me = load<string>(idKey) ?? crypto.randomUUID();
    sessionStorage.setItem(idKey, JSON.stringify(this.me));
    const fresh: RoomState = { rev: 0, host: this.me, term: 0, range, members: [{ id: this.me, name, here: true }], cpus: [], seats: [], game: null, gameNo: 0, ready: [], idle: [] };
    this.base = this.r = load<RoomState>(this.key) ?? (creator ? fresh : null);
    if (this.r) queueMicrotask(() => !this.closed && this.r && h.onRoom(this.r));
    this.ch = client().channel(`sumitori${EDITION}-${code}`, { config: { broadcast: { self: false, ack: true }, presence: { key: this.me } } });
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.receive(payload as Msg));
    this.ch.on('presence', { event: 'sync' }, () => {});
    this.ch.subscribe((status) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') {
        this.joined = true;
        this.heard = this.reached = Date.now();
        void this.ch.track({ at: Date.now() });
        if (this.host) this.share();
        else this.hello();
      } else if (status === 'CHANNEL_ERROR' && !this.r) h.onFail('つながらなかった。通信を確かめて、もう一度。');
    });
    this.timers.push(window.setInterval(() => this.tick(), 1000));
    document.addEventListener('visibilitychange', this.wake);
  }
  get host(): boolean {
    return !!this.base && this.base.host === this.me;
  }
  /** 画面を消していた、ほかのアプリにいた、から戻ったとき */
  private wake = (): void => {
    if (document.visibilityState !== 'visible' || this.closed) return;
    this.heard = this.ticked = Date.now();
    if (this.host) this.share();
    else this.hello();
  };

  private send(m: Msg): void {
    if (!this.joined) return;
    void this.ch.send({ type: 'broadcast', event: 'm', payload: m }).then((x) => {
      if (x === 'ok') this.reached = Date.now();
    });
  }
  private get offline(): boolean {
    return Date.now() - this.reached > LOST_MS;
  }
  private hello(): void {
    this.send({ t: 'hello', from: this.me, name: this.name });
  }
  /** 部屋主: 今の状態を全員へ */
  private share(): void {
    if (this.base) this.send({ t: 'room', room: this.base });
  }
  /** 部屋主: 状態を変えて、残して、配る */
  private commit(p: Partial<RoomState>): void {
    if (!this.base) return;
    this.keep({ ...this.base, ...p, rev: this.base.rev + 1 });
    this.h.onRoom(this.r!);
    this.share();
  }
  private keep(x: RoomState): void {
    this.base = this.r = x;
    sessionStorage.setItem(this.key, JSON.stringify(x));
  }
  /** 途切れた部屋主から引き継ぐ。前の部屋主の席は、戻るまで CPU に任せる */
  private async claim(): Promise<void> {
    if (this.claiming) return;
    this.claiming = true;
    // 切れているのが自分のほうなら、名乗らない
    const ok = await this.ch.send({ type: 'broadcast', event: 'm', payload: { t: 'hello', from: this.me, name: this.name } satisfies Msg }).catch(() => 'error');
    // 部屋主がいれば、すぐ返事が来る
    await new Promise((done) => setTimeout(done, 1200));
    this.claiming = false;
    if (ok !== 'ok' || this.closed || this.host || Date.now() - this.heard < LOST_MS) return;
    this.reached = Date.now();
    const b = this.base!;
    const p = this.pending;
    this.pending = null;
    const game = p && b.game && p.no === b.gameNo && p.n === b.game.count ? (this.h.apply(b.game, p.action) ?? b.game) : b.game;
    const idle = [...new Set([...b.idle.filter((x) => x !== this.me), b.host])];
    this.base = { ...b, host: this.me, term: b.term + 1 };
    this.commit({ idle, game: this.seatCpus({ ...b, game }, (id) => idle.includes(id), (id) => id === this.me) });
    this.h.onHostHere(true);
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
    const now = Date.now();
    // 画面を消している間は時計が止まる。起きた直後に「部屋主がいない」と早合点しない
    if (now - this.ticked > 6000) {
      this.heard = now;
      if (this.joined && !this.host && document.visibilityState === 'visible') this.hello();
    }
    this.ticked = now;
    if (this.closed || !this.joined) return;
    if (!this.host) {
      const b = this.base;
      if (!b || !b.members.some((m) => m.id === this.me)) {
        if (++this.tries > 16 && !b) {
          this.close();
          this.h.onFail('その部屋が見つからない。番号を確かめて、だれかが部屋を開いたままか聞いてみて。');
          return;
        }
        if (this.tries % 2) this.hello();
        return;
      }
      const quiet = now - this.heard;
      this.h.onHostHere(quiet < LOST_MS / 2);
      const line = b.members.filter((m) => m.id !== b.host && this.isHere(m.id)).map((m) => m.id);
      if (quiet > LOST_MS + line.indexOf(this.me) * STEP_MS) void this.claim();
      else if (this.tries++ % 2) this.sendAct(); // 届いたと分かるまで送り直す
      return;
    }
    if (now - this.beatAt >= BEAT_MS) {
      this.beatAt = now;
      const { host, term, rev } = this.base!;
      this.send({ t: 'beat', host, term, rev });
    }
    this.h.onHostHere(!this.offline);
    if (this.offline) return;
    const r = this.base!;
    const gone = new Set(r.members.filter((m) => this.awayFor(m.id) > AWAY_MS).map((m) => m.id));
    let members = r.members.map((m) => ({ ...m, here: this.awayFor(m.id) < 5000 }));
    if (!r.game || r.game.over) members = members.filter((m) => !gone.has(m.id));
    const game = this.seatCpus(r, (id) => gone.has(id) || r.idle.includes(id), (id) => this.isHere(id) && members.some((m) => m.id === id && m.here));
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
    if (m.t === 'room') return this.take(m.room);
    if (m.t === 'beat') {
      const b = this.base;
      if (b && b.host === m.host && b.term === m.term) {
        this.heard = Date.now();
        if (m.rev > b.rev) this.hello();
      } else if (this.host) this.share();
      else this.hello();
      return;
    }
    if (m.t === 'full') {
      if (m.to !== this.me || this.host) return;
      this.close();
      return this.h.onFail(`その部屋はもう${MAX_PLAYERS}人でいっぱい。`);
    }
    if (this.host) this.serve(m);
  }
  /** 部屋主: 頼まれたことをする。自分の頼みもここを通る */
  private serve(m: Exclude<Msg, { t: 'room' | 'beat' | 'full' }>): void {
    const r = this.base!;
    const idle = r.idle.filter((x) => x !== m.from);
    if (m.t === 'hello') {
      this.away.delete(m.from);
      const name = this.unique(m.name, m.from);
      const old = r.members.find((x) => x.id === m.from);
      if (!old && r.members.length + r.cpus.length >= MAX_PLAYERS) return this.send({ t: 'full', to: m.from });
      const members = old ? r.members.map((x) => (x.id === m.from ? { ...x, name, here: true } : x)) : [...r.members, { id: m.from, name, here: true }];
      this.commit({ members, idle, game: this.seatCpus(r, () => false, (id) => id === m.from) });
    } else if (m.t === 'act') {
      const g = r.game;
      const x = g && m.no === r.gameNo && m.n === g.count && r.seats[g.turn] === m.from ? this.h.apply(g, m.action) : null;
      if (x) this.commit({ game: x, idle });
      else this.share();
    } else if (m.t === 'ready') {
      if (r.ready.includes(m.from)) return;
      this.commit({ ready: [...r.ready, m.from], idle });
      this.maybeStart();
    } else if (m.t === 'bye') {
      const playing = r.game && !r.game.over;
      this.away.set(m.from, Date.now() - AWAY_MS);
      this.commit({
        idle: [...idle, m.from],
        members: playing ? r.members.map((x) => (x.id === m.from ? { ...x, here: false } : x)) : r.members.filter((x) => x.id !== m.from),
        game: this.seatCpus(r, (id) => id === m.from, () => false),
      });
      this.maybeStart();
    } else if (m.t === 'start') {
      if (!r.game || r.game.over) this.start();
    } else if (m.t === 'skip') {
      const g = r.game;
      const id = g && !g.over && m.no === r.gameNo && m.n === g.count ? r.seats[g.turn] : '';
      if (id) this.commit({ idle: [...r.idle, id], game: this.seatCpus(r, (x) => x === id, () => false) });
    } else if (m.t === 'back' && r.idle.includes(m.from)) this.commit({ idle, game: this.seatCpus(r, () => false, (id) => id === m.from) });
  }
  /** 客: 部屋主から届いた状態を受け取る。自分の手が届く前の古い盤なら、盤だけ手元のものを残す */
  private take(next: RoomState): void {
    const b = this.base;
    const same = b && b.host === next.host && b.term === next.term;
    if (b && (same ? next.rev < b.rev : !better(next, b))) {
      if (this.host) this.share(); // 自分のほうが進んでいる。相手に合わせてもらう
      else if (!same && Date.now() - this.heard > LOST_MS / 2) {
        // 引き継いだ人より、自分の持っている盤のほうが新しい。盤を渡して、その人に続けてもらう
        this.keep({ ...b, host: next.host, term: next.term + 1 });
        this.heard = Date.now();
        this.share();
        this.h.onRoom(this.r!);
      }
      return;
    }
    const was = this.host;
    this.heard = Date.now();
    this.keep(next);
    const p = this.pending;
    const mine = p && next.gameNo === p.no && next.game && next.game.count === p.n ? this.h.apply(next.game, p.action) : null;
    if (mine) this.r = { ...next, game: mine };
    else this.pending = null;
    this.h.onRoom(this.r!);
    // 部屋主でなくなった。画面を見ているなら、席を返してもらう
    if (was && !this.host && document.visibilityState === 'visible') this.hello();
  }
  private sendAct(): void {
    if (this.pending) this.send({ t: 'act', from: this.me, ...this.pending });
  }
  private unique(name: string, id: string): string {
    const taken = new Set(this.base!.members.filter((x) => x.id !== id).map((x) => x.name));
    const base = name.trim().slice(0, 10) || '客';
    let n = base;
    for (let i = 2; taken.has(n); i++) n = `${base}${i}`;
    return n;
  }

  act(action: Action): void {
    const g = this.r?.game;
    const x = g && this.h.apply(g, action);
    if (!g || !x || (this.host && this.offline)) return;
    if (this.host) return this.commit({ game: x, idle: this.base!.seats[g.turn] === this.me ? this.base!.idle.filter((i) => i !== this.me) : this.base!.idle });
    this.pending = { no: this.r!.gameNo, n: g.count, action };
    this.r = { ...this.r!, game: x };
    this.h.onRoom(this.r);
    this.sendAct();
  }
  rename(name: string): void {
    this.name = name;
    if (this.host) this.commit({ members: this.base!.members.map((x) => (x.id === this.me ? { ...x, name: this.unique(name, this.me) } : x)) });
    else this.hello();
  }
  addCpu(level: number): void {
    const r = this.base!;
    if (this.host && r.members.length + r.cpus.length < MAX_PLAYERS) this.commit({ cpus: [...r.cpus, level] });
  }
  dropCpu(i: number): void {
    if (this.host) this.commit({ cpus: this.base!.cpus.filter((_, k) => k !== i) });
  }
  private ask(m: Parameters<Room['serve']>[0]): void {
    if (this.host) this.serve(m);
    else this.send(m);
  }
  ready(): void {
    this.ask({ t: 'ready', from: this.me });
  }
  /** だれでも始められる */
  begin(): void {
    this.ask({ t: 'start', from: this.me });
  }
  /** 止まっている番を CPU に任せる */
  skip(): void {
    const r = this.base;
    if (r?.game) this.ask({ t: 'skip', from: this.me, no: r.gameNo, n: r.game.count });
  }
  /** CPU に代わられていた人が、画面に触れた */
  awake(): void {
    if (this.base?.idle.includes(this.me)) this.ask({ t: 'back', from: this.me });
  }
  /** 終局のあと、その場にいる全員が「もう一局」を押したら始める */
  private maybeStart(): void {
    const r = this.base!;
    if (!r.game?.over || !r.ready.length) return;
    if (r.members.every((m) => !m.here || r.idle.includes(m.id) || !r.seats.includes(m.id) || r.ready.includes(m.id))) this.start();
  }
  private start(): void {
    const r = this.base!;
    const people = r.members.filter((m) => m.here && !r.idle.includes(m.id));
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
    this.commit({ members: people, seats: order.map((x) => x.id), game: this.h.deal(order.map(({ name, cpu }) => ({ name, cpu })), r.range), gameNo: r.gameNo + 1, ready: [], idle: [] });
  }
  /** 自分から出る。部屋主なら、次の人に引き継いでから出る */
  leave(): void {
    if (this.closed) return;
    const next = this.host && this.base!.members.find((m) => m.id !== this.me && m.here && !this.base!.idle.includes(m.id) && this.isHere(m.id));
    if (next) {
      this.serve({ t: 'bye', from: this.me });
      this.send({ t: 'room', room: { ...this.base!, host: next.id, term: this.base!.term + 1 } });
    } else if (!this.host) this.send({ t: 'bye', from: this.me });
    sessionStorage.removeItem(this.key);
    this.close();
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.timers.forEach(clearInterval);
    document.removeEventListener('visibilitychange', this.wake);
    void client().removeChannel(this.ch);
  }
}
