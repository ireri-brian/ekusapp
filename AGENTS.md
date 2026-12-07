# Repository-wide agent notes

## Object storage separation

- `S3_*` configures the essential-image bucket (`ekusa-storage`): profile
  pictures, event photos, announcements, and branding assets.
- `S3_*_MEDIA` configures the separate social-media bucket (`test` in the
  current environment):
  user-generated social/community media only.
- The social-media bucket uses Tigris. Use `S3_ENDPOINT_MEDIA=https://t3.storage.dev`,
  `S3_REGION_MEDIA=auto`, and virtual-host addressing (`forcePathStyle: false`).
- Keep these buckets and their credentials separate. Essential image kinds
  (`avatars`, `events`, `announcements`, `branding`) must use the essential
  bucket; social uploads must use the `social` image kind and media settings.
- Never move existing objects or change production `.env` values as part of
  routine development. Do not expose credentials in logs, docs, or responses.

Read this note before changing image upload, retrieval, or storage
configuration.
