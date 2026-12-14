import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import {
  DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
  PatientNotificationPreferences,
  PatientNotificationPreferencesStore,
} from './patient-notification-preferences.store';

type PreferencesPageState = 'loading' | 'ready' | 'error' | 'expired' | 'denied';
type PreferenceKey = keyof PatientNotificationPreferences;

@Component({
  selector: 'app-patient-settings',
  standalone: true,
  imports: [RouterLink, UiState, PageHeader, AppButton, AppCard],
  templateUrl: './patient-settings.html',
  styleUrl: './patient-settings.scss',
})
export class PatientSettings implements OnInit {
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly store = inject(PatientNotificationPreferencesStore);

  readonly state = signal<PreferencesPageState>('loading');
  readonly saved = signal<PatientNotificationPreferences>({
    ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
  });
  readonly draft = signal<PatientNotificationPreferences>({
    ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES,
  });
  readonly dirty = computed(() => {
    const saved = this.saved();
    const draft = this.draft();
    return (
      saved.medication_in_app !== draft.medication_in_app ||
      saved.vaccination_in_app !== draft.vaccination_in_app
    );
  });
  readonly saving = signal(false);
  readonly error = signal('');
  readonly validationError = signal('');
  readonly message = signal('');
  private loadRequestVersion = 0;

  constructor() {
    this.roles.accountChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.load());
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const accountId = this.roles.activeAccountId();
    const requestVersion = ++this.loadRequestVersion;
    this.state.set('loading');
    this.saved.set({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES });
    this.draft.set({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES });
    this.saving.set(false);
    this.error.set('');
    this.validationError.set('');
    this.message.set('');

    if (!accountId) {
      this.error.set('Please sign in to view your notification preferences.');
      this.state.set('error');
      return;
    }

    try {
      const preferences = await this.store.loadFor(accountId);
      if (
        requestVersion !== this.loadRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      this.saved.set({ ...preferences });
      this.draft.set({ ...preferences });
      this.state.set('ready');
    } catch (error: unknown) {
      if (
        requestVersion !== this.loadRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      const accessState = this.accessFailureState(error);
      if (accessState) {
        this.state.set(accessState);
        return;
      }
      this.error.set('Preferences could not be loaded. Please retry.');
      this.state.set('error');
    }
  }

  setPreference(key: PreferenceKey, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.draft.update((preferences) => ({ ...preferences, [key]: checked }));
    this.error.set('');
    this.validationError.set('');
    this.message.set('');
  }

  discard(): void {
    this.draft.set({ ...this.saved() });
    this.error.set('');
    this.validationError.set('');
    this.message.set('Unsaved preference changes were discarded.');
  }

  async save(): Promise<void> {
    if (this.saving() || this.state() !== 'ready' || !this.dirty()) return;

    const accountId = this.roles.activeAccountId();
    const requestVersion = this.loadRequestVersion;
    const preferences = this.draft();
    if (!accountId) {
      this.error.set('Please sign in to save your notification preferences.');
      return;
    }
    if (!this.isPreferences(preferences)) {
      this.validationError.set('Choose a valid on or off value for each preference.');
      this.message.set('');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.validationError.set('');
    this.message.set('');
    try {
      const saved = await this.store.saveFor(accountId, preferences);
      if (
        requestVersion !== this.loadRequestVersion ||
        accountId !== this.roles.activeAccountId()
      ) {
        return;
      }
      this.saved.set({ ...saved });
      this.draft.set({ ...saved });
      this.message.set('Notification preferences saved to your patient profile.');
    } catch (error: unknown) {
      if (
        requestVersion === this.loadRequestVersion &&
        accountId === this.roles.activeAccountId()
      ) {
        const accessState = this.accessFailureState(error);
        if (accessState) {
          this.saved.set({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES });
          this.draft.set({ ...DEFAULT_PATIENT_NOTIFICATION_PREFERENCES });
          this.state.set(accessState);
        } else {
          this.error.set('Preferences could not be saved. Please retry.');
        }
      }
    } finally {
      if (
        requestVersion === this.loadRequestVersion &&
        accountId === this.roles.activeAccountId()
      ) {
        this.saving.set(false);
      }
    }
  }

  private isPreferences(value: unknown): value is PatientNotificationPreferences {
    if (typeof value !== 'object' || value === null) return false;
    const preferences = value as Record<string, unknown>;
    return (
      typeof preferences['medication_in_app'] === 'boolean' &&
      typeof preferences['vaccination_in_app'] === 'boolean'
    );
  }

  private accessFailureState(error: unknown): 'expired' | 'denied' | null {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'expired';
      if (error.status === 403) return 'denied';
    }
    if (error instanceof Error && error.message.startsWith('Please sign in')) return 'expired';
    return null;
  }
}
