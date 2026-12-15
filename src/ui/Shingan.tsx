/** 真贋: 意味の食い違う 1 文を見抜く */
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadShin } from '../data/load';
import { DRY_MS, makeShin, shinPoints, type RawShin } from '../engine/shingan';
import { sound } from '../ink/sound';
import { water } from '../ink/water';
import { save } from '../online/session';
import { mark, update } from '../store';
import { Back, Count, Eye, Ink, Loading, Missed, savePrint, Sentence, useLoad } from './parts';

export function Shingan() {
  const { data, error, reload } = useLoad(loadShin);
  if (!data) return <Loading error={error} retry={reload} />;
  return <Play raw={data} again={reload} />;
}

function Play({ raw, again }: { raw: RawShin[]; again: () => void }) {
  const qs = useMemo(() => makeShin(raw), [raw]);
  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [got, setGot] = useState(0);
  const [streak, setStreak] = useState(0);
  const [missed, setMissed] = useState<number[]>([]);
  const t0 = useRef(0);
  useEffect(() => {
    water.clear();
    water.ring('ink', 1, 0.5);
  }, []);
  useEffect(() => {
    t0.current = performance.now();
  }, [i]);
  const over = i >= qs.length;
  useEffect(() => {
    if (!over) return;
    sound.end();
    update((r) => ({ ...r, shingan: { best: Math.max(r.shingan.best, score), plays: r.shingan.plays + 1 } }));
    void save();
  }, [over]);

  if (over)
    return (
      <main className="game result">
        <Eye open={false} />
        <section className="panel">
          <h1>
            {qs.length}問中{got}問
          </h1>
          <p className="score">{score}点</p>
          <Missed rows={missed.map((k) => ({ word: qs[k].word, note: qs[k].ja }))} />
          <button className="main wide" onClick={again}>
            もう一度
          </button>
          <div className="row">
            <button onClick={() => void savePrint(`真贋 ${got}/${qs.length}`, ['墨しりとり', `${score}点`])}>模様を残す</button>
            <a className="btn" href="#/">
              終わる
            </a>
          </div>
        </section>
      </main>
    );

  const q = qs[i];
  const open = chosen === null;
  const answer = (k: number) => {
    if (!open) return;
    setChosen(k);
    const ms = performance.now() - t0.current;
    const ok = q.lines[k].fake;
    mark(q.word, ok);
    if (ok) {
      const fast = ms < DRY_MS / 2;
      setScore(score + shinPoints(ms, streak));
      setGot(got + 1);
      setStreak(streak + 1);
      water.ring('color', fast ? 4 : 2, i / qs.length);
      sound.drop(fast ? 3 : 2);
    } else {
      setStreak(0);
      setMissed([...missed, i]);
      water.ring('ink', 2, 0.9);
      sound.miss();
    }
  };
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
        <div key={i} className="now">
          <Ink word={q.word} big />
        </div>
        <p className="ja">{open ? `贋は${q.lines.length}つのうちどれ` : q.ja}</p>
      </Eye>
      <section className="panel">
        <div key={i} className={open ? 'dry' : 'dry stop'} style={{ animationDuration: `${DRY_MS}ms` }} />
        <div className="lines">
          {q.lines.map((l, k) => (
            <button key={k} disabled={!open} className={open ? '' : l.fake ? 'fake' : k === chosen ? 'no' : 'dim'} onClick={() => answer(k)}>
              <Sentence text={l.text} />
              {!open && l.fake && (
                <i className="seal" role="img" aria-label="これが贋">
                  贋
                </i>
              )}
              {!open && !l.fake && k === chosen && (
                <i className="seal true" role="img" aria-label="選んだのは本物">
                  真
                </i>
              )}
            </button>
          ))}
        </div>
        {!open && (
          <>
            <p className="example">
              {q.para && <span lang="en"><i>＝</i>{q.para}</span>}
              <small>{q.enJa}</small>
            </p>
            <button
              className="main wide"
              autoFocus
              onClick={() => {
                setChosen(null);
                setI(i + 1);
              }}
            >
              {i + 1 < qs.length ? '次へ' : '結果を見る'}
            </button>
          </>
        )}
      </section>
    </main>
  );
}
