import { Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ActiveRole, ActiveRoleService } from '../../core/context/active-role.service';
import { AuthService } from '../../core/auth.service';
import { WorkspaceHeader } from './components/workspace-header/workspace-header';
import { WorkspaceSidebar } from './components/workspace-sidebar/workspace-sidebar';

import { NavigationItem } from './models/navigation-item';

const navigationByRole: Record<ActiveRole, NavigationItem[]> = {
  Admin: [
    {
      label: 'Overview',
      icon: 'dashboard',
      path: '/workspace/admin/dashboard',
    },
    {
      label: 'Applications',
      icon: 'fact_check',
      path: '/workspace/admin/applications',
    },
    {
      label: 'Support issues',
      icon: 'support_agent',
      path: '/workspace/admin/account-support',
    },
    {
      label: 'Operations & audit',
      icon: 'history',
      path: '/workspace/admin/audit',
    },
  ],
  'Super Admin': [
    { label: 'Organizations', icon: 'business', path: '/super-admin/organizations' },
    { label: 'Professional applications', icon: 'fact_check', path: '/super-admin/applications' },
  ],
  Patient: [
    { label: 'Overview', icon: 'dashboard', path: '/workspace' },
    { label: 'My profile', icon: 'person', path: '/workspace/patient/profile' },
    {
      label: 'Notifications',
      icon: 'notifications',
      path: '/workspace/patient/notifications',
    },
    { label: 'Settings', icon: 'settings', path: '/workspace/patient/settings' },
    { label: 'Medications', icon: 'medication', path: '/workspace/patient/medications' },
    {
      label: 'Medication adherence',
      icon: 'monitoring',
      path: '/workspace/patient/medication-summary',
    },
    {
      label: 'Medicine schedule',
      icon: 'schedule',
      path: '/workspace/patient/medicine-schedule',
    },
    { label: 'Prescriptions', icon: 'prescriptions', path: '/workspace/patient/prescriptions' },
    { label: 'FHIR exports', icon: 'data_object', path: '/workspace/fhir-exports' },
    {
      label: 'Prescription sharing',
      icon: 'share',
      path: '/workspace/patient/prescription-shares',
    },
    { label: 'Medical history', icon: 'clinical_notes', path: '/workspace/patient/history' },
    {
      label: 'Request a correction',
      icon: 'edit_note',
      path: '/workspace/patient/correction-request',
    },
    { label: 'Reports', icon: 'description', path: '/workspace/patient/reports' },
    {
      label: 'Lab upload requests',
      icon: 'upload_file',
      path: '/workspace/patient/lab-upload-requests',
    },
    { label: 'Measurements', icon: 'monitor_heart', path: '/workspace/patient/measurements' },
    { label: 'Vaccinations', icon: 'vaccines', path: '/workspace/patient/vaccinations' },
    { label: 'Doctor access', icon: 'shield_person', path: '/workspace/patient/access' },
    {
      label: 'Access history',
      icon: 'history',
      path: '/workspace/patient/access-history',
    },
    {
      label: 'Professional verification',
      icon: 'verified_user',
      path: '/workspace/professional-verification',
    },
  ],

  Doctor: [
    { label: 'Overview', icon: 'dashboard', path: '/workspace/doctor/dashboard' },
    { label: 'Medicine catalogue', icon: 'medication', path: '/workspace/doctor/medicines' },
    { label: 'Patients', icon: 'group', path: '/workspace/doctor/patients' },
    { label: 'FHIR exports', icon: 'data_object', path: '/workspace/fhir-exports' },
    { label: 'My QR code', icon: 'qr_code_2', path: '/workspace/doctor/qr' },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification' },
    { label: 'Notifications', icon: 'notifications', path: '/workspace/doctor/notifications' },
    { label: 'Patient records', icon: 'clinical_notes', path: '/workspace/doctor/records' },
    {
      label: 'Medication summary',
      icon: 'monitoring',
      path: '/workspace/doctor/medication-summary',
    },
    { label: 'Evidence review', icon: 'fact_check', path: '/workspace/doctor/prescription-review' },

    {
      label: 'Correction requests',
      icon: 'edit_note',
      path: '/workspace/doctor/correction-requests',
    },
    { label: 'Prescriptions', icon: 'prescriptions', path: '/workspace/doctor/prescriptions' },
    {
      label: 'Vaccinations',
      icon: 'vaccines',
      path: '/workspace/doctor/vaccinations',
    },
    {
      label: 'Issue prescription (preview)',
      icon: 'fact_check',
      path: '/workspace/doctor/prescriptions/sample-order/issue',
    },
  ],

  Pharmacist: [
    { label: 'Overview', icon: 'dashboard', path: '/workspace/pharmacist/dashboard' },
    { label: 'Dispensing', icon: 'medication', path: '/workspace/pharmacist/dispensing' },
    { label: 'Claim prescription', icon: 'key', path: '/workspace/pharmacist/prescription-shares' },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification' },
  ],
  'Lab Staff': [
    {
      label: 'Overview',
      icon: 'dashboard',
      path: '/workspace/lab-staff/dashboard',
    },
    { label: 'Laboratory reports', icon: 'science', path: '/workspace/lab-staff/reports' },
    {
      label: 'Resolve upload request',
      icon: 'find_in_page',
      path: '/workspace/lab-staff/upload-requests',
    },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification' },
  ],
};

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [WorkspaceHeader, WorkspaceSidebar, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  readonly roleContext = inject(ActiveRoleService);
  readonly activeRole = this.roleContext.activeRole;
  readonly roles = this.roleContext.roles;
  readonly navigation = computed(() => navigationByRole[this.activeRole()]);
  private readonly workspaceContent = viewChild<ElementRef<HTMLElement>>('workspaceContent');
  private routeAnimation?: Animation;
  menuOpen = false;
  logoutFailed = false;

  constructor() {
    let previousPath = this.router.url.split(/[?#]/)[0];
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;

      const path = event.urlAfterRedirects.split(/[?#]/)[0];
      if (path === previousPath) return;
      previousPath = path;
      if (this.activeRole() !== 'Doctor') return;

      const content = this.workspaceContent()?.nativeElement;
      if (!content) return;
      content.scrollTop = 0;

      this.routeAnimation?.cancel();
      if (
        content.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      this.routeAnimation = content.animate?.([{ opacity: 0.55 }, { opacity: 1 }], {
        duration: 180,
        easing: 'ease-out',
      });
    });
  }

  async logout(): Promise<void> {
    this.logoutFailed = false;

    try {
      await this.auth.logout();
      this.menuOpen = false;
      await this.router.navigate(['/login']);
    } catch {
      this.logoutFailed = true;
    }
  }

  selectRole(role: ActiveRole): void {
    this.roleContext.setActiveRole(role);
    this.menuOpen = false;
    void this.router.navigate(['/workspace']);
  }

  get isDoctorDashboardRoute(): boolean {
    return this.router.url.split(/[?#]/)[0] === '/workspace/doctor/dashboard';
  }

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
  }

  closeMenu(): void {
    this.menuOpen = false;
  }
}
