-- STEP 2: upload manual recordings. Run ONCE in Supabase (after step 1). Safe to run again.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('show-audio','show-audio',true,52428800,array['audio/mp4','audio/webm'])
on conflict (id) do update set public=true, file_size_limit=52428800, allowed_mime_types=array['audio/mp4','audio/webm'];

drop policy if exists "show audio upload" on storage.objects;
drop policy if exists "show audio read"   on storage.objects;
drop policy if exists "show audio delete" on storage.objects;
create policy "show audio upload" on storage.objects for insert to authenticated with check (bucket_id='show-audio' and public.has_role(array['admin','host','producer']));
create policy "show audio read"   on storage.objects for select to authenticated using (bucket_id='show-audio' and public.has_role(array['admin','host','producer']));
create policy "show audio delete" on storage.objects for delete to authenticated using (bucket_id='show-audio' and public.has_role(array['admin']));

drop policy if exists "recordings manual insert" on public.recordings;
create policy "recordings manual insert" on public.recordings for insert to authenticated
  with check (tag='manual' and status='ready' and public.has_role(array['admin','host','producer']));
drop policy if exists "recordings staff read" on public.recordings;
create policy "recordings staff read" on public.recordings for select to authenticated using (public.has_role(array['admin','host','producer']));
grant insert on public.recordings to authenticated;
