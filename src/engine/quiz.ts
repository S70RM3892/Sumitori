import type { Dict, Word } from './dict';
import { shuffle } from './rng';

/** 4 択。まちがいの選択肢は同じ品詞・近いレベルから選び、意味が重なる語は外す */
export function choices(d: Dict, w: Word, rand: () => number = Math.random): string[] {
  const bits = (s: string) => s.replace(/〈[^〉]*〉|（[^）]*）/g, '').split(/[、，;；・]/).map((x) => x.trim()).filter(Boolean);
  const own = new Set([w.ja, ...w.others].flatMap(bits));
  const cores = new Set(w.cores);
  const out: string[] = [];
  const rank = (lv: string) => ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(lv);
  for (let i = 0; out.length < 3 && i < 4000; i++) {
    const c = d.words[Math.floor(rand() * d.words.length)];
    if (c.id === w.id || (i < 2000 && (c.pos !== w.pos || Math.abs(rank(c.lv) - rank(w.lv)) > 1))) continue;
    if (c.cores.some((x) => cores.has(x)) || bits(c.ja).some((x) => own.has(x))) continue;
    if (out.some((x) => x === c.ja || bits(x).some((y) => bits(c.ja).includes(y)))) continue;
    out.push(c.ja);
  }
  return shuffle([w.ja, ...out], rand);
}
