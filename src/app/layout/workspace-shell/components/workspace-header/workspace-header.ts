import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ActiveRole, ActiveRoleService } from '../../../../core/context/active-role.service';
import { PatientNotificationStore } from '../../../../features/patients/pages/patient-notifications/patient-notification.store';

@Component({
  selector: 'app-workspace-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './workspace-header.html',
  styleUrl: './workspace-header.scss',
})
export class WorkspaceHeader {
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly notificationStore = inject(PatientNotificationStore);

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input() menuOpen = false;

  @Output() menuToggle = new EventEmitter<void>();

  get isDoctorWorkspace(): boolean {
    return this.activeRole === 'Doctor';
  }

  get patientUnreadCount(): number {
    return this.activeRole === 'Patient' ? (this.notificationStore.unreadCount() ?? 0) : 0;
  }

  get workspacePageTitle(): string {
    if (this.isDoctorWorkspace) {
      return this.doctorPageTitle;
    }

    const url = this.router.url.split(/[?#]/)[0];

    switch (url) {
      case '/workspace':
        return 'Overview';
      case '/workspace/patient/profile':
        return 'My profile';
      case '/workspace/patient/notifications':
        return 'Notifications';
      case '/workspace/patient/settings':
        return 'Settings';
      case '/workspace/patient/medications':
        return 'Medications';
      case '/workspace/patient/medication-summary':
        return 'Medication adherence';
      case '/workspace/patient/medicine-schedule':
        return 'Medicine schedule';
      case '/workspace/patient/prescriptions':
        return 'Prescriptions';
      case '/workspace/patient/prescription-shares':
        return 'Prescription sharing';
      case '/workspace/patient/history':
        return 'Medical history';
      case '/workspace/patient/correction-request':
        return 'Request a correction';
      case '/workspace/patient/reports':
        return 'Reports';
      case '/workspace/patient/report-uploads':
        return 'Upload reports';
      case '/workspace/patient/lab-upload-requests':
        return 'Lab upload requests';
      case '/workspace/patient/measurements':
        return 'Measurements';
      case '/workspace/patient/vaccinations':
        return 'Vaccinations';
      case '/workspace/patient/access':
        return 'Doctor access';
      case '/workspace/patient/access-history':
        return 'Access history';
      case '/workspace/pharmacist/dashboard':
        return 'Overview';
      case '/workspace/pharmacist/dispensing':
        return 'Dispensing';
      case '/workspace/pharmacist/prescription-shares':
        return 'Claim prescription';
      case '/workspace/lab-staff/dashboard':
        return 'Overview';
      case '/workspace/lab-staff/reports':
        return 'Laboratory reports';
      case '/workspace/lab-staff/report-uploads':
        return 'Upload reports';
      case '/workspace/lab-staff/upload-requests':
        return 'Resolve upload request';
      case '/workspace/admin/dashboard':
        return 'Overview';
      case '/workspace/admin/applications':
        return 'Applications';
      case '/workspace/admin/account-support':
        return 'Support issues';
      case '/workspace/admin/audit':
        return 'Operations & audit';
      case '/workspace/admin/reminder-health':
        return 'Reminder worker health';
      case '/workspace/fhir-exports':
        return 'Export health data (FHIR)';
      case '/workspace/professional-verification':
        return 'Professional verification';
      case '/workspace/professional-verification/membership-request':
        return 'Organization membership';
      default:
        if (url.startsWith('/workspace/patient/prescriptions/')) return 'Prescription details';
        if (url.startsWith('/workspace/patient/reports/')) return 'Report details';
        if (url.startsWith('/workspace/patient/history/')) return 'Record details';
        if (url.startsWith('/workspace/lab-staff/reports/')) return 'Report details';
        if (url.startsWith('/workspace/admin/applications/')) return 'Application review';
        return 'Workspace';
    }
  }

  get doctorPageTitle(): string {
    const url = this.router.url.split(/[?#]/)[0];

    switch (url) {
      case '/workspace/doctor/dashboard':
        return 'Dashboard';

      case '/workspace/doctor/records':
        return 'Patient records';

      case '/workspace/doctor/prescriptions':
        return 'Prescriptions';

      case '/workspace/doctor/patients':
        return 'Patients';
      case '/workspace/doctor/qr':
        return 'My QR code';
      case '/workspace/doctor/verification':
      case '/workspace/professional-verification':
        return 'Verification';
      case '/workspace/doctor/notifications':
        return 'Notifications';
      case '/workspace/doctor/prescription-review':
        return 'Prescription review';
      case '/workspace/doctor/reports':
        return 'Laboratory reports';

      default:
        if (/^\/workspace\/doctor\/prescriptions\/[^/]+\/issue$/.test(url))
          return 'Review & issue prescription';
        if (url.startsWith('/workspace/doctor/patients/')) return 'Patient details';
        return 'Workspace';
    }
  }
}
