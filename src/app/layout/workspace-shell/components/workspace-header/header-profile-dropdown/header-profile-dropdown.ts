import {
  Component,
  EventEmitter,
  Injector,
  Input,
  OnChanges,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AppSelect, SelectOption } from '../../../../../shared/components/select/app-select';
import { ActiveOrganizationService } from '../../../../../core/context/active-organization.service';
import { ActiveRole } from '../../../../../core/context/active-role.service';
import { OrganizationsService } from '../../../../../features/administration/organizations/organizations.service';

const PROFILE_ICON_BY_ROLE: Record<ActiveRole, string> = {
  Patient: 'person',
  Doctor: 'stethoscope',
  Pharmacist: 'local_pharmacy',
  'Lab Staff': 'science',
  Admin: 'admin_panel_settings',
  'Super Admin': 'shield_person',
};

@Component({
  selector: 'app-header-profile-dropdown',
  standalone: true,
  imports: [FormsModule, RouterLink, AppSelect],
  templateUrl: './header-profile-dropdown.html',
  styleUrl: './header-profile-dropdown.scss',
})
export class HeaderProfileDropdown implements OnChanges {
  readonly organizationContext = inject(ActiveOrganizationService);
  private readonly injector = inject(Injector);
  readonly organizationNames = signal<Record<string, string>>({});
  get organizationOptions(): SelectOption[] {
    const memberships = this.organizationContext.availableMemberships();
    return [
      ...(memberships.length > 1 ? [{ value: '', label: 'Select an organization' }] : []),
      ...memberships.map((membership) => {
        const shortId = membership.organization_id.slice(0, 8).toUpperCase();
        return {
          value: membership.organization_id,
          label: this.organizationNames()[membership.organization_id] || `Organization #${shortId}`,
          description: `Organization reference #${shortId}`,
        };
      }),
    ];
  }
  private namesRequested = false;

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input() roles: ActiveRole[] = [];
  @Input({ required: true }) displayName!: string;
  @Input({ required: true }) userInitials!: string;
  @Input() userEmail = '';

  @Output() selectProfile = new EventEmitter<ActiveRole>();
  @Output() closeMenu = new EventEmitter<void>();
  @Output() signOut = new EventEmitter<void>();

  ngOnChanges(): void {
    if (this.activeRole !== 'Patient' && this.activeRole !== 'Admin' && this.activeRole !== 'Super Admin' && !this.namesRequested) {
      this.namesRequested = true;
      void this.injector
        .get(OrganizationsService)
        .listPublicOrganizations()
        .then(
          (organizations) =>
            this.organizationNames.set(
              Object.fromEntries(
                organizations.map((organization) => [organization.id, organization.name]),
              ),
            ),
          () => {
            this.namesRequested = false;
          },
        );
    }
    const memberships = this.organizationContext.availableMemberships();
    if (memberships.length === 1 && !this.organizationContext.activeOrganizationId()) {
      this.organizationContext.selectOrganization(memberships[0].organization_id);
    }
  }

  get effectiveRoles(): ActiveRole[] {
    return this.roles.length > 0 ? this.roles : [this.activeRole];
  }

  get hasAccountLinks(): boolean {
    return this.activeRole !== 'Super Admin';
  }

  get hasNotificationsLink(): boolean {
    return this.activeRole !== 'Admin' && this.activeRole !== 'Super Admin';
  }

  profileIcon(profile: ActiveRole): string {
    return PROFILE_ICON_BY_ROLE[profile] ?? 'person';
  }

  onSelectProfile(profile: ActiveRole): void {
    this.selectProfile.emit(profile);
  }

  selectOrganization(organizationId: string): void {
    this.organizationContext.selectOrganization(organizationId);
  }

  accountPath(page: 'profile' | 'settings'): string {
    return `/workspace/${page}`;
  }

  get notificationsPath(): string {
    return this.activeRole === 'Patient'
      ? '/workspace/patient/notifications'
      : this.activeRole === 'Lab Staff'
        ? '/workspace/lab-staff/notifications'
        : `/workspace/${this.activeRole.toLowerCase()}/notifications`;
  }
}
