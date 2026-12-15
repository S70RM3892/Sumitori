// 単語道場（Kioxia）のデータから、このゲーム用の軽いデータを作る。
//   npm run data -- <builtin.json> <語源博物館の txt があるフォルダ>
// 出力:
//   src/data/words.json         しりとり用: [見出し語, 品詞, レベル, 意味, 同じ語の別の意味, 概念ラベル]
//   src/data/roots.json         根組み用: 語と部分
//   public/data/ex-<a..z>.json  語 → [例文, 和訳]（その語を見せるときだけ読む）
//   public/data/shin-<n>.json   真贋用の問題（1 局に 2 束だけ読む）
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [builtin, museumDir] = process.argv.slice(2);
if (!builtin || !museumDir) {
  console.error('usage: npm run data -- <builtin.json> <museum dir>');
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
writeFileSync('src/data/version.json', JSON.stringify({ kioxia: version, words: list.length, shin: shin.length, shards: SHARDS, roots: roots.size }));
console.log({ version, words: list.length, shin: shin.length, roots: roots.size });
