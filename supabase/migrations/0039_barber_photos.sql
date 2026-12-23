-- Barber profile photos, in Supabase Storage (part of the project; no other service).
-- One photo per barber at barber-photos/<barber id>/profile. Anyone can view photos (they're
-- shown on profiles and in search); only that barber can add, replace or remove theirs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barber-photos', 'barber-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Whether the signed-in person is a barber and the file is their own profile photo.
create or replace function public.is_my_barber_photo(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_bucket = 'barber-photos'
     and auth.uid() is not null
     and p_name = auth.uid()::text || '/profile'
     and exists (select 1 from public.barbers where id = auth.uid());
$$;
revoke all on function public.is_my_barber_photo(text, text) from public, anon;
grant execute on function public.is_my_barber_photo(text, text) to authenticated;

drop policy if exists barber_photos_insert on storage.objects;
drop policy if exists barber_photos_update on storage.objects;
drop policy if exists barber_photos_delete on storage.objects;
drop policy if exists barber_photos_select on storage.objects;
create policy barber_photos_insert on storage.objects for insert to authenticated
  with check (public.is_my_barber_photo(bucket_id, name));
create policy barber_photos_update on storage.objects for update to authenticated
  using (public.is_my_barber_photo(bucket_id, name))
  with check (public.is_my_barber_photo(bucket_id, name));
create policy barber_photos_delete on storage.objects for delete to authenticated
  using (public.is_my_barber_photo(bucket_id, name));
-- Replacing a file (upsert) needs to see it first; public reads go through the public URL.
create policy barber_photos_select on storage.objects for select to authenticated
  using (public.is_my_barber_photo(bucket_id, name));

alter table public.barbers
  add column if not exists photo_path text,
  add column if not exists photo_updated_at timestamptz;

-- Called by the app after uploading (true) or removing (false) the photo. The time changes the
-- photo's web address, so phones show the new photo instead of a cached old one.
create or replace function public.set_my_barber_photo(p_has_photo boolean)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid();
  path text := me::text || '/profile';
  changed timestamptz := now();
begin
  if me is null or not exists (select 1 from public.barbers where id = me) then
    raise exception using errcode = '42501', message = 'Only barbers have a profile photo.';
  end if;
  if p_has_photo and not exists (
    select 1 from storage.objects where bucket_id = 'barber-photos' and name = path
  ) then
    raise exception using errcode = 'P0002', message = 'The photo did not upload. Please try again.';
  end if;
  update public.barbers
     set photo_path = case when p_has_photo then path end,
         photo_updated_at = case when p_has_photo then changed end
   where id = me;
  return case when p_has_photo then changed end;
end;
$$;
revoke all on function public.set_my_barber_photo(boolean) from public, anon;
grant execute on function public.set_my_barber_photo(boolean) to authenticated;
