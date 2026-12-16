/** 画面の後ろに 1 枚だけある水面。どの画面からもここに墨を落とす */
import { prefs, watch } from '../store';
import { Nagashi, type Drop, type NagashiColors } from './nagashi';

const dark = matchMedia('(prefers-color-scheme: dark)');
export const palette = (night = dark.matches): NagashiColors => ({
  ink: night ? '#dfe1e2' : '#10151c',
  from: night ? '#2f6fc4' : '#174a92',
  mid: '#b23a5e',
  to: '#f0793f',
});

let n: Nagashi | null = null;
export function mountWater(canvas: HTMLCanvasElement): () => void {
  n = new Nagashi(canvas, palette(), true, !prefs().flow);
  const unwatch = watch(() => n?.setCalm(!prefs().flow));
  const on = () => n?.setColors(palette());
  dark.addEventListener('change', on);
  return () => {
    unwatch();
    dark.removeEventListener('change', on);
    n?.destroy();
    n = null;
  };
}
const jitter = () => (Math.random() - 0.5) * 0.05;

export const water = {
  clear: () => {
    n?.clear();
    n?.eye(0);
  },
  hold: (v: boolean) => n?.hold(v),
  center: (x: number, y: number) => n?.center(x, y),
  eyePx: (px: number) => n?.eye(px > 0 ? n.toUnit(px) : 0),
  /** 目のまわりに輪を 1 本。size は 1〜4 */
  ring(kind: 'ink' | 'color' | 'water', size: number, tone = 0.8) {
    n?.drop({ x: jitter(), y: jitter(), r: 0.085 + size * 0.032, kind: kind === 'ink' ? 1 : kind === 'color' ? 2 : 0, tone });
  },
  scatter: (drops: Drop[], gap = 110) => drops.forEach((d, i) => n?.drop(d, 100 + i * gap)),
  print: (w: number, h: number, zoom: number) => n?.print(w, h, zoom) ?? null,
};
