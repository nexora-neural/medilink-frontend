import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import {
  DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
  PatientNotificationPreferencesStore,
} from './patient-notification-preferences.store';

describe('PatientNotificationPreferencesStore', () => {
  let getOwnProfile: ReturnType<typeof vi.fn>;
  let updateNotificationPreferences: ReturnType<typeof vi.fn>;
  let roles: ActiveRoleService;
  let store: PatientNotificationPreferencesStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    getOwnProfile = vi.fn().mockResolvedValue({
      user: { id: 'patient-a' },
      patient_profile: {
        user_id: 'patient-a',
        notification_preferences: { medication_in_app: false, vaccination_in_app: true },
      },
    });
    updateNotificationPreferences = vi.fn().mockImplementation(async (preferences) => ({
      user_id: 'patient-a',
      notification_preferences: { ...preferences },
    }));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { getOwnProfile, updateNotificationPreferences },
        },
      ],
    });
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('patient-a', ['patient']);
    store = TestBed.inject(PatientNotificationPreferencesStore);
  });

  it('loads the signed-in patient preferences from GET /me', async () => {
    await expect(store.loadFor('patient-a')).resolves.toEqual({
      medication_in_app: false,
      vaccination_in_app: true,
    });
    expect(getOwnProfile).toHaveBeenCalledTimes(1);
  });

  it('uses the backend default of enabled when a preference was never set', async () => {
    getOwnProfile.mockResolvedValueOnce({
      user: { id: 'patient-a' },
      patient_profile: { user_id: 'patient-a', notification_preferences: {} },
    });
    await expect(store.loadFor('patient-a')).resolves.toEqual(
      DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
    );
  });

  it('persists only supported settings through the patient-profile API', async () => {
    const input = { medication_in_app: false, vaccination_in_app: false };
    await expect(store.saveFor('patient-a', input)).resolves.toEqual(input);
    expect(updateNotificationPreferences).toHaveBeenCalledWith(input);
  });

  it('rejects a profile response owned by another account', async () => {
    getOwnProfile.mockResolvedValueOnce({
      user: { id: 'patient-b' },
      patient_profile: { user_id: 'patient-b', notification_preferences: {} },
    });
    await expect(store.loadFor('patient-a')).rejects.toThrow('did not match');
  });

  it('rejects requests after the active patient account changes', async () => {
    roles.setAccountRoles('patient-b', ['patient']);
    await expect(store.loadFor('patient-a')).rejects.toThrow('Please sign in');
    await expect(
      store.saveFor('patient-a', DEFAULT_PATIENT_NOTIFICATION_PREFERENCES),
    ).rejects.toThrow('Please sign in');
  });
});
