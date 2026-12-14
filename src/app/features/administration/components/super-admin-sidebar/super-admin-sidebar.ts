import { Component, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

interface NavigationItem {
  label: string;
  icon: string;
  route: string;
}

interface NavigationSection {
  title: string;
  items: NavigationItem[];
}

@Component({
  selector: 'app-super-admin-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './super-admin-sidebar.html',
  styleUrl: './super-admin-sidebar.scss',
})
export class SuperAdminSidebar {
  readonly isOpen = input(false);
  readonly closeSidebar = output<void>();

  readonly navigationSections: NavigationSection[] = [
    {
      title: 'Platform',
      items: [
        { label: 'Overview', icon: 'dashboard', route: '/super-admin/dashboard' },
        { label: 'Organizations', icon: 'corporate_fare', route: '/super-admin/organizations' },
        { label: 'Applications', icon: 'fact_check', route: '/super-admin/applications' },
      ],
    },
    {
      title: 'Administration',
      items: [
        { label: 'Admin accounts', icon: 'manage_accounts', route: '/super-admin/admin-accounts' },
        { label: 'Medicine catalogue', icon: 'medication', route: '/super-admin/medicine-catalogue' },
        { label: 'Integrations', icon: 'hub', route: '/super-admin/integrations' },
        { label: 'Account support', icon: 'support_agent', route: '/super-admin/account-support' },
      ],
    },
    {
      title: 'Security & audit',
      items: [
        { label: 'Security', icon: 'security', route: '/super-admin/security' },
        { label: 'Privileged audit', icon: 'history', route: '/super-admin/audit' },
      ],
    },
  ];
}
