# Image retention and cleanup

Uploads use random UUIDs under `prompt-drive/avatars/` or `prompt-drive/cars/` in the configured Cloudinary cloud. Replacing an avatar or removing a gallery reference does not immediately delete the original; the same URL can still be referenced elsewhere.

The read-only audit checks every car cover/gallery and user avatar in the configured database, then lists uploaded images in that Cloudinary namespace. Only unreferenced UUID assets older than 30 days become **review candidates**. Legacy root-level assets, manually named files, other clouds/types and unknown timestamps are excluded. A transformed URL still protects its original asset.

```sh
node --test scripts/audit-cloudinary.test.cjs
node --env-file=.env scripts/audit-cloudinary.cjs
```

The audit uses the backend's existing environment variables and makes no database writes or Cloudinary deletes. Its report contains IDs, dates and sizes, never API credentials or account fields. Keep the report private until reviewed; it is a point-in-time snapshot, not permission to delete assets.

Before any cleanup, the owner must confirm that all deployments/databases sharing this Cloudinary namespace were audited, no candidate is used outside this application, and the backup/retention policy is acceptable. Pause image edits, rerun the audit, then review the exact public IDs before manually deleting approved assets in Cloudinary's Media Library. Never delete by prefix or apply an old report automatically. No scheduler or bulk-delete endpoint is installed.

Live cleanup remains pending that review. Cloudinary deletion can permanently remove originals; CDN invalidation and recovery depend on the provider settings. See [Admin API](https://cloudinary.com/documentation/admin_api#get_resources) and [asset deletion](https://cloudinary.com/documentation/delete_assets).
