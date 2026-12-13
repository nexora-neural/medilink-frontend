import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRole, ActiveRoleService } from '../../../../core/context/active-role.service';
import {
  PatientNotification,
  PatientNotificationStore,
} from '../../../../features/patients/pages/patient-notifications/patient-notification.store';
import { HeaderProfileDropdown } from './header-profile-dropdown/header-profile-dropdown';

import { ThemeToggle } from '../../../../shared/components/theme-toggle/theme-toggle';

@Component({
  selector: 'app-workspace-header',
  standalone: true,
  imports: [RouterLink, HeaderProfileDropdown, ThemeToggle],
  templateUrl: './workspace-header.html',
  styleUrl: './workspace-header.scss',
})
export class WorkspaceHeader {
  private readonly router = inject(Router);
  private readonly rolesService = inject(ActiveRoleService);
  private readonly auth = inject(AuthService, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly notificationStore = inject(PatientNotificationStore);

  readonly notificationsOpen = signal(false);
  readonly loadingNotifications = signal(false);
  readonly profileMenuOpen = signal(false);
  readonly userDisplayName = signal('');
  readonly userEmail = signal('');
  private loadedAccountId: string | null = null;

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input() roles: ActiveRole[] = [];
  @Input() menuOpen = false;

  @Output() menuToggle = new EventEmitter<void>();
  @Output() roleChange = new EventEmitter<ActiveRole>();

  constructor() {
    effect(() => {
      const accountId = this.rolesService.activeAccountId();
      if (!accountId) {
        this.loadedAccountId = null;
        this.userDisplayName.set('');
        this.userEmail.set('');
        return;
      }
      if (accountId !== this.loadedAccountId) {
        this.loadedAccountId = accountId;
        this.userDisplayName.set(this.readCachedDisplayName(accountId));
        this.userEmail.set('');
        void this.loadDisplayName(accountId);
      }
    });
  }

  get availableProfiles(): ActiveRole[] {
    return this.roles.length > 0 ? this.roles : this.rolesService.roles();
  }

  get isDoctorWorkspace(): boolean {
    return this.activeRole === 'Doctor';
  }

  get displayName(): string {
    return this.userDisplayName().trim() || this.activeRole;
  }

  get userInitials(): string {
    const words = this.displayName
      .replace(/^dr\.?\s+/i, '')
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return this.activeRole.slice(0, 1).toUpperCase();
    return words
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  get workspaceHomePath(): string {
    switch (this.activeRole) {
      case 'Doctor':
        return '/workspace/doctor/dashboard';
      case 'Pharmacist':
        return '/workspace/pharmacist/dashboard';
      case 'Lab Staff':
        return '/workspace/lab-staff/dashboard';
      case 'Admin':
        return '/workspace/admin/dashboard';
      default:
        return '/workspace';
    }
  }

  get notificationsPath(): string {
    switch (this.activeRole) {
      case 'Doctor': return '/workspace/doctor/notifications';
      case 'Pharmacist': return '/workspace/pharmacist/notifications';
      case 'Lab Staff': return '/workspace/lab-staff/notifications';
      default: return '/workspace/patient/notifications';
    }
  }

  get patientUnreadCount(): number {
    return this.activeRole === 'Patient' ? (this.notificationStore.unreadCount() ?? 0) : 0;
  }

  get recentNotifications(): PatientNotification[] {
    return (this.notificationStore.notifications?.() ?? []).slice(0, 5);
  }

  toggleNotifications(event: Event): void {
    event.stopPropagation();
    this.profileMenuOpen.set(false);
    const next = !this.notificationsOpen();
    this.notificationsOpen.set(next);
    if (next) {
      void this.loadPopoverNotifications();
    }
  }

  closeNotifications(): void {
    this.notificationsOpen.set(false);
  }

  toggleProfileMenu(event: Event): void {
    event.stopPropagation();
    this.notificationsOpen.set(false);
    this.profileMenuOpen.update((open) => !open);
  }

  closeProfileMenu(): void {
    this.profileMenuOpen.set(false);
  }

  onSelectProfile(profile: ActiveRole): void {
    this.closeProfileMenu();
    if (this.roleChange.observed) {
      this.roleChange.emit(profile);
    } else {
      this.rolesService.setActiveRole(profile);
      void this.router.navigate(['/workspace']);
    }
  }

  async signOut(): Promise<void> {
    this.closeProfileMenu();
    this.clearCachedDisplayName(this.rolesService.activeAccountId());
    try {
      await this.auth?.logout?.();
    } catch {
      // Proceed to login even if local token cleanup threw.
    }
    await this.router.navigateByUrl('/login');
  }

  private profileNameKey(accountId: string): string {
    return 'medilink.profile.display-name.' + accountId;
  }

  private readCachedDisplayName(accountId: string): string {
    try {
      return typeof sessionStorage === 'undefined'
        ? ''
        : (sessionStorage.getItem(this.profileNameKey(accountId))?.trim() ?? '');
    } catch {
      return '';
    }
  }

  private cacheDisplayName(accountId: string, displayName: string): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(this.profileNameKey(accountId), displayName);
      }
    } catch {
      // Keep the in-memory display name if browser storage is unavailable.
    }
  }

  private clearCachedDisplayName(accountId: string | null): void {
    if (!accountId) return;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(this.profileNameKey(accountId));
      }
    } catch {
      // Ignore unavailable browser storage.
    }
  }

  private async loadDisplayName(accountId: string): Promise<void> {
    if (!this.auth?.getOwnProfile) return;
    try {
      const response = await this.auth.getOwnProfile();
      if (this.rolesService.activeAccountId() === accountId && response?.user) {
        const displayName = response.user.display_name?.trim();
        if (displayName) {
          this.userDisplayName.set(displayName);
          this.cacheDisplayName(accountId, displayName);
        }
        if (response.user.email) this.userEmail.set(response.user.email);
      }
    } catch {
      // Keep the session-cached display name when the profile endpoint is unavailable.
    }
  }

  async openNotification(item: PatientNotification): Promise<void> {
    if (!item.read) {
      try {
        await this.notificationStore.markRead?.(this.rolesService.activeAccountId(), item.id);
      } catch {
        // Keep navigation responsive even if marking read fails.
      }
    }
    this.closeNotifications();
    await this.router.navigateByUrl(item.path ?? '/workspace/patient/notifications');
  }

  private async loadPopoverNotifications(): Promise<void> {
    if (this.activeRole !== 'Patient' || !this.notificationStore.listFor) return;
    const hadCached = (this.notificationStore.notifications?.() ?? []).length > 0;
    if (!hadCached) this.loadingNotifications.set(true);
    try {
      await this.notificationStore.listFor(this.rolesService.activeAccountId());
    } catch {
      // Keep empty/cached state in popover; View all links to full Notifications page.
    } finally {
      this.loadingNotifications.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (!target) return;
    if (this.notificationsOpen()) {
      const menu = this.host.nativeElement.querySelector('.notifications-menu');
      if (menu && !menu.contains(target)) this.closeNotifications();
    }
    if (this.profileMenuOpen()) {
      const profileMenu = this.host.nativeElement.querySelector('.profile-menu');
      if (profileMenu && !profileMenu.contains(target)) this.closeProfileMenu();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeNotifications();
    this.closeProfileMenu();
  }

  get workspacePageTitle(): string {
    if (this.isDoctorWorkspace) {
      return this.doctorPageTitle;
    }

    const url = this.router.url.split(/[?#]/)[0];

    switch (url) {
      case '/workspace':
        return 'Overview';
      case '/workspace/profile':
      case '/workspace/patient/profile':
      case '/workspace/pharmacist/profile':
      case '/workspace/lab-staff/profile':
        return 'My profile';
      case '/workspace/settings':
      case '/workspace/patient/settings':
      case '/workspace/pharmacist/settings':
      case '/workspace/lab-staff/settings':
        return 'Settings';
      case '/workspace/patient/notifications':
      case '/workspace/doctor/notifications':
      case '/workspace/pharmacist/notifications':
      case '/workspace/lab-staff/notifications':
        return 'Notifications';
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
      case '/workspace/patient/measurement-trends':
        return 'Measurement trends';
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
      case '/workspace/profile':
      case '/workspace/doctor/profile':
        return 'My profile';
      case '/workspace/settings':
      case '/workspace/doctor/settings':
        return 'Settings';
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
