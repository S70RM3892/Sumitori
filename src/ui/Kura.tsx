/**
 * 待つ間に開く墨の蔵。同じサイトにある作品をそのまま横に置くので、それぞれの記録や設定もいつものものが使われる。
 * 広い画面では盤の右に並べ、狭い画面では全面に開く。閉じても中身は残し、次に開いたとき続きからできる。
 */
import { useEffect, useRef, useState } from 'react';
import { sound } from '../ink/sound';
import { water } from '../ink/water';

const KURA = 'https://s70rm3892.github.io/';
const LAST = 'sumitori.kura';
const WIDE = matchMedia('(min-width: 1100px)');

/** 前に開いた作品。なければ蔵の一覧 */
function last(): string {
  try {
    const v = localStorage.getItem(LAST) ?? '';
    return /^[\w-]+$/.test(v) ? `${KURA}${v}/` : KURA;
  } catch {
    return KURA;
  }
}

interface Props {
  open: boolean;
  close: () => void;
  /** 盤のようす */
  text: string;
  /** 盤に戻ってほしいときの、戻るボタンの名前。空なら急がない */
  call: string;
}

export function Kura({ open, close, text, call }: Props) {
  const [used, setUsed] = useState(open);
  const [wide, setWide] = useState(WIDE.matches);
  const [page, setPage] = useState(() => ({ n: 0, src: last() }));
  const [home, setHome] = useState(page.src === KURA);
  useEffect(() => {
    const on = () => setWide(WIDE.matches);
    WIDE.addEventListener('change', on);
    return () => WIDE.removeEventListener('change', on);
  }, []);
  useEffect(() => {
    if (open) setUsed(true);
    document.documentElement.classList.toggle('kura-open', open);
    // 盤の幅が変わるので、墨の中心を合わせ直す。全面に開いている間は、隠れた墨を描かない
    dispatchEvent(new Event('resize'));
    water.hold(open && !wide);
    return () => {
      document.documentElement.classList.remove('kura-open');
      water.hold(false);
    };
  }, [open, wide]);
  const was = useRef(call);
  useEffect(() => {
    if (open && call && !was.current) {
      sound.call();
      navigator.vibrate?.(80);
    }
    was.current = call;
  }, [call, open]);
  const list = () => {
    setHome(true);
    setPage((p) => ({ n: p.n + 1, src: KURA }));
  };
  /** 枠の中で選ばれた作品を覚える */
  const moved = (frame: HTMLIFrameElement) => {
    let repo = '';
    try {
      repo = frame.contentWindow!.location.pathname.split('/')[1] ?? '';
    } catch {
      return; // よそのサイトへ出たとき
    }
    // 墨しりとりの中で墨しりとりは開かない
    if (repo === 'Sumitori') return list();
    setHome(!repo);
    if (repo) localStorage.setItem(LAST, repo);
  };
  if (!used) return null;
  return (
    <aside className={call ? 'kura call' : 'kura'} aria-label="墨の蔵" inert={!open} data-open={open}>
      <header>
        <p role="status">{text}</p>
        {!home && (
          <button className="quiet" onClick={list} aria-label="ほかの作品を選ぶ">
            蔵へ
          </button>
        )}
        <button className={call && !wide ? 'main' : ''} onClick={close}>
          {wide ? '閉じる' : call || '戻る'}
        </button>
      </header>
      <iframe key={page.n} src={page.src} title="墨の蔵" allow="autoplay; clipboard-write; fullscreen" onLoad={(e) => moved(e.currentTarget)} />
    </aside>
  );
}
