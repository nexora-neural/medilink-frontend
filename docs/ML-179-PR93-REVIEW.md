# ML-179 — Frontend PR #93 review fixes

Prepared 2026-12-02 (Asia/Colombo).

## Prescription details

The sharing adapter preserves the complete `PharmacyPrescription` response from the existing backend contract (`app/modules/prescriptions/share_schemas.py`). The pharmacist view displays prescription ID/source/status, patient name/ID/date of birth, prescriber name/ID/verification/organization, and each medicine's dose, frequency, route, duration, instructions, PRN flag, prescribed quantity/unit, dispensed quantity and remaining quantity. Optional absent values have a clear fallback; zero balances remain visible.

## Revocation while open

While a pharmacist prescription is displayed, the page checks `GET /prescription-shares/{id}` approximately every five seconds while idle. A revoked/expired/nonconfirmed result updates the local share and removes the displayed prescription. Local expiry also clears the details. Revalidation failures clear sensitive details and show safe recovery guidance. Checks do not overlap; session/reset/destroy guards discard stale responses. This is polling, subject to network latency and browser timer throttling. Backend authorization remains authoritative.

## Verification

- Tested frontend PR head: `5224409743f01d0e94ab76bf0dd1c26aeef1b3a2` merged with develop `07dff67af8bad16f38c4485ed4b1a5e6dc208fb3`.
- Lint / TypeScript app and spec checking: passed.
- Full suite: **1,110 passed, 2 skipped** (140 passed test files, 2 skipped files).
- Focused sharing suite: **68 passed**, including 10 new API-backed component regression cases.
- Production build: passed; bundle/style budget and CommonJS warnings remain. No budgets, dependencies or API contracts changed.
- Chromium: complete details rendered, no horizontal overflow at 390px/1440px, remotely changed revoked status cleared an already-open prescription, 503 revalidation cleared it safely, and no uncaught browser errors. This check used a real Angular component and adapter with controlled HTTP fixtures and stubbed authentication; it is not a new real-backend/authentication end-to-end claim.
- Git whitespace and unresolved-path checks: passed.

No backend changes are included. The existing companion ML-179 backend claim-history support is still required for the sharing workflow. No push, PR creation or Jira action was performed.
