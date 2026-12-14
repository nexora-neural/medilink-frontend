import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import {
  DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
  PatientNotificationPreferences,
  PatientNotificationPreferencesStore,
} from './patient-notification-preferences.store';
import { PatientSettings } from './patient-settings';

describe('PatientSettings', () => {
  let loadFor: ReturnType<typeof vi.fn>;
  let saveFor: ReturnType<typeof vi.fn>;
  let roles: ActiveRoleService;

  async function setup(
    load = vi.fn().mockResolvedValue({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES }),
  ) {
    loadFor = load;
    saveFor = vi
      .fn()
      .mockImplementation(
        async (_accountId: string, preferences: PatientNotificationPreferences) => ({
          ...preferences,
        }),
      );
    await TestBed.configureTestingModule({
      imports: [PatientSettings],
      providers: [
        provideRouter([]),
        {
          provide: PatientNotificationPreferencesStore,
          useValue: { loadFor, saveFor },
        },
      ],
    }).compileComponents();
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('patient-settings-test', ['patient']);
    const fixture = TestBed.createComponent(PatientSettings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('loads supported settings from the patient profile and explains in-app delivery', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).not.toContain('local preview');
    expect(element.textContent).toContain('saved to your patient profile');
    expect(element.textContent).toContain('does not change your schedule, doses, or adherence');
    expect(element.textContent).toContain('does not promise device push');
    expect(loadFor).toHaveBeenCalledWith('patient-settings-test');
    expect(element.querySelectorAll('[role="switch"]')).toHaveLength(2);
  });

  it('saves supported preferences for the active patient account only after success', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;
    const medication = element.querySelector<HTMLInputElement>(
      'input[aria-label="Medication reminders"]',
    )!;
    medication.checked = false;
    medication.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    const save = element.querySelector<HTMLButtonElement>('app-button.save-button button')!;
    expect(save.disabled).toBe(false);
    save.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(saveFor).toHaveBeenCalledWith('patient-settings-test', {
      medication_in_app: false,
      vaccination_in_app: true,
    });
    expect(element.textContent).toContain('Notification preferences saved to your patient profile');
    expect(element.querySelector('app-button.save-button')?.textContent).toContain('Save changes');
  });

  it('discards edits without making an API write', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.draft.set({ medication_in_app: false, vaccination_in_app: true });
    fixture.detectChanges();

    page.discard();

    expect(page.draft()).toEqual(DEFAULT_PATIENT_NOTIFICATION_PREFERENCES);
    expect(page.dirty()).toBe(false);
    expect(saveFor).not.toHaveBeenCalled();
  });

  it('validates preference values before attempting to save', async () => {
    const fixture = await setup();
    fixture.componentInstance.draft.set({
      medication_in_app: 'enabled' as unknown as boolean,
      vaccination_in_app: true,
    });

    await fixture.componentInstance.save();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Choose a valid on or off value');
    expect(saveFor).not.toHaveBeenCalled();
  });

  it('reports a failed save and keeps the last confirmed values', async () => {
    const fixture = await setup();
    const page = fixture.componentInstance;
    page.draft.set({ medication_in_app: false, vaccination_in_app: true });
    saveFor
      .mockRejectedValueOnce(new Error('service unavailable'))
      .mockImplementationOnce(
        async (_accountId: string, preferences: PatientNotificationPreferences) => ({
          ...preferences,
        }),
      );

    await page.save();
    fixture.detectChanges();

    expect(page.saved()).toEqual(DEFAULT_PATIENT_NOTIFICATION_PREFERENCES);
    expect(page.draft().medication_in_app).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Preferences could not be saved');
    expect(page.message()).toBe('');

    await page.save();
    fixture.detectChanges();
    expect(page.saved()).toEqual({ medication_in_app: false, vaccination_in_app: true });
    expect(page.draft()).toEqual(page.saved());
    expect(page.message()).toContain('Notification preferences saved');
  });

  it('shows a load failure separately and retries the profile request', async () => {
    const failingLoad = vi
      .fn()
      .mockRejectedValueOnce(new Error('service unavailable'))
      .mockResolvedValueOnce({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES });
    const fixture = await setup(failingLoad);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Preferences are unavailable');

    const retry = fixture.nativeElement.querySelector('app-ui-state button') as HTMLButtonElement;
    retry.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(loadFor).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelectorAll('[role="switch"]')).toHaveLength(2);
  });

  it.each([
    [401, 'expired', 'Your session has expired'],
    [403, 'denied', 'Access denied'],
  ] as const)(
    'shows the correct authorization state for HTTP %s',
    async (status, state, message) => {
      const fixture = await setup(vi.fn().mockRejectedValue(new HttpErrorResponse({ status })));
      const element = fixture.nativeElement as HTMLElement;

      expect(fixture.componentInstance.state()).toBe(state);
      expect(element.textContent).toContain(message);
      expect(element.textContent).not.toContain('Retry when the service is available');
      expect(element.querySelectorAll('[role="switch"]')).toHaveLength(0);
      expect(element.querySelector('a[href="/login"]') !== null).toBe(status === 401);
    },
  );

  it('clears old values before loading preferences for a switched account', async () => {
    const fixture = await setup();
    let resolveAccountB!: (value: unknown) => void;
    loadFor.mockImplementationOnce(() => new Promise((resolve) => (resolveAccountB = resolve)));

    roles.setAccountRoles('patient-settings-b', ['patient']);
    expect(fixture.componentInstance.saved()).toEqual(DEFAULT_PATIENT_NOTIFICATION_PREFERENCES);
    expect(fixture.componentInstance.state()).toBe('loading');

    resolveAccountB({ medication_in_app: false, vaccination_in_app: false });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(loadFor).toHaveBeenLastCalledWith('patient-settings-b');
    expect(fixture.componentInstance.saved()).toEqual({
      medication_in_app: false,
      vaccination_in_app: false,
    });
  });

  it('keeps settings links and switches keyboard reachable', async () => {
    const fixture = await setup();
    const element = fixture.nativeElement as HTMLElement;
    const anchor = element.querySelector<HTMLAnchorElement>('a[href$="#settings-notifications"]')!;
    const toggle = element.querySelector<HTMLInputElement>('[role="switch"]')!;

    anchor.focus();
    expect(document.activeElement).toBe(anchor);
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-label')).toBe('Medication reminders');
  });
});
