import { Routes } from '@angular/router';
import { roleGuard } from '../../core/guards/role.guard';
import { PrescriptionDraftPreviewStore } from './services/prescription-draft-preview.store';
import { PRESCRIPTION_PDF_EXPORT } from './pdf-export/prescription-pdf-export.models';
import { PrescriptionPdfExportApiService } from './pdf-export/prescription-pdf-export-api.service';

export const PRESCRIPTION_ROUTES: Routes = [
  {
    path: '',
    providers: [PrescriptionDraftPreviewStore],
    canActivate: [roleGuard],
    data: {
      allowedRoles: ['Doctor'],
    },
    children: [
      {
        path: '',
        pathMatch: 'full',
        data: { preloadDoctorWorkspace: true },
        loadComponent: () =>
          import('./pages/prescription-list/prescription-list').then(
            (module) => module.PrescriptionList,
          ),
        title: 'Prescriptions | MediLink',
      },
      {
        path: ':id/issue',
        data: { preloadDoctorWorkspace: true },
        loadChildren: () =>
          import('../doctors/pages/prescription-issue/prescription-issue.routes').then(
            (module) => module.PRESCRIPTION_ISSUE_ROUTES,
          ),
        title: 'Review & issue prescription | MediLink',
      },
      {
        path: ':id/export',
        providers: [
          PrescriptionPdfExportApiService,
          { provide: PRESCRIPTION_PDF_EXPORT, useExisting: PrescriptionPdfExportApiService },
        ],
        loadComponent: () =>
          import('./pdf-export/prescription-pdf-export').then(
            (module) => module.PrescriptionPdfExport,
          ),
        title: 'Export prescription PDF | MediLink',
      },
      {
        path: ':id/edit',
        loadComponent: () =>
          import('./pages/prescription-editor/prescription-editor').then(
            (module) => module.PrescriptionEditor,
          ),
        title: 'Edit prescription draft | MediLink',
      },
      {
        path: ':id',
        loadComponent: () =>
          import('./pages/prescription-detail/prescription-detail').then(
            (module) => module.PrescriptionDetail,
          ),
        title: 'Prescription details | MediLink',
      },
    ],
  },
];
