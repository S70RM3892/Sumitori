import { Dict, type RawWord } from '../engine/dict';
import type { RawRoot } from '../engine/roots';
import type { RawShin } from '../engine/shingan';
import version from './version.json';

let dict: Promise<Dict> | null = null;
export const loadDict = (): Promise<Dict> =>
  (dict ??= Promise.all([import('./words.json'), import('./wide.json')]).then(([m, x]) => new Dict(m.default as unknown as RawWord[], (x.default as string[])[0])).catch((e) => {
    dict = null;
    throw e;
  }));
export const loadRoots = (): Promise<RawRoot[]> => import('./roots.json').then((m) => m.default as unknown as RawRoot[]);

const cache = new Map<string, Promise<unknown>>();
function json<T>(name: string): Promise<T> {
  let p = cache.get(name);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p as Promise<T>;
}
export async function loadShin(): Promise<RawShin[]> {
  const a = Math.floor(Math.random() * version.shards);
  const b = (a + 1 + Math.floor(Math.random() * (version.shards - 1))) % version.shards;
  return (await Promise.all([json<RawShin[]>(`shin-${a}`), json<RawShin[]>(`shin-${b}`)])).flat();
}
export async function example(word: string): Promise<{ en: string; ja: string } | null> {
  try {
    const e = (await json<Record<string, [string, string]>>(`ex-${word[0]}`))[word];
    return e ? { en: e[0], ja: e[1] } : null;
  } catch {
    return null;
  }
}
