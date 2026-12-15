/** 単語の辞書と、しりとりのつながりの索引 */
export type RawWord = [word: string, pos: string, level: string, meaning: string, others: string[], cores: string[]];
export interface Word {
  id: number;
  w: string;
  pos: string;
  lv: string;
  ja: string;
  others: string[];
  cores: string[];
}
export const MAX_OVERLAP = 4;

/** a の終わりと b の始まりが重なる最大の文字数（1〜4）。つながらなければ 0 */
export function overlap(a: string, b: string): number {
  for (let k = Math.min(MAX_OVERLAP, a.length - 1, b.length - 1); k > 0; k--) if (a.endsWith(b.slice(0, k))) return k;
  return 0;
}

export class Dict {
  readonly words: Word[];
  private byWord = new Map<string, number>();
  private byPrefix = new Map<string, number[]>();

  constructor(raw: RawWord[]) {
    this.words = raw.map(([w, pos, lv, ja, others, cores], id) => ({ id, w, pos, lv, ja, others, cores }));
    for (const x of this.words) {
      this.byWord.set(x.w, x.id);
      for (let k = 1; k <= Math.min(MAX_OVERLAP, x.w.length - 1); k++) {
        const p = x.w.slice(0, k);
        const list = this.byPrefix.get(p);
        if (list) list.push(x.id);
        else this.byPrefix.set(p, [x.id]);
      }
    }
  }

  find(w: string): Word | undefined {
    const id = this.byWord.get(w.trim().toLowerCase());
    return id === undefined ? undefined : this.words[id];
  }
  startingWith(prefix: string): number[] {
    return this.byPrefix.get(prefix) ?? [];
  }
  /** 枯れ字: この字で始まる語がとても少なく、続けにくい終わり方（y・x・z・k など） */
  isDry(w: string): boolean {
    return this.startingWith(w.slice(-1)).length < 30;
  }
}

/** 範囲。配られる札だけに効き、自分で書く語はどの語でもよい */
export type Range = 'kyote' | 'niji' | 'all';
export const RANGES: { id: Range; name: string }[] = [
  { id: 'kyote', name: '共テまで' },
  { id: 'niji', name: '二次まで' },
  { id: 'all', name: 'すべて' },
];
/** 遊びの札や CPU の手には出さない語（自分で書くのはかまわない） */
const GRAVE = /suicid|^rap(e|ed|ist)$|murder|genocid|massacre|slaughter|abus|molest|terroris|holocaust|lynch|tortur|corpse|miscarr|abort|cancer|funeral|bereave|slave|^sex/;
export const dealable = (w: Word) => !GRAVE.test(w.w);
export function inRange(w: Word, r: Range): boolean {
  if (!dealable(w)) return false;
  if (r === 'all') return true;
  return r === 'kyote' ? /^(A|B1)/.test(w.lv) : /^(A|B)/.test(w.lv);
}
