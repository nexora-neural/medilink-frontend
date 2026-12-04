# ML-176 — Frontend PR #96 linked evidence validation guidance

Prepared 2026-12-03 (Asia/Colombo). Addresses the new review submitted at 16:16 UTC.

A 422 response while creating a draft with an evidenceId now tells the doctor: "The selected patient evidence is no longer valid. Return to the patient's evidence list and select an active, reviewed record."

Ordinary new-draft and existing-draft field-validation failures retain their existing message. The change affects error guidance only; API payloads, linked-evidence authorization, and the earlier evidence download extension fix remain intact. No backend changes are required.

Three regression cases verify the evidence-specific message through the rendered editor and preserve ordinary new/update 422 guidance. Focused editor suite: 12 tests passed. Lint and app/spec TypeScript checks passed. Full suite and production build results are recorded in the bundle verification report.

Tested frontend PR head: 80f69c85e9f948d530f48ab458cf22aab098f8e3.
Tested develop: e3f432fdab3608d9b339401405c308e5de48ae04 (already included in that PR head).

No push, PR creation, review comment or Jira action was performed.
