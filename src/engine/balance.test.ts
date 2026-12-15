import { expect, test } from 'vitest';
import raw from '../data/words.json';
import { Dict, overlap, type RawWord } from './dict';
import { next } from './rng';
import { apply, cpuAction, newGame, pointsFor, tailOf, type Action, type State } from './shiritori';

const d = new Dict(raw as unknown as RawWord[]);

/** 人のまね: 意味を 8 割あて、点の高い札を好み、詰まったときたまに自分で書く */
function person(s: State, r: () => number): Action {
  const tail = tailOf(d, s);
  const cards = s.sides[s.turn].hand.filter((id) => overlap(tail, d.words[id].w));
  if (!cards.length) {
    const ids = d.startingWith(tail.slice(-1)).filter((id) => !s.used.includes(id) && d.words[id].w !== tail);
    return r() < 0.3 && ids.length ? { type: 'play', w: ids[0], typed: true, ok: true } : { type: 'pass' };
  }
  const best = cards.reduce((a, b) => (pointsFor(d, s, b, false).total > pointsFor(d, s, a, false).total ? b : a));
  return { type: 'play', w: r() < 0.7 ? best : cards[Math.floor(r() * cards.length)], typed: false, ok: r() < 0.8 };
}

function winRate(cpu: number, games = 400): number {
  let win = 0;
  for (let g = 0; g < games; g++) {
    const seed = { rng: g * 7919 + cpu };
    const r = () => next(seed);
    let s = newGame(d, { mode: 'duel', range: 'niji', seed: g, sides: [{ name: 'p', cpu: 0 }, { name: 'c', cpu }] });
    while (!s.over) s = apply(d, s, s.turn === 0 ? person(s, r) : cpuAction(d, s, r))!;
    if (s.sides[0].score > s.sides[1].score) win++;
  }
  return win / games;
}

test('意味が 8 割分かる人の勝率: 淡墨にはよく勝ち、中墨とは五分、濃墨には苦戦する', () => {
  const [easy, mid, hard] = [1, 2, 3].map((c) => winRate(c));
  console.log('勝率', easy, mid, hard);
  expect(easy).toBeGreaterThan(0.75);
  expect(mid).toBeGreaterThan(0.42);
  expect(mid).toBeLessThan(0.62);
  expect(hard).toBeLessThan(0.35);
  expect(hard).toBeGreaterThan(0.08);
});
