/** 水に墨が落ちる音。録音は使わず、その場で合成する */
import { prefs } from '../store';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  if (!prefs().sound) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}
function tone(from: number, to: number, dur: number, vol: number, at = 0, type: OscillatorType = 'sine'): void {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.5);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}
// 都節音階（半音のある五音）。重ねた文字が多いほど高く、音数も増える
const SCALE = [293.7, 311.1, 392, 440, 466.2, 587.3];
/** 音階の i 番め。終わりまで行ったら 1 オクターブ上へ続ける */
const note = (i: number) => SCALE[i % SCALE.length] * 2 ** Math.floor(i / SCALE.length);
export const sound = {
  /** 重ねた文字数だけ音を重ねる。文字数に上限はないので、音は 9 つまで */
  drop(many: number) {
    const k = Math.min(many, 9);
    tone(260 + k * 60, 620 + k * 130, 0.22, 0.12);
    for (let i = 0; i < k; i++) tone(note(i + 1), note(i + 1) * 1.001, 0.9, 0.07, 0.07 + i * 0.09, 'triangle');
  },
  miss: () => tone(150, 82, 0.4, 0.16),
  tap: () => tone(900, 640, 0.05, 0.03),
  /** 番が来た知らせ */
  call: () => [3, 5].forEach((i, j) => tone(SCALE[i], SCALE[i] * 1.001, 0.8, 0.11, j * 0.16, 'triangle')),
  /** しまい墨の始まり */
  finale: () => {
    tone(98, 62, 1.6, 0.22);
    [0, 1, 3, 4, 5].forEach((i, j) => tone(SCALE[i], SCALE[i] * 1.001, 1.2, 0.08, 0.15 + j * 0.1, 'triangle'));
  },
  end: () => [0, 2, 3, 5].forEach((i, j) => tone(SCALE[i], SCALE[i] * 1.001, 1.5, 0.07, j * 0.14, 'triangle')),
};
