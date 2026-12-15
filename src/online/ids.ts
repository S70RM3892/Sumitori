// 単語道場（Kioxia）の組み込み単語の ID。道場の src/lib/ids.ts と同じ計算（変えると照合できなくなる）。
function nameId(name: string): string {
  const out = new Uint8Array(16);
  const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  for (let k = 0; k < 4; k++) {
    let h = seeds[k] >>> 0;
    const s = `${k}:${name}`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x7feb352d) >>> 0;
    h ^= h >>> 15;
    out[k * 4] = h >>> 24;
    out[k * 4 + 1] = (h >>> 16) & 0xff;
    out[k * 4 + 2] = (h >>> 8) & 0xff;
    out[k * 4 + 3] = h & 0xff;
  }
  out[6] = (out[6] & 0x0f) | (5 << 4);
  out[8] = (out[8] & 0x3f) | 0x80;
  const hex = Array.from(out, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function builtinWordId(headword: string): string {
  return nameId(`builtin-word:${headword.toLowerCase()}`);
}
