import { Component, EventEmitter, inject, Input, Output } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { ActiveRole } from '../../../../core/context/active-role.service';
import { NavigationItem } from '../../models/navigation-item';
import { ActiveOrganizationService } from '../../../../core/context/active-organization.service';

export interface NavigationSection {
  title?: string;
  collapsible: boolean;
  items: NavigationItem[];
}

@Component({
  selector: 'app-workspace-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './workspace-sidebar.html',
  styleUrl: './workspace-sidebar.scss',
})
export class WorkspaceSidebar {
  private readonly router = inject(Router);
  readonly organizationContext = inject(ActiveOrganizationService);
  private readonly patientPrescriptionsPath = '/workspace/patient/prescriptions';
  private readonly sectionExpandedState: Record<string, boolean> = {};
  private roleContextExpandedState: boolean | null = null;

  get navigationSections(): NavigationSection[] {
    const sections: NavigationSection[] = [];

    for (const item of this.navigation) {
      const current = sections[sections.length - 1];
      const itemCollapsible = Boolean(item.collapsible);
      if (current && current.title === item.section && current.collapsible === itemCollapsible) {
        current.items.push(item);
      } else {
        sections.push({
          title: item.section,
          collapsible: itemCollapsible,
          items: [item],
        });
      }
    }

    return sections;
  }

  isSectionExpanded(section: NavigationSection): boolean {
    if (!section.collapsible || !section.title) {
      return true;
    }

    if (section.title in this.sectionExpandedState) {
      return this.sectionExpandedState[section.title];
    }

    const currentPath = this.router.url.split(/[?#]/)[0];
    return section.items.some((item) => item.path === currentPath);
  }

  toggleSection(title: string): void {
    const section = this.navigationSections.find((s) => s.title === title);
    if (!section) {
      return;
    }
    this.sectionExpandedState[title] = !this.isSectionExpanded(section);
  }

  isCurrentPatientPrescriptions(item: NavigationItem): boolean {
    return (
      item.path === this.patientPrescriptionsPath &&
      this.router.url.split(/[?#]/)[0] === this.patientPrescriptionsPath
    );
  }

  refreshPatientPrescriptions(event: MouseEvent, item: NavigationItem): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.closeMenu.emit();
    void this.router.navigateByUrl(item.path, { onSameUrlNavigation: 'reload' });
  }

  selectOrganization(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.organizationContext.selectOrganization(select.value);
  }

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input({ required: true }) navigation: NavigationItem[] = [];
  @Input({ required: true }) roles: ActiveRole[] = [];
  @Input() menuOpen = false;

  @Output() roleChange = new EventEmitter<ActiveRole>();
  @Output() closeMenu = new EventEmitter<void>();
  @Output() logout = new EventEmitter<void>();
  @Input() logoutFailed = false;

  get isRoleContextExpanded(): boolean {
    if (this.roleContextExpandedState !== null) {
      return this.roleContextExpandedState;
    }

    return this.roles.length > 1 || this.organizationContext.availableMemberships().length > 0;
  }

  toggleRoleContext(): void {
    this.roleContextExpandedState = !this.isRoleContextExpanded;
  }

  get isDoctorWorkspace(): boolean {
    return this.activeRole === 'Doctor';
  }

  selectRole(event: Event): void {
    this.roleChange.emit((event.target as HTMLSelectElement).value as ActiveRole);
  }
}
