import {
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRole, ActiveRoleService } from '../../../../core/context/active-role.service';
import { PatientNotificationStore } from '../../../../features/patients/pages/patient-notifications/patient-notification.store';
import { LogoutControl } from '../../../../shared/components/logout-control/logout-control';

@Component({
  selector: 'app-workspace-header',
  standalone: true,
  imports: [RouterLink, LogoutControl],
  templateUrl: './workspace-header.html',
  styleUrl: './workspace-header.scss',
})
export class WorkspaceHeader {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);
  private readonly notificationStore = inject(PatientNotificationStore);

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input() menuOpen = false;

  @Output() menuToggle = new EventEmitter<void>();

  private readonly doctorProfile = signal<{ id: string; name: string } | null>(null);
  private readonly doctorName = computed(() => {
    const profile = this.doctorProfile();
    return profile?.id === this.roles.activeAccountId() ? (profile?.name ?? '') : '';
  });
  readonly doctorDisplayName = computed(() => {
    const name = this.doctorName();
    return name ? `Dr. ${name}` : 'Doctor';
  });
  readonly doctorInitials = computed(
    () =>
      this.doctorName()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0).toUpperCase())
        .join('') || 'D',
  );

  constructor() {
    effect((onCleanup) => {
      const id = this.roles.activeAccountId();
      this.doctorProfile.set(null);
      if (!id || this.roles.activeRole() !== 'Doctor') return;

      let current = true;
      onCleanup(() => {
        current = false;
      });
      void this.auth
        .getOwnProfile()
        .then((profile) => {
          if (current && profile.user.id === id && profile.roles.includes('doctor')) {
            const name = profile.user.display_name.trim().replace(/^dr\.?\s+/i, '');
            this.doctorProfile.set({ id, name });
          }
        })
        .catch(() => {});
    });
  }

  get isDoctorWorkspace(): boolean {
    return this.activeRole === 'Doctor';
  }

  get patientUnreadCount(): number {
    return this.activeRole === 'Patient' ? (this.notificationStore.unreadCount() ?? 0) : 0;
  }

  get doctorPageTitle(): string {
    const url = this.router.url.split(/[?#]/)[0];

    switch (url) {
      case '/workspace/doctor/dashboard':
        return 'Overview';
      case '/workspace/doctor/medicines':
        return 'Medicine catalogue';
      case '/workspace/fhir-exports':
        return 'FHIR exports';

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
        return 'Evidence review';
      case '/workspace/doctor/medication-summary':
        return 'Medication summary';
      case '/workspace/doctor/correction-requests':
        return 'Correction requests';
      case '/workspace/doctor/corrections':
        return 'Correct a patient record';
      case '/workspace/doctor/correction-history':
        return 'Correction history';
      case '/workspace/doctor/vaccinations':
        return 'Vaccinations';
      case '/workspace/doctor/prescriptions/sample-order/issue':
        return 'Issue prescription (preview)';
      case '/workspace/doctor/reports':
        return 'Laboratory reports';

      default:
        if (/^\/workspace\/doctor\/prescriptions\/[^/]+\/issue$/.test(url))
          return 'Review & issue prescription';
        if (url.startsWith('/workspace/doctor/patients/')) return 'Patient details';
        if (url.startsWith('/workspace/doctor/prescriptions/')) return 'Prescriptions';
        return 'Workspace';
    }
  }
}
