# MediLink Frontend

Role-based digital healthcare web application frontend built with **Angular 21**, **TypeScript**, **Standalone Components**, **Signals**, and **SCSS**. Connects to the MediLink FastAPI backend and Firebase Authentication to support **Patient, Doctor, Pharmacist, Laboratory Staff, Admin, and Super Admin** workflows.

---

## Project Repositories
- **Main Documentation Repository:** https://github.com/nexora-neural/medilink-docs (contains `/Documents`: Proposal, WBS, SRS, ER Diagram, API Documentation)
- **Frontend Repository:** https://github.com/nexora-neural/medilink-frontend
- **Backend Repository:** https://github.com/nexora-neural/medilink-backend

---

## Technology & Runtime Requirements
- **Framework:** Angular 21 (`@angular/core` ^21.2.0), Angular Material, RxJS
- **Runtime:** Node.js `24.16.0` (`.nvmrc`) & npm `11.13.0`

---

## Project Folder Structure
```text
medilink-frontend/
├── public/                             # Static assets & runtime config template
│   └── medilink-config.example.js      # Example Firebase + backend API URL config
├── src/
│   ├── styles.scss                     # Global design tokens, typography & theme styles
│   └── app/
│       ├── core/                       # Auth service, HTTP interceptors, route guards, role/org context
│       ├── layout/
│       │   └── workspace-shell/        # Shared responsive shell, sidebar & header
│       ├── shared/
│       │   ├── components/             # Reusable UI primitives (button, badge, card, page-header, pagination, select, tabs, date-picker, ui-state)
│       │   ├── pipes/                  # Formatting pipes (short-reference, etc.)
│       │   └── utils/                  # Shared timezone & formatting helpers
│       ├── features/                   # Role & domain feature modules
│       │   ├── public/                 # Landing, about, help, login, register, password recovery
│       │   ├── patients/               # Patient dashboard, medication responses, notifications, profile
│       │   ├── doctors/                # Doctor dashboard, patient queue, consultations, QR identity
│       │   ├── pharmacists/            # Pharmacist dashboard & dispensing workflows
│       │   ├── lab-staff/              # Lab staff dashboard & upload request workflows
│       │   ├── administration/         # Admin & Super Admin dashboards, orgs, applications, audit, support
│       │   ├── prescriptions/          # Prescription editor, list, detail & PDF export
│       │   ├── prescription-sharing/   # Token-gated pharmacy prescription sharing
│       │   ├── medical-records/        # Clinical records & history
│       │   ├── clinical-corrections/   # Record correction requests & version history
│       │   ├── measurements/           # Health measurements & trends
│       │   ├── vaccinations/           # Vaccination records & doctor entry
│       │   ├── reports/                # Lab & patient medical reports
│       │   ├── report-corrections/     # Report correction & withdrawal workflows
│       │   ├── lab-upload-requests/    # Patient-to-lab upload request tokens
│       │   └── fhir-exports/           # Limited FHIR R4 Patient & MedicationRequest exports
│       ├── pages/errors/               # 403 Access Denied & 404 Not Found pages
│       ├── app.routes.ts               # Lazy-loaded, role-guarded route definitions
│       └── app.config.ts               # Application-level Angular providers
├── angular.json                        # Angular CLI build & test configuration
└── package.json                        # Dependencies & npm scripts
```

---

## Configuration & Setup

1. **Install dependencies:**
   ```bash
   npm ci
   ```
2. **Configure runtime settings:**
   Copy `public/medilink-config.example.js` to `public/medilink-config.js` and set your backend `apiBaseUrl` (e.g., `http://127.0.0.1:8000/api/v1`) and Firebase web config.
3. **Run the development server:**
   ```bash
   npm start
   ```
   Open `http://localhost:4200/` in your browser.

---

## Build & Testing
- **Production build:**
  ```bash
  npx ng build --configuration production
  ```
- **Unit tests:**
  ```bash
  npx ng test --watch=false
  ```
