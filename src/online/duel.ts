/**
 * 友達との対局。部屋の表は作らず、Supabase Realtime の放送だけで 2 人をつなぐ。
 * 先に部屋を作った人が席 0 で、始まりの状態を送る。あとは手だけを送り合い、番号がずれたら状態ごと取り直す。
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Action, State } from '../engine/shiritori';
import { client } from './client';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ABC[b % ABC.length]).join('');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

type Msg =
  | { t: 'hello'; from: string; name: string }
  | { t: 'full'; from: string; to: string }
  | { t: 'state'; from: string; to: string; state: State }
  | { t: 'act'; from: string; n: number; action: Action }
  | { t: 'need'; from: string }
  | { t: 'again'; from: string };

export interface Handlers {
  /** 客が来た（部屋主だけ）。始まりの状態を返す */
  onGuest: (name: string) => State;
  onState: (s: State) => void;
  onAction: (a: Action, n: number) => void;
  current: () => State | null;
  onPeer: (here: boolean) => void;
  onAgain: () => void;
  onFail: (why: string) => void;
}

export class Duel {
  private ch: RealtimeChannel;
  private me: string = crypto.randomUUID();
  private peer: string | null = null;
  private seat: string;
  private timer = 0;
  private closed = false;

  constructor(
    code: string,
    readonly host: boolean,
    name: string,
    private h: Handlers,
  ) {
    // ページを読み直しても同じ席に戻れるよう、自分と相手の番号をこのタブに残す
    this.seat = `sumitori.seat2.${code}`;
    try {
      const old = JSON.parse(sessionStorage.getItem(this.seat) ?? 'null') as { me: string; peer: string | null } | null;
      if (old?.me) this.me = old.me;
      if (old?.peer && h.current()) this.peer = old.peer;
    } catch {
      // 残っていないときは新しい席
    }
    this.keep(this.peer);
    this.ch = client().channel(`sumitori2-${code}`, { config: { broadcast: { self: false, ack: false }, presence: { key: this.me } } });
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.receive(payload as Msg));
    this.ch.on('presence', { event: 'sync' }, () => {
      if (this.peer) this.h.onPeer(this.peer in this.ch.presenceState());
    });
    let hello = 0;
    this.ch.subscribe((status) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') {
        void this.ch.track({ host });
        // 途中で切れてつなぎ直したときは、今の状態を聞く
        if (this.peer) this.send({ t: 'need', from: this.me });
        else if (!host) {
          const say = () => {
            if (this.peer || this.closed) return clearInterval(this.timer);
            if (++hello > 8) {
              clearInterval(this.timer);
              return this.h.onFail('その部屋が見つからない。番号を確かめて、相手が部屋を開いたままか聞いてみて。');
            }
            this.send({ t: 'hello', from: this.me, name });
          };
          clearInterval(this.timer);
          this.timer = window.setInterval(say, 1500);
          say();
        }
      } else if (status === 'CHANNEL_ERROR' && !this.peer) this.h.onFail('つながらなかった。通信を確かめて、もう一度。');
    });
  }

  private keep(peer: string | null): void {
    this.peer = peer;
    sessionStorage.setItem(this.seat, JSON.stringify({ me: this.me, peer }));
  }
  private send(m: Msg): void {
    void this.ch.send({ type: 'broadcast', event: 'm', payload: m });
  }
  private receive(m: Msg): void {
    if (this.closed) return;
    if (m.t === 'hello') {
      if (!this.host) return;
      if (this.peer && this.peer !== m.from) {
        // 相手がページを読み直すと別の客に見える。前の相手がもういなければ席を渡す
        if (this.peer in this.ch.presenceState()) return this.send({ t: 'full', from: this.me, to: m.from });
      }
      const state = (this.peer && this.h.current()) || this.h.onGuest(m.name);
      this.keep(m.from);
      this.h.onPeer(true);
      this.send({ t: 'state', from: this.me, to: m.from, state });
      return;
    }
    if (m.t === 'full') {
      if (m.to === this.me) {
        clearInterval(this.timer);
        this.h.onFail('その部屋はもう 2 人で対局している。');
      }
      return;
    }
    if (m.t === 'state') {
      if (m.to !== this.me) return;
      this.keep(m.from);
      this.h.onPeer(true);
      this.h.onState(m.state);
      return;
    }
    if (m.from !== this.peer) return;
    if (m.t === 'act') {
      const cur = this.h.current();
      if (cur && m.n === cur.count) this.h.onAction(m.action, m.n);
      else if (cur && m.n > cur.count) this.send({ t: 'need', from: this.me });
    } else if (m.t === 'need') this.sendState();
    else if (m.t === 'again') this.h.onAgain();
  }
  act(n: number, action: Action): void {
    this.send({ t: 'act', from: this.me, n, action });
  }
  sendState(): void {
    const state = this.h.current();
    if (state && this.peer) this.send({ t: 'state', from: this.me, to: this.peer, state });
  }
  again(): void {
    this.send({ t: 'again', from: this.me });
  }
  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    void client().removeChannel(this.ch);
  }
}
