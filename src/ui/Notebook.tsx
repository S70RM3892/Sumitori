import { useEffect, useState } from 'react';
import { loadDict } from '../data/load';
import type { Dict } from '../engine/dict';
import { water } from '../ink/water';
import { openMisses, useRecords } from '../store';
import { Back, Example, Ink } from './parts';

/** にじみ帳: まちがえた語。続けて 2 回正解すると消える */
export function Notebook() {
  const list = openMisses(useRecords());
  const [dict, setDict] = useState<Dict | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    water.clear();
    water.center(innerWidth, 10);
    for (let i = 0; i < 5; i++) water.ring(i === 3 ? 'color' : i % 2 ? 'water' : 'ink', 2, 0.6);
    void loadDict().then(setDict, () => {});
  }, []);
  return (
    <main className="book">
      <Back />
      <h1>にじみ帳</h1>
      <p>まちがえた語がここに残る。{list.length ? '続けて2回正解すると、乾いて消える。' : '今は一つもない。'}</p>
      <ul>
        {list.map(([w, m]) => (
          <li key={w}>
            <button onClick={() => setOpen(open === w ? null : w)} aria-expanded={open === w}>
              <Ink word={w} />
              <span>{dict?.find(w)?.ja ?? ''}</span>
              <small>{m.n}回</small>
            </button>
            {open === w && <Example word={w} />}
          </li>
        ))}
      </ul>
    </main>
  );
}
