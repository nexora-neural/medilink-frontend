import { Injectable, inject } from '@angular/core';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';

export interface PatientNotificationPreferences {
  medication_in_app: boolean;
  vaccination_in_app: boolean;
}

export const DEFAULT_PATIENT_NOTIFICATION_PREFERENCES: PatientNotificationPreferences = {
  medication_in_app: true,
  vaccination_in_app: true,
};

@Injectable({ providedIn: 'root' })
export class PatientNotificationPreferencesStore {
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);

  async loadFor(accountId: string | null): Promise<PatientNotificationPreferences> {
    const ownerId = this.requirePatientAccount(accountId);
    const profile = await this.auth.getOwnProfile();
    if (profile.user.id !== ownerId || profile.patient_profile?.user_id !== ownerId) {
      throw new Error('The patient profile did not match the signed-in account.');
    }
    return this.fromProfilePreferences(profile.patient_profile.notification_preferences);
  }

  async saveFor(
    accountId: string | null,
    preferences: PatientNotificationPreferences,
  ): Promise<PatientNotificationPreferences> {
    const ownerId = this.requirePatientAccount(accountId);
    if (!this.isPreferences(preferences)) {
      throw new Error('Preferences must be valid on or off values.');
    }
    const updated = await this.auth.updateNotificationPreferences(preferences);
    if (updated.user_id !== ownerId) {
      throw new Error('The preference response did not match the signed-in account.');
    }
    return this.fromProfilePreferences(updated.notification_preferences);
  }

  private fromProfilePreferences(
    preferences: Record<string, boolean> | null | undefined,
  ): PatientNotificationPreferences {
    return {
      medication_in_app: preferences?.['medication_in_app'] ?? true,
      vaccination_in_app: preferences?.['vaccination_in_app'] ?? true,
    };
  }

  private isPreferences(value: unknown): value is PatientNotificationPreferences {
    if (typeof value !== 'object' || value === null) return false;
    const preferences = value as Record<string, unknown>;
    return (
      typeof preferences['medication_in_app'] === 'boolean' &&
      typeof preferences['vaccination_in_app'] === 'boolean'
    );
  }

  private requirePatientAccount(accountId: string | null): string {
    if (
      !accountId?.trim() ||
      accountId !== this.roles.activeAccountId() ||
      this.roles.activeRole() !== 'Patient'
    ) {
      throw new Error('Please sign in to manage your notification preferences.');
    }
    return accountId;
  }
}
