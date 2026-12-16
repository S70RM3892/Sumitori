/** 友達の部屋: 集まる画面と、通信での対局 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dict } from '../engine/dict';
import { randomSeed } from '../engine/rng';
import { apply, newGame } from '../engine/shiritori';
import { water } from '../ink/water';
import type { Room, RoomState } from '../online/room';
import { useSession } from '../online/session';
import { prefs as readPrefs, setPrefs, usePrefs } from '../store';
import { Board } from './Board';
import { Kura } from './Kura';
import { Back, Eye } from './parts';

export const CPUS = [
  { id: 1, name: '淡墨', note: 'やさしい' },
  { id: 2, name: '中墨', note: 'ふつう' },
  { id: 3, name: '濃墨', note: '強い' },
];
export const HOST_KEY = 'sumitori.host';
const MAX = 6;

export function Online({ dict, code }: { dict: Dict; code: string }) {
  const { account } = useSession();
  const prefs = usePrefs();
  const creator = useMemo(() => sessionStorage.getItem(HOST_KEY) === code, [code]);
  const net = useRef<Room | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [hostHere, setHostHere] = useState(true);
  const [fail, setFail] = useState('');
  const [asked, setAsked] = useState(0);
  const [open, setOpen] = useState(false);
  const kura = { open, show: () => setOpen(true) };
  const name = account?.name ?? (prefs.nick || (creator ? '部屋主' : '客'));
  useEffect(() => {
    let off = false;
    import('../online/room').then(
      (m) => {
        if (off) return;
        net.current = new m.Room(code, creator, readPrefs().range, name, {
          onRoom: setRoom,
          onHostHere: setHostHere,
          onFail: setFail,
          deal: (sides, range) => newGame(dict, { mode: 'duel', range, seed: randomSeed(), sides }),
          apply: (s, a) => apply(dict, s, a),
          cpuName: (level) => CPUS[level - 1].name,
        });
      },
      () => setFail('つながらなかった。通信を確かめて、もう一度。'),
    );
    return () => {
      off = true;
      // 部屋を作った人が戻る操作で離れただけなら、席は残しておく
      if (creator) net.current?.close();
      else net.current?.leave();
    };
    // 部屋が変わったときだけつなぎ直す
  }, [code]);
  // ログインの確認が後から済んだときや、名前を書いたとき
  const sent = useRef(name);
  useEffect(() => {
    if (sent.current === name) return;
    const t = setTimeout(() => {
      sent.current = name;
      net.current?.rename(name);
    }, 500);
    return () => clearTimeout(t);
  }, [name]);

  // CPU に代わられていた人は、画面に触れれば戻れる
  useEffect(() => {
    const on = () => net.current?.awake();
    addEventListener('pointerdown', on);
    addEventListener('keydown', on);
    return () => {
      removeEventListener('pointerdown', on);
      removeEventListener('keydown', on);
    };
  }, []);

  const host = !!room && room.host === net.current?.me;
  const quit = () => {
    net.current?.leave();
    location.hash = '/shiritori';
  };
  const me = room && net.current ? room.seats.indexOf(net.current.me) : -1;
  const g = !fail && room?.game && me >= 0 ? room.game : null;
  const [text, call] = fail
    ? [fail, '盤に戻る']
    : !g
      ? [room ? `部屋 ${code}　${room.members.filter((m) => m.here).length + room.cpus.length}人` : '', '']
      : g.over
        ? ['終局', asked === room!.gameNo ? '' : '結果を見る']
        : g.turn === me
          ? [`あなたの番　${dict.words[g.chain[g.chain.length - 1].w].w}`, '盤に戻る']
          : [`${g.sides[g.turn].name}の番　${dict.words[g.chain[g.chain.length - 1].w].w}`, ''];
  const side = <Kura open={open} close={() => setOpen(false)} text={text} call={call} />;
  if (g && room) {
    const s = g;
    const away = room.members.filter((m) => !m.here && room.seats.includes(m.id));
    const ready = room.members.filter((m) => room.ready.includes(m.id) && m.id !== net.current!.me).map((m) => m.name);
    const note = !hostHere
      ? host
        ? '通信が切れている。つながるのを待っている…'
        : '部屋主の通信が切れている。まもなく、ほかの人が引き継ぐ'
      : s.over
        ? ready.length
          ? `もう一局を望んでいる: ${ready.join('、')}`
          : ''
        : s.sides[me].cpu
          ? 'CPUが代わりに打っている。画面に触れると戻れる'
        : away.some((m) => room.seats[s.turn] === m.id)
          ? `${s.sides[s.turn].name}の通信が切れている。${s.sides[s.turn].cpu ? 'CPUが代わりに打つ' : '戻らなければCPUが代わる'}`
          : '';
    return (
      <>
      <Board
        key={room.gameNo}
        dict={dict}
        s={s}
        me={me}
        act={(a) => net.current?.act(a)}
        note={note}
        asked={asked === room.gameNo}
        again={() => {
          setAsked(room.gameNo);
          net.current?.ready();
        }}
        online={{ host: host && hostHere, ready, start: () => net.current?.begin(), skip: () => net.current?.skip(), kura }}
        quit={quit}
      />
      {side}
      </>
    );
  }
  return (
    <>
      <Lobby code={code} host={host} fail={fail} room={room} net={net.current} named={!account} quit={quit} kura={kura} />
      {side}
    </>
  );
}

function Lobby({ code, host, fail, room, net, named, quit, kura }: { code: string; host: boolean; fail: string; room: RoomState | null; net: Room | null; named: boolean; quit: () => void; kura: { open: boolean; show: () => void } }) {
  const prefs = usePrefs();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    water.clear();
    // 待つ間、輪がゆっくり増えていく
    let n = 0;
    const drop = () => {
      water.ring(n % 3 === 2 ? 'color' : n % 3 ? 'water' : 'ink', 1 + (n % 2), (n % 9) / 9);
      if (++n >= 12) clearInterval(t);
    };
    const t = setInterval(drop, 3500);
    drop();
    return () => clearInterval(t);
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
  if (fail || !room)
    return (
      <main className="game">
        <Back to="shiritori" />
        <div className="wait">
          <p>{fail || `部屋 ${code} に入っている…`}</p>
        </div>
      </main>
    );
  const count = room.members.filter((m) => m.here).length + room.cpus.length;
  const full = room.members.length + room.cpus.length >= MAX;
  return (
    <main className="game lobby">
      <button className="back" onClick={quit} style={{ justifySelf: 'start' }}>
        部屋を出る
      </button>
      <button className="back aside" onClick={kura.show} disabled={kura.open}>
        待つ間に墨の蔵
      </button>
      <Eye>
        <p>部屋の番号</p>
        <strong className="code">{code}</strong>
        <button onClick={() => void invite()}>{copied ? 'リンクを写した' : '招待のリンクを送る'}</button>
      </Eye>
      <section className="panel">
        <ul className="roster" aria-label="集まった人">
          {room.members.map((m) => (
            <li key={m.id} className={m.here ? '' : 'away'}>
              <b>{m.name}</b>
              <small>{!m.here ? '切断中' : m.id === net?.me ? 'あなた' : m.id === room.host ? '部屋主' : ''}</small>
            </li>
          ))}
          {room.cpus.map((level, i) => (
            <li key={`c${i}`}>
              <b>{CPUS[level - 1].name}</b>
              {host ? (
                <button onClick={() => net?.dropCpu(i)} aria-label={`${CPUS[level - 1].name}を外す`}>
                  外す
                </button>
              ) : (
                <small>CPU</small>
              )}
            </li>
          ))}
        </ul>
        {named && (
          <div className="field">
            <label htmlFor="nick">名前</label>
            <input id="nick" maxLength={10} placeholder="相手に見える名前" value={prefs.nick} onChange={(e) => setPrefs({ nick: e.target.value })} autoComplete="off" />
          </div>
        )}
        {host ? (
          <>
            <div className="add">
              <span>CPUを足す</span>
              {CPUS.map((c) => (
                <button key={c.id} disabled={full} onClick={() => net?.addCpu(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
            <button className="main wide" disabled={count < 2} onClick={() => net?.begin()}>
              {count < 2 ? '友達を待っている…' : `${count}人ではじめる`}
            </button>
          </>
        ) : room.game && !room.game.over ? (
          <p className="say" role="status">
            対局の途中。次の局から入れる
          </p>
        ) : (
          <button className="main wide" disabled={count < 2} onClick={() => net?.begin()}>
            {`${count}人ではじめる`}
          </button>
        )}
      </section>
    </main>
  );
}
