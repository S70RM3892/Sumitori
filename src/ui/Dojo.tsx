/**
 * 待つ間に開く単語道場。同じサイトにある本物をそのまま横に置くので、学習の記録も道場のものがそのまま使われる。
 * 広い画面では盤の右に並べ、狭い画面では全面に開く。閉じても中身は残し、次に開いたとき続きからできる。
 */
import { useEffect, useRef, useState } from 'react';
import { sound } from '../ink/sound';
import { water } from '../ink/water';

const URL = 'https://s70rm3892.github.io/Kioxia/';
const WIDE = matchMedia('(min-width: 1100px)');

interface Props {
  open: boolean;
  close: () => void;
  /** 盤のようす */
  text: string;
  /** 盤に戻ってほしいときの、戻るボタンの名前。空なら急がない */
  call: string;
}

export function Dojo({ open, close, text, call }: Props) {
  const [used, setUsed] = useState(open);
  const [wide, setWide] = useState(WIDE.matches);
  useEffect(() => {
    const on = () => setWide(WIDE.matches);
    WIDE.addEventListener('change', on);
    return () => WIDE.removeEventListener('change', on);
  }, []);
  useEffect(() => {
    if (open) setUsed(true);
    document.documentElement.classList.toggle('dojo-open', open);
    // 盤の幅が変わるので、墨の中心を合わせ直す。全面に開いている間は、隠れた墨を描かない
    dispatchEvent(new Event('resize'));
    water.hold(open && !wide);
    return () => {
      document.documentElement.classList.remove('dojo-open');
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
  if (!used) return null;
  return (
    <aside className={call ? 'dojo call' : 'dojo'} aria-label="単語道場" inert={!open} data-open={open}>
      <header>
        <p role="status">{text}</p>
        <button className={call && !wide ? 'main' : ''} onClick={close}>
          {wide ? '閉じる' : call || '戻る'}
        </button>
      </header>
      <iframe src={URL} title="単語道場" allow="autoplay; clipboard-write" />
    </aside>
  );
}
