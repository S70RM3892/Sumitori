/** しりとりの盤。1 人でも、CPU とでも、友達とでも同じものを使う */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { clean, type Dict, formsOf, linked, skipsLy } from '../engine/dict';
import { choices } from '../engine/quiz';
import { check, cpuAction, DEEP, dream, FINALE, hardness, LIVES, pointsFor, pointsOf, rankOf, roundsLeft, stopBonusFor, tailOf, type Action, type State } from '../engine/shiritori';
import { sound } from '../ink/sound';
import { water } from '../ink/water';
import { save } from '../online/session';
import { mark, update, usePrefs } from '../store';
import { Count, Example, Eye, Ink, Missed, savePrint } from './parts';

interface Props {
  dict: Dict;
  s: State;
  /** 自分の席 */
  me: number;
  act: (a: Action) => void;
  again: () => void;
  quit: () => void;
  note?: string;
  asked?: boolean;
  /** 通信対戦。CPU の手は部屋主の端末だけが決める */
  online?: { host: boolean; ready: string[]; start: () => void; skip: () => void; kura: { open: boolean; show: () => void } };
}
const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];
interface Quiz {
  id: number;
  list: string[];
  /** まちがえて選んだもの。正解したときは問いごと消える */
  wrong: string | null;
}

export function Board({ dict, s, me, act, again, quit, note = '', asked = false, online }: Props) {
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [hover, setHover] = useState(-1);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [pop, setPop] = useState<{ n: number; text: string; mine: boolean } | null>(null);
  /** 大技の見せ場 */
  const [feat, setFeat] = useState<{ n: number; word: string; k: number; pts: number; who: string } | null>(null);
  const tail = tailOf(dict, s);
  const link = s.chain[s.chain.length - 1];
  const mine = s.turn === me && !s.over;
  const side = s.sides[me];
  const n = s.sides.length;
  const foe = s.sides[(me + 1) % n];
  const up = s.sides[s.turn];

  const { hints } = usePrefs();
  const sleeping = useMemo(() => (mine && hints ? dream(dict, s) : 0), [s.count, mine, hints]);

  useEffect(() => {
    water.clear();
    water.ring('ink', 1, 0.5);
  }, []);

  // 手が済むたびに、墨か色の輪を落とす
  const done = useRef(s.count);
  useEffect(() => {
    if (s.count === done.current || !s.last) return;
    done.current = s.count;
    const l = s.last;
    const my = l.by === me;
    if (l.kind === 'play') {
      const { k, pts, typed } = l.link;
      const it = dict.words[l.link.w];
      const len = it.w.length;
      const hard = hardness(it.w, it.lv) >= 15;
      const extra = !my ? '' : `${hard ? '・難語' : ''}${len >= 8 ? `・${len}文字` : ''}`;
      // 対局では自分が色、相手が墨。一人書きでは 1 文字の重なりが墨、2 文字から色
      const color = s.mode === 'duel' ? my : k > 1;
      water.ring(color ? 'color' : 'ink', Math.min(k, 5), color ? Math.min(1, (k - 1) / 3) : n > 2 ? 0.25 + (l.by / n) * 0.75 : Math.min(1, 0.45 + k * 0.14));
      sound.drop(k);
      // 大技: 深いほど輪を重ね、重なった文字を大きく見せる
      if (k >= DEEP) {
        for (let i = 0; i < k; i++) setTimeout(() => water.ring(i % 4 === 3 ? 'water' : 'color', 2 + (i % 3), i / (k - 1)), 160 * (i + 1));
        setFeat({ n: s.count, word: it.w, k, pts, who: my ? '' : s.sides[l.by].name });
      }
      if (my) mark(dict.words[l.link.w].w, true);
      const me0 = s.sides[l.by].score;
      const rest = Math.max(0, ...s.sides.filter((_, i) => i !== l.by).map((x) => x.score));
      const flip = s.finale && me0 > rest && me0 - pts <= rest;
      if (flip) for (let i = 0; i < 3; i++) setTimeout(() => water.ring('color', 3, i / 2), 180 * (i + 1));
      setPop({ n: s.count, text: flip ? `${my ? '' : `${s.sides[l.by].name}が`}逆転！　+${pts}` : `${n > 2 && !my ? `${s.sides[l.by].name}　` : ''}${k > 1 ? `重ね×${k}` : '1文字重ね'}${extra || (typed ? '・手書き' : '')}　+${pts}`, mine: my });
    } else if (l.kind === 'miss') {
      water.ring('water', 1);
      sound.miss();
      if (my) mark(dict.words[l.w].w, false);
      setPop({ n: s.count, text: my ? 'にじんだ' : `${s.sides[l.by].name}がまちがえた`, mine: false });
    } else {
      water.ring('water', 3);
      sound.miss();
      setPop({ n: s.count, text: s.mode === 'solo' ? '筆を置いた' : n > 2 ? `${my ? 'ほかの' : `${s.sides[l.by].name}のほか`}全員に +${stopBonusFor(n)}` : `${my ? foe.name : side.name}に +${stopBonusFor(n)}`, mine: !my });
    }
    if (!s.over) return;
    sound.end();
    const a = side.score;
    const rest = Math.max(...s.sides.filter((_, i) => i !== me).map((x) => x.score));
    update((r) =>
      s.mode === 'solo'
        ? { ...r, solo: { best: Math.max(r.solo.best, a), chain: Math.max(r.solo.chain, side.right) } }
        : {
            ...r,
            duel: {
              best: Math.max(r.duel.best, a),
              win: r.duel.win + (a > rest ? 1 : 0),
              lose: r.duel.lose + (a < rest ? 1 : 0),
              draw: r.duel.draw + (a === rest ? 1 : 0),
            },
          },
    );
    void save();
  }, [s.count]);

  // しまい墨に入ったら、色を続けて落とす
  const fin = !!s.finale && !s.over;
  useEffect(() => {
    if (!fin) return;
    sound.finale();
    const ts = [0, 1, 2].map((i) => setTimeout(() => water.ring('color', 2 + i, i / 2), 250 + i * 260));
    return () => ts.forEach(clearTimeout);
  }, [fin]);

  // CPU の番。まちがえた語を見ている間は待つ
  const reading = quiz?.wrong != null;
  useEffect(() => {
    if (s.over || !s.sides[s.turn].cpu || (online ? !online.host : reading)) return;
    const t = setTimeout(() => act(cpuAction(dict, s)), 1700 + Math.random() * 900);
    return () => clearTimeout(t);
  }, [s, reading, online?.host]);

  // 長く止まっている番は、だれでも CPU に任せられる
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!online) return;
    const t = setTimeout(() => setSlow(true), 45_000);
    return () => clearTimeout(t);
  }, [s.count]);

  const choose = (id: number) => {
    if (!mine || quiz) return;
    sound.tap();
    setHover(-1);
    setProblem('');
    setQuiz({ id, list: choices(dict, dict.words[id]), wrong: null });
  };
  const answer = (c: string) => {
    if (!quiz || quiz.wrong) return;
    const ok = c === dict.words[quiz.id].ja;
    setQuiz(ok ? null : { ...quiz, wrong: c });
    act({ type: 'play', w: quiz.id, typed: false, ok });
  };
  const write = (e: FormEvent) => {
    e.preventDefault();
    const t = clean(text);
    if (!mine || !t) return;
    if (/[ぁ-んァ-ヶー一-龠]/.test(t)) {
      setProblem('キーボードを英字に切り替えて書く');
      return;
    }
    const r = check(dict, s, t);
    if ('problem' in r) {
      setProblem({ unknown: `「${t}」は辞書にない。複数形や変化形は使えない`, used: `「${t}」はもう出た語`, unlinked: `「${t}」は ${tail} の終わりと重ならない` }[r.problem]);
      return;
    }
    setText('');
    setProblem('');
    act({ type: 'play', w: r.id, typed: true, ok: true });
  };

  if (s.over && !quiz) return <Result dict={dict} s={s} me={me} again={again} asked={asked} note={note} quit={quit} online={online} />;

  // 札に触れている間と書いている間は、重なる文字に色を差す
  const typing = clean(text);
  const aim = quiz && !quiz.wrong ? dict.words[quiz.id].w : hover >= 0 ? dict.words[hover].w : typing;
  const aimK = !mine || !aim ? 0 : aim.length > 1 ? linked(tail, aim) : tail.endsWith(aim) ? 1 : 0;
  const card = quiz && dict.words[quiz.id];
  const stuck = !side.hand.some((id) => linked(tail, dict.words[id].w));
  const hope = hints && mine && typing.length > 2 && linked(tail, typing) ? `${typing.length}文字${linked(tail, typing) > 1 ? `・重ね×${linked(tail, typing)}` : ''}。書けたら +${pointsOf(dict, s, typing, 'A1', true).total} から` : '';
  const say = note || problem || hope || (!mine ? `${up.name}が考えている…` : stuck ? 'つながる札がない。書くか、筆を置く' : fin ? `しまい墨。点が${s.finale![me]}倍${s.chance >= 0 ? '、逆転札がある' : ''}` : sleeping >= DEEP ? `この終わりには、重ね×${sleeping} が眠っている` : hints && formsOf(tail).length > 1 ? `${tail.slice(-1)} からでも、ly を無視して ${formsOf(tail)[1].slice(-1)} からでもいい` : 'つながる札を選ぶ');
  return (
    <main className="game">
      <header className={n > 2 ? 'hud many' : 'hud'}>
        <button className="back" onClick={quit}>
          やめる
        </button>
        {n > 2 ? (
          <>
            <p className="left">{fin ? <b>しまい墨</b> : `あと${roundsLeft(s)}巡`}</p>
            <ol className="seats">
              {s.sides.map((x, i) => (
                <li key={i} className={`${i === s.turn ? 'on' : ''} ${i === me ? 'me' : ''}`}>
                  <span>{i === me ? 'あなた' : x.name}</span>
                  <strong>
                    <Count value={x.score} />
                  </strong>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <>
        <p className={mine ? 'who on' : 'who'}>
          <span>{s.mode === 'duel' ? side.name : `${side.right}語つないだ`}</span>
          <strong>
            <Count value={side.score} />
          </strong>
        </p>
        {s.mode === 'duel' ? (
          <>
            <p className="left">{fin ? <b>しまい墨</b> : `あと${roundsLeft(s)}巡`}</p>
            <p className={mine ? 'who foe' : 'who foe on'}>
              <span>{foe.name}</span>
              <strong>
                <Count value={foe.score} />
              </strong>
            </p>
          </>
        ) : (
          <p className="lives" role="img" aria-label={`あと${s.lives}回まちがえられる`}>
            {Array.from({ length: LIVES }, (_, i) => (
              <i key={i} className={i < s.lives ? 'full' : ''} />
            ))}
          </p>
        )}
          </>
        )}
      </header>
      {feat && feat.n === s.count && (
        <p className="finale feat" key={`f${feat.n}`}>
          <small>{feat.who || (feat.k >= 8 ? '神業' : '大技')}</small>
          <b>{KANJI[feat.k] ?? feat.k}重ね</b>
          <Ink word={feat.word} head={feat.k} />　+{feat.pts}
        </p>
      )}
      {fin && (
        <p className={feat?.n === s.count ? 'finale after' : 'finale'}>
          <b>しまい墨</b>
          最後の1巡。{s.finale![me] === FINALE.chase ? `あなたの点は${FINALE.chase}倍` : `点は${FINALE.lead}倍、追う人は${FINALE.chase}倍`}
        </p>
      )}
      <Eye>
        <p className="prev" lang="en">
          {link.k > 0 ? dict.words[s.chain[s.chain.length - 2].w].w : ''}
        </p>
        <div key={`w${s.chain.length}`} className="now">
          <Ink word={tail} big head={aimK ? 0 : link.k} tail={aimK} mute={formsOf(tail).length > 1 && (aimK ? skipsLy(tail, aim) : true) ? 2 : 0} />
        </div>
        <p className="ja">{dict.words[link.w].ja}</p>
        <p key={`p${pop?.n ?? 0}`} className={pop?.mine ? 'pop mine' : 'pop'}>
          {pop?.text}
        </p>
      </Eye>
      <section className="panel">
        {quiz && card ? (
          <>
            <div className="ask">
              <Ink word={card.w} head={quiz.wrong ? 0 : linked(tail, card.w)} />
              <small>{card.pos}</small>
              {!quiz.wrong && <button onClick={() => setQuiz(null)}>選び直す</button>}
            </div>
            <div className="options">
              {quiz.list.map((c) => (
                <button key={c} disabled={!!quiz.wrong} className={!quiz.wrong ? '' : c === card.ja ? 'yes' : c === quiz.wrong ? 'no' : 'dim'} onClick={() => answer(c)}>
                  {c}
                </button>
              ))}
            </div>
            {quiz.wrong && (
              <>
                <Example word={card.w} />
                <button className="main wide" autoFocus onClick={() => setQuiz(null)}>
                  覚えた
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <p className="say" role="status">
              {say}
              {slow && !mine && !up.cpu && (
                <button className="skip" onClick={() => online!.skip()}>
                  CPUに任せる
                </button>
              )}
            </p>
            <ul className="hand">
              {side.hand.map((id) => {
                const w = dict.words[id].w;
                const k = mine ? linked(tail, w) : 0;
                return (
                  <li key={id}>
                    <button
                      disabled={!k}
                      className={`${k && id === s.chance ? 'chance' : ''}${w.length > 12 ? ' longest' : w.length > 9 ? ' longer' : ''}`}
                      onClick={() => choose(id)}
                      onPointerEnter={() => k && setHover(id)}
                      onPointerLeave={() => setHover(-1)}
                      onFocus={() => k && setHover(id)}
                      onBlur={() => setHover(-1)}
                    >
                      <Ink word={w} head={k} />
                      {k > 0 && id === s.chance && <i>逆転札</i>}
                      <small>{k ? `+${pointsFor(dict, s, id, false).total}` : ''}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
            {online && !mine && !online.kura.open ? (
              <button className="wide" onClick={online.kura.show}>
                待つ間に墨の蔵
              </button>
            ) : (
            <form className="field" onSubmit={write}>
              <input
                id="write"
                lang="en"
                aria-label="つづりを書く"
                placeholder="書けば2倍"
                value={text}
                disabled={!mine}
                onChange={(e) => {
                  setText(e.target.value);
                  setProblem('');
                }}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
              />
              <button disabled={!mine || !typing}>書く</button>
              <button type="button" disabled={!mine} onClick={() => act({ type: 'pass' })}>
                筆を置く
              </button>
            </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Result({ dict, s, me, again, asked, note, quit, online }: { dict: Dict; s: State; me: number; again: () => void; asked: boolean; note: string; quit: () => void; online?: Props['online'] }) {
  const a = s.sides[me];
  const b = s.sides[1 - me];
  const solo = s.mode === 'solo';
  const n = s.sides.length;
  const rank = rankOf(s, me);
  /** しまい墨で追いついた人、追い抜かれた人 */
  const chased = s.finale?.[me] === FINALE.chase;
  const caught = !chased && !!s.finale?.includes(FINALE.chase);
  const title = n > 2 ? `${chased && rank === 1 ? '逆転' : ''}${rank}位` : solo ? `${a.right}語` : a.score > b.score ? `${chased ? '逆転' : ''}勝ち` : a.score < b.score ? `${caught ? '逆転' : ''}負け` : '引き分け';
  const top = s.chain.filter((l) => l.by === me).sort((x, y) => y.pts - x.pts)[0];
  return (
    <main className="game result">
      <Eye open={false} />
      <section className="panel">
        <h1>{title}</h1>
        {n > 2 ? (
          <ol className="rank">
            {s.sides
              .map((x, i) => ({ x, i, r: rankOf(s, i) }))
              .sort((p, q) => p.r - q.r)
              .map(({ x, i, r }) => (
                <li key={i} className={i === me ? 'me' : ''}>
                  <span>{r}</span>
                  <b>{x.name}</b>
                  <strong>{x.score}</strong>
                </li>
              ))}
          </ol>
        ) : (
          <p className="score">{solo ? `${a.score}点` : `${a.name} ${a.score}　${b.name} ${b.score}`}</p>
        )}
        <ol className="chain">
          {s.chain.map((l, i) => (
            <li key={i} className={l.by === me ? 'mine' : ''}>
              <Ink word={dict.words[l.w].w} head={l.k} />
            </li>
          ))}
        </ol>
        {top && (
          <p>
            いちばん効いた語は <Ink word={dict.words[top.w].w} />（+{top.pts}）。
          </p>
        )}
        <Missed rows={s.missed.filter((m) => m.by === me).map((m) => ({ word: dict.words[m.w].w, note: dict.words[m.w].ja }))} />
        {note && <p>{note}</p>}
        {asked && online ? (
          <button className="main wide" onClick={online.start}>
            待たずに始める
          </button>
        ) : (
          <button className="main wide" disabled={asked} onClick={again}>
            {asked ? 'ほかの人を待っている…' : 'もう一局'}
          </button>
        )}
        {asked && online && !online.kura.open && (
          <button className="wide" onClick={online.kura.show}>
            待つ間に墨の蔵
          </button>
        )}
        <div className="row">
          <button onClick={() => void savePrint(title, ['墨しりとり', solo ? `${a.score}点` : n > 2 ? `${n}人で ${a.score}点` : `${a.score} 対 ${b.score}`])}>模様を残す</button>
          <button onClick={quit}>{online ? '部屋を出る' : '相手を選び直す'}</button>
        </div>
      </section>
    </main>
  );
}
