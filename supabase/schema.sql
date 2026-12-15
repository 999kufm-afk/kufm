-- KU Radio backend. Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again later (it drops and recreates the policies).

-- 1) Who counts as staff (only these emails can publish) ---------------------------------
create table if not exists public.staff (email text primary key);
alter table public.staff enable row level security;   -- no policies on purpose: nobody can read it directly

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

-- 2) Stories -----------------------------------------------------------------------------
create table if not exists public.stories (
  id       text primary key,
  slug     text unique,
  title    text not null check (char_length(title) between 1 and 300),
  category text not null default 'News',
  author   text not null default '',
  image    text not null default '',
  body     text not null,
  date     timestamptz not null default now()
);
-- for databases created before story links had names:
alter table public.stories add column if not exists slug text;
create unique index if not exists stories_slug_key on public.stories (slug);
alter table public.stories enable row level security;
drop policy if exists "stories read"   on public.stories;
drop policy if exists "stories insert" on public.stories;
drop policy if exists "stories update" on public.stories;
drop policy if exists "stories delete" on public.stories;
create policy "stories read"   on public.stories for select to anon, authenticated using (true);
create policy "stories insert" on public.stories for insert to authenticated with check (public.is_staff());
create policy "stories update" on public.stories for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "stories delete" on public.stories for delete to authenticated using (public.is_staff());

-- 3) Everything else on the site: settings, timetable, team, events, linked shows --------
create table if not exists public.site_content (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;
drop policy if exists "content read"   on public.site_content;
drop policy if exists "content insert" on public.site_content;
drop policy if exists "content update" on public.site_content;
drop policy if exists "content delete" on public.site_content;
create policy "content read"   on public.site_content for select to anon, authenticated using (true);
create policy "content insert" on public.site_content for insert to authenticated with check (public.is_staff());
create policy "content update" on public.site_content for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "content delete" on public.site_content for delete to authenticated using (public.is_staff());

-- 4) Song requests and shoutouts: anyone can send, only staff can read ---------------------
create table if not exists public.song_requests (
  id   text primary key,
  name text not null check (char_length(name) between 1 and 80),
  type text not null check (char_length(type) between 1 and 40),
  msg  text not null check (char_length(msg) between 1 and 1000),
  date timestamptz not null default now()
);
alter table public.song_requests enable row level security;
drop policy if exists "requests send"   on public.song_requests;
drop policy if exists "requests read"   on public.song_requests;
drop policy if exists "requests delete" on public.song_requests;
create policy "requests send"   on public.song_requests for insert to anon, authenticated with check (true);
create policy "requests read"   on public.song_requests for select to authenticated using (public.is_staff());
create policy "requests delete" on public.song_requests for delete to authenticated using (public.is_staff());

-- 5) Story photos (public to view, staff to upload) ----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-images', 'story-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'];

drop policy if exists "story images upload" on storage.objects;
drop policy if exists "story images update" on storage.objects;
drop policy if exists "story images delete" on storage.objects;
create policy "story images upload" on storage.objects for insert to authenticated with check (bucket_id = 'story-images' and public.is_staff());
create policy "story images update" on storage.objects for update to authenticated using (bucket_id = 'story-images' and public.is_staff());
create policy "story images delete" on storage.objects for delete to authenticated using (bucket_id = 'story-images' and public.is_staff());

-- 6) Automatic show recordings (written by the GitHub recorder, read by the website) -------
create table if not exists public.recordings (
  id           text primary key,                  -- <slot id>-<date>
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
drop policy if exists "recordings read ready"  on public.recordings;
drop policy if exists "recordings staff read"  on public.recordings;
drop policy if exists "recordings staff edit"  on public.recordings;
drop policy if exists "recordings staff delete" on public.recordings;
create policy "recordings read ready"   on public.recordings for select to anon, authenticated using (status = 'ready');
create policy "recordings staff read"   on public.recordings for select to authenticated using (public.is_staff());
create policy "recordings staff edit"   on public.recordings for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "recordings staff delete" on public.recordings for delete to authenticated using (public.is_staff());

-- 7) Access grants (newer Supabase projects do not add these automatically) ------------------
grant usage on schema public to anon, authenticated, service_role;
grant select on public.stories, public.site_content to anon, authenticated;
grant insert, update, delete on public.stories, public.site_content to authenticated;
grant insert on public.song_requests to anon, authenticated;
grant select, delete on public.song_requests to authenticated;
grant select on public.recordings to anon, authenticated;
grant update, delete on public.recordings to authenticated;
grant select, insert, update, delete on public.recordings to service_role;   -- the recorder
grant execute on function public.is_staff() to authenticated;

-- 8) NEXT: add yourself as staff (edit the email, then run it as its own query):
--    insert into public.staff (email) values ('you@example.com');
