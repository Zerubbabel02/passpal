-- Security audit, 2 Nov 2026. The avatars bucket can no longer be listed by anyone (which gave away every student's id)
-- or hold anything but a small picture. Public picture links don't use this rule, so photos keep loading.
-- A student still reads their own folder, which replacing a photo needs. The app uploads JPEGs under 1 MB.
alter policy "avatars public read" on storage.objects using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'avatars';
