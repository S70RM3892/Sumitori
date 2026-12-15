/** 根組み: 意味を見て、接頭辞・語根・接尾辞の札から語を組む */
import { shuffle } from './rng';

export type RawRoot = [word: string, ja: string, parts: [text: string, gloss: string][]];
export interface RootQ {
  word: string;
  ja: string;
  parts: { text: string; gloss: string }[];
  tiles: string[];
}
export const ROOT_COUNT = 8;
const TILES = 8;

export function makeRoots(raw: RawRoot[], rand: () => number = Math.random): RootQ[] {
  const all = shuffle(raw, rand);
  // 2 つの部分から始め、後半は 3 つ以上の語
  const two = all.filter((r) => r[2].length === 2).slice(0, ROOT_COUNT / 2);
  const more = all.filter((r) => r[2].length > 2).slice(0, ROOT_COUNT - two.length);
  return [...two, ...more].map((r) => build(r, raw, rand));
}
function build([word, ja, ps]: RawRoot, raw: RawRoot[], rand: () => number): RootQ {
  const parts = ps.map(([text, gloss]) => ({ text, gloss }));
  const tiles = parts.map((p) => p.text);
  // 同じ位置（語頭・語中・語末）に来る、別の部分を混ぜる
  const at = (r: RawRoot, i: number) => (i === 0 ? r[2][0] : i === parts.length - 1 ? r[2][r[2].length - 1] : r[2][Math.floor(r[2].length / 2)])[0];
  for (let i = 0; tiles.length < Math.max(TILES, parts.length + 4) && i < 2000; i++) {
    const t = at(raw[Math.floor(rand() * raw.length)], i % parts.length);
    if (!tiles.includes(t) && t.length <= 9) tiles.push(t);
  }
  return { word, ja, parts, tiles: shuffle(tiles, rand) };
}
export const rootPoints = (miss: number, streak: number): number => Math.max(20, 100 - miss * 30) + Math.min(streak, 5) * 10;
