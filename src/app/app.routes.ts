import { Route, Routes } from '@angular/router';
import { authenticatedRoleGuard, roleGuard } from './core/guards/role.guard';
import { workspaceHomeGuard } from './core/guards/workspace-home.guard';
import { authGuard } from './core/auth.guard';
import { guestOnlyGuard } from './core/guest-only.guard';
import { ActiveRole } from './core/context/active-role.service';
import { AppShell } from './layout/workspace-shell/app-shell';
import { StatusPage } from './pages/errors/status-page/status-page';
import { WorkspacePage } from './features/workspace/pages/workspace-page/workspace-page';
import { WorkspaceAccountPage } from './features/workspace/pages/account-page/account-page';
import { PublicAuth } from './features/public/auth/auth';
import { PublicShell } from './features/public/public-shell';
import { PublicHome } from './features/public/home/home';
import { PublicInformational } from './features/public/informational/informational';
import { SuperAdminShell } from './features/administration/super-admin-shell/super-admin-shell';
import { DoctorPlaceholder } from './features/doctors/pages/doctor-placeholder/doctor-placeholder';

const rolePage = (
  path: string,
  allowedRoles: ActiveRole[],
  title: string,
  description: string,
): Route => ({
  path,
  component: WorkspacePage,
  canActivate: [roleGuard],
  data: { allowedRoles, title, description },
});

const rolePages: Route[] = [
  {
    path: 'pharmacist/dashboard',
    loadComponent: () =>
      import('./features/pharmacists/pages/pharmacist-dashboard/pharmacist-dashboard').then(
        (m) => m.PharmacistDashboard,
      ),
    canActivate: [roleGuard],
    title: 'Pharmacist dashboard | MediLink',
    data: {
      allowedRoles: ['Pharmacist'],
    },
  },

  {
    path: 'lab-staff/dashboard',
    loadComponent: () =>
      import('./features/lab-staff/pages/lab-dashboard/lab-dashboard').then(
        (module) => module.LabDashboard,
      ),
    canActivate: [roleGuard],
    title: 'Laboratory dashboard | MediLink',
    data: {
      allowedRoles: ['Lab Staff'],
    },
  },
  {
    path: 'patient/prescription-shares',
    loadChildren: () =>
      import('./features/prescription-sharing/prescription-sharing.routes').then(
        (m) => m.PRESCRIPTION_SHARING_ROUTES,
      ),
    canActivate: [roleGuard],
    title: 'Share a prescription | MediLink',
    data: {
      allowedRoles: ['Patient'],
      audience: 'patient',
    },
  },
  {
    path: 'pharmacist/prescription-shares',
    loadChildren: () =>
      import('./features/prescription-sharing/prescription-sharing.routes').then(
        (m) => m.PRESCRIPTION_SHARING_ROUTES,
      ),
    canActivate: [roleGuard],
    title: 'Claim a prescription | MediLink',
    data: {
      allowedRoles: ['Pharmacist'],
      audience: 'pharmacist',
    },
  },
  {
    path: 'patient/lab-upload-requests',
    loadComponent: () =>
      import('./features/lab-upload-requests/pages/patient-lab-requests/patient-lab-requests-live').then(
        (module) => module.PatientLabRequestsLive,
      ),
    canActivate: [roleGuard],
    title: 'Lab upload requests | MediLink',
    data: {
      allowedRoles: ['Patient'],
    },
  },
  {
    path: 'lab-staff/upload-requests',
    loadComponent: () =>
      import('./features/lab-upload-requests/pages/lab-request-resolution/lab-request-resolution-live').then(
        (module) => module.LabRequestResolutionLive,
      ),
    canActivate: [roleGuard],
    title: 'Resolve lab upload request | MediLink',
    data: {
      allowedRoles: ['Lab Staff'],
    },
  },
  {
    path: 'patient/medication-summary',
    loadComponent: () =>
      import('./features/medication-summary/medication-summary').then((m) => m.MedicationSummary),
    canActivate: [roleGuard],
    title: 'Medication adherence | MediLink',
    data: { allowedRoles: ['Patient'], audience: 'patient' },
  },
  {
    path: 'doctor/medication-summary',
    loadComponent: () =>
      import('./features/medication-summary/medication-summary').then((m) => m.MedicationSummary),
    canActivate: [roleGuard],
    title: 'Patient medication summary | MediLink',
    data: { allowedRoles: ['Doctor'], audience: 'doctor' },
  },
  {
    path: 'patient/medications',
    loadComponent: () =>
      import('./features/patients/pages/medication-responses/medication-responses').then(
        (module) => module.MedicationResponses,
      ),
    canActivate: [roleGuard],
    title: 'My medications | MediLink',
    data: { allowedRoles: ['Patient'] },
  },
  {
    path: 'patient/medicine-schedule',
    pathMatch: 'full',
    redirectTo: '/workspace/patient/medications?tab=active-schedules',
  },
  {
    path: 'patient/prescriptions',
    loadComponent: () =>
      import('./features/patient-prescriptions/patient-prescriptions').then(
        (m) => m.PatientPrescriptions,
      ),
    canActivate: [roleGuard],
    title: 'My prescriptions | MediLink',
    data: {
      allowedRoles: ['Patient'],
    },
  },
  {
    path: 'patient/history',
    loadComponent: () =>
      import('./features/medical-records/pages/clinical-records/clinical-records').then(
        (module) => module.ClinicalRecords,
      ),
    canActivate: [roleGuard],
    title: 'Medical history | MediLink',
    data: {
      allowedRoles: ['Patient'],
      audience: 'patient',
    },
  },
  {
    path: 'patient/report-uploads',
    loadComponent: () =>
      import('./features/reports/pages/reports-live').then((module) => module.ReportsLive),
    canActivate: [roleGuard],
    title: 'My reports | MediLink',
    data: {
      reportAudience: 'patient',
      allowedRoles: ['Patient'],
    },
  },
  {
    path: 'patient/reports',
    loadChildren: () =>
      import('./features/report-corrections/report-corrections.routes').then(
        (m) => m.REPORT_CORRECTION_ROUTES,
      ),
    canActivate: [roleGuard],
    data: {
      allowedRoles: ['Patient'],
      audience: 'patient',
    },
  },
  {
    path: 'patient/vaccinations',
    loadComponent: () =>
      import('./features/vaccinations/pages/patient-vaccination-history/patient-vaccination-history').then(
        (m) => m.PatientVaccinationHistory,
      ),
    canActivate: [roleGuard],
    title: 'Vaccination history | MediLink',
    data: {
      allowedRoles: ['Patient'],
    },
  },
  {
    path: 'doctor/vaccinations',
    loadComponent: () =>
      import('./features/vaccinations/pages/doctor-vaccination-entry/doctor-vaccination-entry').then(
        (m) => m.DoctorVaccinationEntry,
      ),
    canActivate: [roleGuard],
    title: 'Vaccination entry | MediLink',
    data: {
      allowedRoles: ['Doctor'],
    },
  },
  {
    path: 'patient/access',
    loadComponent: () =>
      import('./features/patients/pages/patient-doctor-access/patient-doctor-access').then(
        (module) => module.PatientDoctorAccess,
      ),
    canActivate: [roleGuard],
    title: 'Doctor access | MediLink',
    data: {
      allowedRoles: ['Patient'],
    },
  },
  {
    path: 'doctor/records',
    loadComponent: () =>
      import('./features/medical-records/pages/clinical-records/clinical-records').then(
        (module) => module.ClinicalRecords,
      ),
    canActivate: [roleGuard],
    title: 'Patient clinical records | MediLink',
    data: {
      allowedRoles: ['Doctor'],
      audience: 'doctor',
    },
  },
  {
    path: 'doctor/prescriptions',
    canActivate: [roleGuard],
    data: {
      allowedRoles: ['Doctor'],
    },
    loadChildren: () =>
      import('./features/prescriptions/prescription.routes').then(
        (module) => module.PRESCRIPTION_ROUTES,
      ),
  },
  {
    path: 'pharmacist/dispensing',
    loadComponent: () => import('./features/dispensing/dispensing').then((m) => m.Dispensing),
    canActivate: [roleGuard],
    title: 'Dispensing | MediLink',
    data: {
      allowedRoles: ['Pharmacist'],
    },
  },
  {
    path: 'lab-staff/report-uploads',
    loadComponent: () =>
      import('./features/reports/pages/reports-live').then((module) => module.ReportsLive),
    canActivate: [roleGuard],
    title: 'Upload and download laboratory reports | MediLink',
    data: {
      allowedRoles: ['Lab Staff'],
      reportAudience: 'lab',
    },
  },
  {
    path: 'lab-staff/reports',
    loadChildren: () =>
      import('./features/report-corrections/report-corrections.routes').then(
        (m) => m.REPORT_CORRECTION_ROUTES,
      ),
    canActivate: [roleGuard],
    data: {
      allowedRoles: ['Lab Staff'],
      audience: 'lab',
    },
  },
];

const doctorPreview = (path: string, title: string, description: string, qr = false): Route => ({
  path,
  component: DoctorPlaceholder,
  canActivate: [roleGuard],
  data: {
    allowedRoles: ['Doctor'],
    title,
    description,
    qr,
  },
});

export const routes: Routes = [
  {
    path: '',
    component: PublicShell,
    children: [
      {
        path: '',
        pathMatch: 'full',
        component: PublicHome,
        title: 'MediLink | Connected care',
      },
      {
        path: 'header-preview',
        component: PublicHome,
      },
      ...[
        'login',
        'roles',
        'professional-registration',
        'register',
        'verify',
        'forgot',
        'help',
        'session-expired',
      ].map((page) => ({
        path: page,
        component: PublicAuth,
        ...(page === 'login' ? { canActivate: [guestOnlyGuard] } : {}),
        title:
          page === 'login'
            ? 'Log in | MediLink'
            : `${page.replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase())} | MediLink`,
        data: { page },
      })),
      {
        path: 'reset',
        pathMatch: 'full',
        redirectTo: 'forgot',
      },
      ...['about', 'contact', 'privacy', 'terms'].map((page) => ({
        path: page,
        component: PublicInformational,
        data: { page },
      })),
    ],
  },
  {
    path: 'account-suspended',
    component: StatusPage,
    data: {
      code: 'suspended',
    },
  },
  {
    path: 'access-denied',
    component: StatusPage,
    data: {
      code: '403',
    },
  },
  {
    path: 'not-found',
    component: StatusPage,
    data: {
      code: '404',
    },
  },
  {
    path: 'workspace',
    component: AppShell,
    canActivate: [authGuard],
    children: [
      {
        path: 'profile',
        component: WorkspaceAccountPage,
        canActivate: [roleGuard],
        title: 'My profile | MediLink',
        data: { allowedRoles: ['Patient', 'Doctor', 'Pharmacist', 'Lab Staff', 'Admin'] },
      },
      {
        path: 'settings',
        component: WorkspaceAccountPage,
        canActivate: [roleGuard],
        title: 'Settings | MediLink',
        data: { allowedRoles: ['Patient', 'Doctor', 'Pharmacist', 'Lab Staff', 'Admin'] },
      },
      {
        path: '',
        component: WorkspacePage,
        canActivate: [workspaceHomeGuard],
        title: 'Overview | MediLink',
        data: {
          title: 'Workspace overview',
          description: 'A responsive MediLink workspace foundation for role-aware navigation.',
        },
      },
      {
        path: 'doctor/dashboard',
        loadComponent: () =>
          import('./features/doctors/pages/doctor-dashboard/doctor-dashboard').then(
            (m) => m.DoctorDashboard,
          ),
        canActivate: [roleGuard],
        title: 'My QR code | MediLink',
        data: {
          allowedRoles: ['Doctor'],
        },
      },
      {
        path: 'doctor/medicines',
        loadComponent: () =>
          import('./features/doctors/pages/doctor-medicine-search/doctor-medicine-search').then(
            (m) => m.DoctorMedicineSearch,
          ),
        canActivate: [roleGuard],
        title: 'Medicine catalogue | MediLink',
        data: {
          allowedRoles: ['Doctor'],
        },
      },
      {
        path: 'doctor/patients',
        loadComponent: () =>
          import('./features/doctors/pages/doctor-patient-queue/doctor-patient-queue').then(
            (m) => m.DoctorPatientQueue,
          ),
        canActivate: [roleGuard],
        title: 'Patient queue | MediLink',
        data: {
          allowedRoles: ['Doctor'],
        },
      },
      {
        path: 'fhir-exports',
        loadComponent: () =>
          import('./features/fhir-exports/fhir-exports').then((m) => m.FhirExports),
        canActivate: [roleGuard],
        title: 'Limited FHIR exports | MediLink',
        data: {
          allowedRoles: ['Patient', 'Doctor'],
        },
      },
      {
        path: 'doctor/patients/:id/measurement-trends',
        loadComponent: () =>
          import('./features/measurements/pages/measurement-trends/measurement-trends').then(
            (m) => m.MeasurementTrends,
          ),
        canActivate: [roleGuard],
        title: 'Patient measurement trends | MediLink',
        data: { allowedRoles: ['Doctor'], audience: 'doctor' },
      },
      {
        path: 'doctor/patients/:id',
        loadComponent: () =>
          import('./features/medical-records/pages/clinical-records/clinical-records').then(
            (module) => module.ClinicalRecords,
          ),
        canActivate: [roleGuard],
        title: 'Patient clinical records | MediLink',
        data: {
          allowedRoles: ['Doctor'],
          audience: 'doctor',
          livePatientRecords: true,
        },
      },
      {
        path: 'doctor/prescription-review',
        loadComponent: () =>
          import('./features/doctors/pages/doctor-evidence-review/doctor-evidence-review').then(
            (module) => module.DoctorEvidenceReview,
          ),
        canActivate: [roleGuard],
        title: 'Patient evidence review | MediLink',
        data: {
          allowedRoles: ['Doctor'],
        },
      },
      {
        path: 'doctor/qr',
        loadComponent: () =>
          import('./features/doctors/pages/doctor-qr-page/doctor-qr-page').then(
            (module) => module.DoctorQrPage,
          ),
        canActivate: [roleGuard],
        title: 'My QR code | MediLink',
        data: {
          allowedRoles: ['Doctor'],
        },
      },
      {
        path: 'doctor/verification',
        pathMatch: 'full',
        redirectTo: '/workspace/professional-verification',
      },
      {
        path: 'doctor/notifications',
        loadComponent: () =>
          import('./features/patients/pages/patient-notifications/patient-notifications').then(
            (module) => module.PatientNotifications,
          ),
        canActivate: [roleGuard],
        title: 'Notifications | MediLink',
        data: { allowedRoles: ['Doctor'] },
      },
      ...(['doctor', 'pharmacist', 'lab-staff'] as const).flatMap((prefix) => {
        const allowedRoles: ActiveRole[] = prefix === 'doctor' ? ['Doctor'] : prefix === 'pharmacist' ? ['Pharmacist'] : ['Lab Staff'];
        return (['profile', 'settings'] as const).map((page) => ({
          path: `${prefix}/${page}`,
          component: WorkspaceAccountPage,
          canActivate: [roleGuard],
          title: `${page === 'profile' ? 'My profile' : 'Settings'} | MediLink`,
          data: { allowedRoles },
        }));
      }),
      rolePage('pharmacist/notifications', ['Pharmacist'], 'Notifications', 'Your notifications will appear here.'),
      rolePage('lab-staff/notifications', ['Lab Staff'], 'Notifications', 'Your notifications will appear here.'),
      doctorPreview(
        'doctor/reports',
        'Laboratory reports',
        'Authorized laboratory reports will be available after integration.',
      ),
      {
        path: 'patient/profile',
        redirectTo: '/workspace/profile',
        pathMatch: 'full',
      },
      {
        path: 'patient/notifications',
        loadComponent: () =>
          import('./features/patients/pages/patient-notifications/patient-notifications').then(
            (module) => module.PatientNotifications,
          ),
        canActivate: [roleGuard],
        title: 'Notifications | MediLink',
        data: {
          allowedRoles: ['Patient'],
        },
      },
      {
        path: 'patient/settings',
        redirectTo: '/workspace/settings',
        pathMatch: 'full',
      },
      {
        path: 'patient/measurement-trends',
        loadComponent: () =>
          import('./features/measurements/pages/measurement-trends/measurement-trends').then(
            (m) => m.MeasurementTrends,
          ),
        canActivate: [roleGuard],
        title: 'Measurement trends | MediLink',
        data: { allowedRoles: ['Patient'] },
      },
      {
        path: 'patient/measurements',
        loadComponent: () =>
          import('./features/measurements/pages/patient-measurements/patient-measurements').then(
            (m) => m.PatientMeasurements,
          ),
        canActivate: [roleGuard],
        title: 'Measurements | MediLink',
        data: {
          allowedRoles: ['Patient'],
        },
      },
      {
        path: 'professional-verification',
        loadComponent: () =>
          import('./features/professional-verification/professional-verification').then(
            (m) => m.ProfessionalVerification,
          ),
        title: 'Professional verification | MediLink',
      },
      {
        path: 'professional-verification/membership-request',
        loadComponent: () =>
          import('./features/administration/membership-request/membership-request').then(
            (m) => m.MembershipRequest,
          ),
        canActivate: [roleGuard],
        title: 'Request organization membership | MediLink',
        data: {
          allowedRoles: ['Doctor', 'Pharmacist', 'Lab Staff'],
          allowPendingProfessionalApplicant: true,
        },
      },
      {
        path: 'admin/dashboard',
        loadComponent: () =>
          import('./features/administration/admin-dashboard/admin-dashboard').then(
            (m) => m.AdminDashboard,
          ),
        canActivate: [roleGuard],
        title: 'Admin dashboard | MediLink',
        data: {
          allowedRoles: ['Admin'],
        },
      },
      {
        path: 'admin/reminder-health',
        loadComponent: () =>
          import('./features/administration/reminder-health/reminder-health').then(
            (m) => m.ReminderHealth,
          ),
        canActivate: [roleGuard],
        title: 'Reminder worker health | MediLink',
        data: { allowedRoles: ['Admin'] },
      },
      {
        path: 'admin/applications',
        loadComponent: () =>
          import('./features/administration/professional-applications/professional-applications').then(
            (module) => module.ProfessionalApplications,
          ),
        canActivate: [roleGuard],
        title: 'Professional applications | MediLink',
        data: {
          allowedRoles: ['Admin'],
        },
      },
      {
        path: 'admin/applications/:id',
        loadComponent: () =>
          import('./features/administration/professional-applications/professional-application-detail').then(
            (module) => module.ProfessionalApplicationDetail,
          ),
        canActivate: [roleGuard],
        title: 'Application review | MediLink',
        data: {
          allowedRoles: ['Admin'],
        },
      },
      {
        path: 'admin/account-support',
        loadComponent: () =>
          import('./features/administration/account-support/account-support').then(
            (m) => m.AccountSupport,
          ),
        canActivate: [roleGuard],
        title: 'Account support | MediLink',
        data: {
          allowedRoles: ['Admin', 'Super Admin'],
        },
      },
      {
        path: 'patient/correction-request',
        loadComponent: () =>
          import('./features/clinical-corrections/clinical-corrections').then(
            (m) => m.ClinicalCorrections,
          ),
        canActivate: [roleGuard],
        title: 'Request a correction | MediLink',
        data: {
          allowedRoles: ['Patient'],
          mode: 'request',
        },
      },
      {
        path: 'patient/correction-history',
        loadComponent: () =>
          import('./features/clinical-corrections/clinical-corrections').then(
            (m) => m.ClinicalCorrections,
          ),
        canActivate: [roleGuard],
        title: 'Correction history | MediLink',
        data: {
          allowedRoles: ['Patient'],
          mode: 'history',
        },
      },
      {
        path: 'doctor/correction-requests',
        loadComponent: () =>
          import('./features/clinical-corrections/clinical-corrections').then(
            (m) => m.ClinicalCorrections,
          ),
        canActivate: [roleGuard],
        title: 'Correction requests | MediLink',
        data: {
          allowedRoles: ['Doctor'],
          mode: 'decision',
        },
      },
      {
        path: 'doctor/corrections',
        loadComponent: () =>
          import('./features/clinical-corrections/clinical-corrections').then(
            (m) => m.ClinicalCorrections,
          ),
        canActivate: [roleGuard],
        data: {
          allowedRoles: ['Doctor'],
          mode: 'correction',
        },
      },
      {
        path: 'doctor/correction-history',
        loadComponent: () =>
          import('./features/clinical-corrections/clinical-corrections').then(
            (m) => m.ClinicalCorrections,
          ),
        canActivate: [roleGuard],
        data: {
          allowedRoles: ['Doctor'],
          mode: 'history',
        },
      },
      {
        path: 'admin/audit',
        loadComponent: () =>
          import('./features/operations-activity/pages/operations-audit-page/operations-audit-page').then(
            (m) => m.OperationsAuditPage,
          ),
        canActivate: [roleGuard],
        title: 'Operations and audit | MediLink',
        data: {
          allowedRoles: ['Admin'],
          auditAudience: 'admin',
        },
      },
      {
        path: 'patient/access-history',
        loadComponent: () =>
          import('./features/operations-activity/pages/patient-activity-page/patient-activity-page').then(
            (m) => m.PatientActivityPage,
          ),
        canActivate: [roleGuard],
        title: 'Access history | MediLink',
        data: {
          allowedRoles: ['Patient'],
        },
      },
      ...rolePages,
    ],
  },
  {
    path: 'super-admin',
    component: SuperAdminShell,
    canActivate: [authenticatedRoleGuard],
    data: {
      allowedRoles: ['Super Admin'],
    },
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/administration/super-admin-dashboard/super-admin-dashboard').then(
            (m) => m.SuperAdminDashboard,
          ),
        title: 'Platform overview | MediLink',
      },
      {
        path: 'profile',
        component: WorkspaceAccountPage,
        title: 'My profile | MediLink',
      },
      {
        path: 'settings',
        component: WorkspaceAccountPage,
        title: 'Settings | MediLink',
      },
      {
        path: 'reminder-health',
        loadComponent: () =>
          import('./features/administration/reminder-health/reminder-health').then(
            (m) => m.ReminderHealth,
          ),
        title: 'Reminder worker health | MediLink',
      },
      {
        path: 'organizations/preview/:id',
        loadComponent: () =>
          import('./features/administration/super-admin-preview/super-admin-preview').then(
            (m) => m.SuperAdminPreview,
          ),
        data: {
          previewPage: 'organization',
        },
      },
      {
        path: 'integrations/preview/:id',
        loadComponent: () =>
          import('./features/administration/super-admin-preview/super-admin-preview').then(
            (m) => m.SuperAdminPreview,
          ),
        data: {
          previewPage: 'integration-detail',
        },
      },
      {
        path: 'security',
        loadComponent: () =>
          import('./features/administration/super-admin-preview/super-admin-preview').then(
            (m) => m.SuperAdminPreview,
          ),
        title: 'Security policies | MediLink',
        data: {
          previewPage: 'security',
        },
      },
      {
        path: 'audit',
        loadComponent: () =>
          import('./features/operations-activity/pages/operations-audit-page/operations-audit-page').then(
            (m) => m.OperationsAuditPage,
          ),
        title: 'Privileged audit and recovery | MediLink',
        data: {
          auditAudience: 'super-admin',
        },
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/administration/super-admin-preview/super-admin-preview').then(
            (m) => m.SuperAdminPreview,
          ),
        title: 'Notifications | MediLink',
        data: {
          previewPage: 'notifications',
        },
      },
      {
        path: 'organizations',
        title: 'Organizations and memberships | MediLink',
        loadComponent: () =>
          import('./features/administration/organizations/organizations').then(
            (m) => m.Organizations,
          ),
      },
      {
        path: 'organizations/:id',
        loadComponent: () =>
          import('./features/administration/organization-detail/organization-detail').then(
            (m) => m.OrganizationDetail,
          ),
        title: 'Organization details | MediLink',
      },
      {
        path: 'applications',
        loadComponent: () =>
          import('./features/administration/professional-applications/professional-applications').then(
            (module) => module.ProfessionalApplications,
          ),
        title: 'Professional applications | MediLink',
      },
      {
        path: 'applications/:id',
        loadComponent: () =>
          import('./features/administration/professional-applications/professional-application-detail').then(
            (module) => module.ProfessionalApplicationDetail,
          ),
        title: 'Application review | MediLink',
      },
      {
        path: 'account-support',
        loadComponent: () =>
          import('./features/administration/account-support/account-support').then(
            (m) => m.AccountSupport,
          ),
        title: 'Account support | MediLink',
      },
      {
        path: 'admin-accounts',
        loadComponent: () =>
          import('./features/administration/admin-accounts/admin-accounts').then(
            (m) => m.AdminAccounts,
          ),
        title: 'Admin accounts | MediLink',
      },
      {
        path: 'integrations',
        loadComponent: () =>
          import('./features/administration/integration-clients/integration-clients').then(
            (module) => module.IntegrationClients,
          ),
        title: 'Integration clients | MediLink',
      },
      {
        path: 'integrations/submissions',
        loadComponent: () =>
          import('./features/administration/integration-clients/integration-clients').then(
            (module) => module.IntegrationClients,
          ),
        title: 'Submission outcomes | MediLink',
        data: {
          view: 'outcomes',
        },
      },
      {
        path: 'medicine-catalogue',
        loadComponent: () =>
          import('./features/administration/medicine-catalogue/medicine-catalogue').then(
            (m) => m.MedicineCatalogue,
          ),
        title: 'Medicine catalogue | MediLink',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'not-found',
  },
];
