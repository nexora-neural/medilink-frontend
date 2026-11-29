# ML-240 / PR #74 review fixes

Patient dashboard medicines now get their provenance from the matching prescription item's owning `prescription.source`. The join is dose.schedule_id -> schedule.prescription_item_id -> prescription.items[].id. It does not rely on a source field in ScheduleDetail. Doctor, patient-added and approved external-system labels remain distinct; unmatched or unknown sources stay unlabelled.

## Intended backend

Verified against backend develop `e5e4e49f7e261534aa1c4ecd7a03dcb7571ba7e2` and frontend develop `9bf08e69e98a253a90c05d2d1ec76d00eb191916`, merged with PR head `ebccfc65dc961a216b86c62dcb47cf9a70c1486d`.

The running backend must expose all these GET operations under its configured API prefix:

- `/api/v1/me`
- `/api/v1/patients/{patient_id}/dose-occurrences`
- `/api/v1/me/notifications`
- `/api/v1/patients/{patient_id}/medication-schedules`
- `/api/v1/patients/{patient_id}/prescriptions`

Check the running server's `/openapi.json`, not only a static contract file. A healthy database alone does not establish that the correct API revision is running. Update a clean backend checkout to the intended develop revision, install its dependencies, run `python -m alembic upgrade head`, restart uvicorn, and ensure the frontend's `apiBaseUrl` points at that server. Keep existing Firebase project/credentials and local database settings private. Never replace them with demo values in a real environment.

Current backend ScheduleDetail can optionally contain `prescription_source`; the dashboard still uses the owning prescription as the authoritative source. PrescriptionDetail nests source inside `prescription`.

## Verification on 2026-11-29

- Frontend lint (Prettier and application/spec TypeScript): passed.
- Full frontend suite: **923 passed, 2 skipped**, 123 passing test files. Six new service regression cases cover mixed source joins, response order, missing matches, unknown values, conflicting schedule provenance and missing endpoints. The component test uses contract-shaped schedule/prescription responses and asserts the visible source badge.
- Production browser/server build: passed. Angular emitted style/initial-bundle budget warnings and an existing qrcode CommonJS warning. Budgets, dependencies and lockfile were not changed.
- `git diff --check`: passed.
- Backend route contract suites: **17 tests and 30 subtests passed** for schedules, dose occurrences and notifications.
- Live local integration: **2 tests passed**, using the real Firebase client SDK against an isolated **Firebase Authentication emulator**, unmodified backend at the revision above, HTTP OpenAPI, and PostgreSQL 16.2 migrated to `ml170_worker_fairness`. Angular TestBed/jsdom rendered the actual dashboard with AuthService and HttpClient; no auth, API, database or backend dependencies were mocked. A separate empty patient and a populated patient were seeded only in the disposable database. Verified sign-in, all source badges, notifications, dose percentage, empty results, a real HTTP 404 failure and recovery through the rendered retry button after restoring the API address.
- This is local emulator integration evidence, not a production Firebase login or an interactive real-browser visual test. No shared account, shared database or hosted system was changed.

Test runtime: Node 24.22.3 / npm 11.19.1. Repository pins Node 24.16.0 / npm 11.13.0; use the repository versions locally/CI. Backend test packages were isolated; no backend source changes are part of this frontend fix.
