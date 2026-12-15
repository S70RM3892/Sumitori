/** 単語道場と同じアカウント。ここは supabase-js ごと、要るときにだけ読み込まれる */
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Records } from '../store';
import { authErrorMessage, isTaken, MSG_TAKEN, nameToEmail } from './account';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';

/** 同じ s70rm3892.github.io にある他の作品とログインを混ぜないための、専用の保存先 */
export const AUTH_KEY = 'sumitori-auth';
let sb: SupabaseClient | null = null;
export const client = (): SupabaseClient =>
  (sb ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } }));

export interface Account {
  id: string;
  name: string;
}
function toAccount(u: User): Account {
  const n = (u.user_metadata as { name?: unknown } | undefined)?.name;
  return { id: u.id, name: typeof n === 'string' && n.trim() ? n.trim().slice(0, 16) : '名無し' };
}
export async function current(): Promise<Account | null> {
  const { data } = await client().auth.getSession();
  return data.session ? toAccount(data.session.user) : null;
}
export async function signIn(name: string, pass: string): Promise<Account> {
  const { data, error } = await client().auth.signInWithPassword({ email: await nameToEmail(name), password: pass });
  if (error || !data.user) throw new Error(authErrorMessage(error));
  return toAccount(data.user);
}
export async function signUp(name: string, pass: string): Promise<Account> {
  const { data, error } = await client().auth.signUp({ email: await nameToEmail(name), password: pass, options: { data: { name: name.trim() } } });
  if (error && isTaken(error)) {
    return signIn(name, pass).catch(() => {
      throw new Error(MSG_TAKEN);
    });
  }
  if (error) throw new Error(authErrorMessage(error));
  if (!data.session || !data.user) throw new Error('登録できませんでした。時間をおいて試してください');
  return toAccount(data.user);
}
export const signOut = () => client().auth.signOut({ scope: 'local' });

export interface DojoWord {
  due: boolean;
  lapses: number;
}
interface Row {
  w: string | null;
  due: number | null;
  l: number | null;
  reps: number | null;
}
/** 単語道場の学習記録を読む（自分の行だけ。道場には何も書かない） */
export async function readDojo(uid: string): Promise<Record<string, DojoWord>> {
  const out: Record<string, DojoWord> = {};
  const now = Date.now();
  const PAGE = 1000;
  for (let p = 0; p < 40; p++) {
    const { data, error } = await client()
      .from('cards')
      .select('w:data->>wordId, due:data->due, l:data->lapses, reps:data->reps')
      .eq('user_id', uid)
      .eq('deleted', 0)
      .order('id')
      .range(p * PAGE, p * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const r of data as unknown as Row[]) {
      if (!r.w || !r.reps) continue;
      const x = (out[r.w] ??= { due: false, lapses: 0 });
      if (typeof r.due === 'number' && r.due <= now) x.due = true;
      x.lapses += r.l ?? 0;
    }
    if (data.length < PAGE) break;
  }
  return out;
}

/** 記録をサーバーの自分の行と合わせる */
export async function syncRecords(uid: string, mine: Records, merge: (a: Records, b: Partial<Records> | null) => Records): Promise<Records> {
  const got = await client().from('sm_saves').select('data').eq('user_id', uid).maybeSingle();
  if (got.error) throw new Error(got.error.message);
  const next = merge(mine, (got.data?.data as Partial<Records> | undefined) ?? null);
  const put = await client().from('sm_saves').upsert({ user_id: uid, data: next, updated_at: new Date().toISOString() });
  if (put.error) throw new Error(put.error.message);
  return next;
}
