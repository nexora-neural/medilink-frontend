import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActiveOrganizationService } from '../../../../../core/context/active-organization.service';
import { ActiveRole } from '../../../../../core/context/active-role.service';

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
  imports: [RouterLink],
  templateUrl: './header-profile-dropdown.html',
  styleUrl: './header-profile-dropdown.scss',
})
export class HeaderProfileDropdown {
  readonly organizationContext = inject(ActiveOrganizationService);

  @Input({ required: true }) activeRole!: ActiveRole;
  @Input() roles: ActiveRole[] = [];
  @Input({ required: true }) displayName!: string;
  @Input({ required: true }) userInitials!: string;
  @Input() userEmail = '';

  @Output() selectProfile = new EventEmitter<ActiveRole>();
  @Output() closeMenu = new EventEmitter<void>();
  @Output() signOut = new EventEmitter<void>();

  get effectiveRoles(): ActiveRole[] {
    return this.roles.length > 0 ? this.roles : [this.activeRole];
  }

  profileIcon(profile: ActiveRole): string {
    return PROFILE_ICON_BY_ROLE[profile] ?? 'person';
  }

  onSelectProfile(profile: ActiveRole): void {
    this.selectProfile.emit(profile);
  }

  selectOrganization(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.organizationContext.selectOrganization(select.value);
  }
}
