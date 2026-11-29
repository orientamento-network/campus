-- Spazio per i video dei corsi (max 50 MB a file, solo MP4/WebM).
-- Chiunque può vedere i video; solo gli amministratori possono caricarli o cancellarli.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('video', 'video', true, 52428800, array['video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = array['video/mp4','video/webm'];

drop policy if exists "video_admin_insert" on storage.objects;
create policy "video_admin_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'video' and public.is_admin());
drop policy if exists "video_admin_update" on storage.objects;
create policy "video_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'video' and public.is_admin());
drop policy if exists "video_admin_delete" on storage.objects;
create policy "video_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'video' and public.is_admin());
