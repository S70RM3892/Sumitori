/**
 * しりとりのルール。画面にも通信にも依存しない。
 * 同じ状態に同じ手を当てれば必ず同じ結果になるので、オンラインでは手だけを送り合う。
 */
import { dealable, type Dict, inRange, isEasy, linked, type Range } from './dict';
import { next } from './rng';

export const HAND = 6;
/** 手番の始めに、つながる札が最低これだけある。x のように始まる語がほとんどない字のあとは、あるだけ */
const PLAYABLE = 3;
export const ROUNDS = 12;
export const LIVES = 3;
/** 相手が筆を置いたときにもらえる点 */
export const STOP_BONUS = 30;
/** 人数ごとの巡り。人が多いほど短くして、1 局の長さをそろえる */
export const roundsFor = (n: number): number => [0, 0, ROUNDS, 8, 6, 5, 4][n] ?? 4;
/** 筆を置いたとき、ほかの 1 人ずつに入る点 */
export const stopBonusFor = (n: number): number => Math.max(10, Math.round(STOP_BONUS / (n - 1) / 5) * 5);
/** 残りの巡り */
export const roundsLeft = (s: State): number => Math.ceil((roundsFor(s.sides.length) * s.sides.length - s.count) / s.sides.length);
/** 席の順位（同点は同じ順位） */
export const rankOf = (s: State, i: number): number => 1 + s.sides.filter((x) => x.score > s.sides[i].score).length;
/** 重ねた 1 文字ごとの点。さらに全体が、重ねた文字数だけ倍になる */
const PER_LETTER = 10;

export interface Side {
  name: string;
  /** 0 = 人 1〜3 = CPU の強さ */
  cpu: number;
  hand: number[];
  score: number;
  streak: number;
  right: number;
  wrong: number;
}
export interface Link {
  w: number;
  /** 置いた席。-1 は場が出した始まりの語 */
  by: number;
  k: number;
  pts: number;
  typed: boolean;
}
export type Outcome =
  | { kind: 'play'; by: number; link: Link }
  | { kind: 'miss'; by: number; w: number }
  | { kind: 'pass'; by: number; w: number };
export interface State {
  mode: 'duel' | 'solo';
  range: Range;
  rng: number;
  sides: Side[];
  turn: number;
  /** 済んだ手番の数 */
  count: number;
  chain: Link[];
  used: number[];
  lives: number;
  missed: { w: number; by: number }[];
  last: Outcome | null;
  over: boolean;
  /** しまい墨（最後の 1 巡）の、席ごとの倍率。まだなら null */
  finale: number[] | null;
  /** 逆転札: しまい墨で、追う人に配る深く重なる札。なければ -1 */
  chance: number;
}
export type Action = { type: 'play'; w: number; typed: boolean; ok: boolean } | { type: 'pass' };
export type Weight = (id: number) => number;

const flat: Weight = () => 1;

export function newGame(d: Dict, o: { mode: State['mode']; range: Range; seed: number; sides: { name: string; cpu: number }[] }, weight: Weight = flat): State {
  const s: State = {
    mode: o.mode,
    range: o.range,
    rng: o.seed,
    sides: o.sides.map((x) => ({ ...x, hand: [], score: 0, streak: 0, right: 0, wrong: 0 })),
    turn: 0,
    count: 0,
    chain: [],
    used: [],
    lives: LIVES,
    missed: [],
    last: null,
    over: false,
    finale: null,
    chance: -1,
  };
  open(d, s);
  refill(d, s, weight);
  return s;
}

/** これだけ重なれば大技として扱う */
export const DEEP = 5;
/** 場の語に、まだ出ていない札の語で重ねられるいちばん深い文字数 */
export function dream(d: Dict, s: State): number {
  const id = s.chain[s.chain.length - 1].w;
  const w = d.words[id].w;
  for (let k = d.deepest(id); k > 0; k--) if (d.after(w, k).some((x) => !s.used.includes(x) && dealable(d.words[x]))) return k;
  return 0;
}
export const tailOf = (d: Dict, s: State): string => d.words[s.chain[s.chain.length - 1].w].w;

/** 場が始まりの語を出す。続けやすい語から選ぶ */
function open(d: Dict, s: State): void {
  for (let i = 0; ; i++) {
    const w = d.words[Math.floor(next(s) * d.core)];
    const easy = w.w.length >= 5 && w.w.length <= 9 && !d.isDry(w.w) && d.startingWith(w.w.slice(-2)).length >= 5;
    if (s.used.includes(w.id) || (i < 400 && !(easy && inRange(w, 'kyote')))) continue;
    s.chain.push({ w: w.id, by: -1, k: 0, pts: 0, typed: false });
    s.used.push(w.id);
    return;
  }
}

/** 候補から 1 つ。重みの大きい語（復習したい語）を選びやすくする */
function pick(s: State, ids: number[], weight: Weight): number {
  let best = ids[Math.floor(next(s) * ids.length)];
  for (let i = 0; i < 4; i++) {
    const c = ids[Math.floor(next(s) * ids.length)];
    if (weight(c) > weight(best)) best = c;
  }
  return best;
}

function refill(d: Dict, s: State, weight: Weight): void {
  const side = s.sides[s.turn];
  const tail = tailOf(d, s);
  const free = (id: number) => !s.used.includes(id) && !s.sides.some((x) => x.hand.includes(id)) && inRange(d.words[id], s.range);
  const fits = (id: number) => linked(tail, d.words[id].w) > 0;

  // どの範囲でも、4 割ほどはやさしい語を配る
  const playable = (): number => {
    // 仕込み札: 次の人が深く重ねられる語を、ときどき混ぜる
    const seed = next(s) < 0.3;
    const easy = next(s) < 0.4;
    const r = next(s);
    for (let k = Math.min(r < 0.4 ? 1 : r < 0.72 ? 2 : tail.length, tail.length - 1); k > 0; k--) {
      const ids = d.after(tail, k).filter((id) => d.words[id].w !== tail && free(id));
      const bait = seed ? ids.filter((id) => d.deepest(id) >= DEEP) : [];
      if (bait.length) return pick(s, bait, weight);
      const soft = easy ? ids.filter((id) => isEasy(d.words[id])) : [];
      if (ids.length) return pick(s, soft.length ? soft : ids, weight);
    }
    // 範囲の中に無ければ、範囲の外からでも配る
    const any = d.after(tail, 1).filter((id) => fits(id) && !s.used.includes(id) && !s.sides.some((x) => x.hand.includes(id)) && dealable(d.words[id]));
    return any.length ? pick(s, any, weight) : -1;
  };
  const anyWord = (): number => {
    const easy = next(s) < 0.4;
    for (let i = 0; i < 400; i++) {
      const id = Math.floor(next(s) * d.core);
      if (free(id) && (!easy || i > 100 || isEasy(d.words[id]))) return id;
    }
    return -1;
  };

  side.hand = side.hand.filter((id) => !s.used.includes(id));
  while (side.hand.filter(fits).length < PLAYABLE) {
    const id = playable();
    if (id < 0) break;
    if (side.hand.length >= HAND) side.hand.splice(side.hand.findIndex((x) => !fits(x)), 1);
    side.hand.push(id);
  }
  // 逆転札: いちばん深く重なる札を 1 枚。もう手にあれば、それを使う
  s.chance = -1;
  if (s.finale && s.finale[s.turn] === FINALE.chase) {
    const depth = (id: number) => linked(tail, d.words[id].w);
    for (let k = tail.length - 1; k > 1 && s.chance < 0; k--) {
      const held = side.hand.find((id) => depth(id) === k);
      const ids = held === undefined ? d.after(tail, k).filter((id) => d.words[id].w !== tail && depth(id) === k && free(id)) : [];
      if (held !== undefined) s.chance = held;
      else if (ids.length) {
        s.chance = pick(s, ids, weight);
        if (side.hand.length >= HAND) side.hand.splice(side.hand.reduce((a, id, i) => (depth(id) < depth(side.hand[a]) ? i : a), 0), 1);
        side.hand.push(s.chance);
      }
    }
  }
  // 待っている側の札もいつも 6 枚にしておく（次の番までに見て考えられる）
  for (const x of s.sides) {
    x.hand = x.hand.filter((id) => !s.used.includes(id));
    while (x.hand.length < HAND) {
      const id = anyWord();
      if (id < 0) break;
      x.hand.push(id);
    }
  }
}

export interface Points {
  k: number;
  base: number;
  level: number;
  /** 長い語ほど高い。5 文字目から 1 文字ごとに 5 点 */
  length: number;
  streak: number;
  typed: boolean;
  total: number;
}
/** 難しさの点。札に無い語（レベルの印が無い語）は B2 と同じに扱う。3 文字までは略語などが多いので付けない */
export const hardness = (w: string, lv: string): number => (lv[0] === 'C' ? 30 : lv === 'B2' ? 15 : lv === 'B1' ? 5 : lv ? 0 : w.length > 3 ? 15 : 0);
/** しまい墨の倍率。先頭と、追う人 */
export const FINALE = { lead: 2, chase: 3 };
const boostOf = (s: State): number => s.finale?.[s.turn] ?? 1;
export const pointsFor = (d: Dict, s: State, id: number, typed: boolean): Points => pointsOf(d, s, d.words[id].w, d.words[id].lv, typed);
/** 書いている途中の、まだ語になっていないつづりの点も数えられる */
export function pointsOf(d: Dict, s: State, w: string, lv: string, typed: boolean): Points {
  const k = linked(tailOf(d, s), w);
  const length = Math.max(0, w.length - 4) * 5;
  const base = PER_LETTER * k;
  const level = hardness(w, lv);
  const streak = Math.min(s.sides[s.turn].streak, 5) * 5;
  return { k, base, level, length, streak, typed, total: (base + level + length + streak) * k * (typed ? 2 : 1) * boostOf(s) };
}

export type Problem = 'unknown' | 'used' | 'unlinked';
/** 書いた語が置けるか */
export function check(d: Dict, s: State, text: string): { id: number } | { problem: Problem } {
  const w = d.find(text);
  if (!w) return { problem: 'unknown' };
  if (s.used.includes(w.id)) return { problem: 'used' };
  if (!linked(tailOf(d, s), w.w)) return { problem: 'unlinked' };
  return { id: w.id };
}

/** 手を当てる。もとの状態は変えない。当てられない手なら null */
export function apply(d: Dict, prev: State, a: Action, weight: Weight = flat): State | null {
  if (prev.over) return null;
  const s = structuredClone(prev);
  const by = s.turn;
  const side = s.sides[by];
  if (a.type === 'play') {
    const w = d.words[a.w];
    if (!w || s.used.includes(a.w) || !linked(tailOf(d, s), w.w)) return null;
    if (!a.typed && !side.hand.includes(a.w)) return null;
    side.hand = side.hand.filter((x) => x !== a.w);
    if (a.ok) {
      const p = pointsFor(d, s, a.w, a.typed);
      const link: Link = { w: a.w, by, k: p.k, pts: p.total, typed: a.typed };
      side.score += p.total;
      side.streak++;
      side.right++;
      s.chain.push(link);
      s.used.push(a.w);
      s.last = { kind: 'play', by, link };
    } else {
      side.streak = 0;
      side.wrong++;
      s.missed.push({ w: a.w, by });
      s.used.push(a.w);
      s.last = { kind: 'miss', by, w: a.w };
      if (s.mode === 'solo') s.lives--;
    }
  } else {
    side.streak = 0;
    if (s.mode === 'solo') s.lives--;
    else s.sides.forEach((x, i) => i !== by && (x.score += stopBonusFor(s.sides.length)));
    open(d, s);
    s.last = { kind: 'pass', by, w: s.chain[s.chain.length - 1].w };
  }
  s.count++;
  s.over = s.mode === 'solo' ? s.lives <= 0 : s.count >= roundsFor(s.sides.length) * s.sides.length;
  if (!s.over) {
    const n = s.sides.length;
    if (s.mode === 'duel') s.turn = (s.turn + 1) % n;
    if (s.mode === 'duel' && s.count === (roundsFor(n) - 1) * n) {
      const top = Math.max(...s.sides.map((x) => x.score));
      s.finale = s.sides.map((x) => (x.score === top ? FINALE.lead : FINALE.chase));
    }
    refill(d, s, weight);
  }
  return s;
}

const CPU = [
  { acc: 1, greed: 0, write: 0 },
  { acc: 0.66, greed: 0.2, write: 0 },
  { acc: 0.78, greed: 0.6, write: 0.12 },
  { acc: 0.93, greed: 0.95, write: 0.3 },
];
/** CPU の手 */
export function cpuAction(d: Dict, s: State, rand: () => number = Math.random): Action {
  const side = s.sides[s.turn];
  const c = CPU[side.cpu];
  const tail = tailOf(d, s);
  const cards = side.hand.filter((id) => linked(tail, d.words[id].w));
  if (!cards.length) {
    if (rand() < c.write) {
      // 語を丸ごと重ねるのは反則なので、重なりは語の長さより短くする
      for (let k = Math.min(3, tail.length - 1); k > 0; k--) {
        const ids = d.after(tail, k).filter((id) => !s.used.includes(id) && d.words[id].w !== tail && dealable(d.words[id]));
        if (ids.length) return { type: 'play', w: ids[Math.floor(rand() * ids.length)], typed: true, ok: true };
      }
    }
    return { type: 'pass' };
  }
  const value = (id: number) => pointsFor(d, s, id, false).total + (d.isDry(d.words[id].w) ? 18 : 0);
  const w = rand() < c.greed ? cards.reduce((a, b) => (value(b) > value(a) ? b : a)) : cards[Math.floor(rand() * cards.length)];
  return { type: 'play', w, typed: false, ok: rand() < c.acc };
}
