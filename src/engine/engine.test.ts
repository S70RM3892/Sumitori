import { describe, expect, test } from 'vitest';
import raw from '../data/words.json';
import wideRaw from '../data/wide.json';
import rootsRaw from '../data/roots.json';
import { Dict, formsOf, inRange, linked, overlap, type RawWord } from './dict';
import { choices } from './quiz';
import { next } from './rng';
import { makeRoots, type RawRoot } from './roots';
import { apply, check, cpuAction, HAND, FINALE, newGame, pointsOf, rankOf, ROUNDS, roundsFor, STOP_BONUS, tailOf, type Action, type State } from './shiritori';

const d = new Dict(raw as unknown as RawWord[], (wideRaw as string[])[0]);
const seeded = (seed: number) => {
  const s = { rng: seed };
  return () => next(s);
};
const duel = (seed: number, a = 2, b = 2) => newGame(d, { mode: 'duel', range: 'all', seed, sides: [{ name: 'a', cpu: a }, { name: 'b', cpu: b }] });
function play(seed: number, a: number, b: number): { s: State; log: Action[] } {
  let s = duel(seed, a, b);
  const r = seeded(seed + 1);
  const log: Action[] = [];
  while (!s.over) {
    const act = cpuAction(d, s, r);
    log.push(act);
    s = apply(d, s, act)!;
    expect(s).not.toBeNull();
  }
  return { s, log };
}

test('重なりは最大の文字数で数える', () => {
  expect(overlap('address', 'essential')).toBe(3);
  expect(overlap('table', 'event')).toBe(1);
  expect(overlap('nation', 'nation')).toBe(1); // n→n。同じ語の使い回しは used で防ぐ
  expect(overlap('cat', 'dog')).toBe(0);
});

describe('しりとり', () => {
  test('枯れ字でなければ、手番の始めに続けられる札が 3 枚以上ある', () => {
    for (let seed = 0; seed < 60; seed++) {
      let s = duel(seed);
      const r = seeded(seed);
      while (!s.over) {
        const hand = s.sides[s.turn].hand;
        expect(hand.length).toBe(HAND);
        expect(new Set(hand).size).toBe(HAND);
        expect(hand.some((x) => s.used.includes(x))).toBe(false);
        if (!d.isDry(tailOf(d, s))) expect(hand.filter((x) => linked(tailOf(d, s), d.words[x].w)).length).toBeGreaterThanOrEqual(3);
        s = apply(d, s, cpuAction(d, s, r))!;
      }
    }
  });
  test('置かれた語は必ず前の語とつながり、同じ語は 2 度出ない', () => {
    for (let seed = 0; seed < 40; seed++) {
      const { s } = play(seed, 3, 1);
      expect(s.count).toBe(ROUNDS * 2);
      expect(new Set(s.chain.map((l) => l.w)).size).toBe(s.chain.length);
      s.chain.forEach((l, i) => l.by >= 0 && expect(linked(d.words[s.chain[i - 1].w].w, d.words[l.w].w)).toBe(l.k));
    }
  });
  test('同じ種と同じ手からは同じ結果になる（通信対戦の前提）', () => {
    const { s, log } = play(7, 2, 3);
    let t = JSON.parse(JSON.stringify(duel(7, 2, 3))) as State;
    for (const a of log) t = apply(d, JSON.parse(JSON.stringify(t)), a)!;
    expect(t).toEqual(s);
  });
  test('強い CPU ほどよく勝つ', () => {
    let win = 0;
    for (let i = 0; i < 80; i++) {
      const { s } = play(i, i % 2 ? 3 : 1, i % 2 ? 1 : 3);
      const strong = i % 2 ? 0 : 1;
      if (s.sides[strong].score > s.sides[1 - strong].score) win++;
    }
    expect(win).toBeGreaterThan(64);
  });
  test('筆を置くと相手に点が入り、新しい語から始まる', () => {
    const s = duel(3);
    const t = apply(d, s, { type: 'pass' })!;
    expect(t.sides[1].score).toBe(STOP_BONUS);
    expect(t.turn).toBe(1);
    expect(t.chain.length).toBe(2);
  });
  test('つながらない語・使った語・知らない語は書けない。手札にない札は出せない', () => {
    const s = duel(3);
    const tail = tailOf(d, s);
    expect(check(d, s, 'qqqq')).toEqual({ problem: 'unknown' });
    expect(check(d, s, tail)).toEqual({ problem: 'used' });
    const off = d.words.find((w) => !linked(tail, w.w) && w.w !== tail)!;
    expect(check(d, s, off.w)).toEqual({ problem: 'unlinked' });
    const other = d.startingWith(tail.slice(-1)).find((x) => !s.sides[0].hand.includes(x))!;
    expect(apply(d, s, { type: 'play', w: other, typed: false, ok: true })).toBeNull();
  });
  test('一人書きは 3 回のまちがいで終わる', () => {
    let s = newGame(d, { mode: 'solo', range: 'kyote', seed: 5, sides: [{ name: 'a', cpu: 0 }] });
    expect(s.sides[0].hand.every((x) => inRange(d.words[x], 'kyote'))).toBe(true);
    for (let i = 0; i < 3; i++) s = apply(d, s, { type: 'pass' })!;
    expect(s.over).toBe(true);
  });
});

test('4 択は必ず 4 つで、正解は 1 つだけ', () => {
  const r = seeded(1);
  for (let i = 0; i < 1500; i++) {
    const w = d.words[Math.floor(r() * d.words.length)];
    const c = choices(d, w, r);
    expect(new Set(c).size).toBe(4);
    expect(c.filter((x) => x === w.ja).length).toBe(1);
  }
});

test('根組みの札で必ず答えが組める', () => {
  const raws = rootsRaw as unknown as RawRoot[];
  for (let i = 0; i < 100; i++) {
    for (const q of makeRoots(raws, seeded(i))) {
      expect(q.parts.map((p) => p.text).join('')).toBe(q.word);
      const left = [...q.tiles];
      for (const p of q.parts) {
        const k = left.indexOf(p.text);
        expect(k, `${q.word}:${p.text}`).toBeGreaterThanOrEqual(0);
        left.splice(k, 1);
      }
    }
  }
});

test('記録は何度合わせても同じになり、良いほうが残る', async () => {
  const mem = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
  const { merge, records } = await import('../store');
  const a = { ...records(), solo: { best: 90, chain: 3 }, miss: { cat: { n: 1, ok: 0, t: 5 } } };
  const b = { ...records(), solo: { best: 40, chain: 8 }, miss: { cat: { n: 1, ok: 2, t: 9 }, dog: { n: 2, ok: 0, t: 1 } } };
  const m = merge(a, b);
  expect(m.solo).toEqual({ best: 90, chain: 8 });
  expect(m.miss.cat.ok).toBe(2);
  expect(merge(m, b)).toEqual(m);
  expect(merge(b, a)).toEqual(m);
});

test('重い語は札に出さない。似たつづりの普通の語は残る', () => {
  const off = (w: string) => !d.find(w) || !inRange(d.find(w)!, 'all');
  expect(['rape', 'sex', 'murder', 'suicide'].every(off)).toBe(true);
  expect(['grape', 'therapy', 'scrape', 'rapid'].filter((w) => d.find(w)).every((w) => !off(w))).toBe(true);
});

test('CPU は自分で書くときも反則の手を出さない', () => {
  for (let g = 0; g < 600; g++) {
    const seed = { rng: g + 1 };
    const r = () => next(seed);
    let s = newGame(d, { mode: 'duel', range: 'all', seed: g, sides: [{ name: 'a', cpu: 3 }, { name: 'b', cpu: 2 }] });
    while (!s.over) {
      const n = apply(d, s, cpuAction(d, s, r));
      expect(n).not.toBeNull();
      s = n!;
      if (!s.over) expect(s.sides.map((x) => new Set(x.hand).size)).toEqual([HAND, HAND]);
    }
  }
});

test('別の人がログインしたら前の人の記録は混ざらない。はじめてのログインでは端末の記録を引き継ぐ', async () => {
  const mem = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } });
  const { claim, mark, records } = await import('../store');
  mark('cat', false);
  claim('a');
  expect(records().miss.cat?.n).toBe(1);
  claim('a');
  expect(records().miss.cat?.n).toBe(1);
  claim('b');
  expect(records().miss).toEqual({});
});

test('基本語が札に出て、辞書の語は自分で書ける', () => {
  for (const w of ['grind', 'growth', 'grow', 'dog', 'water', 'eat', 'apple', 'tree']) expect(d.find(w)!.id, w).toBeLessThan(d.core);
  for (const w of ['go', 'growler', 'aardvark', 'teaspoon']) expect(d.find(w), w).toBeDefined();
  let easy = 0;
  let all = 0;
  for (let g = 0; g < 300; g++) {
    for (const range of ['kihon', 'niji'] as const) {
      const s = newGame(d, { mode: 'duel', range, seed: g, sides: [{ name: 'a', cpu: 0 }, { name: 'b', cpu: 0 }] });
      const hand = s.sides.flatMap((x) => x.hand);
      expect(hand.every((id) => id < d.core)).toBe(true);
      const n = hand.filter((id) => d.words[id].lv[0] === 'A').length;
      if (range === 'kihon') expect(n).toBe(hand.length);
      else {
        easy += n;
        all += hand.length;
      }
    }
  }
  expect(easy / all).toBeGreaterThan(0.4);
});
test('4 択に正解が 2 つ並ばない', () => {
  const bits = (x: string) => x.replace(/（[^）]*）|〈[^〉]*〉/g, '').split('、');
  for (let i = 0; i < d.core; i += 3) {
    const c = choices(d, d.words[i], seeded(i));
    expect(new Set(c).size).toBe(4);
    expect(c.filter((x) => bits(x).some((y) => bits(d.words[i].ja).includes(y))).length).toBe(1);
  }
});

test('3〜6 人でも順に回り、全員が同じ回数だけ打って終わる', () => {
  for (let n = 3; n <= 6; n++) {
    for (let g = 0; g < 25; g++) {
      const r = seeded(g * 10 + n);
      let s = newGame(d, { mode: 'duel', range: 'niji', seed: g, sides: Array.from({ length: n }, (_, i) => ({ name: `${i}`, cpu: 1 + (i % 3) })) });
      const turns = Array(n).fill(0) as number[];
      while (!s.over) {
        expect(s.turn).toBe(s.count % n);
        turns[s.turn]++;
        s = apply(d, s, cpuAction(d, s, r))!;
        expect(s).not.toBeNull();
        if (!s.over) expect(s.sides.every((x) => x.hand.length === HAND)).toBe(true);
      }
      expect(turns).toEqual(Array(n).fill(roundsFor(n)));
    }
  }
});
test('筆を置くと、ほかの全員に点が入る', () => {
  const s = apply(d, newGame(d, { mode: 'duel', range: 'niji', seed: 1, sides: ['a', 'b', 'c', 'd'].map((name) => ({ name, cpu: 0 })) }), { type: 'pass' })!;
  expect(s.sides.map((x) => x.score)).toEqual([0, 10, 10, 10]);
  expect([0, 1, 2, 3].map((i) => rankOf(s, i))).toEqual([4, 1, 1, 1]);
});

test('同じ重なりなら、長い語ほど点が高い', () => {
  const s = newGame(d, { mode: 'solo', range: 'all', seed: 3, sides: [{ name: 'a', cpu: 0 }] });
  const c = tailOf(d, s).slice(-1);
  const at = (n: number, typed = false) => pointsOf(d, s, c + '-'.repeat(n - 1), 'A1', typed).total;
  expect([3, 4, 5, 10].map((n) => at(n) - at(4))).toEqual([0, 0, 5, 30]);
  expect(at(10, true)).toBe(at(10) * 2);
});
test('同じ語なら、重ねるほど倍々に高い。やさしい語を深く重ねるほうが、難しい語を 1 文字だけ重ねるより高い', () => {
  const s = newGame(d, { mode: 'solo', range: 'all', seed: 3, sides: [{ name: 'a', cpu: 0 }] });
  const t = tailOf(d, s);
  const at = (k: number, lv: string, n: number) => pointsOf(d, s, (t.slice(-k) + '---------').slice(0, n), lv, false);
  const same = [1, 2, 3].map((k) => at(k, 'B2', 8).total);
  expect([1, 2, 3].map((k) => at(k, 'B2', 8).k)).toEqual([1, 2, 3]);
  expect(same).toEqual([45, 110, 195]);
  expect(at(3, 'A1', 5).total).toBeGreaterThan(at(1, 'C1', 10).total);
});
test('難しい語ほど点が高い', () => {
  const s = newGame(d, { mode: 'solo', range: 'all', seed: 3, sides: [{ name: 'a', cpu: 0 }] });
  const w = tailOf(d, s).slice(-1) + '-----';
  const at = (lv: string, typed = false) => pointsOf(d, s, w, lv, typed).total;
  expect(['A1', 'B1', 'B2', 'C1', ''].map((lv) => at(lv) - at('A1'))).toEqual([0, 5, 15, 30, 15]);
  expect(at('C1', true)).toBe(at('C1') * 2);
});
test('全角や空白まじりでも同じ語として認める', () => {
  for (const x of ['otherwise', 'Otherwise ', 'ｏｔｈｅｒｗｉｓｅ', 'other wise']) expect(d.find(x)?.w).toBe('otherwise');
});

test('しまい墨: 最後の 1 巡だけ、先頭は 2 倍、追う人は 3 倍。追う人には深く重なる札がある', () => {
  let chances = 0;
  for (const n of [2, 4]) {
    for (let g = 0; g < 40; g++) {
      const r = seeded(g + n);
      let s = newGame(d, { mode: 'duel', range: 'niji', seed: g, sides: Array.from({ length: n }, (_, i) => ({ name: `${i}`, cpu: 2 })) });
      while (!s.over) {
        const last = s.count >= (roundsFor(n) - 1) * n;
        expect(!!s.finale).toBe(last);
        if (s.finale) {
          const boost = s.finale[s.turn];
          const w = tailOf(d, s).slice(-1) + '----';
          expect(pointsOf(d, s, w, 'A1', false).total).toBe(pointsOf(d, { ...s, finale: null }, w, 'A1', false).total * boost);
          if (s.chance >= 0) {
            chances++;
            expect(boost).toBe(FINALE.chase);
            expect(s.sides[s.turn].hand).toContain(s.chance);
            expect(linked(tailOf(d, s), d.words[s.chance].w)).toBeGreaterThan(1);
          }
        } else expect(s.chance).toBe(-1);
        s = apply(d, s, cpuAction(d, s, r))!;
      }
    }
  }
  expect(chances).toBeGreaterThan(80);
});

test('重なりは何文字でも数える', () => {
  expect(overlap('denomination', 'nationalism')).toBe(6);
  expect(overlap('international', 'nationalism')).toBe(8);
});
test('-ly は無視してもよく、重なりの多いほうで数える', () => {
  const s = newGame(d, { mode: 'solo', range: 'all', seed: 3, sides: [{ name: 'a', cpu: 0 }] });
  const q = { ...s, chain: [{ ...s.chain[0], w: d.find('quickly')!.id }] };
  for (const w of ['kind', 'yellow', 'lyrics']) expect(check(d, q, w), w).toHaveProperty('id');
  expect(check(d, q, 'apple')).toEqual({ problem: 'unlinked' });
  expect(linked('quickly', 'lyrics')).toBe(2);
  expect(linked('nearly', 'early')).toBe(3);
  expect(linked('nearly', 'earth')).toBe(3);
});

test('どの字で終わっても、つながる札が配られる', () => {
  for (const range of ['kihon', 'kyote', 'niji', 'all'] as const) {
    for (const c of 'abcdefghiklmnoprstuvwxyz') {
      const from = d.words.find((w) => w.w.length > 3 && formsOf(w.w).length === 1 && w.w.endsWith(c));
      if (!from) continue;
      const s = newGame(d, { mode: 'duel', range, seed: 5, sides: [{ name: 'a', cpu: 2 }, { name: 'b', cpu: 2 }] });
      // 前の人がこの語を書いたことにする
      const link = linked(tailOf(d, s), from.w);
      const q = link ? s : { ...s, chain: [{ ...s.chain[0], w: d.words.find((w) => w.w.length > 3 && formsOf(w.w).length === 1 && w.w.endsWith(from.w[0]) && w.id !== from.id)!.id }] };
      const n = apply(d, q, { type: 'play', w: from.id, typed: true, ok: true })!;
      const fits = n.sides[n.turn].hand.filter((id) => linked(tailOf(d, n), d.words[id].w));
      expect(fits.length, `${range} ${from.w}`).toBeGreaterThanOrEqual(c === 'x' ? 1 : 3);
    }
  }
});
