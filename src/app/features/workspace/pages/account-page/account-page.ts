import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { ActiveOrganizationService } from '../../../../core/context/active-organization.service';
import { ActiveRole, ActiveRoleService } from '../../../../core/context/active-role.service';
import { OrganizationsService } from '../../../administration/organizations/organizations.service';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { UiState } from '../../../../shared/components/ui-state/ui-state';
import {
  EmergencyContact,
  EmergencyContactCard,
} from '../../../patients/pages/patient-profile/components/emergency-contact-card/emergency-contact-card';
import {
  NotificationPreferences,
  NotificationPreferencesCard,
} from '../../../patients/pages/patient-profile/components/notification-preferences-card/notification-preferences-card';
import { PersonalInformationCard } from '../../../patients/pages/patient-profile/components/personal-information-card/personal-information-card';
import { ProfileSummaryCard } from '../../../patients/pages/patient-profile/components/profile-summary-card/profile-summary-card';

interface AccountProfile {
  name: string;
  email: string;
  phone: string;
}

interface BrowserNotificationPreferences {
  inApp: boolean;
  email: boolean;
}

const DEFAULT_BROWSER_PREFERENCES: BrowserNotificationPreferences = {
  inApp: true,
  email: false,
};

const PROFESSIONAL_ROLES: ActiveRole[] = ['Doctor', 'Pharmacist', 'Lab Staff'];

@Component({
  standalone: true,
  imports: [
    PageHeader,
    AppBadge,
    AppButton,
    AppCard,
    ProfileSummaryCard,
    PersonalInformationCard,
    EmergencyContactCard,
    NotificationPreferencesCard,
    AppSelect,
    UiState,
  ],
  template: `
    <section class="account-page">
      <app-page-header
        [eyebrow]="role + ' workspace'"
        [title]="page === 'profile' && isEditing ? 'Edit profile' : title"
        [subtitle]="subtitle"
      >
        @if (page === 'profile' && profile() && !loading() && !loadError() && !isEditing) {
          <app-button page-header-action type="button" [variant]="'primary'" (clicked)="editProfile()">
            <span class="material-symbols-outlined" aria-hidden="true">edit</span>
            Edit profile
          </app-button>
        }
      </app-page-header>

      @if (loading()) {
        <app-ui-state kind="loading" title="Loading your account" description="Please wait while your profile is loaded." />
      } @else if (loadError()) {
        <app-card class="state-card" [padding]="'default'" role="alert">
          <p>{{ loadError() }}</p>
          <app-button type="button" [variant]="'primary'" (clicked)="loadProfile()">Try again</app-button>
        </app-card>
      } @else if (profile(); as details) {
        @if (saveError()) {
          <p class="error-message" role="alert">{{ saveError() }}</p>
        }
        @if (saving()) {
          <p role="status">Saving your changes…</p>
        }

        @if (page === 'profile') {
          <div class="profile-layout">
            <div class="profile-summary-column">
              <app-profile-summary-card [profile]="details" [role]="role" />
              @if (isProfessional) {
                <app-card class="organization-card" [padding]="'compact'">
                  <div class="section-heading">
                    <span class="material-symbols-outlined" aria-hidden="true">domain</span>
                    <div>
                      <h2>Professional &amp; Organization</h2>
                      <p>{{ organizationName() }}</p>
                    </div>
                  </div>
                  <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate('/workspace/professional-verification')">View professional verification</app-button>
                </app-card>
              }
            </div>

            <div class="profile-details-column">
              <app-personal-information-card
                [profile]="details"
                [isEditing]="isEditing"
                [saving]="saving()"
                (saveRequested)="saveProfile($event)"
                (cancelRequested)="cancelEdit()"
              />
              @if (role === 'Patient') {
                <app-emergency-contact-card [contact]="patientEmergencyContact()" />
              } @else {
                <app-card class="settings-card" [padding]="'default'">
                  <div class="section-heading">
                    <span class="material-symbols-outlined" aria-hidden="true">notifications</span>
                    <div>
                      <h2>Notification preferences</h2>
                      <p>Choose which account updates are saved in this browser.</p>
                    </div>
                  </div>
                  <label class="toggle-row">
                    <span><strong>In-app notifications</strong><small>Show account updates while you use MediLink.</small></span>
                    <input type="checkbox" [checked]="browserPreferences().inApp" (change)="setBrowserPreference('inApp', $event)" />
                  </label>
                  <label class="toggle-row">
                    <span><strong>Email updates</strong><small>Remember your preference for future supported email updates.</small></span>
                    <input type="checkbox" [checked]="browserPreferences().email" (change)="setBrowserPreference('email', $event)" />
                  </label>
                  <p class="saved-message" role="status">{{ preferencesMessage() }}</p>
                  <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate(accountPath('settings') + '#settings-notifications')">Manage notification settings</app-button>
                </app-card>
              }
            </div>
          </div>
        } @else {
          <div class="settings-layout">
            <app-card id="settings-account" class="settings-card" [padding]="'default'">
              <div class="section-heading">
                <span class="material-symbols-outlined" aria-hidden="true">person</span>
                <div>
                  <h2>Account details</h2>
                  <p>Your name, contact information and current workspace role.</p>
                </div>
              </div>
              <div class="account-detail-row"><span>Full name</span><strong>{{ details.name }}</strong></div>
              <div class="account-detail-row"><span>Email</span><strong>{{ details.email || 'Not provided' }}</strong></div>
              <div class="account-detail-row"><span>Active role</span><app-badge [variant]="'info'" [label]="role" /></div>
              <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate(accountPath('profile'))">View or edit profile</app-button>
            </app-card>

            <app-card id="settings-security" class="settings-card" [padding]="'default'">
              <div class="section-heading">
                <span class="material-symbols-outlined" aria-hidden="true">lock</span>
                <div>
                  <h2>Password &amp; Security</h2>
                  <p>Manage access to your MediLink account.</p>
                </div>
              </div>
              <p>Use the secure password reset flow to change your sign-in password.</p>
              <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate('/forgot')">Reset password</app-button>
            </app-card>

            @if (role === 'Patient') {
              <app-notification-preferences-card
                id="settings-notifications"
                [preferences]="patientNotificationPreferences()"
                [showHeadingIcon]="true"
              />

              <app-card id="settings-privacy" class="settings-card" [padding]="'default'">
                <div class="section-heading">
                  <span class="material-symbols-outlined" aria-hidden="true">shield_person</span>
                  <div>
                    <h2>Patient privacy &amp; access</h2>
                    <p>Review care access and supported health data exports.</p>
                  </div>
                </div>
                <div class="settings-link-row">
                  <div><strong>Doctor access</strong><small>Review access shared with doctors.</small></div>
                  <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate('/workspace/patient/access')">Manage access</app-button>
                </div>
                <div class="settings-link-row">
                  <div><strong>Limited FHIR exports</strong><small>Download supported health resources.</small></div>
                  <app-button type="button" [variant]="'secondary'" [compact]="true" (clicked)="navigate('/workspace/fhir-exports')">Open FHIR exports</app-button>
                </div>
              </app-card>
            } @else {
              <app-card id="settings-notifications" class="settings-card" [padding]="'default'">
                <div class="section-heading">
                  <span class="material-symbols-outlined" aria-hidden="true">notifications</span>
                  <div>
                    <h2>Notification settings</h2>
                    <p>These preferences are stored in this browser for this role.</p>
                  </div>
                </div>
                <label class="toggle-row">
                  <span><strong>In-app notifications</strong><small>Show account updates while you use MediLink.</small></span>
                  <input type="checkbox" [checked]="browserPreferences().inApp" (change)="setBrowserPreference('inApp', $event)" />
                </label>
                <label class="toggle-row">
                  <span><strong>Email updates</strong><small>Remember your preference for future supported email updates.</small></span>
                  <input type="checkbox" [checked]="browserPreferences().email" (change)="setBrowserPreference('email', $event)" />
                </label>
                <p class="saved-message" role="status">{{ preferencesMessage() }}</p>
              </app-card>
            }

            <app-card id="settings-display" class="settings-card" [padding]="'default'">
              <div class="section-heading">
                <span class="material-symbols-outlined" aria-hidden="true">display_settings</span>
                <div>
                  <h2>Display &amp; Timezone</h2>
                  <p>Choose display preferences saved for this browser.</p>
                </div>
              </div>
              <div class="display-settings-controls">
                <app-select
                  id="account-timezone"
                  label="Timezone"
                  [options]="timezoneOptions"
                  [value]="timezone()"
                  (valueChange)="setTimezone($event)"
                />
                <app-select
                  id="account-density"
                  label="Display density"
                  [options]="densityOptions"
                  [value]="displayDensity()"
                  (valueChange)="setDisplayDensity($event)"
                />
              </div>
              @if (displayMessage()) {
                <p class="saved-message" role="status">{{ displayMessage() }}</p>
              }
            </app-card>
          </div>
        }
      }
    </section>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .account-page { width: 100%; max-width: 70rem; margin: 0 auto; padding: 8px 0 40px; box-sizing: border-box; }
    .profile-layout { display: grid; grid-template-columns: minmax(220px, 260px) minmax(0, 1fr); gap: 16px; align-items: start; }
    .profile-summary-column, .profile-details-column, .settings-layout { display: grid; gap: 16px; min-width: 0; }
    .settings-layout { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; }
    #settings-display { grid-column: 1 / -1; }
    #settings-notifications { margin-top: 0; }
    .display-settings-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
    .settings-card, .organization-card, .state-card { color: #173750; }
    .section-heading { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .section-heading > div { flex: 1; min-width: 0; }
    .section-heading > .material-symbols-outlined { color: #1684b4; font-size: 22px; }
    h2 { margin: 0; color: #173750; font-size: 17px; }
    .section-heading p { margin: 5px 0 0; color: #6b8191; font-size: 13px; line-height: 1.5; }
    .account-detail-row, .settings-link-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid #e9eff3; }
    .account-detail-row > span, .settings-link-row small { color: #6b8191; font-size: 13px; }
    .account-detail-row strong { overflow-wrap: anywhere; text-align: right; }
    .settings-link-row { align-items: flex-start; }
    .settings-link-row > div { display: grid; gap: 4px; }
    .settings-link-row small { line-height: 1.45; }
    .settings-link-row app-button { flex: 0 0 auto; }
    .account-page h2 { letter-spacing: normal; }
    .toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 0; border-top: 1px solid #e9eff3; cursor: pointer; }
    .toggle-row > span { display: grid; gap: 4px; }
    .toggle-row small { color: #6b8191; line-height: 1.45; }
    .toggle-row input { width: 20px; height: 20px; flex: 0 0 auto; accent-color: #1684b4; }
    .saved-message { min-height: 1.25em; color: #557082; font-size: 12px; }
    .error-message { color: #b42318; }
    @media (max-width: 760px) { .profile-layout, .settings-layout { grid-template-columns: minmax(0, 1fr); } #settings-display { grid-column: auto; } .display-settings-controls { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 420px) { .account-page { padding: 0 0 24px; } .account-detail-row, .settings-link-row { align-items: flex-start; flex-direction: column; } .account-detail-row strong { text-align: left; } }
  `],
})
export class WorkspaceAccountPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly organizationContext = inject(ActiveOrganizationService);
  private readonly organizations = inject(OrganizationsService);

  readonly role: ActiveRole = this.roles.activeRole();
  readonly profile = signal<AccountProfile | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly saveError = signal('');
  readonly patientEmergencyContact = signal<EmergencyContact>({ name: '', phone: '' });
  readonly patientNotificationPreferences = signal<NotificationPreferences>({
    medication_in_app: false,
    vaccination_in_app: false,
  });
  readonly organizationNames = signal<Record<string, string>>({});
  readonly browserPreferences = signal<BrowserNotificationPreferences>({ ...DEFAULT_BROWSER_PREFERENCES });
  readonly preferencesMessage = signal('Changes are saved on this device.');
  readonly timezone = signal('Use device timezone');
  readonly displayDensity = signal('comfortable');
  readonly displayMessage = signal('');
  readonly timezones = ['Use device timezone', 'UTC', 'Asia/Colombo', 'Europe/London', 'America/New_York'];
  readonly timezoneOptions: SelectOption[] = this.timezones.map((zone) => ({ value: zone, label: zone }));
  readonly densityOptions: SelectOption[] = [
    { value: 'comfortable', label: 'Comfortable' },
    { value: 'compact', label: 'Compact' },
  ];
  isEditing = false;

  readonly organizationName = computed(() => {
    const organizationId = this.organizationContext.activeOrganizationId();
    if (!organizationId) return 'No active organization selected';
    return this.organizationNames()[organizationId] ?? 'Organization details are loading';
  });

  constructor() {
    this.restoreBrowserPreferences();
  }

  ngOnInit(): void {
    void this.loadProfile();
  }

  get page(): 'profile' | 'settings' {
    return this.router.url.split(/[?#]/)[0].endsWith('/settings') ? 'settings' : 'profile';
  }

  get title(): string {
    return this.page === 'profile' ? 'My profile' : 'Settings';
  }

  accountPath(page: 'profile' | 'settings'): string {
    const basePath = this.role === 'Super Admin' ? '/super-admin' : '/workspace';
    return `${basePath}/${page}`;
  }

  get subtitle(): string {
    return this.page === 'profile'
      ? 'Your personal and contact information.'
      : 'Manage account details, security and display preferences.';
  }

  get isProfessional(): boolean {
    return PROFESSIONAL_ROLES.includes(this.role);
  }

  navigate(path: string): void {
    void this.router.navigateByUrl(path);
  }

  async loadProfile(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const response = await this.auth.getOwnProfile();
      this.profile.set({
        name: response.user.display_name || this.role,
        email: response.user.email ?? '',
        phone: response.user.phone ?? '',
      });
      this.organizationContext.setAccountMemberships(response.user.id, response.memberships ?? []);
      const memberships = this.organizationContext.availableMemberships();
      if (memberships.length === 1 && !this.organizationContext.activeOrganizationId()) {
        this.organizationContext.selectOrganization(memberships[0].organization_id);
      }
      this.patientEmergencyContact.set({
        name: response.patient_profile?.emergency_contact_name ?? '',
        phone: response.patient_profile?.emergency_contact_phone ?? '',
      });
      this.patientNotificationPreferences.set({
        medication_in_app: response.patient_profile?.notification_preferences?.['medication_in_app'] ?? false,
        vaccination_in_app: response.patient_profile?.notification_preferences?.['vaccination_in_app'] ?? false,
      });
      if (this.isProfessional) void this.loadOrganizationNames();
    } catch {
      this.loadError.set('Your account could not be loaded. Check your connection and try again.');
    } finally {
      this.loading.set(false);
    }
  }

  editProfile(): void {
    this.isEditing = true;
  }

  cancelEdit(): void {
    if (this.saving()) return;
    this.saveError.set('');
    this.isEditing = false;
  }

  async saveProfile(updated: AccountProfile): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set('');
    try {
      const response = await this.auth.updateOwnAccount({ name: updated.name, phone: updated.phone });
      this.profile.set({
        name: response.user.display_name || this.role,
        email: response.user.email ?? '',
        phone: response.user.phone ?? '',
      });
      this.isEditing = false;
    } catch {
      this.saveError.set('Your changes could not be saved. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }

  setBrowserPreference(key: keyof BrowserNotificationPreferences, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.browserPreferences.update((preferences) => ({ ...preferences, [key]: checked }));
    this.persistBrowserPreferences();
    this.preferencesMessage.set('Saved on this device.');
  }

  setTimezone(value: string): void {
    this.timezone.set(value);
    this.persistAccountPreference('timezone', this.timezone());
    this.displayMessage.set('Timezone preference saved on this device.');
  }

  setDisplayDensity(value: string): void {
    this.displayDensity.set(value);
    this.persistAccountPreference('display-density', this.displayDensity());
    this.displayMessage.set('Display preference saved on this device.');
  }

  private async loadOrganizationNames(): Promise<void> {
    try {
      const organizations = await this.organizations.listPublicOrganizations();
      this.organizationNames.set(
        Object.fromEntries(organizations.map((organization) => [organization.id, organization.name])),
      );
    } catch {
      this.organizationNames.set({});
    }
  }

  private get accountPreferenceKey(): string {
    return `medilink.account-preferences.${this.roles.activeAccountId() ?? 'account'}.${this.role}`;
  }

  private restoreBrowserPreferences(): void {
    try {
      const saved = localStorage.getItem(this.accountPreferenceKey);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<BrowserNotificationPreferences> & {
        notifications?: Partial<BrowserNotificationPreferences>;
        timezone?: string;
        'display-density'?: string;
      };
      const notificationPreferences = parsed.notifications ?? parsed;
      this.browserPreferences.set({
        inApp: typeof notificationPreferences.inApp === 'boolean'
          ? notificationPreferences.inApp
          : DEFAULT_BROWSER_PREFERENCES.inApp,
        email: typeof notificationPreferences.email === 'boolean'
          ? notificationPreferences.email
          : DEFAULT_BROWSER_PREFERENCES.email,
      });
      if (parsed.timezone && this.timezones.includes(parsed.timezone)) this.timezone.set(parsed.timezone);
      if (parsed['display-density'] === 'compact' || parsed['display-density'] === 'comfortable') {
        this.displayDensity.set(parsed['display-density']);
      }
    } catch {
      // Preferences remain available with their defaults when browser storage is unavailable.
    }
  }

  private persistBrowserPreferences(): void {
    this.persistAccountPreference('notifications', this.browserPreferences());
  }

  private persistAccountPreference(key: string, value: unknown): void {
    try {
      const saved = JSON.parse(localStorage.getItem(this.accountPreferenceKey) ?? '{}') as Record<string, unknown>;
      localStorage.setItem(this.accountPreferenceKey, JSON.stringify({ ...saved, [key]: value }));
    } catch {
      // Keep the current preference in memory if browser storage is unavailable.
    }
  }
}
