import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import {
  Component,
  computed,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AccessGrant,
  AccessGrantsApiService,
  DoctorIdentity,
  GrantCategory,
} from './access-grants-api.service';
import { DoctorIdentityService } from '../../../doctor-identity/doctor-identity.service';
import { QrCameraScanner } from '../../../doctor-identity/qr-camera-scanner';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppTabs } from '../../../../shared/components/tabs/tabs';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { UiState } from '../../../../shared/components/ui-state/ui-state';

type ReviewStatus = 'empty' | 'loading' | 'ready' | 'error';
const DOCTOR_REFERENCE_MAX_LENGTH = 256;
type GrantCategoryCode = GrantCategory;

type GrantDuration = '24h' | '7d' | '30d';
type GrantStatus = 'active' | 'expired' | 'revoked';

import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-patient-doctor-access',
  standalone: true,
  imports: [ShortReferencePipe, DatePipe, ReactiveFormsModule, PageHeader, AppButton, AppCard, AppBadge, AppTabs, AppPagination, AppSelect, UiState],
  templateUrl: './patient-doctor-access.html',
  styleUrl: './patient-doctor-access.scss',
})
export class PatientDoctorAccess implements OnDestroy {
  private readonly formBuilder = inject(FormBuilder);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly accessApi = inject(AccessGrantsApiService);
  private readonly doctorIdentity = inject(DoctorIdentityService);

  @ViewChild('cameraVideo') cameraVideo?: ElementRef<HTMLVideoElement>;

  readonly codeForm = this.formBuilder.nonNullable.group({
    doctorCode: ['', [Validators.required, Validators.maxLength(DOCTOR_REFERENCE_MAX_LENGTH)]],
  });

  readonly grantCategories: ReadonlyArray<{
    code: GrantCategoryCode;
    label: string;
  }> = [
    { code: 'history_allergies', label: 'Medical history and allergies' },
    { code: 'prescriptions', label: 'Prescriptions' },
    { code: 'reports', label: 'Laboratory reports' },
    {
      code: 'measurements_vaccinations',
      label: 'Measurements and vaccinations',
    },
    { code: 'medication_logs', label: 'Medication logs' },
  ];

  readonly grantForm = this.formBuilder.nonNullable.group({
    history_allergies: false,
    prescriptions: false,
    reports: false,
    measurements_vaccinations: false,
    medication_logs: false,
    duration: this.formBuilder.nonNullable.control<GrantDuration>('24h'),
    allowConsultation: false,
    confirmed: [false, Validators.requiredTrue],
  });

  onGrantChoiceChanged(event: Event): void {
    const input = event.target as HTMLInputElement;

    if (input.getAttribute('formControlName') === 'confirmed') {
      this.grantError.set('');
      this.grantSummary.set(null);
      return;
    }

    this.clearGrantReview();
  }

  get selectedGrantCategories(): GrantCategoryCode[] {
    const values = this.grantForm.getRawValue();

    return this.grantCategories
      .filter((category) => values[category.code])
      .map((category) => category.code);
  }

  readonly pendingRevokeId = signal<string | null>(null);
  readonly revokeMessage = signal('');
  readonly revokeReason = signal('');
  readonly revokeError = signal('');
  readonly revokeInProgress = signal(false);

  requestRevoke(id: string): void {
    if (this.grantsView() !== 'ready') return;

    const grant = this.grants().find((item) => item.grant.id === id);

    if (!grant || grant.grant.status !== 'active') return;

    this.revokeMessage.set('');
    this.revokeError.set('');
    this.revokeReason.set('');
    this.pendingRevokeId.set(id);
  }

  readonly isActiveGrant = (item: AccessGrant): boolean => this.grantStatus(item) === 'active';

  cancelRevoke(): void {
    this.pendingRevokeId.set(null);
  }

  async confirmRevoke(id: string): Promise<void> {
    if (this.grantsView() !== 'ready' || this.pendingRevokeId() !== id || this.revokeInProgress())
      return;
    const reason = this.revokeReason().trim();
    if (!reason) {
      this.revokeError.set('Enter a reason to revoke this access grant.');
      return;
    }
    this.revokeInProgress.set(true);
    this.revokeError.set('');
    try {
      await this.accessApi.revoke(id, reason);
      this.pendingRevokeId.set(null);
      this.revokeMessage.set('Access was revoked successfully.');
      await this.loadGrants();
    } catch (error) {
      this.revokeError.set(this.errorMessage(error, 'The grant could not be revoked. Try again.'));
    } finally {
      this.revokeInProgress.set(false);
    }
  }

  readonly grantsView = signal<'loading' | 'ready' | 'error'>('loading');
  readonly grants = signal<AccessGrant[]>([]);
  readonly activeTab = signal<'grants' | 'grant'>('grant');
  readonly grantSearch = signal('');
  readonly grantStatusFilter = signal('all');
  readonly grantPage = signal(1);
  readonly grantPageSize = 10;
  readonly grantFilterOptions: SelectOption[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'expired', label: 'Expired' },
    { value: 'revoked', label: 'Revoked' },
  ];
  readonly accessTabs = [
    { id: 'grants', label: 'Active & Past Grants' },
    { id: 'grant', label: 'Grant Doctor Access' },
  ];
  readonly filteredGrants = computed(() => {
    const query = this.grantSearch().trim().toLocaleLowerCase();
    return this.grants().filter((item) => {
      const status = this.grantStatus(item);
      const searchable = `${this.grantDoctor(item)} ${item.grant.professional_user_id} ${item.grant.organization_id ?? ''}`.toLocaleLowerCase();
      return (this.grantStatusFilter() === 'all' || status === this.grantStatusFilter()) &&
        (!query || searchable.includes(query));
    });
  });
  readonly grantPages = computed(() => Math.max(1, Math.ceil(this.filteredGrants().length / this.grantPageSize)));
  readonly visibleGrants = computed(() => {
    const start = (Math.min(this.grantPage(), this.grantPages()) - 1) * this.grantPageSize;
    return this.filteredGrants().slice(start, start + this.grantPageSize);
  });
  readonly grantsError = signal('');
  readonly grantInProgress = signal(false);
  readonly grantSuccess = signal('');
  readonly grantCreateError = signal('');

  readonly grantError = signal('');

  readonly grantSummary = signal<{
    reference: string;
    categories: string[];
    duration: string;
    allowConsultation: boolean;
  } | null>(null);

  reviewGrantChoices(): void {
    this.grantError.set('');
    this.grantSummary.set(null);
    this.grantForm.markAllAsTouched();

    const reference = this.enteredCode();

    if (
      this.reviewStatus() !== 'ready' ||
      !this.resolvedDoctor() ||
      this.resolvedDoctor()?.verification_status !== 'approved' ||
      !reference ||
      this.codeForm.controls.doctorCode.value.trim() !== reference
    ) {
      this.grantError.set('Review the current doctor reference before reviewing access choices.');
      return;
    }

    const categories = this.selectedGrantCategories;

    if (categories.length === 0) {
      this.grantError.set('Select at least one record category.');
      return;
    }

    const values = this.grantForm.getRawValue();

    const durationLabels: Record<GrantDuration, string> = {
      '24h': '24 hours',
      '7d': '7 days',
      '30d': '30 days',
    };

    if (!Object.hasOwn(durationLabels, values.duration)) {
      this.grantError.set('Choose a valid access duration.');
      return;
    }

    if (!values.confirmed) {
      this.grantError.set('Confirm that you have reviewed your choices.');
      return;
    }

    this.grantSummary.set({
      reference,
      categories: this.grantCategories
        .filter((category) => categories.includes(category.code))
        .map((category) => category.label),
      duration: durationLabels[values.duration],
      allowConsultation: values.allowConsultation,
    });
    this.grantCreateError.set('');
  }

  async createGrant(): Promise<void> {
    const doctor = this.resolvedDoctor();
    if (
      !doctor ||
      !this.grantSummary() ||
      !this.grantForm.controls.confirmed.value ||
      this.grantInProgress()
    )
      return;
    this.grantInProgress.set(true);
    this.grantCreateError.set('');
    this.grantSuccess.set('');
    const durationHours: Record<GrantDuration, 24 | 168 | 720> = {
      '24h': 24,
      '7d': 168,
      '30d': 720,
    };
    try {
      await this.accessApi.create({
        doctor_reference: this.enteredCode(),
        organization_id: doctor.organization_id ?? null,
        categories: this.selectedGrantCategories,
        duration_hours: durationHours[this.grantForm.controls.duration.value],
        allow_consultation: this.grantForm.controls.allowConsultation.value,
      });
      this.grantSuccess.set('Doctor access was granted successfully.');
      this.grantSummary.set(null);
      this.grantForm.reset({
        history_allergies: false,
        prescriptions: false,
        reports: false,
        measurements_vaccinations: false,
        medication_logs: false,
        duration: '24h',
        allowConsultation: false,
        confirmed: false,
      });
      await this.loadGrants();
    } catch (error) {
      this.grantCreateError.set(
        this.errorMessage(error, 'The access grant could not be saved. Try again.'),
      );
    } finally {
      this.grantInProgress.set(false);
    }
  }

  async loadGrants(): Promise<void> {
    this.grantsView.set('loading');
    this.grantsError.set('');
    try {
      const all: AccessGrant[] = [];
      let page = 1;
      let total = 0;
      do {
        const response = await this.accessApi.list(page++);
        all.push(...response.items);
        total = response.total;
        if (!response.items.length) break;
      } while (all.length < total);
      this.grants.set(all);
      this.grantsView.set('ready');
    } catch (error) {
      this.grantsError.set(this.errorMessage(error, 'Access grants could not be loaded.'));
      this.grantsView.set('error');
    }
  }

  grantStatus(item: AccessGrant): GrantStatus {
    return item.grant.status;
  }
  categoryLabel(code: GrantCategory): string {
    return this.grantCategories.find((item) => item.code === code)?.label ?? code;
  }
  grantDoctor(item: AccessGrant): string {
    if (item.doctor_display_name) return item.doctor_display_name;
    const doctor = this.resolvedDoctor();
    return doctor?.user_id === item.grant.professional_user_id
      ? doctor.display_name
      : `Doctor #${item.grant.professional_user_id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}`;
  }
  private errorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401) return 'Your session has expired. Sign in again and retry.';
    if (error.status === 403) return 'Your account is not allowed to perform this action.';
    if (error.status === 404) return 'The doctor or access grant could not be found.';
    if (error.status === 409)
      return 'This access grant is no longer active. Refresh the list and retry.';
    if (!error.status || error.status >= 500)
      return 'The service is unavailable. Check your connection and retry.';
    return error.error?.message ?? fallback;
  }

  clearGrantReview(): void {
    this.grantError.set('');
    this.grantSummary.set(null);
    this.grantForm.controls.confirmed.setValue(false);
  }

  // Signal-based UI state.
  private readonly scanner = new QrCameraScanner();
  readonly cameraStatus = this.scanner.status;
  readonly reviewStatus = signal<ReviewStatus>('empty');
  readonly cameraMessage = this.scanner.message;
  readonly reviewMessage = signal('');
  readonly enteredCode = signal('');
  readonly cameraStartInProgress = this.scanner.starting;

  readonly resolvedDoctor = signal<DoctorIdentity | null>(null);
  private reviewRequestId = 0;

  private destroyed = false;

  constructor() {
    void this.loadGrants();
  }

  async startCamera(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || this.destroyed) return;
    this.reviewMessage.set('');
    await this.scanner.start(this.cameraVideo?.nativeElement, (reference) => {
      this.codeForm.controls.doctorCode.setValue(reference);
      this.onReferenceInput();
      this.reviewCode();
    });
  }

  stopCamera(): void {
    this.scanner.stop(this.cameraVideo?.nativeElement);
  }

  reviewCode(): void {
    this.clearGrantReview();
    const requestId = ++this.reviewRequestId;
    const code = this.codeForm.controls.doctorCode.value.trim();

    if (!code) {
      this.codeForm.controls.doctorCode.markAsTouched();
      this.enteredCode.set('');
      this.reviewStatus.set('error');
      this.reviewMessage.set('Please enter a doctor QR reference.');
      return;
    }

    if (code.length > DOCTOR_REFERENCE_MAX_LENGTH) {
      this.codeForm.controls.doctorCode.markAsTouched();
      this.enteredCode.set('');
      this.resolvedDoctor.set(null);
      this.reviewStatus.set('error');
      this.reviewMessage.set('Doctor QR references must not exceed 256 characters.');
      return;
    }

    this.enteredCode.set(code);
    this.reviewStatus.set('loading');
    this.reviewMessage.set('Verifying the current doctor identity with the server...');
    this.resolvedDoctor.set(null);
    void this.resolveCode(code, requestId);
  }

  onReferenceInput(): void {
    this.clearGrantReview();
    this.reviewRequestId++;
    if (this.enteredCode()) {
      this.enteredCode.set('');
      this.resolvedDoctor.set(null);
      this.reviewStatus.set('empty');
      this.reviewMessage.set('');
    }
  }

  private async resolveCode(code: string, requestId: number): Promise<void> {
    try {
      const identity = await this.doctorIdentity.resolve(code);
      if (this.destroyed || this.reviewRequestId !== requestId) return;
      this.resolvedDoctor.set(identity);
      this.reviewStatus.set('ready');
      this.reviewMessage.set(
        'Doctor identity was returned by the server. Review it before making any access decision.',
      );
    } catch (error) {
      if (this.destroyed || this.reviewRequestId !== requestId) return;
      this.resolvedDoctor.set(null);
      this.reviewStatus.set('error');
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.reviewMessage.set(
        status === 404
          ? 'This doctor reference was not found or is no longer active.'
          : status === 403
            ? 'Your account is not allowed to verify doctor references.'
            : status === 401
              ? 'Please sign in again to verify this doctor.'
              : status === 422
                ? 'Doctor QR references must not exceed 256 characters.'
                : 'The doctor identity service is unavailable. Check your connection and try again.',
      );
    }
  }

  clearCode(): void {
    this.reviewRequestId++;
    this.clearGrantReview();

    this.stopCamera();

    this.codeForm.reset({ doctorCode: '' });
    this.enteredCode.set('');
    this.resolvedDoctor.set(null);
    this.reviewMessage.set('');
    this.cameraMessage.set('');
    this.reviewStatus.set('empty');
    this.cameraStatus.set('idle');
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.reviewRequestId++;

    this.scanner.destroy(this.cameraVideo?.nativeElement);
  }
}
