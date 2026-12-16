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
/** 頭の索引を作る文字数。これより長い重なりも数える */
const INDEXED = 4;

/** a の終わりと b の始まりが重なる最大の文字数。語を丸ごとは重ねない。つながらなければ 0 */
export function overlap(a: string, b: string): number {
  for (let k = Math.min(a.length, b.length) - 1; k > 0; k--) if (a.endsWith(b.slice(0, k))) return k;
  return 0;
}

/** 全角の英字や、変換で入った空白も、半角の小文字 1 語としてそろえる */
export const clean = (s: string): string => s.normalize('NFKC').replace(/[\s\u200b\ufeff]/g, '').toLowerCase();

/** つなぐのに使える形。-ly の語は、ly を無視してもよい（quickly の次は k でも y でもよい） */
export const formsOf = (w: string): string[] => (w.length > 3 && w.endsWith('ly') ? [w, w.slice(0, -2)] : [w]);
/** 前の語 a と次の語 b の重なり。ly を無視したほうが多く重なるなら、そちらで数える */
export const linked = (a: string, b: string): number => Math.max(...formsOf(a).map((f) => overlap(f, b)));
/** ly を無視したときだけ、その重なりになる */
export const skipsLy = (a: string, b: string): boolean => linked(a, b) > overlap(a, b);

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
      for (let k = 1; k <= Math.min(INDEXED, x.w.length - 1); k++) {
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
    const ids = this.byPrefix.get(prefix.slice(0, INDEXED)) ?? [];
    return prefix.length <= INDEXED ? ids : ids.filter((id) => this.words[id].w.length > prefix.length && this.words[id].w.startsWith(prefix));
  }
  /** 前の語と、尻の k 文字でつながる語 */
  after(prev: string, k: number): number[] {
    return formsOf(prev).flatMap((f) => (k < f.length ? this.startingWith(f.slice(-k)) : []));
  }
  private deep = new Map<number, number>();
  /** この語の次に、札の語でできるいちばん深い重なり */
  deepest(id: number): number {
    let k = this.deep.get(id);
    if (k === undefined) {
      const w = this.words[id].w;
      for (k = w.length - 1; k > 0; k--) if (this.after(w, k).some((x) => x !== id && dealable(this.words[x]))) break;
      this.deep.set(id, k);
    }
    return k;
  }
  /** 枯れ字: この字で始まる語がとても少なく、続けにくい終わり方（y・x・z・k など） */
  isDry(w: string): boolean {
    return this.after(w, 1).length < 30;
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
