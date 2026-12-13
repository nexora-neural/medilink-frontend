import { Component, HostListener, output, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { LogoutControl } from '../../../../shared/components/logout-control/logout-control';

import { ThemeToggle } from '../../../../shared/components/theme-toggle/theme-toggle';

@Component({
  selector: 'app-super-admin-header',
  standalone: true,
  imports: [LogoutControl, ThemeToggle],
  templateUrl: './super-admin-header.html',
  styleUrl: './super-admin-header.scss',
})
export class SuperAdminHeader {
  readonly sidebarOpen = input(false);
  readonly menuToggle = output<HTMLButtonElement>();
  private readonly router = inject(Router);
  profileOpen = false;
  notificationsOpen = false;

  get pageTitle(): string {
    const url = this.router.url;
    if (url.includes('/integrations/submissions')) return 'Submission outcomes';
    if (url.includes('/integrations')) return 'Integration clients';
    if (url.includes('/security')) return 'Security';
    if (url.includes('/audit')) return 'Privileged audit';
    if (url.includes('/notifications')) return 'Notifications';
    if (url.includes('/dashboard')) return 'Dashboard';
    if (url.includes('/medicine-catalogue')) return 'Medicine catalogue';

    if (url.includes('/admin-accounts')) return 'Admin accounts';
    if (url.includes('/account-support')) return 'Account support';
    if (/\/applications\/[^/?#]+/.test(url)) return 'Application review';
    if (url.includes('/applications')) return 'Professional applications';
    if (url.includes('/membership-request')) return 'Membership request';
    if (/\/organizations\/[^/?]+/.test(url)) return 'Organization details';
    return 'Organizations';
  }

  toggleProfile(): void {
    this.profileOpen = !this.profileOpen;
    this.notificationsOpen = false;
  }

  toggleNotifications(): void {
    this.notificationsOpen = !this.notificationsOpen;
    this.profileOpen = false;
  }

  @HostListener('document:keydown.escape')
  dismissPopovers(): void {
    this.profileOpen = false;
    this.notificationsOpen = false;
  }
}
