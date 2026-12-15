/** 根組み: 接頭辞・語根・接尾辞の札から語を組む */
import { useEffect, useMemo, useState } from 'react';
import { loadRoots } from '../data/load';
import { makeRoots, rootPoints, type RawRoot } from '../engine/roots';
import { sound } from '../ink/sound';
import { water } from '../ink/water';
import { save } from '../online/session';
import { mark, update } from '../store';
import { Back, Count, Example, Eye, Ink, Loading, Missed, savePrint, useLoad } from './parts';

export function Roots() {
  const { data, error, reload } = useLoad(loadRoots);
  const [n, setN] = useState(0);
  if (!data) return <Loading error={error} retry={reload} />;
  return <Play key={n} raw={data} again={() => setN(n + 1)} />;
}

function Play({ raw, again }: { raw: RawRoot[]; again: () => void }) {
  const qs = useMemo(() => makeRoots(raw), [raw]);
  const [i, setI] = useState(0);
  /** 置いた札（tiles の添え字） */
  const [put, setPut] = useState<number[]>([]);
  const [miss, setMiss] = useState(0);
  const [done, setDone] = useState(false);
  const [score, setScore] = useState(0);
  const [got, setGot] = useState(0);
  const [streak, setStreak] = useState(0);
  const [missed, setMissed] = useState<number[]>([]);
  useEffect(() => {
    water.clear();
    water.ring('ink', 1, 0.5);
  }, []);
  const over = i >= qs.length;
  useEffect(() => {
    if (!over) return;
    sound.end();
    update((r) => ({ ...r, roots: { best: Math.max(r.roots.best, score), plays: r.roots.plays + 1 } }));
    void save();
  }, [over]);

  if (over)
    return (
      <main className="game result">
        <Eye open={false} />
        <section className="panel">
          <h1>
            {qs.length}語中{got}語
          </h1>
          <p className="score">{score}点</p>
          <Missed rows={missed.map((k) => ({ word: qs[k].word, note: qs[k].parts.map((p) => `${p.text} ${p.gloss}`).join('、') }))} />
          <button className="main wide" onClick={again}>
            もう一度
          </button>
          <div className="row">
            <button onClick={() => void savePrint(`根組み ${got}/${qs.length}`, ['墨しりとり', `${score}点`])}>模様を残す</button>
            <a className="btn" href="#/">
              終わる
            </a>
          </div>
        </section>
      </main>
    );

  const q = qs[i];
  const finish = (right: boolean) => {
    const clean = right && !miss;
    setDone(true);
    mark(q.word, clean);
    if (right) setScore(score + rootPoints(miss, streak));
    if (clean) {
      setGot(got + 1);
      setStreak(streak + 1);
    } else {
      setStreak(0);
      setMissed([...missed, i]);
    }
    water.ring(right ? 'color' : 'ink', right ? Math.max(1, Math.min(4, q.parts.length + 1 - miss)) : 2, right ? i / qs.length : 0.9);
    if (right) sound.drop(Math.max(1, 3 - miss));
    else sound.miss();
  };
  const place = (t: number) => {
    if (done || put.includes(t) || put.length >= q.parts.length) return;
    sound.tap();
    const now = [...put, t];
    setPut(now);
    if (now.length < q.parts.length) return;
    if (now.map((x) => q.tiles[x]).join('') === q.word) {
      finish(true);
      return;
    }
    setMiss(miss + 1);
    sound.miss();
    water.ring('water', 1);
    // 頭から合っている所まで残して、あとの札を戻す
    const keep = now.findIndex((x, j) => q.tiles[x] !== q.parts[j].text);
    setTimeout(() => setPut((p) => (p === now ? now.slice(0, keep) : p)), 700);
  };
  const next = () => {
    setI(i + 1);
    setPut([]);
    setMiss(0);
    setDone(false);
  };
  const full = !done && put.length === q.parts.length;
  return (
    <main className="game">
      <header className="hud">
        <Back label="やめる" />
        <p className="left">
          {i + 1} / {qs.length}
        </p>
        <p className="who foe on">
          <strong>
            <Count value={score} />
          </strong>
        </p>
      </header>
      <Eye>
        <div key={`${i}${done}`} className="now">
          {done ? <Ink word={q.word} big /> : <span className="mean">{q.ja}</span>}
        </div>
        {done && <p className="ja">{q.ja}</p>}
      </Eye>
      <section className="panel">
        <div className={full ? 'slots wrong' : 'slots'}>
          {q.parts.map((p, j) => {
            const t = done ? p.text : put[j] === undefined ? '' : q.tiles[put[j]];
            return (
              <button key={j} disabled={done || !t} onClick={() => setPut(put.slice(0, j))} className={t ? 'set' : ''} aria-label={t ? `${t} を戻す` : `${j + 1}つめ: ${p.gloss}`}>
                <span className="word" lang="en">
                  {t || ' '}
                </span>
                <small>{p.gloss}</small>
              </button>
            );
          })}
        </div>
        {done ? (
          <>
            <Example word={q.word} />
            <button className="main wide" autoFocus onClick={next}>
              {i + 1 < qs.length ? '次へ' : '結果を見る'}
            </button>
          </>
        ) : (
          <>
            <ul className="tiles">
              {q.tiles.map((t, k) => (
                <li key={k}>
                  <button disabled={put.includes(k)} onClick={() => place(k)}>
                    <span className="word" lang="en">
                      {t}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button className="quiet" onClick={() => finish(false)}>
              答えを見る
            </button>
          </>
        )}
      </section>
    </main>
  );
}
