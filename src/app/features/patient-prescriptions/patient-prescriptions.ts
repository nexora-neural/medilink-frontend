import { AppBadge } from '../../shared/components/badge/badge';
import { AppTabs } from '../../shared/components/tabs/tabs';
import { AppSelect, SelectOption } from '../../shared/components/select/app-select';
import { AppDatePicker } from '../../shared/components/date-picker/date-picker';
import { AppPagination } from '../../shared/components/pagination/app-pagination';
import { AppButton } from '../../shared/components/button/button';
import { AppCard } from '../../shared/components/card/card';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  PendingTasks,
  signal,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { DocumentUpload } from '../../shared/components/document-upload/document-upload';
import { UiState } from '../../shared/components/ui-state/ui-state';
import {
  PatientPrescriptionsStore,
  SaveAttempt,
  PatientPrescription,
  PrescriptionOcrJob,
  PrescriptionQuantityUnit,
  PrescriptionDraft,
} from './patient-prescriptions.store';
import { PrescriptionDetailResponse } from '../prescriptions/models/prescription-api.model';

type PrescriptionView =
  | 'list'
  | 'intake'
  | 'ocr-upload'
  | 'ocr-processing'
  | 'ocr-review'
  | 'ocr-error'
  | 'form'
  | 'review'
  | 'detail';

const requiredText = [Validators.required, Validators.pattern(/\S/)];
const MAX_INSTRUCTIONS_LENGTH = 2000;
const PATIENT_PRESCRIPTIONS_PATH = '/workspace/patient/prescriptions';
const medicine = () =>
  new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(160)],
    }),
    strength: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(100)],
    }),
    dose: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(200)],
    }),
    frequency: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(200)],
    }),
    instructions: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(MAX_INSTRUCTIONS_LENGTH)],
    }),
    route: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(100)],
    }),
    durationDays: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^[1-9]\d*$/), Validators.maxLength(4)],
    }),
    quantity: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^[1-9]\d*(?:\.\d{1,3})?$/), Validators.maxLength(12)],
    }),
    quantityUnit: new FormControl<'' | PrescriptionQuantityUnit>('', { nonNullable: true }),
    isPrn: new FormControl(false, { nonNullable: true }),
  });
const prescriptionTypes: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

@Component({
  selector: 'app-patient-prescriptions',
  imports: [FormsModule, ReactiveFormsModule, RouterLink, DocumentUpload, UiState, AppButton, AppCard, PageHeader, AppBadge, AppTabs, AppSelect, AppDatePicker, AppPagination],
  templateUrl: './patient-prescriptions.html',
  styleUrl: './patient-prescriptions.scss',
})
export class PatientPrescriptions implements OnInit, OnDestroy {
  readonly maxOcrAttempts = 3;
  jobStatusLabel(status: string): string {
    return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  readonly maxInstructionsLength = MAX_INSTRUCTIONS_LENGTH;
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private originalObjectUrl = '';
  private readonly store = inject(PatientPrescriptionsStore);

  statusLabel(status: string): string {
    return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tasks = inject(PendingTasks);
  private attempt: SaveAttempt = {};
  readonly records = signal<PatientPrescription[]>([]);
  readonly doctorRecords = signal<PrescriptionDetailResponse[]>([]);
  readonly activeTab = signal<'doctor' | 'patient'>('patient');
  readonly doctorSearch = signal('');
  readonly doctorStatus = signal('all');
  readonly doctorDate = signal('');
  readonly doctorPage = signal(1);
  readonly doctorPageSize = 10;
  readonly doctorStatusOptions: SelectOption[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'completed', label: 'Completed' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'discontinued', label: 'Discontinued' },
  ];
  readonly filteredDoctorRecords = computed(() => {
    const query = this.doctorSearch().trim().toLocaleLowerCase();
    return this.doctorRecords().filter((record) => {
      const status = record.prescription.status.toLocaleLowerCase();
      const issueDate = (record.prescription.issued_at ?? record.prescription.created_at).slice(0, 10);
      const medicineText = record.items.map((item) => [item.medicine_name_snapshot, item.strength, item.dose_text].filter(Boolean).join(' ')).join(' ').toLocaleLowerCase();
      return (!query || medicineText.includes(query)) &&
        (this.doctorStatus() === 'all' || status === this.doctorStatus()) &&
        (!this.doctorDate() || issueDate === this.doctorDate());
    });
  });
  readonly doctorPages = computed(() => Math.max(1, Math.ceil(this.filteredDoctorRecords().length / this.doctorPageSize)));
  readonly pagedDoctorRecords = computed(() => {
    const page = Math.min(this.doctorPage(), this.doctorPages());
    const start = (page - 1) * this.doctorPageSize;
    return this.filteredDoctorRecords().slice(start, start + this.doctorPageSize);
  });
  readonly prescriptionTabs = computed(() => [
    { id: 'doctor', label: `Doctor Prescriptions (${this.doctorRecords().length})` },
    { id: 'patient', label: `Added by Me (${this.records().length})` },
  ]);
  readonly ocrJobs = signal<PrescriptionOcrJob[]>([]);
  readonly ocrJobsError = signal('');
  readonly activeOcrJob = signal<PrescriptionOcrJob | null>(null);
  readonly ocrHasSuggestions = signal(false);
  readonly state = signal<'loading' | 'ready' | 'denied' | 'error'>('loading');
  readonly view = signal<PrescriptionView>('list');
  readonly selected = signal<PatientPrescription | null>(null);
  readonly files = signal<File[]>([]);
  readonly originalImageUrl = signal('');
  readonly originalPdfUrl = signal<SafeResourceUrl | null>(null);
  readonly originalFileType = signal('');
  readonly entrySource = signal<'manual' | 'ocr'>('manual');
  readonly ocrInProgress = signal(false);
  readonly ocrError = signal('');
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly quantityUnits: PrescriptionQuantityUnit[] = ['tablet', 'capsule', 'mL'];
  readonly quantityUnitOptions: SelectOption[] = [
    { value: '', label: 'Not specified' },
    { value: 'tablet', label: 'Tablet' },
    { value: 'capsule', label: 'Capsule' },
    { value: 'mL', label: 'mL' },
  ];
  private ocrGeneration = 0;
  private loadGeneration = 0;
  private destroyed = false;
  private ocrSaveUncertain = false;
  private routerEventsSubscription?: Subscription;
  readonly today = (() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  })();
  readonly form = new FormGroup({
    prescribedOn: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) => {
          const value = control.value as string;
          return value &&
            (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
              Number.isNaN(Date.parse(value)) ||
              new Date(value).toISOString().slice(0, 10) !== value ||
              (this.entrySource() !== 'ocr' && value > this.today))
            ? { date: true }
            : null;
        },
      ],
    }),
    prescriber: new FormControl('', {
      nonNullable: true,
      validators: [...requiredText, Validators.maxLength(160)],
    }),
    endsOn: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl(false, {
      nonNullable: true,
      validators: [Validators.requiredTrue],
    }),
  });
  readonly medicines = [medicine()];
  endsOnInvalid(): boolean {
    const startsOn = this.form.controls.prescribedOn.value;
    const endsOn = this.form.controls.endsOn.value;
    return (
      !!endsOn &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(endsOn) ||
        Number.isNaN(Date.parse(endsOn)) ||
        new Date(endsOn).toISOString().slice(0, 10) !== endsOn ||
        (!!startsOn && endsOn < startsOn))
    );
  }
  get valid(): boolean {
    return (
      this.form.valid &&
      !this.endsOnInvalid() &&
      this.files().length <= 1 &&
      this.medicines.every((group) => group.valid)
    );
  }
  ngOnInit(): void {
    this.routerEventsSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        const activeJob = this.activeOcrJob();
        if (
          event.urlAfterRedirects.split(/[?#]/)[0] === PATIENT_PRESCRIPTIONS_PATH &&
          this.view() === 'ocr-error' &&
          activeJob?.status === 'failed' &&
          activeJob.attempt_count >= this.maxOcrAttempts
        ) {
          this.returnToList();
        }
      });
    void this.load();
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    this.routerEventsSubscription?.unsubscribe();
    this.ocrGeneration++;
    this.loadGeneration++;
    this.releaseOriginalPreview();
  }

  returnToList(): void {
    if (this.saving()) return;
    this.ocrGeneration++;
    this.resetEntry();
    this.navigate('list');
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.loadGeneration;
    const finish = this.tasks.add();
    this.records.set([]);
    this.doctorRecords.set([]);
    this.ocrJobs.set([]);
    this.ocrJobsError.set('');
    this.state.set('loading');
    try {
      const [records, doctorRecords, jobs] = await Promise.allSettled([
        this.store.list(),
        this.store.listDoctorIssued?.() ?? Promise.resolve([]),
        this.store.listOcrJobs(),
      ]);
      if (generation !== this.loadGeneration || this.destroyed) return;
      if (doctorRecords.status === 'fulfilled') {
        this.doctorRecords.set(doctorRecords.value);
      }
      if (records.status === 'fulfilled') {
        this.records.set(records.value);
        if (
          records.value.length === 0 &&
          doctorRecords.status === 'fulfilled' &&
          doctorRecords.value.length > 0
        ) {
          this.activeTab.set('doctor');
        }
        this.state.set('ready');
      } else {
        this.state.set(
          this.isDenied(records.reason) ||
            (jobs.status === 'rejected' && this.isDenied(jobs.reason))
            ? 'denied'
            : 'error',
        );
      }
      if (jobs.status === 'fulfilled') {
        this.ocrJobs.set(jobs.value);
      } else {
        this.ocrJobsError.set(
          'Saved OCR jobs could not be loaded. Retry to check their latest status.',
        );
      }
    } finally {
      finish();
    }
  }
  setActiveTab(tab: 'doctor' | 'patient'): void {
    this.activeTab.set(tab);
  }

  resetDoctorFilters(): void {
    this.doctorSearch.set('');
    this.doctorStatus.set('all');
    this.doctorDate.set('');
    this.doctorPage.set(1);
  }

  formatPrescriptionDate(value: string): string {
    const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
  }

  doctorMedicinesSummary(record: PrescriptionDetailResponse): string {
    if (!record.items.length) return 'No medicine items listed';
    return record.items
      .map((item) =>
        [item.medicine_name_snapshot, item.strength, item.dose_text].filter(Boolean).join(' · '),
      )
      .join(', ');
  }

  private navigate(view: PrescriptionView): void {
    if (view !== 'ocr-processing') this.ocrGeneration++;
    this.view.set(view);
    // Wait until Angular renders the target view before moving keyboard focus.
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('h2[tabindex]')?.focus());
  }
  private resetEntry(): void {
    this.attempt = {};
    this.activeOcrJob.set(null);
    this.ocrHasSuggestions.set(false);
    this.ocrSaveUncertain = false;
    this.form.reset();
    this.medicines.splice(0);
    this.medicines.push(medicine());
    this.files.set([]);
    this.selected.set(null);
    this.entrySource.set('manual');
    this.ocrError.set('');
    this.error.set('');
    this.message.set('');
    this.releaseOriginalPreview();
  }

  add(): void {
    if (this.saving()) return;
    this.resetEntry();
    this.navigate('intake');
  }

  startManualEntry(): void {
    if (this.saving()) return;
    this.message.set('');
    this.entrySource.set('manual');
    this.navigate('form');
  }

  chooseOcrUpload(): void {
    this.message.set('');
    this.attempt = {};
    this.activeOcrJob.set(null);
    this.ocrHasSuggestions.set(false);
    this.ocrSaveUncertain = false;
    this.files.set([]);
    this.releaseOriginalPreview();
    this.ocrError.set('');
    this.error.set('');
    this.navigate('ocr-upload');
  }

  backToIntake(): void {
    this.ocrError.set('');
    this.navigate('intake');
  }

  backToOcrUpload(): void {
    this.ocrError.set('');
    this.activeOcrJob.set(null);
    this.attempt = {};
    this.files.set([]);
    this.releaseOriginalPreview();
    this.navigate('ocr-upload');
  }

  onOcrFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Allow selecting the same file again after an error or file replacement.
    input.value = '';
    if (!file) return;

    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const expectedType = Object.hasOwn(prescriptionTypes, extension)
      ? prescriptionTypes[extension]
      : undefined;
    if (file.size === 0) {
      this.ocrError.set('This file is empty. Choose a readable prescription file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.ocrError.set('The file is too large. Choose a file up to 10 MiB.');
      return;
    }
    if (!expectedType) {
      this.ocrError.set('Choose a PDF, JPEG or PNG prescription.');
      return;
    }
    if (file.type && file.type.toLowerCase() !== expectedType) {
      this.ocrError.set(
        'The file type does not match its extension. Choose a valid PDF, JPEG or PNG.',
      );
      return;
    }

    this.files.set([file]);
    this.attempt = {};
    this.activeOcrJob.set(null);
    this.ocrError.set('');
    this.createOriginalPreview(file, file.type || expectedType);
  }

  removeOcrFile(): void {
    this.files.set([]);
    this.ocrError.set('');
    this.releaseOriginalPreview();
    // The Remove button leaves the DOM when its file is removed, so return focus to the uploader.
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLInputElement>('#prescription-ocr-file')?.focus(),
    );
  }

  private createOriginalPreview(file: File, mimeType: string): void {
    this.releaseOriginalPreview();
    this.originalFileType.set(mimeType);
    if (typeof URL.createObjectURL !== 'function') return;
    try {
      this.originalObjectUrl = URL.createObjectURL(file);
      if (mimeType.startsWith('image/')) this.originalImageUrl.set(this.originalObjectUrl);
      if (mimeType === 'application/pdf') {
        this.originalPdfUrl.set(
          this.sanitizer.bypassSecurityTrustResourceUrl(this.originalObjectUrl),
        );
      }
    } catch {
      this.releaseOriginalPreview();
      this.originalImageUrl.set('');
      this.originalPdfUrl.set(null);
    }
  }

  private releaseOriginalPreview(): void {
    if (this.originalObjectUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(this.originalObjectUrl);
    }
    this.originalObjectUrl = '';
    this.originalImageUrl.set('');
    this.originalPdfUrl.set(null);
    this.originalFileType.set('');
  }

  async startOcr(): Promise<void> {
    if (this.ocrInProgress()) return;
    const file = this.files()[0];
    if (!file) {
      this.ocrError.set('Choose a prescription file before starting the review.');
      this.navigate('ocr-upload');
      return;
    }

    this.error.set('');
    this.ocrError.set('');
    this.ocrInProgress.set(true);
    const generation = this.beginOcrProcessing();
    try {
      const job = await this.store.createOcrJob(file);
      if (!this.isCurrentOcr(generation)) {
        void this.load();
        return;
      }
      await this.finishOcrJob(job, generation);
    } catch (error) {
      if (!this.isCurrentOcr(generation)) {
        void this.load();
        return;
      }
      this.ocrError.set(this.ocrFailureMessage(error));
      this.navigate('ocr-error');
    } finally {
      this.ocrInProgress.set(false);
    }
  }

  retryOcr(): Promise<void> {
    const job = this.activeOcrJob();
    if (job?.status === 'failed') return this.retryOcrJob(job);
    return this.startOcr();
  }

  async openOcrJob(job: PrescriptionOcrJob): Promise<void> {
    if (this.ocrInProgress()) return;
    this.message.set('');
    this.ocrInProgress.set(true);
    this.ocrError.set('');
    const generation = this.beginOcrProcessing();
    try {
      const latest = await this.store.getOcrJob(job.id);
      if (!this.isCurrentOcr(generation)) return;
      await this.finishOcrJob(latest, generation);
    } catch (error) {
      if (!this.isCurrentOcr(generation)) return;
      this.activeOcrJob.set(job);
      this.upsertOcrJob(job);
      this.ocrError.set(this.ocrFailureMessage(error));
      this.navigate('ocr-error');
    } finally {
      this.ocrInProgress.set(false);
    }
  }

  private async retryOcrJob(job: PrescriptionOcrJob): Promise<void> {
    if (this.ocrInProgress()) return;
    this.message.set('');
    this.activeOcrJob.set(job);
    this.ocrInProgress.set(true);
    this.ocrError.set('');
    const generation = this.beginOcrProcessing();
    try {
      const queued = await this.store.retryOcrJob(job.id);
      if (!this.isCurrentOcr(generation)) return;
      await this.finishOcrJob(queued, generation);
    } catch (error) {
      if (!this.isCurrentOcr(generation)) return;
      this.ocrError.set(this.ocrFailureMessage(error));
      this.navigate('ocr-error');
    } finally {
      this.ocrInProgress.set(false);
    }
  }

  retryListedOcrJob(job: PrescriptionOcrJob): Promise<void> {
    return this.retryOcrJob(job);
  }

  private beginOcrProcessing(): number {
    const generation = ++this.ocrGeneration;
    this.view.set('ocr-processing');
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('h2[tabindex]')?.focus());
    return generation;
  }

  private isCurrentOcr(generation: number): boolean {
    return !this.destroyed && generation === this.ocrGeneration && this.view() === 'ocr-processing';
  }

  private async finishOcrJob(job: PrescriptionOcrJob, generation: number): Promise<void> {
    this.activeOcrJob.set(job);
    this.upsertOcrJob(job);
    let latest = job;
    if (latest.status === 'queued' || latest.status === 'processing') {
      const polled = await this.waitForOcrJob(latest, generation);
      if (!polled || !this.isCurrentOcr(generation)) return;
      latest = polled;
      this.activeOcrJob.set(latest);
      this.upsertOcrJob(latest);
    }

    if (latest.status === 'ready_for_review') {
      await this.prepareOcrReview(latest, generation);
      return;
    }
    if (latest.status === 'failed') {
      const engineUnavailable = latest.error_code === 'OCR_ENGINE_UNAVAILABLE';
      const retryLimitReached = latest.attempt_count >= this.maxOcrAttempts;
      this.ocrError.set(
        engineUnavailable
          ? retryLimitReached
            ? 'The OCR service was temporarily unavailable. No text extraction was completed, and this job has reached its retry limit.'
            : 'The OCR service is temporarily unavailable. No text extraction was completed.'
          : retryLimitReached
            ? 'The OCR retry limit has been reached. Enter the details manually or upload a clearer copy.'
            : 'The OCR service could not read this prescription. Retry the failed job or enter its details manually.',
      );
      try {
        await this.loadOriginalForJob(latest, generation);
      } catch {
        // Manual entry can still use the retained document reference without a browser preview.
      }
      if (this.isCurrentOcr(generation)) this.navigate('ocr-error');
      return;
    }
    if (latest.status === 'draft_created') {
      const record = await this.store.getOcrResultDraft(latest);
      if (!this.isCurrentOcr(generation)) return;
      this.records.update((records) => [
        record,
        ...records.filter((item) => item.id !== record.id),
      ]);
      this.selected.set(record);
      this.message.set(
        'This reviewed prescription draft was already saved. Confirm it separately if you want to record it for personal use.',
      );
      this.navigate('detail');
      return;
    }

    this.ocrError.set(
      'The OCR job is still processing. Its latest status is saved; check it again from the prescription list.',
    );
    this.navigate('ocr-error');
  }

  private async waitForOcrJob(
    initial: PrescriptionOcrJob,
    generation: number,
  ): Promise<PrescriptionOcrJob | null> {
    let job = initial;
    const deadline = Date.now() + 125_000;
    while ((job.status === 'queued' || job.status === 'processing') && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!this.isCurrentOcr(generation)) return null;
      job = await this.store.getOcrJob(job.id);
      if (!this.isCurrentOcr(generation)) return null;
      this.activeOcrJob.set(job);
      this.upsertOcrJob(job);
    }
    return job;
  }

  private async prepareOcrReview(job: PrescriptionOcrJob, generation: number): Promise<void> {
    const original = await this.loadOriginalForJob(job, generation);
    if (!original || !this.isCurrentOcr(generation)) return;
    const fields = job.extracted_fields;
    const items = fields?.items.slice(0, 20) ?? [];
    this.ocrHasSuggestions.set(items.length > 0);
    this.entrySource.set('ocr');
    this.form.reset({
      prescribedOn: fields?.starts_on ?? '',
      endsOn: fields?.ends_on ?? '',
      prescriber: fields?.claimed_prescriber ?? '',
      confirmation: false,
    });
    this.medicines.splice(0);
    for (const item of items) {
      const group = medicine();
      group.patchValue({
        name: item.medicine_name_snapshot,
        strength: item.strength ?? '',
        dose: item.dose_text ?? '',
        frequency: item.frequency,
        instructions: item.instructions ?? '',
        route: item.route ?? '',
        durationDays: item.duration_days === null ? '' : String(item.duration_days),
        quantity: item.quantity === null ? '' : String(item.quantity),
        quantityUnit: item.quantity_unit ?? '',
        isPrn: item.is_prn,
      });
      this.medicines.push(group);
    }
    if (!items.length) this.medicines.push(medicine());
    this.ocrSaveUncertain = false;
    this.ocrError.set('');
    this.navigate('ocr-review');
  }

  private async loadOriginalForJob(
    job: PrescriptionOcrJob,
    generation: number,
  ): Promise<File | null> {
    const original = await this.store.loadOcrOriginal(job.original_document_id);
    if (!this.isCurrentOcr(generation)) return null;
    this.files.set([original.file]);
    this.createOriginalPreview(original.file, original.contentType);
    return original.file;
  }

  private upsertOcrJob(job: PrescriptionOcrJob): void {
    this.ocrJobs.update((jobs) => [job, ...jobs.filter((item) => item.id !== job.id)]);
  }

  private ocrFailureMessage(error: unknown): string {
    if (this.isDenied(error)) {
      return 'Access to this OCR job or original document is unavailable for the current patient account.';
    }
    if (error instanceof HttpErrorResponse && error.status === 404) {
      return 'This OCR job or its original document is no longer available. Return to the prescription list and refresh.';
    }
    if (error instanceof HttpErrorResponse && error.status === 409) {
      return 'This OCR job cannot be retried now or has reached its retry limit. You can enter the prescription manually.';
    }
    if (error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500)) {
      return 'The OCR service or private document storage is temporarily unavailable. Retry later or enter the details manually.';
    }
    return 'The OCR workflow could not be completed. Check the job status or enter the details manually.';
  }

  useManualEntry(): void {
    this.message.set('');
    const job = this.activeOcrJob();
    if (job?.status === 'ready_for_review' && this.files().length > 0) {
      this.entrySource.set('ocr');
      this.ocrError.set('');
      this.navigate('ocr-review');
      return;
    }
    if (job) this.attempt.documentId = job.original_document_id;
    this.form.reset();
    this.medicines.splice(0);
    this.medicines.push(medicine());
    this.entrySource.set('manual');
    this.ocrSaveUncertain = false;
    this.ocrError.set('');
    this.error.set('');
    this.navigate('form');
  }

  addMedicine(): void {
    if (this.medicines.length < 20) this.medicines.push(medicine());
  }
  removeMedicine(index: number): void {
    if (this.medicines.length > 1) this.medicines.splice(index, 1);
  }
  fieldError(control: FormControl): boolean {
    return control.touched && control.invalid;
  }
  review(): void {
    this.form.markAllAsTouched();
    this.medicines.forEach((group) => group.markAllAsTouched());
    if (!this.valid) {
      this.error.set('Check the highlighted fields and confirm the information.');
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    this.error.set('');
    this.navigate('review');
  }
  edit(): void {
    if (this.canEdit()) {
      this.attempt =
        this.entrySource() === 'manual' && this.activeOcrJob()
          ? { documentId: this.activeOcrJob()!.original_document_id }
          : {};
      this.error.set('');
      this.navigate(this.entrySource() === 'ocr' ? 'ocr-review' : 'form');
    }
  }
  cancel(): void {
    if (!this.saving()) {
      if (this.view() !== 'detail') this.resetEntry();
      this.error.set('');
      this.navigate('list');
      void this.load();
    }
  }
  details(record: PatientPrescription): void {
    if (this.selected()?.id !== record.id) this.message.set('');
    this.selected.set(record);
    this.navigate('detail');
  }
  draft(): PrescriptionDraft {
    const value = this.form.getRawValue();
    return {
      prescribedOn: value.prescribedOn,
      prescriber: value.prescriber.trim(),
      endsOn: value.endsOn || null,
      medicines: this.medicines
        .map((group) => group.getRawValue())
        .map((m) => ({
          name: m.name.trim(),
          strength: m.strength.trim() || null,
          dose: m.dose.trim(),
          frequency: m.frequency.trim(),
          instructions: m.instructions.trim(),
          route: m.route.trim() || null,
          durationDays: m.durationDays ? Number(m.durationDays) : null,
          quantity: m.quantity || null,
          quantityUnit: m.quantityUnit || null,
          isPrn: m.isPrn,
        })),
      evidence: [...this.files()],
    };
  }
  canEdit(): boolean {
    return (
      !this.saving() &&
      !this.attempt.draftId &&
      !this.attempt.createUncertain &&
      !this.ocrSaveUncertain
    );
  }

  async save(): Promise<void> {
    if (this.saving() || this.view() !== 'review' || !this.valid) return;
    const draft = this.draft();
    if (this.entrySource() === 'ocr') {
      const job = this.activeOcrJob();
      if (!job) {
        this.error.set(
          'The OCR job is unavailable. Return to the prescription list and refresh it.',
        );
        return;
      }
      await this.submit(
        async () => {
          const result = await this.store.createOcrDraft(job.id, draft);
          this.upsertOcrJob(result.job);
          return result.record;
        },
        'Saved as a patient-added draft. It is not confirmed or clinically verified; review it and use the separate confirmation action if needed.',
        true,
      );
      return;
    }
    await this.submit(() => this.store.add(draft, this.attempt));
  }

  async confirmSaved(): Promise<void> {
    const record = this.selected();
    if (this.saving() || this.view() !== 'detail' || record?.status !== 'draft') return;
    await this.submit(
      () => this.store.confirm(record.id),
      'Confirmed for personal use. This prescription remains not clinically verified.',
    );
  }

  private async submit(
    save: () => Promise<PatientPrescription>,
    successMessage = 'Saved for personal use. This prescription is not clinically verified.',
    ocrDraftSave = false,
  ): Promise<void> {
    const finish = this.tasks.add();
    this.saving.set(true);
    this.error.set('');
    try {
      const record = await save();
      this.records.update((records) => [
        record,
        ...records.filter((item) => item.id !== record.id),
      ]);
      this.selected.set(record);
      this.message.set(successMessage);
      this.releaseOriginalPreview();
      this.files.set([]);
      this.ocrSaveUncertain = false;
      this.navigate('detail');
    } catch (error) {
      const uncertainOcrSave =
        ocrDraftSave &&
        error instanceof HttpErrorResponse &&
        (!error.status || error.status >= 500);
      this.ocrSaveUncertain = uncertainOcrSave;
      this.error.set(
        this.isDenied(error)
          ? 'Access unavailable. Sign in with the patient account that owns this prescription.'
          : uncertainOcrSave
            ? 'The server response did not confirm whether this draft was saved. Your reviewed values are locked; return to the OCR jobs list and check the job before retrying.'
            : this.attempt.createUncertain
              ? 'Saving could not be confirmed. Return to the list and check for a saved draft before adding another.'
              : 'Unable to save the prescription. Your entries are still available. Please try again.',
      );
    } finally {
      this.saving.set(false);
      finish();
    }
  }

  private isDenied(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
  }
}
