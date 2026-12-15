-- 墨しりとり: 端末間の記録の保存。新しい表を 1 つ作るだけで、既存の表（単語道場・単語麻雀）は変えない。
create table public.sm_saves (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (octet_length(data::text) <= 524288),
  updated_at timestamptz not null default now()
);
alter table public.sm_saves enable row level security;
create policy sm_saves_select on public.sm_saves for select to authenticated using (user_id = (select auth.uid()));
create policy sm_saves_insert on public.sm_saves for insert to authenticated with check (user_id = (select auth.uid()));
create policy sm_saves_update on public.sm_saves for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.sm_saves from anon, authenticated;
grant select, insert, update on public.sm_saves to authenticated;
