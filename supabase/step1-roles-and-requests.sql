-- STEP 1: staff roles + per-show requests.  Run ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again. Existing staff keep full access (they become 'admin').

-- 0) Make sure the recordings table exists (your database never had it, which caused error 42P01) ----
create table if not exists public.recordings (
  id           text primary key,
  slot_id      text not null,
  show_date    date not null,
  title        text not null,
  host         text not null default '',
  descr        text not null default '',
  started_at   timestamptz,
  ended_at     timestamptz,
  url          text not null default '',
  tag          text not null default '',
  size_bytes   bigint,
  duration_sec integer,
  status       text not null default 'recording' check (status in ('recording','ready','failed')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (slot_id, show_date)
);
alter table public.recordings enable row level security;
drop policy if exists "recordings read ready" on public.recordings;
create policy "recordings read ready" on public.recordings for select to anon, authenticated using (status = 'ready');
grant usage on schema public to anon, authenticated, service_role;
grant select on public.recordings to anon, authenticated;
grant select, insert, update, delete on public.recordings to service_role;   -- the GitHub recorder

-- 1) Roles ----------------------------------------------------------------------------------
alter table public.staff add column if not exists role text not null default 'admin';
alter table public.staff add column if not exists name text not null default '';
alter table public.staff add column if not exists created_at timestamptz not null default now();
alter table public.staff drop constraint if exists staff_role_check;
alter table public.staff add constraint staff_role_check check (role in ('admin','host','editor','producer'));

create or replace function public.staff_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1;
$$;
create or replace function public.has_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.staff_role() = any(roles), false);
$$;
revoke all on function public.staff_role() from public;
revoke all on function public.has_role(text[]) from public;
grant execute on function public.staff_role() to authenticated;
grant execute on function public.has_role(text[]) to authenticated;

-- only admins can see and change the staff list
drop policy if exists "staff admin read"   on public.staff;
drop policy if exists "staff admin insert" on public.staff;
drop policy if exists "staff admin update" on public.staff;
drop policy if exists "staff admin delete" on public.staff;
create policy "staff admin read"   on public.staff for select to authenticated using (public.has_role(array['admin']));
create policy "staff admin insert" on public.staff for insert to authenticated with check (public.has_role(array['admin']));
create policy "staff admin update" on public.staff for update to authenticated using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));
create policy "staff admin delete" on public.staff for delete to authenticated using (public.has_role(array['admin']));
grant select, insert, update, delete on public.staff to authenticated;

-- 2) What each role may change ----------------------------------------------------------------
-- admin: everything | editor: stories, events, team | host + producer: requests, show notes (later steps)
drop policy if exists "stories insert" on public.stories;
drop policy if exists "stories update" on public.stories;
drop policy if exists "stories delete" on public.stories;
create policy "stories insert" on public.stories for insert to authenticated with check (public.has_role(array['admin','editor']));
create policy "stories update" on public.stories for update to authenticated using (public.has_role(array['admin','editor'])) with check (public.has_role(array['admin','editor']));
create policy "stories delete" on public.stories for delete to authenticated using (public.has_role(array['admin','editor']));

drop policy if exists "content insert" on public.site_content;
drop policy if exists "content update" on public.site_content;
drop policy if exists "content delete" on public.site_content;
create policy "content insert" on public.site_content for insert to authenticated with check (
  public.has_role(array['admin'])
  or (public.has_role(array['editor']) and key in ('events','team'))
  or (public.has_role(array['host','producer']) and key = 'show_notes'));
create policy "content update" on public.site_content for update to authenticated using (
  public.has_role(array['admin'])
  or (public.has_role(array['editor']) and key in ('events','team'))
  or (public.has_role(array['host','producer']) and key = 'show_notes')) with check (
  public.has_role(array['admin'])
  or (public.has_role(array['editor']) and key in ('events','team'))
  or (public.has_role(array['host','producer']) and key = 'show_notes'));
create policy "content delete" on public.site_content for delete to authenticated using (public.has_role(array['admin']));

drop policy if exists "story images upload" on storage.objects;
drop policy if exists "story images update" on storage.objects;
drop policy if exists "story images delete" on storage.objects;
create policy "story images upload" on storage.objects for insert to authenticated with check (bucket_id = 'story-images' and public.has_role(array['admin','editor']));
create policy "story images update" on storage.objects for update to authenticated using (bucket_id = 'story-images' and public.has_role(array['admin','editor']));
create policy "story images delete" on storage.objects for delete to authenticated using (bucket_id = 'story-images' and public.has_role(array['admin','editor']));

drop policy if exists "recordings staff edit"   on public.recordings;
drop policy if exists "recordings staff delete" on public.recordings;
drop policy if exists "recordings staff read" on public.recordings;
create policy "recordings staff read"   on public.recordings for select to authenticated using (public.has_role(array['admin']));
create policy "recordings staff edit"   on public.recordings for update to authenticated using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));
create policy "recordings staff delete" on public.recordings for delete to authenticated using (public.has_role(array['admin']));
grant update, delete on public.recordings to authenticated;

-- 3) Requests belong to a show; staff can read and mark them, nobody can delete them -----------
alter table public.song_requests add column if not exists slot_id    text not null default '';
alter table public.song_requests add column if not exists show_title text not null default '';
alter table public.song_requests add column if not exists show_date  date;
alter table public.song_requests add column if not exists status     text not null default 'new';
alter table public.song_requests drop constraint if exists song_requests_status_check;
alter table public.song_requests add constraint song_requests_status_check check (status in ('new','seen','used'));
create index if not exists song_requests_show_idx on public.song_requests (slot_id, show_date);

drop policy if exists "requests send"   on public.song_requests;
drop policy if exists "requests read"   on public.song_requests;
drop policy if exists "requests delete" on public.song_requests;
drop policy if exists "requests mark"   on public.song_requests;
create policy "requests send" on public.song_requests for insert to anon, authenticated
  with check (status = 'new' and char_length(slot_id) <= 80 and char_length(show_title) <= 200);
create policy "requests read" on public.song_requests for select to authenticated
  using (public.has_role(array['admin','host','producer']));
create policy "requests mark" on public.song_requests for update to authenticated
  using (public.has_role(array['admin','host','producer'])) with check (public.has_role(array['admin','host','producer']));

revoke delete on public.song_requests from anon, authenticated;
revoke update on public.song_requests from authenticated;
grant select on public.song_requests to authenticated;
grant update (status) on public.song_requests to authenticated;
grant insert on public.song_requests to anon, authenticated;
