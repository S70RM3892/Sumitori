/** ログイン状態と、単語道場から読んだ復習の予定 */
import { useSyncExternalStore } from 'react';
import type { Word } from '../engine/dict';
import { claim, merge, records, update } from '../store';
import type { Account, DojoWord } from './client';
import { builtinWordId } from './ids';

interface Session {
  account: Account | null;
  dojo: Record<string, DojoWord> | null;
  dojoFailed: boolean;
  /** 記録をサーバーに保存できているか。null はまだ試していない */
  synced: boolean | null;
}
let s: Session = { account: null, dojo: null, dojoFailed: false, synced: null };
const subs = new Set<() => void>();
const set = (p: Partial<Session>) => {
  s = { ...s, ...p };
  subs.forEach((f) => f());
};
export const useSession = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => s,
  );

async function after(account: Account): Promise<void> {
  claim(account.id);
  set({ account });
  const c = await import('./client');
  await Promise.all([c.readDojo(account.id).then((dojo) => set({ dojo })).catch(() => set({ dojoFailed: true })), save()]);
}
/** 前にログインしていれば続きから。していなければ何も読み込まない */
export async function resume(): Promise<void> {
  if (!localStorage.getItem('sumitori-auth')) return;
  try {
    const a = await (await import('./client')).current();
    if (a) await after(a);
  } catch {
    // 通信できないときは、ログインなしと同じに遊べる
  }
}
export async function enter(kind: 'in' | 'up', name: string, pass: string): Promise<void> {
  const c = await import('./client');
  void after(await (kind === 'in' ? c.signIn : c.signUp)(name, pass));
}
export async function leave(): Promise<void> {
  await (await import('./client')).signOut();
  set({ account: null, dojo: null, dojoFailed: false, synced: null });
}
export async function save(): Promise<void> {
  const uid = s.account?.id;
  if (!uid) return;
  try {
    const next = await (await import('./client')).syncRecords(uid, records(), merge);
    // 通信の間に人が替わっていたら捨てる。間に付いた記録は消さずに合わせる
    if (s.account?.id !== uid) return;
    update((r) => merge(r, next));
    set({ synced: true });
  } catch {
    set({ synced: false });
  }
}
/** 札の出やすさ。道場で期日が来ている語・忘れやすい語・ここでまちがえた語ほど出る */
export function weightOf(w: Word): number {
  const d = s.dojo?.[builtinWordId(w.w)];
  const m = records().miss[w.w];
  return 1 + (d?.due ? 3 : 0) + Math.min(3, d?.lapses ?? 0) + (m && m.ok < 2 ? 3 : 0);
}
export const dojoCounts = (dojo: Record<string, DojoWord>) => {
  const all = Object.values(dojo);
  return { seen: all.length, due: all.filter((x) => x.due).length };
};
