# ML-176 — Frontend PR #96 evidence download review fix

Prepared 2026-12-03 (Asia/Colombo).

The latest requested change (2026-12-02 17:30 UTC) concerns the missing extension on original patient evidence downloads. The older notes/linked-draft changes were approved in the preceding review and remain intact.

The authenticated Blob response now supplies the extension via its MIME type: application/pdf -> .pdf, image/jpeg -> .jpg, image/png -> .png. MIME parameters are ignored and unknown types use .bin. The generic filename does not incorporate untrusted names or paths. Existing authorization/session checks and object URL cleanup are retained.

Regression coverage checks PDF, JPEG, PNG, PDF with MIME parameters, unknown MIME fallback, URL cleanup, and suppression of a late download after role loss. Focused component suite: 10 passed. Full frontend suite: 1,167 passed, 2 skipped (144 passed files, 2 skipped files). Lint and app/spec TypeScript checks passed.

Tested PR head: 4e7278e35baf946e4549dcf106ae6824d41aafd5.
Develop merged: e3f432fdab3608d9b339401405c308e5de48ae04.
The merge applies cleanly. One extra trailing blank line in medication-responses.scss from develop was removed so the merged Git whitespace check passes. There is no medication response behavior change.

No backend changes, pushes, PR creation, review comments or Jira actions were performed. Existing backend PR #103 and migration dependencies for linked drafts are unchanged. This frontend download fix does not require a new backend contract.
