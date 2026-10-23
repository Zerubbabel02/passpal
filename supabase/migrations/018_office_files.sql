-- 018: Word, PowerPoint, Excel, OpenDocument, RTF, CSV and text files in the library.
-- Students can now add any of these (Kiki reads them on the phone, pictures included). The original is kept so
-- it can be opened later in an office app, like PDFs and photos already are. The server checks each upload is
-- really that kind of file and carries no macros (src/app/api/files/commit). Size limit unchanged (15 MB).
-- Kiki's chat needs no change: files' pictures go to the "chat" bucket as JPEGs.

update storage.buckets set allowed_mime_types = array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.ms-powerpoint', 'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.presentation', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/rtf', 'text/csv', 'text/plain'
] where id = 'library';

alter table public.files drop constraint if exists files_mime_check;
alter table public.files add constraint files_mime_check check (mime in (
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.ms-powerpoint', 'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.presentation', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/rtf', 'text/csv', 'text/plain'
));
