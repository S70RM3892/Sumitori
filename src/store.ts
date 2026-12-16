/** 端末に残す記録と設定 */
import { useSyncExternalStore } from 'react';
import type { Range } from './engine/dict';

export interface Miss {
  /** まちがえた回数 */
  n: number;
  /** まちがえたあと、続けて正解した回数。2 回で帳面から消える */
  ok: number;
  /** 最後に変わった時刻（端末間で合わせるときに新しいほうを取る） */
  t: number;
}
export interface Records {
  solo: { best: number; chain: number };
  duel: { best: number; win: number; lose: number; draw: number };
  shingan: { best: number; plays: number };
  roots: { best: number; plays: number };
  miss: Record<string, Miss>;
}
export interface Prefs {
  sound: boolean;
  /** 墨をゆらすか。止めると、変わったときだけ描くので軽い */
  flow: boolean;
  /** 対局中のヒント（大技の予告、ly の案内、書いている途中の点） */
  hints: boolean;
  range: Range;
  cpu: number;
  /** CPU 戦の相手の数 */
  foes: number;
  /** ログインしていないとき、友達の部屋で見せる名前 */
  nick: string;
}
const RK = 'sumitori.records.v1';
const PK = 'sumitori.prefs.v1';
const OK = 'sumitori.owner';
const EMPTY: Records = {
  solo: { best: 0, chain: 0 },
  duel: { best: 0, win: 0, lose: 0, draw: 0 },
  shingan: { best: 0, plays: 0 },
  roots: { best: 0, plays: 0 },
  miss: {},
};
function read<T extends object>(key: string, base: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<T> | null;
    return v && typeof v === 'object' ? { ...base, ...v } : base;
  } catch {
    return base;
  }
}
let rec = read<Records>(RK, EMPTY);
let pre = read<Prefs>(PK, { sound: true, flow: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, hints: true, range: 'niji', cpu: 2, foes: 1, nick: '' });
const subs = new Set<() => void>();
export const watch = (f: () => void): (() => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function save(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // 保存できない端末でも、開いている間は遊べる
  }
  subs.forEach((f) => f());
}
export const records = () => rec;
export const prefs = () => pre;
export const useRecords = () => useSyncExternalStore(watch, records);
export const usePrefs = () => useSyncExternalStore(watch, prefs);
export function setPrefs(p: Partial<Prefs>): void {
  pre = { ...pre, ...p };
  save(PK, pre);
}
export function update(f: (r: Records) => Records): void {
  rec = f(rec);
  save(RK, rec);
}
/** この端末の記録を、ログインした人のものにする。前に別の人のものだったら、混ぜずに空から始める */
export function claim(uid: string): void {
  const owner = localStorage.getItem(OK);
  if (owner && owner !== uid) update(() => EMPTY);
  if (owner !== uid) localStorage.setItem(OK, uid);
}
/** 答えた結果を帳面に書く */
export function mark(word: string, ok: boolean): void {
  const old = rec.miss[word];
  if (ok && (!old || old.ok >= 2)) return;
  const m: Miss = ok ? { ...old, ok: old.ok + 1, t: Date.now() } : { n: (old?.n ?? 0) + 1, ok: 0, t: Date.now() };
  update((r) => ({ ...r, miss: { ...r.miss, [word]: m } }));
}
/** 帳面に残っている語（まちがいの多い順） */
export const openMisses = (r: Records): [string, Miss][] =>
  Object.entries(r.miss).filter(([, m]) => m.ok < 2).sort((a, b) => b[1].n - a[1].n || b[1].t - a[1].t);

/** 2 つの記録を合わせる。良いほう・多いほう・新しいほうを取るので、何度合わせても同じになる */
export function merge(a: Records, b: Partial<Records> | null): Records {
  if (!b) return a;
  const x = { ...EMPTY, ...b };
  const max = <T extends Record<string, number>>(p: T, q: T) => Object.fromEntries(Object.keys(p).map((k) => [k, Math.max(p[k], q?.[k] ?? 0)])) as T;
  const miss = { ...a.miss };
  for (const [w, m] of Object.entries(x.miss)) if (!miss[w] || miss[w].t < m.t) miss[w] = m;
  return { solo: max(a.solo, x.solo), duel: max(a.duel, x.duel), shingan: max(a.shingan, x.shingan), roots: max(a.roots, x.roots), miss };
}
