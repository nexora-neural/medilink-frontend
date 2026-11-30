# Limited FHIR R4 export client

The authenticated workspace client is available at `/workspace/fhir-exports` to Patient and Doctor roles. It uses the existing Firebase session and MediLink backend authorization. A Patient's own account ID is loaded from `GET /api/v1/me`; a Doctor enters a patient UUID and the backend checks the current prescription or history grant on every request.

## Supported exports

- FHIR R4 `4.0.1` `Patient` using `GET /fhir/r4/Patient/{patient_id}`.
- One FHIR R4 `4.0.1` `MedicationRequest` for each eligible doctor-created prescription item using `GET /fhir/r4/MedicationRequest/{item_id}`.
- Each response is requested with `Accept: application/fhir+json` and the current Firebase bearer token.
- The Patient page loads saved prescription items from the authenticated backend. It can export all issued doctor-created items together or request an individual item's export. The backend remains authoritative and excludes patient-source and external-system prescriptions, including reviewed patient-source items.
- The backend returns each resource as a read-only response. The client does not create an export job or save a generated artifact.

The client stores displayed resources and loaded prescription details in the current page memory only. It clears them when the patient changes, the account changes, or access is denied. Refreshing reloads the signed-in Patient profile and saved prescription list from the backend, then the user can request fresh FHIR resources. A Doctor re-enters the patient ID after refresh. No clinical payload or token is saved in browser storage.

## Run locally

1. Install the frontend dependencies with `npm ci`.
2. Configure `public/medilink-config.js` with the existing Firebase web app settings and an API base URL ending in `/api/v1`, such as `http://localhost:8000/api/v1`. Do not place Firebase Admin credentials or service account files in frontend assets.
3. Start the backend and its local PostgreSQL database using the backend setup instructions. The backend must allow the frontend origin in its local CORS configuration.
4. Start the frontend at `http://localhost:4200` with `npm start -- --host localhost --port 4200`.
5. Sign in with the synthetic local test accounts. Patients can use their own profile; Doctors must be verified and have a current grant for the corresponding category.

The frontend derives the FHIR origin from the configured API base URL by removing its `/api/v1` suffix and calls the contract's root `/fhir/r4` paths. It does not call `/api/v1/fhir/r4`.

## Limits and errors

Only the individual Patient and MedicationRequest reads above are supported. The client does not implement FHIR search, Bundle export, Practitioner export, SMART authentication, write operations, persistent export history, or full FHIR server conformance. The backend controls ownership, verification, grants, source exclusion and status eligibility.

The page handles expired authentication, denied or concealed resources, invalid IDs or prescription states, rate limits, network failure and backend failure with safe messages. It does not display raw server errors. Export responses are checked against the requested resource type, ID and Patient reference before they are shown.
