import { AppButton } from '../../../../../../shared/components/button/button';
import { AppCard } from '../../../../../../shared/components/card/card';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  inject,
  output,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  DoctorIdentity,
  DoctorIdentityService,
} from '../../../../../doctor-identity/doctor-identity.service';
import { QrCameraScanner } from '../../../../../doctor-identity/qr-camera-scanner';
import {
  AccessGrantsApiService,
  GrantCategory,
} from '../../../patient-doctor-access/access-grants-api.service';

type ReviewStatus = 'empty' | 'loading' | 'ready' | 'error';
type GrantDuration = '24h' | '7d' | '30d';

const DOCTOR_REFERENCE_MAX_LENGTH = 256;

@Component({
  selector: 'app-patient-qr-grant-modal',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AppButton, AppCard],
  templateUrl: './patient-qr-grant-modal.html',
  styleUrl: './patient-qr-grant-modal.scss',
})
export class PatientQrGrantModal implements AfterViewInit, OnDestroy {
  private readonly formBuilder = inject(FormBuilder);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly doctorIdentity = inject(DoctorIdentityService);
  private readonly accessApi = inject(AccessGrantsApiService);

  readonly closed = output<void>();

  @ViewChild('cameraVideo', { static: true }) cameraVideo!: ElementRef<HTMLVideoElement>;

  readonly scanner = new QrCameraScanner();
  readonly inputMode = signal<'scan' | 'manual'>('scan');
  readonly cameraStatus = this.scanner.status;
  readonly cameraMessage = this.scanner.message;
  readonly reviewStatus = signal<ReviewStatus>('empty');
  readonly reviewMessage = signal('');
  readonly enteredCode = signal('');
  readonly resolvedDoctor = signal<DoctorIdentity | null>(null);
  readonly grantError = signal('');
  readonly grantInProgress = signal(false);
  readonly grantSuccess = signal(false);

  readonly codeForm = this.formBuilder.nonNullable.group({
    doctorCode: ['', [Validators.required, Validators.maxLength(DOCTOR_REFERENCE_MAX_LENGTH)]],
  });

  readonly grantCategories: ReadonlyArray<{ code: GrantCategory; label: string }> = [
    { code: 'history_allergies', label: 'Medical history and allergies' },
    { code: 'prescriptions', label: 'Prescriptions' },
    { code: 'reports', label: 'Laboratory reports' },
    { code: 'measurements_vaccinations', label: 'Measurements and vaccinations' },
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

  private reviewRequestId = 0;
  private destroyed = false;

  ngAfterViewInit(): void {
    void this.startCamera();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.reviewRequestId++;
    this.scanner.destroy(this.cameraVideo?.nativeElement);
  }

  get selectedCategories(): GrantCategory[] {
    const values = this.grantForm.getRawValue();
    return this.grantCategories.filter((c) => values[c.code]).map((c) => c.code);
  }

  get allCategoriesSelected(): boolean {
    return this.selectedCategories.length === this.grantCategories.length;
  }

  get durationLabel(): string {
    const map: Record<GrantDuration, string> = {
      '24h': '24 hours',
      '7d': '7 days',
      '30d': '30 days',
    };
    return map[this.grantForm.controls.duration.value];
  }

  switchMode(mode: 'scan' | 'manual'): void {
    this.inputMode.set(mode);
    if (this.reviewStatus() === 'error') {
      this.reviewStatus.set('empty');
      this.reviewMessage.set('');
    }
    if (mode === 'scan' && !this.resolvedDoctor()) {
      void this.startCamera();
    } else if (mode === 'manual') {
      this.stopCamera();
    }
  }

  async startCamera(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || this.destroyed) return;
    await this.scanner.start(this.cameraVideo?.nativeElement, (reference) => {
      this.codeForm.controls.doctorCode.setValue(reference);
      void this.verifyReference(reference);
    });
  }

  stopCamera(): void {
    this.scanner.stop(this.cameraVideo?.nativeElement);
  }

  submitManualCode(): void {
    const code = this.codeForm.controls.doctorCode.value.trim();
    if (!code || code.length > DOCTOR_REFERENCE_MAX_LENGTH) {
      this.codeForm.controls.doctorCode.markAsTouched();
      return;
    }
    void this.verifyReference(code);
  }

  async verifyReference(code: string): Promise<void> {
    const requestId = ++this.reviewRequestId;
    this.enteredCode.set(code);
    this.reviewStatus.set('loading');
    this.reviewMessage.set('Verifying doctor identity...');
    this.resolvedDoctor.set(null);
    this.grantError.set('');

    try {
      const identity = await this.doctorIdentity.resolve(code);
      if (this.destroyed || this.reviewRequestId !== requestId) return;
      this.resolvedDoctor.set(identity);
      this.reviewStatus.set('ready');
      this.reviewMessage.set('');
      this.stopCamera();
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
                : 'Unable to verify doctor identity. Check your connection and try again.',
      );
    }
  }

  changeDoctor(): void {
    this.reviewRequestId++;
    this.resolvedDoctor.set(null);
    this.enteredCode.set('');
    this.reviewStatus.set('empty');
    this.reviewMessage.set('');
    this.grantError.set('');
    this.grantSuccess.set(false);
    if (this.inputMode() === 'scan') {
      void this.startCamera();
    }
  }

  toggleAllCategories(): void {
    const next = !this.allCategoriesSelected;
    this.grantForm.patchValue({
      history_allergies: next,
      prescriptions: next,
      reports: next,
      measurements_vaccinations: next,
      medication_logs: next,
    });
    this.grantError.set('');
  }

  async submitGrant(): Promise<void> {
    const doctor = this.resolvedDoctor();
    if (!doctor || doctor.verification_status !== 'approved' || this.grantInProgress()) return;

    this.grantError.set('');
    const categories = this.selectedCategories;
    if (categories.length === 0) {
      this.grantError.set('Select at least one record category to share.');
      return;
    }

    const values = this.grantForm.getRawValue();
    if (!values.confirmed) {
      this.grantError.set('Confirm that you want to grant access to this doctor.');
      return;
    }

    const durationHours: Record<GrantDuration, 24 | 168 | 720> = {
      '24h': 24,
      '7d': 168,
      '30d': 720,
    };

    this.grantInProgress.set(true);
    try {
      await this.accessApi.create({
        doctor_reference: this.enteredCode(),
        organization_id: doctor.organization_id ?? null,
        categories,
        duration_hours: durationHours[values.duration],
        allow_consultation: values.allowConsultation,
      });
      this.grantSuccess.set(true);
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) {
          this.grantError.set('Your session has expired. Sign in again and retry.');
        } else if (error.status === 403) {
          this.grantError.set('Your account is not allowed to perform this action.');
        } else if (error.status === 404) {
          this.grantError.set('The doctor could not be found.');
        } else if (error.status === 409) {
          this.grantError.set('An active grant already exists or could not be updated.');
        } else {
          this.grantError.set(
            error.error?.message ?? 'The access grant could not be saved. Try again.',
          );
        }
      } else {
        this.grantError.set('The access grant could not be saved. Try again.');
      }
    } finally {
      this.grantInProgress.set(false);
    }
  }

  close(): void {
    this.stopCamera();
    this.closed.emit();
  }
}
