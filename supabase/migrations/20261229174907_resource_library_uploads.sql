-- Keep existing school and owner policies, and retain existing Office formats.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array(
      select distinct mime from unnest(allowed_mime_types || array[
        'text/csv', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/mp4',
        'audio/wav', 'audio/ogg', 'video/mp4', 'video/webm'
      ]) as mime order by mime
    )
where id = 'learning-files' and not public;
