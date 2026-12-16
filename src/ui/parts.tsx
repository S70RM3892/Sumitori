import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { example } from '../data/load';
import { water } from '../ink/water';

/** 水の目。模様の中心をここに合わせ、まん中の水だけの所に中身を置く */
export function Eye({ children, open = true }: { children?: ReactNode; open?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      const b = el.getBoundingClientRect();
      water.center(b.left + b.width / 2, b.top + b.height / 2);
      const r = Math.min(b.width * 0.42, b.height * 0.42, 190);
      el.style.setProperty('--eye', `${r * 2}px`);
      water.eyePx(open ? r : 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      removeEventListener('resize', fit);
    };
  }, [open]);
  return (
    <div className="eye" ref={ref}>
      <div className="pupil">{children}</div>
    </div>
  );
}

/** 英単語。頭の head 文字と尻の tail 文字に色を差す。big のときは目の幅に収まる大きさにする */
export function Ink({ word, head = 0, tail = 0, mute = 0, big = false }: { word: string; head?: number; tail?: number; /** 尻の、数えない文字数 */ mute?: number; big?: boolean }) {
  const end = word.length - mute;
  const style = big ? ({ '--len': Math.max(6, word.length) } as CSSProperties) : undefined;
  return (
    <span className={big ? 'word big' : 'word'} lang="en" style={style}>
      {head > 0 && <em>{word.slice(0, head)}</em>}
      {word.slice(head, end - tail)}
      {tail > 0 && <em>{word.slice(end - tail, end)}</em>}
      {mute > 0 && <s>{word.slice(end)}</s>}
    </span>
  );
}

/** {{語}} の所を強める */
export function Sentence({ text }: { text: string }) {
  return (
    <span lang="en">
      {text.split(/\{\{|\}\}/).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}
    </span>
  );
}

export function Example({ word }: { word: string }) {
  const [e, set] = useState<{ en: string; ja: string } | null>(null);
  // 基本語には例文がない
  const [none, setNone] = useState(false);
  useEffect(() => {
    let on = true;
    set(null);
    setNone(false);
    void example(word).then((x) => {
      if (!on) return;
      set(x);
      setNone(!x);
    });
    return () => {
      on = false;
    };
  }, [word]);
  if (none) return null;
  return (
    <p className="example">
      {e && (
        <>
          <Sentence text={e.en} />
          <small>{e.ja}</small>
        </>
      )}
    </p>
  );
}

export function Back({ to = '', label = '戻る' }: { to?: string; label?: string }) {
  return (
    <a className="back" href={`#/${to}`}>
      {label}
    </a>
  );
}

/** 1 つだけ選ぶもの */
export function Choice<T extends string | number>(p: {
  label: string;
  value: T;
  options: { id: T; name: string; note?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{p.label}</legend>
      <div>
        {p.options.map((o) => (
          <label key={o.id}>
            <input type="radio" name={p.label} checked={o.id === p.value} onChange={() => p.onChange(o.id)} />
            <span>
              {o.name}
              {o.note && <small>{o.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Loading({ error, retry }: { error: boolean; retry: () => void }) {
  return (
    <main className="game">
      <Back />
      <div className="wait">
        {error ? (
          <>
            <p>単語を読み込めなかった。通信を確かめて、もう一度。</p>
            <button className="main" onClick={retry}>
              もう一度読み込む
            </button>
          </>
        ) : (
          <p>墨をすっている…</p>
        )}
      </div>
    </main>
  );
}

export function useLoad<T>(load: () => Promise<T>): { data: T | null; error: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    setError(false);
    load().then(
      (d) => on && setData(d),
      () => on && setError(true),
    );
    return () => {
      on = false;
    };
    // load は毎回同じ働きをする関数なので、読み直すかどうかは n だけで決める
  }, [n]);
  const reload = () => {
    setData(null);
    setN((x) => x + 1);
  };
  return { data, error, reload };
}

/** 数が増えるとき、途中の値を通って変わる */
export function Count({ value }: { value: number }) {
  const [v, set] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      set(value);
      return;
    }
    const a = from.current;
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const p = Math.max(0, Math.min(1, (t - t0) / 600));
      from.current = Math.round(a + (value - a) * (1 - (1 - p) ** 3));
      set(from.current);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <>{v}</>;
}

/** 模様に題と点を添えて、1 枚の絵として残す */
export async function savePrint(title: string, lines: string[]): Promise<void> {
  const W = 1080;
  const H = 1350;
  const art = water.print(W, W, 0.92);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const css = getComputedStyle(document.body);
  g.fillStyle = css.backgroundColor;
  g.fillRect(0, 0, W, H);
  if (art) g.drawImage(art, 0, 40);
  g.fillStyle = css.color;
  await document.fonts.load('800 60px "Shippori Mincho B1"', title).catch(() => {});
  g.font = '800 60px "Shippori Mincho B1", serif';
  g.fillText(title, 72, H - 130);
  g.font = '500 32px "Shippori Mincho B1", serif';
  g.fillText(lines.join('　'), 72, H - 70);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'sumitori.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'sumitori.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** 終わりの画面で、まちがえた語をまとめて見せる */
export function Missed({ rows }: { rows: { word: string; note: string }[] }) {
  if (!rows.length) return null;
  return (
    <dl className="missed">
      {rows.map((r) => (
        <div key={r.word}>
          <dt>
            <Ink word={r.word} />
          </dt>
          <dd>{r.note}</dd>
        </div>
      ))}
    </dl>
  );
}
