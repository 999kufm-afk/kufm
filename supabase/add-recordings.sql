-- Run this once in the Supabase SQL Editor to switch on automatic show recordings (for a database that already has the other tables).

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

