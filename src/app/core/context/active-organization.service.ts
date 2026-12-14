import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import type { MembershipResponse } from '../auth.service';
import { ActiveRole, ActiveRoleService } from './active-role.service';

const roleCodes: Record<ActiveRole, string> = {
  Patient: 'patient',
  Doctor: 'doctor',
  Pharmacist: 'pharmacist',
  'Lab Staff': 'lab_staff',
  Admin: 'admin',
  'Super Admin': 'super_admin',
};

@Injectable({ providedIn: 'root' })
export class ActiveOrganizationService {
  private readonly roleContext = inject(ActiveRoleService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly memberships = signal<MembershipResponse[]>([]);
  private readonly selectedId = signal<string | null>(null);
  private accountId: string | null = null;

  readonly availableMemberships = computed(() => {
    const role = roleCodes[this.roleContext.activeRole()];

    return this.memberships().filter((membership) => membership.role === role);
  });

  readonly activeOrganizationId = computed(() => {
    const selected = this.selectedId();

    return this.availableMemberships().some((membership) => membership.organization_id === selected)
      ? selected
      : null;
  });

  setAccountMemberships(accountId: string, memberships: MembershipResponse[]): void {
    const accountChanged = this.accountId !== accountId;
    this.accountId = accountId;
    this.memberships.set(
      memberships.filter(
        (membership) => membership.user_id === accountId && membership.status === 'approved',
      ),
    );

    const selectedId = accountChanged ? this.readSavedSelection(accountId) : this.selectedId();
    const allowed = this.availableMemberships().some(
      (membership) => membership.organization_id === selectedId,
    );
    this.selectedId.set(allowed ? selectedId : null);

    if (!allowed && selectedId) {
      this.saveSelection(accountId, null);
    }
  }

  selectOrganization(organizationId: string): void {
    const allowed = this.availableMemberships().some(
      (membership) => membership.organization_id === organizationId,
    );

    const selectedId = allowed ? organizationId : null;
    this.selectedId.set(selectedId);
    if (this.accountId) {
      this.saveSelection(this.accountId, selectedId);
    }
  }

  clear(): void {
    if (this.accountId) {
      this.clearSavedSelections(this.accountId);
    }
    this.accountId = null;
    this.memberships.set([]);
    this.selectedId.set(null);
  }

  private storageKey(accountId: string): string {
    const role = roleCodes[this.roleContext.activeRole()];
    return `medilink.active-organization.${accountId}.${role}`;
  }

  private readSavedSelection(accountId: string): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;

    try {
      return sessionStorage.getItem(this.storageKey(accountId));
    } catch {
      return null;
    }
  }

  private saveSelection(accountId: string, organizationId: string | null): void {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      const key = this.storageKey(accountId);
      if (organizationId) {
        sessionStorage.setItem(key, organizationId);
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Organization selection remains available in memory if storage is unavailable.
    }
  }

  private clearSavedSelections(accountId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const prefix = `medilink.active-organization.${accountId}.`;
    try {
      for (let index = sessionStorage.length - 1; index >= 0; index--) {
        const key = sessionStorage.key(index);
        if (key?.startsWith(prefix)) {
          sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Clearing in-memory session state must still succeed if storage is unavailable.
    }
  }
}
