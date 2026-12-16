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

/** 全角の英字や、変換で入った空白も、半角の小文字 1 語としてそろえる */
export const clean = (s: string): string => s.normalize('NFKC').replace(/[\s\u200b\ufeff]/g, '').toLowerCase();

/**
 * つなぐときと長さを数えるときの形。-ly は数えない（quickly の次は quick からつなぐ）。
 * -ly の語は山ほどあるのに y で始まる語は 20 ほどしかなく、ly をつけるだけで相手を止められてしまうため。
 */
export const stem = (w: string): string => (w.length > 3 && w.endsWith('ly') ? w.slice(0, -2) : w);

export class Dict {
  /** 前半 core 語が札や CPU の手に使う語。その後ろは、自分で書いたときだけ認める語 */
  readonly words: Word[];
  readonly core: number;
  private byWord = new Map<string, number>();
  private byPrefix = new Map<string, number[]>();

  constructor(raw: RawWord[], wide = '') {
    this.words = raw.map(([w, pos, lv, ja, others, cores], id) => ({ id, w, pos, lv, ja, others, cores }));
    this.core = this.words.length;
    for (const x of this.words) {
      this.byWord.set(x.w, x.id);
      for (let k = 1; k <= Math.min(MAX_OVERLAP, x.w.length - 1); k++) {
        const p = x.w.slice(0, k);
        const list = this.byPrefix.get(p);
        if (list) list.push(x.id);
        else this.byPrefix.set(p, [x.id]);
      }
    }
    for (const line of wide ? wide.split('\n') : []) {
      const [w, ja] = line.split('\t');
      this.byWord.set(w, this.words.length);
      this.words.push({ id: this.words.length, w, pos: '', lv: '', ja, others: [], cores: [] });
    }
  }

  find(w: string): Word | undefined {
    const id = this.byWord.get(clean(w));
    return id === undefined ? undefined : this.words[id];
  }
  startingWith(prefix: string): number[] {
    return this.byPrefix.get(prefix) ?? [];
  }
  /** 枯れ字: この字で始まる語がとても少なく、続けにくい終わり方（y・x・z・k など） */
  isDry(w: string): boolean {
    return this.startingWith(stem(w).slice(-1)).length < 30;
  }
}

/** 範囲。配られる札だけに効き、自分で書く語はどの語でもよい */
export type Range = 'kihon' | 'kyote' | 'niji' | 'all';
export const RANGES: { id: Range; name: string }[] = [
  { id: 'kihon', name: '基本' },
  { id: 'kyote', name: '共テまで' },
  { id: 'niji', name: '二次まで' },
  { id: 'all', name: 'すべて' },
];
/** 遊びの札や CPU の手には出さない語（自分で書くのはかまわない） */
const GRAVE = /suicid|^rap(e|ed|ist)$|murder|genocid|massacre|slaughter|abus|molest|terroris|holocaust|lynch|tortur|corpse|miscarr|abort|cancer|funeral|bereave|slave|^sex/;
export const dealable = (w: Word) => !GRAVE.test(w.w);
/** 中学までに出会うような、やさしい語 */
export const isEasy = (w: Word) => w.lv[0] === 'A';
export function inRange(w: Word, r: Range): boolean {
  if (!dealable(w)) return false;
  if (r === 'all') return true;
  if (r === 'kihon') return isEasy(w);
  return r === 'kyote' ? /^(A|B1)/.test(w.lv) : /^(A|B)/.test(w.lv);
}
