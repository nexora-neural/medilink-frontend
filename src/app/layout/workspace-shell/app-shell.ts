import { Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ActiveRole, ActiveRoleService } from '../../core/context/active-role.service';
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
    { label: 'Overview', icon: 'dashboard', path: '/workspace', section: 'Daily Care' },
    {
      label: 'Medications',
      icon: 'medication',
      path: '/workspace/patient/medications',
      section: 'Daily Care',
    },
    {
      label: 'Medication adherence',
      icon: 'monitoring',
      path: '/workspace/patient/medication-summary',
      section: 'Daily Care',
    },
    {
      label: 'Notifications',
      icon: 'notifications',
      path: '/workspace/patient/notifications',
      section: 'Daily Care',
    },
    {
      label: 'Prescriptions',
      icon: 'prescriptions',
      path: '/workspace/patient/prescriptions',
      section: 'Prescriptions',
    },
    {
      label: 'Prescription sharing',
      icon: 'share',
      path: '/workspace/patient/prescription-shares',
      section: 'Prescriptions',
    },
    {
      label: 'Medical history',
      icon: 'clinical_notes',
      path: '/workspace/patient/history',
      section: 'Health Records',
    },
    {
      label: 'Reports',
      icon: 'description',
      path: '/workspace/patient/reports',
      section: 'Health Records',
    },
    {
      label: 'Measurements',
      icon: 'monitor_heart',
      path: '/workspace/patient/measurements',
      section: 'Health Records',
    },
    {
      label: 'Vaccinations',
      icon: 'vaccines',
      path: '/workspace/patient/vaccinations',
      section: 'Health Records',
    },
    {
      label: 'Doctor access',
      icon: 'shield_person',
      path: '/workspace/patient/access',
      section: 'Access & Requests',
    },
    {
      label: 'Lab upload requests',
      icon: 'upload_file',
      path: '/workspace/patient/lab-upload-requests',
      section: 'Access & Requests',
    },
    {
      label: 'Access history',
      icon: 'history',
      path: '/workspace/patient/access-history',
      section: 'Access & Requests',
    },
  ],

  Doctor: [
    { label: 'Overview', icon: 'dashboard', path: '/workspace/doctor/dashboard', section: 'Clinical Care' },
    { label: 'Patients', icon: 'group', path: '/workspace/doctor/patients', section: 'Clinical Care' },
    { label: 'Patient records', icon: 'clinical_notes', path: '/workspace/doctor/records', section: 'Clinical Care' },
    { label: 'Medication summary', icon: 'monitoring', path: '/workspace/doctor/medication-summary', section: 'Clinical Care' },
    { label: 'Prescriptions', icon: 'prescriptions', path: '/workspace/doctor/prescriptions', section: 'Prescriptions & Medicines' },
    { label: 'Issue prescription (preview)', icon: 'fact_check', path: '/workspace/doctor/prescriptions/sample-order/issue', section: 'Prescriptions & Medicines' },
    { label: 'Evidence review', icon: 'fact_check', path: '/workspace/doctor/prescription-review', section: 'Prescriptions & Medicines' },
    { label: 'Medicine catalogue', icon: 'medication', path: '/workspace/doctor/medicines', section: 'Prescriptions & Medicines' },
    { label: 'Correction requests', icon: 'edit_note', path: '/workspace/doctor/correction-requests', section: 'Records & Compliance' },
    { label: 'Vaccinations', icon: 'vaccines', path: '/workspace/doctor/vaccinations', section: 'Records & Compliance' },
    { label: 'FHIR exports', icon: 'data_object', path: '/workspace/fhir-exports', section: 'Records & Compliance' },
    { label: 'My QR code', icon: 'qr_code_2', path: '/workspace/doctor/qr', section: 'Identity & Updates' },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification', section: 'Identity & Updates' },
    { label: 'Notifications', icon: 'notifications', path: '/workspace/doctor/notifications', section: 'Identity & Updates' },
  ],

  Pharmacist: [
    { label: 'Overview', icon: 'dashboard', path: '/workspace/pharmacist/dashboard', section: 'Pharmacy Workspace' },
    { label: 'Dispensing', icon: 'medication', path: '/workspace/pharmacist/dispensing', section: 'Pharmacy Workspace' },
    { label: 'Claim prescription', icon: 'key', path: '/workspace/pharmacist/prescription-shares', section: 'Pharmacy Workspace' },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification', section: 'Pharmacy Workspace' },
  ],
  'Lab Staff': [
    { label: 'Overview', icon: 'dashboard', path: '/workspace/lab-staff/dashboard', section: 'Lab Workspace' },
    { label: 'Laboratory reports', icon: 'science', path: '/workspace/lab-staff/reports', section: 'Lab Workspace' },
    { label: 'Find upload request', icon: 'find_in_page', path: '/workspace/lab-staff/upload-requests', section: 'Lab Workspace' },
    { label: 'Verification', icon: 'verified_user', path: '/workspace/professional-verification', section: 'Lab Workspace' },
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
  readonly roleContext = inject(ActiveRoleService);
  readonly activeRole = this.roleContext.activeRole;
  readonly roles = this.roleContext.roles;
  readonly navigation = computed(() => navigationByRole[this.activeRole()]);
  private readonly workspaceContent = viewChild<ElementRef<HTMLElement>>('workspaceContent');
  private routeAnimation?: Animation;
  menuOpen = false;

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
