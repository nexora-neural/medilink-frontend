# ML-164 / PR #79 review fixes

Evidence uploads use a random idempotency key. The browser keeps a pending key in this tab’s session storage, indexed by a fingerprint of the patient and file. If the response is lost, reselecting the same file after a reload retries with the same key. Once the upload is acknowledged, the pending key is removed so the next submission generates a fresh one. The saved document and draft IDs still support retries of later steps on the current page.

The evidence hint now says that confirmation uploads and saves the file to the patient's record and that this does not clinically verify the prescription. Patient-added and Not clinically verified labels remain visible.

## Backend dependency — required before frontend rollout

This fix needs the companion `fix/ml-164-evidence-upload-retries` backend change included in the delivery bundle. It adds replay to the existing patient document upload POST, using the existing PostgreSQL idempotency table and transaction lock. Review and apply that backend change before relying on upload retries. Merely sending the header to an older backend is not sufficient. No new migration is added; run the existing migration chain normally.

Tested frontend PR head: `68c80c64fd31f768f58ea13a5dd38899a0ad3507` with develop `8602ca5e0c58ef34718a09bb587f612d449e05fe` merged. Backend baseline: develop `f2466417add157bc81afea37c6458609d12ad31e` plus the companion fix.

The delivered verification report and logs contain test counts and live browser evidence. No hosted application, shared database, GitHub PR/review or Jira issue was modified during preparation. Local commits created by the launcher use the developer's configured Git identity.
