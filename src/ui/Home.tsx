import { useEffect } from 'react';
import type { Drop } from '../ink/nagashi';
import { water } from '../ink/water';
import { openMisses, setPrefs, usePrefs, useRecords } from '../store';
import { AccountButton } from './Account';

const GAMES = [
  { to: 'shiritori', name: 'しりとり', line: '前の語の終わりに、次の語の頭を重ねる。' },
  { to: 'shingan', name: '真贋', line: '意味の食い違う一文を見抜く。' },
  { to: 'roots', name: '根組み', line: '接頭辞と語根から、語を組む。' },
];

export function Home() {
  const rec = useRecords();
  const prefs = usePrefs();
  const misses = openMisses(rec).length;
  useEffect(() => {
    water.clear();
    const tall = innerHeight > innerWidth;
    water.center(innerWidth * (tall ? 0.26 : 0.17), innerHeight * (tall ? 0.27 : 0.5));
    const kinds: Drop['kind'][] = [1, 0, 2, 1, 0, 1, 2, 0];
    water.scatter(
      Array.from({ length: 26 }, (_, i) => {
        return {
          x: (Math.random() - 0.5) * 0.09,
          y: (Math.random() - 0.5) * 0.09,
          r: 0.07 + Math.random() * 0.09,
          kind: kinds[i % 8],
          tone: 0.2 + Math.random() * 0.8,
        };
      }),
    );
  }, []);
  const played = rec.duel.win + rec.duel.lose + rec.duel.draw;
  const best: Record<string, string> = {
    shiritori: played ? `${rec.duel.win}勝 ${rec.duel.lose}敗` : rec.solo.best ? `一人書き 最高${rec.solo.best}点` : '',
    shingan: rec.shingan.best ? `最高${rec.shingan.best}点` : '',
    roots: rec.roots.best ? `最高${rec.roots.best}点` : '',
  };
  return (
    <main className="home">
      <a className="back" href="https://s70rm3892.github.io/">
        墨の蔵
      </a>
      <h1>墨しりとり</h1>
      <nav aria-label="遊び">
        {GAMES.map((g) => (
          <a key={g.to} href={`#/${g.to}`}>
            <b>{g.name}</b>
            <span>{g.line}</span>
            {best[g.to] && <small>{best[g.to]}</small>}
          </a>
        ))}
      </nav>
      <div className="foot">
        <a href="#/notebook">にじみ帳{misses > 0 && ` ${misses}語`}</a>
        <AccountButton />
        <button onClick={() => setPrefs({ sound: !prefs.sound })} aria-pressed={prefs.sound}>
          音 {prefs.sound ? 'あり' : 'なし'}
        </button>
        <button onClick={() => setPrefs({ flow: !prefs.flow })} aria-pressed={prefs.flow}>
          墨 {prefs.flow ? '動く' : '静止'}
        </button>
        <button onClick={() => setPrefs({ hints: !prefs.hints })} aria-pressed={prefs.hints}>
          ヒント {prefs.hints ? 'あり' : 'なし'}
        </button>
      </div>
    </main>
  );
}
