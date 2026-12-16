// 単語道場（Kioxia）のデータから、このゲーム用の軽いデータを作る。
//   npm run data -- <builtin.json> <語源博物館の txt があるフォルダ> <EJDict-hand の src フォルダ>
// 出力:
//   src/data/words.json         しりとり用: [見出し語, 品詞, レベル, 意味, 同じ語の別の意味, 概念ラベル]
//                               （道場に無い基本語は data/basic.txt から足す）
//   src/data/wide.json          自分で書くときだけ使える語と短い訳（EJDict-hand、CC0）
//   src/data/roots.json         根組み用: 語と部分
//   public/data/ex-<a..z>.json  語 → [例文, 和訳]（その語を見せるときだけ読む）
//   public/data/shin-<n>.json   真贋用の問題（1 局に 2 束だけ読む）
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [builtin, museumDir, ejDir] = process.argv.slice(2);
if (!builtin || !museumDir || !ejDir) {
  console.error('usage: npm run data -- <builtin.json> <museum dir> <EJDict src dir>');
  process.exit(1);
}
const { version, words } = JSON.parse(readFileSync(builtin, 'utf8'));
const POS = { noun: '名', verb: '動', adjective: '形', adverb: '副', phrase: '句', preposition: '前', conjunction: '接', other: '他' };

// 人の死や暴力などを、真贋のとぼけた誤用文で扱わない
const GRAVE = /suicid|rape|murder|genocid|massacre|slaughter|abus|molest|terroris|holocaust|lynch|tortur|corpse|stillb|miscarr|abort|cancer|funeral|bereave|slave/i;

const single = words.filter((w) => /^[a-z]{3,14}$/.test(w.headword));
const seen = new Set();
const list = [];
const examples = {};
for (const w of single) {
  if (seen.has(w.headword)) continue;
  seen.add(w.headword);
  const s = w.senses[0];
  list.push([w.headword, POS[s.pos ?? w.pos] ?? '他', w.level, s.meaning, w.senses.slice(1).map((x) => x.meaning), [...new Set(w.senses.flatMap((x) => x.core ?? []))]]);
  (examples[w.headword[0]] ??= {})[w.headword] = [s.exampleEn, s.exampleJa];
}
// 道場は受験用なので、dog や water のような基本語をここで足す
let sect = null;
for (const line of readFileSync('data/basic.txt', 'utf8').split(/\r?\n/)) {
  const h = line.match(/^\[(.) (..)\]$/);
  if (h) sect = h;
  else if (sect && line.includes('=')) {
    for (const item of line.split('|')) {
      const [w, ja] = item.split('=');
      if (!/^[a-z]{2,14}$/.test(w) || !ja) throw new Error(`basic.txt: ${item}`);
      if (seen.has(w)) continue;
      seen.add(w);
      list.push([w, sect[1], sect[2], ja, [], []]);
    }
  }
}
// 自分で書ける語: 英和辞書にある小文字 1 語の見出し
const gloss = (text) => {
  for (const sense of text.split(' / ')) {
    // 頭の印だけを見る。途中の「（《略》kg）」などは語そのものの印ではない
    if (/(差別|卑|略|接頭|接尾|固)/.test(sense.match(/^(\s*《[^》]*》)*/)[0])) continue;
    const bare = sense.replace(/《[^》]*》|[『』]/g, '').trim();
    // 「〈人〉をがっかりさせる」は「〜をがっかりさせる」に
    const head = /^(〈[^〉]*〉|\([^()]*\)|\[[^\]]*\])+(を|に|の|が|と|で|から)/.test(bare) ? '〜' : '';
    const t = bare.replace(/\([^()]*\)|\[[^\]]*\]|〈[^〉]*〉/g, '').replace(/^[\s,;:]+/, '').replace(/…/g, '〜').trim();
    const ref = t.match(/^=\s*([a-zA-Z' -]+)/) ?? t.match(/^([a-z]{4,})\s*\d?$/);
    if (ref) return `${ref[1].trim()} と同じ`;
    const ja = head + t.split(/[,;:]/).map((x) => x.trim()).filter(Boolean).slice(0, 2).join('、');
    if (ja && /[ぁ-んァ-ヶ一-龠]/.test(ja)) return ja.length > 26 ? `${ja.slice(0, 25)}…` : ja;
  }
  return '';
};
const VULGAR = /fuck|(?<!mi)shit|cunt|^nigg(er|a)|faggot|^(cock|cocksucker|twat|whore|slut|wank|wanker|dyke|spic|chink|kike|wop|coon)$/;
// 略記として載っているだけの見出し
const ABBR = new Set(['dm', 'lb', 'qq', 'dup', 'fem', 'ult']);
const wide = new Map();
for (const c of 'abcdefghijklmnopqrstuvwxyz') {
  for (const line of readFileSync(join(ejDir, `${c}.txt`), 'utf8').split(/\r?\n/)) {
    const i = line.indexOf('\t');
    if (i < 0) continue;
    const ja = gloss(line.slice(i + 1));
    if (!ja) continue;
    for (const w of line.slice(0, i).split(',').map((x) => x.trim())) if (/^[a-z]{2,18}$/.test(w) && !seen.has(w) && !wide.has(w) && !VULGAR.test(w) && !ABBR.has(w)) wide.set(w, ja);
  }
}
writeFileSync('src/data/wide.json', JSON.stringify([[...wide].map((x) => x.join('\t')).join('\n')]));
list.sort((a, b) => (a[0] < b[0] ? -1 : 1));
mkdirSync('src/data', { recursive: true });
rmSync('public/data', { recursive: true, force: true });
mkdirSync('public/data', { recursive: true });
writeFileSync('src/data/words.json', JSON.stringify(list));
for (const [c, m] of Object.entries(examples)) writeFileSync(`public/data/ex-${c}.json`, JSON.stringify(m));

// 真贋: [見出し語, 品詞, 意味, 正しい文, 訳, 誤った文, もう 1 つの正しい文（あれば）, 言い換え, レベル]
const shin = [];
for (const w of words) {
  for (const s of w.senses) {
    if (!s.misuse || !s.misuse.includes('{{') || !s.exampleEn.includes('{{')) continue;
    if (GRAVE.test(w.headword + ' ' + s.exampleEn + ' ' + s.misuse)) continue;
    const more = (s.moreExamples ?? []).find((m) => m.en.includes('{{') && !GRAVE.test(m.en));
    shin.push([w.headword, POS[s.pos ?? w.pos] ?? '他', s.meaning, s.exampleEn, s.exampleJa, s.misuse, more?.en ?? '', (s.paraphrase ?? []).join(' / '), w.level]);
  }
}
// 束の中身がかたよらないように、決まった順で散らす
const SHARDS = 24;
const shards = Array.from({ length: SHARDS }, () => []);
shin.forEach((q, i) => shards[(i * 7) % SHARDS].push(q));
shards.forEach((q, i) => writeFileSync(`public/data/shin-${i}.json`, JSON.stringify(q)));

// 根組み
const roots = new Map();
for (const [file, room] of [['1-prefix.txt', 0], ['2-root.txt', 1], ['3-suffix.txt', 2]]) {
  void room;
  for (const raw of readFileSync(join(museumDir, file), 'utf8').split(/\r?\n/)) {
    if (!raw.startsWith('- ')) continue;
    const [word, parts, meaning] = raw.slice(2).split('|').map((x) => x.trim());
    const ps = parts.split(' + ').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim().replace(/^~/, ''), p.slice(i + 1).trim()];
    });
    if (!/^[a-z]+$/.test(word) || ps.length < 2 || ps.some(([t]) => !t)) continue;
    const old = roots.get(word);
    if (!old || ps.length > old[2].length) roots.set(word, [word, meaning, ps]);
  }
}
writeFileSync('src/data/roots.json', JSON.stringify([...roots.values()]));
writeFileSync('src/data/version.json', JSON.stringify({ kioxia: version, words: list.length, shin: shin.length, shards: SHARDS, wide: wide.size, roots: roots.size }));
console.log({ version, words: list.length, wide: wide.size, shin: shin.length, roots: roots.size });
