/** 真贋: 同じ語を使った文の中から、意味が食い違っている 1 文を見抜く */
import { shuffle } from './rng';

export type RawShin = [word: string, pos: string, ja: string, en: string, enJa: string, fake: string, more: string, para: string, lv: string];
export interface ShinQ {
  word: string;
  pos: string;
  ja: string;
  para: string;
  /** 正しい文の和訳 */
  enJa: string;
  lines: { text: string; fake: boolean }[];
}
export const SHIN_COUNT = 10;
/** 墨が乾くまで（この間に見抜くほど点が高い） */
export const DRY_MS = 18000;

export function makeShin(raw: RawShin[], rand: () => number = Math.random): ShinQ[] {
  const seen = new Set<string>();
  const picked = shuffle(raw, rand).filter((q) => !seen.has(q[0]) && seen.add(q[0])).slice(0, SHIN_COUNT * 3);
  // 後半は 3 文にするので、文が足りる問題を後ろに回す
  const three = picked.filter((q) => q[6]).slice(0, SHIN_COUNT / 2);
  const two = picked.filter((q) => !three.includes(q)).slice(0, SHIN_COUNT - three.length);
  return [...two.map((q) => build(q, false, rand)), ...three.map((q) => build(q, true, rand))];
}
function build(q: RawShin, three: boolean, rand: () => number): ShinQ {
  const lines = [{ text: q[3], fake: false }, { text: q[5], fake: true }];
  if (three) lines.push({ text: q[6], fake: false });
  return { word: q[0], pos: q[1], ja: q[2], para: q[7], enJa: q[4], lines: shuffle(lines, rand) };
}
/** 見抜いたときの点。速さと連続で増える */
export const shinPoints = (ms: number, streak: number): number => 50 + Math.round(50 * Math.max(0, 1 - ms / DRY_MS)) + Math.min(streak, 5) * 10;
