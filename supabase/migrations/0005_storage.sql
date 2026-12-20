-- Public product/logo images. Writes are restricted to the seller.
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
) values (
  'store-assets',
  'store-assets',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Seller uploads store assets"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'store-assets'
    and public.is_seller()
  );

create policy "Seller updates store assets"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'store-assets'
    and public.is_seller()
  )
  with check (
    bucket_id = 'store-assets'
    and public.is_seller()
  );

create policy "Seller deletes store assets"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'store-assets'
    and public.is_seller()
  );

create policy "Seller lists store assets"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'store-assets'
    and public.is_seller()
  );
