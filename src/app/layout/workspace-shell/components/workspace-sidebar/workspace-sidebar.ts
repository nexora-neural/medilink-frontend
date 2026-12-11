import {
  Component,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnChanges,
  Output,
  signal,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { ActiveRole } from '../../../../core/context/active-role.service';
import { NavigationItem } from '../../models/navigation-item';
import { ActiveOrganizationService } from '../../../../core/context/active-organization.service';
import { OrganizationsService } from '../../../../features/administration/organizations/organizations.service';

@Component({
  selector: 'app-workspace-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './workspace-sidebar.html',
  styleUrl: './workspace-sidebar.scss',
})
export class WorkspaceSidebar implements OnChanges {
  private readonly router = inject(Router);
  readonly organizationContext = inject(ActiveOrganizationService);
  private readonly injector = inject(Injector);
  readonly organizationNames = signal<Record<string, string>>({});
  private namesRequested = false;

  ngOnChanges(): void {
    if (this.activeRole === 'Lab Staff' && !this.namesRequested) {
      this.namesRequested = true;
      void this.injector
        .get(OrganizationsService)
        .listPublicOrganizations()
        .then(
          (organizations) =>
            this.organizationNames.set(
              Object.fromEntries(organizations.map((org) => [org.id, org.name])),
            ),
          () => {
            this.namesRequested = false;
          },
        );
    }
  }
  private readonly patientPrescriptionsPath = '/workspace/patient/prescriptions';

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

  get isDoctorWorkspace(): boolean {
    return this.activeRole === 'Doctor';
  }

  selectRole(event: Event): void {
    this.roleChange.emit((event.target as HTMLSelectElement).value as ActiveRole);
  }
}
