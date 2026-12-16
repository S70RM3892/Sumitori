import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import raw from '../data/words.json';
import { Dict, type RawWord } from '../engine/dict';
import { apply, cpuAction, newGame } from '../engine/shiritori';
import type { RoomState } from './room';

// Supabase の代わりの放送局。online=false は電波が切れた端末、frozen=true は画面を消した端末
type Peer = { id: string; on: ((x: { payload: unknown }) => void) | null; online: boolean; frozen: boolean; present: boolean; inbox: unknown[] };
const bus: Peer[] = [];
vi.mock('./client', () => ({
  client: () => ({
    channel: (_: string, o: { config: { presence: { key: string } } }) => {
      const p: Peer = { id: o.config.presence.key, on: null, online: true, frozen: false, present: false, inbox: [] };
      bus.push(p);
      const ch = {
        p,
        on: (kind: string, _f: unknown, cb: Peer['on']) => (kind === 'broadcast' && (p.on = cb), ch),
        subscribe: (cb: (s: string) => void) => (setTimeout(() => cb('SUBSCRIBED'), 50), ch),
        track: async () => ((p.present = true), 'ok'),
        presenceState: () => Object.fromEntries(bus.filter((x) => x.present && (x.online || x === p)).map((x) => [x.id, 1])),
        send: async ({ payload }: { payload: unknown }) => {
          if (!p.online) return 'timed out';
          const copy = JSON.stringify(payload);
          for (const x of bus) if (x !== p && x.present && x.online) x.frozen ? x.inbox.push(JSON.parse(copy)) : setTimeout(() => x.present && x.on?.({ payload: JSON.parse(copy) }), 30);
          return 'ok';
        },
      };
      return ch;
    },
    removeChannel: (ch: { p: Peer }) => {
      ch.p.present = false;
      ch.p.on = null;
    },
  }),
}));
const d = new Dict(raw as unknown as RawWord[]);
let visible = 'visible';
beforeEach(() => {
  vi.useFakeTimers();
  bus.length = 0;
  visible = 'visible';
  Object.assign(globalThis, { window: globalThis, document: { get visibilityState() { return visible; }, addEventListener() {}, removeEventListener() {} } });
});
afterEach(() => vi.useRealTimers());

async function seat(names: string[]) {
  const { Room } = await import('./room');
  const ps = [];
  for (const [i, name] of names.entries()) {
    const mem = new Map<string, string>();
    Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
    const p = { room: null as unknown as InstanceType<typeof Room>, r: null as RoomState | null, fail: '', here: true };
    p.room = new Room('TEST1', i === 0, 'niji', name, {
      onRoom: (r) => (p.r = r),
      onHostHere: (h) => (p.here = h),
      onFail: (f) => (p.fail = f),
      deal: (sides, range) => newGame(d, { mode: 'duel', range, seed: 5, sides }),
      apply: (s, a) => apply(d, s, a),
      cpuName: () => 'CPU',
    });
    ps.push(p);
    await vi.advanceTimersByTimeAsync(300);
  }
  return ps;
}
type P = Awaited<ReturnType<typeof seat>>;
/** 今いる人と、部屋主の端末が動かす CPU とで進める */
async function play(ps: P, turns: number) {
  let moved = 0;
  for (let i = 0; i < 900 && moved < turns; i++) {
    const was = Math.max(...ps.map((p) => p.r!.game!.count));
    for (const p of ps) {
      const g = p.r!.game!;
      if (g.over) return moved;
      const mine = p.r!.seats[g.turn] === p.room.me && !g.sides[g.turn].cpu;
      if (mine || (p.room.host && g.sides[g.turn].cpu)) p.room.act(cpuAction(d, g.sides[g.turn].cpu ? g : { ...g, sides: g.sides.map((x) => ({ ...x, cpu: 2 })) }));
    }
    await vi.advanceTimersByTimeAsync(400);
    moved += Math.max(...ps.map((p) => p.r!.game!.count)) - was;
  }
  return moved;
}
const agree = (ps: P) => {
  const a = ps[0].r!;
  for (const p of ps) expect([p.r!.host, p.r!.game?.count, p.r!.game?.sides.map((x) => x.score)]).toEqual([a.host, a.game?.count, a.game?.sides.map((x) => x.score)]);
};

test('部屋主が黙って消えても、次の人が引き継いで終局まで進む', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[1].room.begin(); // 始めるのは客でもよい
  await vi.advanceTimersByTimeAsync(300);
  await play(ps, 5);
  const n = ps[1].r!.game!.count;
  ps[0].room.close();
  await vi.advanceTimersByTimeAsync(20_000);
  const rest = ps.slice(1);
  expect(rest.filter((p) => p.room.host).length).toBe(1);
  expect(ps[1].r!.game!.count).toBeGreaterThanOrEqual(n);
  await play(rest, 999);
  await vi.advanceTimersByTimeAsync(500);
  expect(ps[1].r!.game!.over).toBe(true);
  agree(rest);
  // もう一局も、残った人だけで始まる
  ps[1].room.ready();
  ps[2].room.ready();
  await vi.advanceTimersByTimeAsync(500);
  expect(ps[2].r!.gameNo).toBe(2);
});
test('部屋主が自分から出ると、すぐ引き継ぐ', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[0].room.begin();
  await vi.advanceTimersByTimeAsync(300);
  ps[0].room.leave();
  await vi.advanceTimersByTimeAsync(300);
  expect(ps[1].room.host).toBe(true);
  expect(ps[1].fail).toBe('');
  await play(ps.slice(1), 999);
  expect(ps[2].r!.game!.over).toBe(true);
});
test('画面を消していた部屋主が戻ると、客として今の盤に入り、席も戻る', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[0].room.begin();
  await vi.advanceTimersByTimeAsync(300);
  await play(ps, 3);
  // A の時計だけ止める: 届く放送をためて、刻みも呼ばれない
  const a = bus[0];
  const tick = vi.spyOn(ps[0].room as unknown as { tick: () => void }, 'tick').mockImplementation(() => {});
  a.frozen = true;
  await vi.advanceTimersByTimeAsync(16_000);
  await play(ps.slice(1), 4);
  expect(ps[1].room.host).toBe(true);
  a.frozen = false;
  tick.mockRestore();
  for (const x of a.inbox.splice(0)) a.on?.({ payload: x });
  await vi.advanceTimersByTimeAsync(8000);
  expect(ps.filter((p) => p.room.host).length).toBe(1);
  agree(ps);
  expect(ps[1].r!.game!.sides[ps[1].r!.seats.indexOf(ps[0].room.me)].cpu).toBe(0);
});
test('電波が切れたのが客のほうなら、部屋主を名乗らず、戻れば今の盤に合う', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[0].room.begin();
  await vi.advanceTimersByTimeAsync(300);
  bus[1].online = false;
  await vi.advanceTimersByTimeAsync(40_000);
  expect(ps[1].room.host).toBe(false);
  expect(ps[1].here).toBe(false);
  await play([ps[0], ps[2]], 4);
  bus[1].online = true;
  await vi.advanceTimersByTimeAsync(8000);
  expect(ps.map((p) => p.room.host)).toEqual([true, false, false]);
  agree(ps);
});
test('部屋主の電波が切れたら、戻ったときに残りの人の盤に合わせる', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[0].room.begin();
  await vi.advanceTimersByTimeAsync(300);
  await play(ps, 2);
  bus[0].online = false;
  await vi.advanceTimersByTimeAsync(20_000);
  const n = ps[1].r!.game!.count;
  await play(ps.slice(1), 5);
  expect(ps[1].r!.game!.count).toBeGreaterThan(n);
  bus[0].online = true;
  await vi.advanceTimersByTimeAsync(8000);
  expect(ps.filter((p) => p.room.host).length).toBe(1);
  expect(ps[0].room.host).toBe(false);
  agree(ps);
});
test('動かない人の番は、だれでも CPU に任せられ、本人が触れれば戻る', async () => {
  const ps = await seat(['A', 'B', 'C']);
  ps[0].room.begin();
  await vi.advanceTimersByTimeAsync(300);
  const g = ps[0].r!.game!;
  const who = ps.findIndex((p) => p.room.me === ps[0].r!.seats[g.turn]);
  const seatNo = g.turn;
  ps[(who + 1) % 3].room.skip();
  await vi.advanceTimersByTimeAsync(3000);
  expect(ps[2].r!.game!.sides[seatNo].cpu).toBe(2);
  ps[who].room.awake();
  await vi.advanceTimersByTimeAsync(3000);
  expect(ps[2].r!.game!.sides[seatNo].cpu).toBe(0);
});
