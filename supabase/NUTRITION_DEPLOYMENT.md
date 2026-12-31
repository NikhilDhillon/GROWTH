# Nutrition and machine photos deployment

This implementation didn't change the deployed Supabase project, its storage or any production data. Everything below was checked against throwaway local databases and the local web preview.

## What it adds

- **Nutrition (owner-only tables):**
  - `nutrition_goals`: effective-dated goals with optional targets, a weekly change range in lb and an optional calorie step.
  - `nutrition_preferences`: water unit, bottle size and suggestion opt-in.
  - `food_entries` and `food_favorites`.
  - `nutrition_day_completions`: which metrics a day is finished for.
  - `water_drinks`.
  - `supplement_routine_versions`, versioned and archivable.
  - `supplement_events`: one Taken/Skipped per routine, date and slot. One-offs have no routine.
  - `nutrition_review_decisions`: one per account per review week.
- **Nutrition guarantees:**
  - Every write is retry-safe through a client id.
  - Edits are guarded by `revision`.
  - Editing food reopens only the metric that changed.
  - RPCs: `record_supplement_event`, `decide_nutrition_review`. Applying a review creates the new goal once, even if it's accepted twice.
- **Machine photos:**
  - `machine_photos` holds one record per (owner, machine tag id): a key for the original, a key for the thumbnail, and a revision.
  - RPCs: `commit_machine_photo` (revision-checked) and `remove_machine_photo`.
  - Storage bucket `machine-photos`: private, 5 MB limit, `image/jpeg` only. Policies are owner-only by first folder (`<auth.uid()>/…`).
  - Machine tags in `app_settings.machine_profiles` hold no image data, picker paths or URLs. Neither do workouts or settings.
- **Not involved:** none of these tables or objects is read by friend projections, leaderboards, split sync, the Lock Screen activity or analytics. The `PHASE6_SOCIAL.md` contracts are unchanged, and `supabase/tests/nutrition.sql` checks that no friend or split policy reaches them.

## Client dependencies (native rebuild required)

- `expo-image-picker` ~55.0.24: camera and photo library. Microphone access stays blocked (`microphonePermission: false`).
- `expo-image-manipulator` ~55.0.21: re-encodes the photo upright, without EXIF, as a 1600 px JPEG and a 320 px thumbnail.
- `expo-file-system` ~55.0.26: local-preview photo files on device.

These are native modules, so iOS and Android need a new development or release build (`npx expo prebuild` / `npx expo run:ios|android`). An over-the-air update alone isn't enough. `app.json` adds the camera and photo-library usage strings.

Permissions from `npx expo config --type introspect`:
- iOS: `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription`, with no microphone string.
- Android: `RECORD_AUDIO` and `READ/WRITE_EXTERNAL_STORAGE` stay `tools:node="remove"`.
- The library picker uses the system photo picker, so no broad storage permission is needed.

## Installation order

1. Apply after all earlier migrations: `migrations/20261219000000_nutrition_and_machine_photos.sql`. It's forward-only and safe to rerun.
2. On hosted Supabase the migration creates the `machine-photos` bucket and its `storage.objects` policies. If your project manages buckets outside SQL, create the bucket as **private**, with a 5 MB limit and `image/jpeg` as the only MIME type, before applying. Never make it public, and never put the service-role key in the app.
3. A fresh installation uses the current `schema.sql`, which includes this migration.
4. Release the client after the migration:
   - Before the migration, a new client shows "Machine photos aren't set up on the server yet" when you add a photo. Tags still save.
   - Before the migration, nutrition loads fail with a retry row, and workouts are unaffected.
   - An old client ignores the new tables.

## Local verification

```sh
TMPDIR=/tmp bash supabase/tests/run-nutrition.sh
```

`TMPDIR=/tmp` keeps the Unix socket path under the 103-byte limit on macOS.

The harness uses a throwaway PostgreSQL cluster with a stand-in for Supabase Storage (`tests/storage_standin.sql`). It runs 44 assertions on two paths:
- upgrade: the previous schema, then the migration twice;
- fresh install.

The assertions cover:
- food arithmetic and guarded edits;
- day completion and reopening;
- water retries;
- supplement events and archiving;
- review decisions;
- photo commit, conflict, replace and remove;
- storage RLS;
- cross-account and anonymous denial;
- cascade on account deletion.

It can't verify the deployed project, real Supabase Storage, or signed-URL expiry.

## Rollback and cleanup

- **Client:** revert the app release. The new tables are additive, and old clients never read them.
- **Schema:** the migration is additive. To withdraw the feature without data loss, leave the tables in place. To remove everything, first export what users need. Then drop the RPCs and tables, delete the objects in `machine-photos`, and drop the bucket and its four policies. That deletion is permanent; do it only in a separate, reviewed release step.
- **Orphaned photo objects:** a replaced or removed photo's objects are deleted after the record changes. If that delete fails (offline, app closed), the object stays private but unused. A periodic job can list `machine-photos` keys that no `machine_photos` row references and remove them.
- **Logout:** the client drops the photo list and cached signed URLs, and releases web object URLs. Local-preview images stay on that device under the account's own key.

## Known limitations

- Photo capture was exercised on web with file selection only. The iOS and Android camera, permission denial, the missing-camera case, and Android activity recreation (`getPendingResultAsync`) need a development build on a device.
- Weekly review guidance follows the fixed, versioned rules in `src/services/nutrition/weeklyReview.ts` (`nutrition-review.v1`). It is not medical advice, and it defaults to tracking only.
- No barcode scanning, food database, meal recognition, push reminders or sharing (out of scope).
