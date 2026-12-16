/**
 * 墨流し。水面に落とした墨のしずくが、先にあった輪を押し広げていく模様を WebGL で描く。
 *
 * 粒子や流体は計算しない。しずく 1 つは「半径 r の円の外側を、面積を保って押し出す」写像なので、
 * 画素ごとに新しいしずくから順に逆向きにたどれば、どの輪の中にいるかが分かる。
 * 状態はしずくの一覧だけ。同じ一覧からはいつも同じ模様ができる。
 */
export interface Drop {
  /** 中心。短いほうの辺を 1 とし、画面の中央を原点とする（y は上が正） */
  x: number;
  y: number;
  r: number;
  /** 0 = 水（何も塗らない輪） 1 = 墨 2 = 色 */
  kind: 0 | 1 | 2;
  /** 色の位置（0 = 藍、1 = 茜）。墨のときは濃さ */
  tone: number;
}

export interface NagashiColors {
  ink: string;
  from: string;
  mid: string;
  to: string;
}

export const MAX_DROPS = 56;

const VERT = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float; precision highp int;
out vec4 outColor; uniform int ss;
uniform vec2 res; uniform float time; uniform int n; uniform vec2 shift; uniform float zoom;
uniform vec4 d[${MAX_DROPS}]; uniform vec2 e[${MAX_DROPS}];
uniform vec3 ink, cA, cB, cC;
vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return -1.+2.*fract(sin(p)*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(dot(h2(i),f),dot(h2(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(h2(i+vec2(0,1)),f-vec2(0,1)),dot(h2(i+1.),f-1.),u.x),u.y);}
vec3 lin(vec3 c){return c*c;}
vec4 sumi(vec2 at){
  vec2 p=(at-.5*res)/min(res.x,res.y)/zoom-shift;
  float t=time*.035;
  // 息を吹きかけたような、ゆるいゆがみ
  vec2 q=p;
  p+=.11*vec2(ns(q*1.25+vec2(0.,t)),ns(q*1.25+vec2(7.3,-t)));
  p+=.035*vec2(ns(q*3.4+vec2(3.1,t)),ns(q*3.4+vec2(-t,9.2)));
  p+=.012*vec2(ns(q*8.+4.),ns(q*8.+17.));
  p+=.0035*vec2(ns(q*26.+4.),ns(q*26.+17.));
  vec3 col=vec3(0.); float a=0.;
  // 1 画素が、もとのしずくの中でどれだけの幅にあたるか（外の輪ほど押しつぶされて細い）
  float fw=1.25/(min(res.x,res.y)*zoom);
  for(int k=0;k<${MAX_DROPS};k++){
    int i=n-1-k; if(i<0) break;
    vec4 o=d[i]; vec2 g=e[i];
    if(o.z<=0.0001) continue;
    vec2 v=p-o.xy; float l2=dot(v,v), r2=o.z*o.z;
    if(l2<r2){
      float s=sqrt(l2)/o.z, px=clamp(fw/o.z,.002,.6);
      float edge=smoothstep(0.,px*1.5,1.-s);
      vec2 dir=v/(sqrt(l2)+1e-5);
      // 紙に吸われたむら。輪に沿って伸びる
      float grain=ns(p*38.+g.y)*.5+ns(p*90.-g.y)*.35;
      if(o.w<.5){ // 水: 縁にだけ細い線
        a=.42*smoothstep(1.-px*3.,1.-px,s)*edge*(1.-smoothstep(.08,.35,px))*(.6+.8*ns(dir*2.+g.y)+.3); col=ink;
      } else if(o.w<1.5){ // 墨: 1 滴の中に細い輪が何本もでき、どの輪も外側の縁が濃い
        float rings=2.+floor(fract(g.y*.37)*4.);
        float w=s+ns(dir*1.6+g.y)*.10*s+ns(v*14.+g.y)*.02;
        float f=fract(w*rings), aa=clamp(px*rings,.01,.5), flat_=smoothstep(.25,.9,px*rings);
        float line=pow(f,2.+3.*fract(g.y*.71))*(1.-smoothstep(1.-aa,1.,f));
        line=mix(line,.34,flat_);
        float body=mix(.05,1.,line)*mix(.6,1.,fract(floor(w*rings)*.618+g.y));
        a=clamp(body*mix(.55,1.3,g.x)+grain*.10*(.3+body),0.,1.)*edge; col=ink;
      } else { // 色: 藍から茜へ。縁に色がたまる
        float ang=dot(dir,vec2(.6,-.8))*.5*s;
        float m=clamp(g.x+ang+ns(v*4.+g.y)*.35,0.,1.);
        vec3 c=m<.5?mix(lin(cA),lin(cB),m*2.):mix(lin(cB),lin(cC),m*2.-1.);
        float f=fract((s+ns(dir*1.4+g.y)*.12*s)*(1.+floor(fract(g.y*.53)*2.)));
        col=sqrt(c); a=clamp(mix(.34,1.,pow(f,1.8))+grain*.16,0.,1.)*edge;
      }
      break;
    }
    float m=sqrt(1.-r2/l2);
    p=o.xy+v*m; fw/=max(m,.08);
  }
  return vec4(col*a,a);
}
void main(){
  if(ss<2){outColor=sumi(gl_FragCoord.xy);return;}
  outColor=.5*(sumi(gl_FragCoord.xy+vec2(.25,.25))+sumi(gl_FragCoord.xy-vec2(.25,.25)));
}`;

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

const GROW_MS = 1500;
const ease = (t: number) => 1 - (1 - t) ** 4;

export class Nagashi {
  private gl: WebGL2RenderingContext | null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private drops: (Drop & { at: number; seed: number })[] = [];
  private raf = 0;
  private last = 0;
  private visible = true;
  private held = false;
  private colors: NagashiColors;
  private ro?: ResizeObserver;
  private io?: IntersectionObserver;
  shift: [number, number] = [0, 0];
  zoom = 1;
  /** 水の目: いつもいちばん新しい、中央の水のしずく。新しい輪はこの外側に生まれる */
  private eyeFrom = 0;
  private eyeTo = 0;
  private eyeAt = -1e9;

  constructor(
    readonly canvas: HTMLCanvasElement,
    colors: NagashiColors,
    /** 何もしていないときも水面をゆらすか */
    private drift = true,
    /** 動かさない。輪が増えたときなど、変わったときに 1 回だけ描く */
    private calm = false,
  ) {
    this.colors = colors;
    this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!this.gl) return;
    if (!this.setup()) {
      this.gl = null;
      return;
    }
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.io = new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      if (this.visible) this.wake();
    });
    this.io.observe(canvas);
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.resize();
  }

  private onLost = (ev: Event) => {
    ev.preventDefault();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  };
  private onRestored = () => {
    if (this.setup()) this.resize();
  };

  get ok(): boolean {
    return !!this.gl;
  }

  private setup(): boolean {
    const gl = this.gl!;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const k of ['ss', 'res', 'time', 'n', 'd', 'e', 'ink', 'cA', 'cB', 'cC', 'shift', 'zoom']) this.u[k] = gl.getUniformLocation(prog, k);
    return true;
  }

  setColors(c: NagashiColors): void {
    this.colors = c;
    this.wake();
  }

  private resize(): void {
    if (!this.gl) return;
    const b = this.canvas.getBoundingClientRect();
    if (!b.width || !b.height) return;
    // 画素ごとにしずくの数だけ計算するので、解像度は控えめに抑える
    const s = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1_500_000 / (b.width * b.height)));
    this.canvas.width = Math.round(b.width * s);
    this.canvas.height = Math.round(b.height * s);
    this.wake();
  }

  /** 画面上の位置（CSS px、キャンバスの左上から）を模様の座標に直す */
  toLocal(x: number, y: number): [number, number] {
    const b = this.canvas.getBoundingClientRect();
    const m = Math.min(b.width, b.height) * this.zoom;
    return [(x - b.width / 2) / m - this.shift[0], (b.height / 2 - y) / m - this.shift[1]];
  }

  drop(d: Drop, delay = 0): void {
    this.drops.push({ ...d, at: this.calm ? -1e9 : performance.now() + delay, seed: (this.drops.length * 7.13) % 50 });
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    this.wake();
  }

  /** 広がる動きなしで、いっぺんに置く */
  set(drops: Drop[]): void {
    this.drops = drops.slice(-MAX_DROPS + 1).map((d, i) => ({ ...d, at: -1e9, seed: (i * 7.13) % 50 }));
    this.wake();
  }

  /** ほかのものに隠れている間は描かない */
  hold(v: boolean): void {
    this.held = v;
    this.wake();
  }

  setCalm(v: boolean): void {
    if (v === this.calm) return;
    this.calm = v;
    if (v) {
      // 広がりかけの輪も、広がりきったところで止める
      for (const d of this.drops) d.at = -1e9;
      this.eyeAt = -1e9;
    }
    this.wake();
  }

  eye(r: number): void {
    if (r === this.eyeTo) return;
    const now = performance.now();
    this.eyeFrom = this.calm ? r : this.eyeNow(now);
    this.eyeTo = r;
    this.eyeAt = this.calm ? -1e9 : now;
    this.wake();
  }
  private eyeNow(now: number): number {
    return this.eyeFrom + (this.eyeTo - this.eyeFrom) * ease(Math.max(0, Math.min(1, (now - this.eyeAt) / GROW_MS)));
  }

  /** 中心をキャンバスの左上からの CSS px で決める */
  center(x: number, y: number): void {
    const b = this.canvas.getBoundingClientRect();
    const m = Math.min(b.width, b.height) * this.zoom;
    if (!m) return;
    this.shift = [(x - b.width / 2) / m, (b.height / 2 - y) / m];
    this.wake();
  }
  /** CSS px の長さを模様の長さに直す */
  toUnit(px: number): number {
    const b = this.canvas.getBoundingClientRect();
    return px / (Math.min(b.width, b.height) * this.zoom || 1);
  }

  /** 今の模様を、中心をまん中にして別の大きさで描き、絵として返す */
  print(w: number, h: number, zoom: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const keep = { w: this.canvas.width, h: this.canvas.height, shift: this.shift, zoom: this.zoom };
    this.canvas.width = w;
    this.canvas.height = h;
    this.shift = [0, 0];
    this.zoom = zoom;
    this.draw();
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.canvas.width = keep.w;
    this.canvas.height = keep.h;
    this.shift = keep.shift;
    this.zoom = keep.zoom;
    this.draw();
    return out;
  }

  clear(): void {
    this.drops = [];
    this.wake();
  }

  private wake(): void {
    if (this.gl && !this.raf && this.visible && !this.held) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    this.raf = 0;
    const gl = this.gl;
    if (!gl || !this.visible || this.held) return;
    const moving = now - this.eyeAt < GROW_MS || this.drops.some((d) => now - d.at < GROW_MS);
    // 広がっている間は毎回、ゆれているだけのときは 30 回/秒
    if (this.calm || moving || now - this.last > 32 || !this.last) {
      this.draw(now);
      this.last = now;
    }
    if (moving || (this.drift && !this.calm)) this.wake();
  };

  draw(now = performance.now()): void {
    const gl = this.gl;
    if (!gl) return;
    const { width, height } = this.canvas;
    const eye = this.eyeNow(now);
    const n = this.drops.length + (eye > 0 ? 1 : 0);
    const d = new Float32Array(MAX_DROPS * 4);
    const e = new Float32Array(MAX_DROPS * 2);
    this.drops.forEach((o, i) => {
      const t = Math.max(0, Math.min(1, (now - o.at) / GROW_MS));
      d.set([o.x, o.y, o.r * ease(t), o.kind], i * 4);
      e.set([o.tone, o.seed], i * 2);
    });
    if (eye > 0) d.set([0, 0, eye, 0], (n - 1) * 4);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.u.res, width, height);
    gl.uniform1f(this.u.time, this.drift && !this.calm ? now / 1000 : 0);
    gl.uniform1i(this.u.n, n);
    gl.uniform1i(this.u.ss, width / (this.canvas.clientWidth || width) < 1.4 ? 2 : 1);
    gl.uniform2f(this.u.shift, this.shift[0], this.shift[1]);
    gl.uniform1f(this.u.zoom, this.zoom);
    gl.uniform4fv(this.u.d, d);
    gl.uniform2fv(this.u.e, e);
    gl.uniform3fv(this.u.ink, rgb(this.colors.ink));
    gl.uniform3fv(this.u.cA, rgb(this.colors.from));
    gl.uniform3fv(this.u.cB, rgb(this.colors.mid));
    gl.uniform3fv(this.u.cC, rgb(this.colors.to));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.visible = false;
    this.ro?.disconnect();
    this.io?.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
  }
}
