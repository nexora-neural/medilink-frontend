import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MembershipResponse } from '../../../../../core/auth.service';
import { ActiveOrganizationService } from '../../../../../core/context/active-organization.service';
import { ActiveRoleService } from '../../../../../core/context/active-role.service';
import { OrganizationsService } from '../../../../../features/administration/organizations/organizations.service';
import { HeaderProfileDropdown } from './header-profile-dropdown';
import { AppSelect } from '../../../../../shared/components/select/app-select';

describe('HeaderProfileDropdown', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('shows shared profile and settings links for Admin without patient notifications', async () => {
    await TestBed.configureTestingModule({
      imports: [HeaderProfileDropdown],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(HeaderProfileDropdown);
    fixture.componentRef.setInput('activeRole', 'Admin');
    fixture.componentRef.setInput('roles', ['Admin']);
    fixture.componentRef.setInput('displayName', 'Demo Admin');
    fixture.componentRef.setInput('userInitials', 'DA');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('a[href="/workspace/profile"]')?.textContent).toContain(
      'My profile',
    );
    expect(fixture.nativeElement.querySelector('a[href="/workspace/settings"]')?.textContent).toContain(
      'Settings',
    );
    expect(fixture.nativeElement.querySelector('a[href*="notifications"]')).toBeNull();
  });

  it('shows a restored organization after its options load', async () => {
    const membership: MembershipResponse = {
      id: 'membership-1',
      organization_id: 'laboratory-1',
      user_id: 'account-1',
      role: 'lab_staff',
      status: 'approved',
      verified_at: null,
      created_at: '2026-01-01T00:00:00Z',
    };

    await TestBed.configureTestingModule({
      imports: [HeaderProfileDropdown],
      providers: [
        provideRouter([]),
        {
          provide: OrganizationsService,
          useValue: {
            listPublicOrganizations: vi
              .fn()
              .mockResolvedValue([
                { id: 'laboratory-1', name: 'Synthetic demo laboratory', type: 'laboratory' },
              ]),
          },
        },
      ],
    }).compileComponents();

    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('account-1', ['lab_staff']);
    const organizations = TestBed.inject(ActiveOrganizationService);
    organizations.setAccountMemberships('account-1', [membership]);
    organizations.selectOrganization('laboratory-1');

    const fixture = TestBed.createComponent(HeaderProfileDropdown);
    fixture.componentRef.setInput('activeRole', 'Lab Staff');
    fixture.componentRef.setInput('roles', ['Lab Staff']);
    fixture.componentRef.setInput('displayName', 'Synthetic Lab Staff');
    fixture.componentRef.setInput('userInitials', 'SL');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const select = fixture.debugElement.query(By.directive(AppSelect)).componentInstance as AppSelect;
    expect(select.value).toBe('laboratory-1');
    expect(select.selectedLabel).toBe('Synthetic demo laboratory');
  });
});
