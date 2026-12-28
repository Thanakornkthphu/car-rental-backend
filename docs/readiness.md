# Local verification and API changes

Requires Node 20.19+ and MongoDB configured as a replica set. Production Atlas credentials are not used by the local test scripts.

## Progress log

**2026-12-28.** Booking search (08) is implemented, with ownership and pagination covered by the local Nest/MongoDB and Postman checks. The Cloudinary audit (10) is read-only and remains open for legacy images. The previous audit found no assets in `prompt-drive/` and deleted nothing.

Previous local verification passed the backend build, 42 unit tests, 12 HTTP flow groups and 31 Postman assertions. Tests were not rerun for this commit. Verification on Render is pending. After deployment, check booking search against the live API and review legacy image references before considering cleanup.

## New endpoints

| Method | Path | Access | Body |
| --- | --- | --- | --- |
| PATCH | `/user/profile/me` | Current user | JSON `name`, `email` |
| POST | `/user/profile/me/avatar` | Current user | multipart `file` |
| POST | `/cars/images` | Admin | multipart `file`; returns `{ url }` |

Name/email updates trim whitespace, validate input, reject duplicate email with 409, and cannot update passwords or roles. Responses omit passwords. Uploads accept JPEG, PNG and WebP with a 5 MiB limit and validate file signatures on the server; oversized multipart files return 413.

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` only in backend `.env` or the hosting service's environment settings. Uploads use signed Cloudinary REST calls; no new runtime dependency is needed. Missing credentials or provider failures return 503. Existing image URLs can still be displayed without these credentials.

Car cover/gallery editing uses the existing `PATCH /cars/:id` fields `image` and `images` (at most 10). Status is `available` or `coming_soon`. Removing a reference or replacing an avatar retains the stored Cloudinary asset; storage cleanup is separate.

Use the [read-only image audit](image-lifecycle.md) to identify old, unreferenced assets for owner review. It never deletes images automatically.

## Booking behavior

Pending reservations hold a car for 15 minutes. New responses include `expiresAt`; older pending records use `createdAt + 15 minutes`. Availability, booking and payment requests cancel elapsed holds without deleting their history. A failed demo payment keeps the original booking so its owner can retry or cancel.

Creation serializes reservations through a shared car write inside a MongoDB transaction. Payment records and booking confirmation are committed together; concurrent successful attempts cannot duplicate payment. Completed/cancelled bookings cannot be reopened or cancelled again. The existing inclusive overlap rule and three-hour billing grace period are preserved.

Payments remain simulated. Only `4111111111111111` succeeds; `4000000000000002` declines. Do not use real card details.

`GET /booking?search=Toyota%20Camry&page=1&limit=10` applies a case-insensitive literal search to car brand/model or a partial booking ID before counting and paginating. Search is optional and limited to 100 characters; punctuation is treated literally. Status and ownership restrictions still apply. `meta.searchApplied` is true when a non-empty search was applied; clients can distinguish this release from older deployments that ignore the query. Sorting includes the booking ID as a stable tie-breaker.

## Run checks

Start a small, disposable replica set in a separate terminal:

```sh
mkdir -p /tmp/prompt-drive-mongo-data
mongod --dbpath /tmp/prompt-drive-mongo-data --port 27037 --bind_ip 127.0.0.1 --replSet promptDriveTests --oplogSize 64 --wiredTigerCacheSizeGB 0.25
```

Then run:

```sh
npm run test:db-init
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run test:flows
```

Flow tests start the real Nest API on a temporary port, reset only a localhost database named `prompt_drive_flow_*`, and check authentication, prices, failed payment/retry, ownership, cancellation, expiry, concurrent requests, profile validation, and upload limits. `MONGO_TEST_URI` can select another disposable local database. A remote URI is rejected.

Set `RUN_CLOUDINARY_CHECK=1` for optional real image uploads with backend credentials. That check removes only the images it creates.

For a manual frontend walkthrough or the saved local Postman collection:

```sh
npm run test:seed
npm run start:test-api
```

The local customer is `driver@prompt-drive.test`; the admin is `admin@prompt-drive.test`. Both use the disposable fixture password `FlowCheck123!`. Point the frontend at `http://127.0.0.1:4321`. Run seed again before repeating a stateful collection. Swagger is at `/api`, its JSON at `/api-json`.

## Deployment

Deploy backend changes before a frontend pointing at Render uses the new profile/upload endpoints. Configure all three Cloudinary variables on Render as well as locally. The MongoDB deployment must support transactions. This implementation does not configure a live payment gateway, change the hosting plan, or publish Postman resources.
