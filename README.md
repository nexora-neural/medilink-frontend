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
src/
├── app/
│   ├── core/               # Auth, guards, interceptors, runtime config, role/org context
│   ├── layout/             # Shared workspace shell, sidebar, header, navigation
│   ├── shared/             # Reusable UI primitives (button, badge, card, page-header, pagination, select, tabs, date-picker)
│   ├── features/           # Role & domain modules (patients, doctors, pharmacists, lab-staff, administration, prescriptions, reports, etc.)
│   ├── pages/              # Error & status pages (403, 404)
│   ├── app.routes.ts       # Lazy-loaded role-guarded routes
│   └── app.config.ts       # Application providers
└── styles.scss             # Global design tokens and base styles
public/
└── medilink-config.example.js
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
