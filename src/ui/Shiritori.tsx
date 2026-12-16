import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { loadDict } from '../data/load';
import { RANGES, type Dict } from '../engine/dict';
import { randomSeed } from '../engine/rng';
import { apply, LIVES, newGame, type Action, type State } from '../engine/shiritori';
import { water } from '../ink/water';
import { useSession, weightOf } from '../online/session';
import { setPrefs, usePrefs } from '../store';
import { Board } from './Board';
import { CPUS, HOST_KEY, Online } from './Friends';
import { Back, Choice, Ink, Loading, useLoad } from './parts';

type Foe = 'cpu' | 'solo' | 'friend';

export function ShiritoriEntry({ room }: { room?: string }) {
  const { data: dict, error, reload } = useLoad(loadDict);
  const [start, setStart] = useState<{ foe: 'cpu' | 'solo'; id: number } | null>(null);
  if (!dict) return <Loading error={error} retry={reload} />;
  if (room) return <Online dict={dict} code={room} />;
  if (start) return <Local key={start.id} dict={dict} foe={start.foe} again={() => setStart({ ...start, id: start.id + 1 })} quit={() => setStart(null)} />;
  return <Setup begin={(foe) => setStart({ foe, id: 1 })} />;
}

function Setup({ begin }: { begin: (f: 'cpu' | 'solo') => void }) {
  const prefs = usePrefs();
  const [foe, setFoe] = useState<Foe>('cpu');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    water.clear();
    water.center(innerWidth > 900 ? innerWidth * 1.08 : innerWidth, innerWidth > 900 ? innerHeight * 0.4 : 20);
    for (let i = 0; i < (innerWidth > 900 ? 12 : 5); i++) water.ring(i % 3 === 1 ? 'color' : i % 3 ? 'water' : 'ink', 1 + (i % 3), 0.3 + i * 0.09);
  }, []);
  const friend = async (join: string | null) => {
    setErr('');
    try {
      const m = await import('../online/room');
      if (join === null) {
        const made = m.newCode();
        sessionStorage.setItem(HOST_KEY, made);
        location.hash = `/shiritori/${made}`;
        return;
      }
      const c = m.cleanCode(join);
      if (c.length === 5) location.hash = `/shiritori/${c}`;
      else setErr('番号は5文字。');
    } catch {
      setErr('つながらなかった。通信を確かめて、もう一度。');
    }
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    void friend(code);
  };
  return (
    <main className="setup">
      <Back />
      <h1>しりとり</h1>
      <p className="rule">
        <Ink word="address" tail={3} />
        <i aria-hidden="true" />
        <Ink word="essential" head={3} />
      </p>
      <p>前の語の終わりに、次の語の頭を重ねる。点は、2文字重ねれば2倍、3文字なら3倍。長い語、難しい語ほど高い。-ly の語は、ly を無視してつないでもいい。対局の最後の1巡は「しまい墨」。点が2倍、追う人は3倍になる。札を出すには、その意味を当てること。札に無い語でも、自分でつづりを書けば出せて、点は2倍になる。</p>
      <Choice<Foe>
        label="相手"
        value={foe}
        onChange={setFoe}
        options={[
          { id: 'cpu', name: 'CPU' },
          { id: 'solo', name: '一人書き' },
          { id: 'friend', name: '友達', note: '2〜6人' },
        ]}
      />
      {foe === 'cpu' && <Choice label="強さ" value={prefs.cpu} options={CPUS} onChange={(cpu) => setPrefs({ cpu })} />}
      {foe === 'cpu' && <Choice label="人数" value={prefs.foes} options={[1, 2, 3].map((n) => ({ id: n, name: `${n + 1}人` }))} onChange={(foes) => setPrefs({ foes })} />}
      {foe === 'solo' && <p>相手はいない。{LIVES}回まちがえるまで、どこまでつなげられるか。</p>}
      <Choice label="札の範囲" value={prefs.range} options={RANGES} onChange={(range) => setPrefs({ range })} />
      <Choice label="ヒント" value={prefs.hints ? 1 : 0} options={[{ id: 1, name: 'あり' }, { id: 0, name: 'なし' }]} onChange={(v) => setPrefs({ hints: v === 1 })} />
      {foe === 'friend' ? (
        <>
          <button className="main wide" onClick={() => void friend(null)}>
            部屋を開く
          </button>
          <form className="field" onSubmit={join}>
            <input id="room-code" aria-label="部屋の番号" placeholder="部屋の番号（5文字）" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" />
            <button>入る</button>
          </form>
          <p className="err" role="alert">
            {err}
          </p>
        </>
      ) : (
        <button className="main wide" onClick={() => begin(foe)}>
          はじめる
        </button>
      )}
    </main>
  );
}

function Local({ dict, foe, again, quit }: { dict: Dict; foe: 'cpu' | 'solo'; again: () => void; quit: () => void }) {
  const prefs = usePrefs();
  const { account } = useSession();
  const weight = useCallback((id: number) => weightOf(dict.words[id]), [dict]);
  const [s, set] = useState<State>(() => {
    const me = { name: account?.name ?? 'あなた', cpu: 0 };
    const base = CPUS[prefs.cpu - 1].name;
    const foes = Array.from({ length: prefs.foes }, (_, i) => ({ name: i ? `${base}${i + 1}` : base, cpu: prefs.cpu }));
    return newGame(dict, { mode: foe === 'solo' ? 'solo' : 'duel', range: prefs.range, seed: randomSeed(), sides: foe === 'solo' ? [me] : [me, ...foes] }, weight);
  });
  const act = useCallback((a: Action) => set((p) => apply(dict, p, a, weight) ?? p), [dict, weight]);
  return <Board dict={dict} s={s} me={0} act={act} again={again} quit={quit} />;
}
