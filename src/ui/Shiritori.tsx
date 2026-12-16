import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { loadDict } from '../data/load';
import { RANGES, type Dict } from '../engine/dict';
import { randomSeed } from '../engine/rng';
import { apply, LIVES, newGame, type Action, type State } from '../engine/shiritori';
import { water } from '../ink/water';
import type { Duel } from '../online/duel';
import { useSession, weightOf } from '../online/session';
import { setPrefs, usePrefs } from '../store';
import { Board } from './Board';
import { Back, Choice, Ink, Loading, useLoad } from './parts';

const CPUS = [
  { id: 1, name: '淡墨', note: 'やさしい' },
  { id: 2, name: '中墨', note: 'ふつう' },
  { id: 3, name: '濃墨', note: '強い' },
];
type Foe = 'cpu' | 'solo' | 'friend';
const HOST_KEY = 'sumitori.host';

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
      const m = await import('../online/duel');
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
      <p>前の語の終わりに、次の語の頭を重ねる。重ねた文字が多いほど点が高い。札を出すには、その意味を当てること。札に無い語でも、自分でつづりを書けば出せて、点は2倍になる。</p>
      <Choice<Foe>
        label="相手"
        value={foe}
        onChange={setFoe}
        options={[
          { id: 'cpu', name: 'CPU' },
          { id: 'solo', name: '一人書き' },
          { id: 'friend', name: '友達' },
        ]}
      />
      {foe === 'cpu' && <Choice label="強さ" value={prefs.cpu} options={CPUS} onChange={(cpu) => setPrefs({ cpu })} />}
      {foe === 'solo' && <p>相手はいない。{LIVES}回まちがえるまで、どこまでつなげられるか。</p>}
      <Choice label="札の範囲" value={prefs.range} options={RANGES} onChange={(range) => setPrefs({ range })} />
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
    const cpu = { name: CPUS[prefs.cpu - 1].name, cpu: prefs.cpu };
    return newGame(dict, { mode: foe === 'solo' ? 'solo' : 'duel', range: prefs.range, seed: randomSeed(), sides: foe === 'solo' ? [me] : [me, cpu] }, weight);
  });
  const act = useCallback((a: Action) => set((p) => apply(dict, p, a, weight) ?? p), [dict, weight]);
  return <Board dict={dict} s={s} me={0} act={act} again={again} quit={quit} />;
}

const quitRoom = () => {
  location.hash = '/shiritori';
};

function Online({ dict, code }: { dict: Dict; code: string }) {
  const prefs = usePrefs();
  const { account } = useSession();
  const host = useMemo(() => sessionStorage.getItem(HOST_KEY) === code, [code]);
  const game = `sumitori.game2.${code}`;
  const [s, set] = useState<State | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(game) ?? 'null') as State | null;
    } catch {
      return null;
    }
  });
  const cur = useRef<State | null>(s);
  const net = useRef<Duel | null>(null);
  const [here, setHere] = useState(true);
  const [fail, setFail] = useState('');
  const [wants, setWants] = useState(false);
  const [asked, setAsked] = useState(false);
  const name = account?.name ?? (host ? '部屋主' : '客');
  const put = (x: State) => {
    cur.current = x;
    sessionStorage.setItem(game, JSON.stringify(x));
    set(x);
  };
  const fresh = (a: string, b: string) =>
    newGame(dict, {
      mode: 'duel',
      range: prefs.range,
      seed: randomSeed(),
      sides: [
        { name: a, cpu: 0 },
        { name: b, cpu: 0 },
      ],
    });
  useEffect(() => {
    let d: Duel | null = null;
    let off = false;
    import('../online/duel').then(
      (m) => {
        if (off) return;
        d = net.current = new m.Duel(code, host, name, {
          onGuest: (guest) => {
            const x = fresh(name, guest);
            put(x);
            return x;
          },
          onState: (x) => {
            const c = cur.current;
            if (c && !c.over && x.count < c.count) return;
            setAsked(false);
            setWants(false);
            put(x);
          },
          onAction: (a) => {
            const x = cur.current && apply(dict, cur.current, a);
            if (x) put(x);
          },
          current: () => cur.current,
          onPeer: setHere,
          onAgain: () => setWants(true),
          onFail: setFail,
        });
      },
      () => setFail('つながらなかった。通信を確かめて、もう一度。'),
    );
    return () => {
      off = true;
      d?.close();
    };
    // 部屋が変わったときだけつなぎ直す
  }, [code]);
  const act = (a: Action) => {
    const c = cur.current;
    const x = c && apply(dict, c, a);
    if (!x) return;
    put(x);
    net.current?.act(c.count, a);
  };
  // 2 人とも「もう一局」を押したら、部屋主が新しい対局を配る
  useEffect(() => {
    if (!host || !asked || !wants || !cur.current) return;
    setAsked(false);
    setWants(false);
    put(fresh(cur.current.sides[0].name, cur.current.sides[1].name));
    net.current?.sendState();
  }, [host, asked, wants]);

  if (!s) return <Waiting code={code} host={host} fail={fail} />;
  return (
    <Board
      key={s.chain[0].w}
      dict={dict}
      s={s}
      me={host ? 0 : 1}
      act={act}
      note={!here ? '相手の通信が切れている。戻るのを待っている…' : wants ? '相手がもう一局を望んでいる' : ''}
      again={() => {
        setAsked(true);
        net.current?.again();
      }}
      asked={asked}
      quit={quitRoom}
    />
  );
}

function Waiting({ code, host, fail }: { code: string; host: boolean; fail: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    water.clear();
    water.center(innerWidth / 2, innerHeight / 2);
    water.eyePx(Math.min(innerWidth * 0.43, 220));
    // 待つ間、輪がゆっくり増えていく
    let n = 0;
    const drop = () => {
      water.ring(n % 3 === 2 ? 'color' : n % 3 ? 'water' : 'ink', 1 + (n % 2), (n % 9) / 9);
      if (++n >= 12) clearInterval(t);
    };
    const t = setInterval(drop, 3500);
    drop();
    return () => {
      clearInterval(t);
      water.eyePx(0);
    };
  }, []);
  const invite = async () => {
    const url = location.href;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url, title: '墨しりとり' });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      // 共有をやめたとき
    }
  };
  return (
    <main className="game">
      <Back to="shiritori" />
      <div className="wait">
        {fail ? (
          <p>{fail}</p>
        ) : host ? (
          <>
            <p>この番号を友達に伝える</p>
            <strong className="code">{code}</strong>
            <button onClick={() => void invite()}>{copied ? 'リンクを写した' : '招待のリンクを送る'}</button>
            <p>友達が入ると、すぐに始まる。</p>
          </>
        ) : (
          <p>部屋 {code} に入っている…</p>
        )}
      </div>
    </main>
  );
}
