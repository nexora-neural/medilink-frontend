import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { roleGuard } from '../../core/guards/role.guard';
import { PatientPrescriptions } from './patient-prescriptions';
import {
  PatientPrescription,
  PatientPrescriptionsStore,
  PrescriptionDraft,
  PrescriptionOcrJob,
} from './patient-prescriptions.store';

describe('Patient-added prescriptions', () => {
  let store: {
    list: () => Promise<PatientPrescription[]>;
    listOcrJobs: () => Promise<PrescriptionOcrJob[]>;
    createOcrJob: (file: File) => Promise<PrescriptionOcrJob>;
    getOcrJob: (jobId: string) => Promise<PrescriptionOcrJob>;
    retryOcrJob: (jobId: string) => Promise<PrescriptionOcrJob>;
    loadOcrOriginal: (documentId: string) => Promise<{ file: File; contentType: string }>;
    createOcrDraft: (
      jobId: string,
      draft: PrescriptionDraft,
    ) => Promise<{
      job: PrescriptionOcrJob;
      record: PatientPrescription;
    }>;
    getOcrResultDraft: (job: PrescriptionOcrJob) => Promise<PatientPrescription>;
    add: (draft: PrescriptionDraft) => Promise<PatientPrescription>;
    confirm: (id: string) => Promise<PatientPrescription>;
  };
  let originalFile: File;
  const sampleOcrJob: PrescriptionOcrJob = {
    id: 'ocr-job-id',
    patient_user_id: 'patient',
    original_document_id: 'doc-id',
    status: 'ready_for_review',
    extracted_fields: {
      claimed_prescriber: 'Example OCR prescriber',
      starts_on: '2026-01-01',
      ends_on: null,
      items: [
        {
          medicine_id: null,
          medicine_name_snapshot: 'Sample medicine',
          strength: '500 mg',
          dose_text: null,
          route: null,
          frequency: 'Daily',
          duration_days: null,
          instructions: 'Review against original',
          quantity: null,
          quantity_unit: null,
          is_prn: false,
        },
      ],
    },
    attempt_count: 1,
    error_code: null,
    resulting_prescription_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
  beforeEach(async () => {
    originalFile = new File(['printed original'], 'prescription-original.png', {
      type: 'image/png',
    });
    const saved: PatientPrescription[] = [];
    const ocrDraftRecord: PatientPrescription = {
      id: 'saved-ocr-draft',
      source: 'Patient-added',
      verification: 'Not clinically verified',
      status: 'draft',
      prescribedOn: '2026-01-01',
      prescriber: 'Example OCR prescriber',
      endsOn: null,
      evidenceId: 'doc-id',
      medicines: [
        {
          name: 'Sample medicine',
          dose: '10 mg',
          frequency: 'Daily',
          instructions: 'Patient reviewed directions',
        },
      ],
    };
    store = {
      list: async () => [...saved],
      listOcrJobs: async () => [],
      createOcrJob: vi.fn().mockResolvedValue(sampleOcrJob),
      getOcrJob: vi.fn().mockResolvedValue(sampleOcrJob),
      retryOcrJob: vi.fn().mockResolvedValue(sampleOcrJob),
      loadOcrOriginal: vi.fn(async () => ({
        file: originalFile,
        contentType: originalFile.type,
      })),
      createOcrDraft: vi.fn(async () => ({
        job: {
          ...sampleOcrJob,
          status: 'draft_created',
          resulting_prescription_id: ocrDraftRecord.id,
        } as PrescriptionOcrJob,
        record: ocrDraftRecord,
      })),
      getOcrResultDraft: vi.fn().mockResolvedValue(ocrDraftRecord),
      add: async ({ evidence, ...draft }) => {
        const record: PatientPrescription = {
          ...draft,
          id: 'saved-id',
          source: 'Patient-added',
          verification: 'Not clinically verified',
          status: 'active',
          evidenceId: evidence.length ? 'doc-id' : null,
        };
        saved.push(record);
        return record;
      },
      confirm: async (id) => ({
        ...ocrDraftRecord,
        id,
        status: 'active',
      }),
    };
    await TestBed.configureTestingModule({
      imports: [PatientPrescriptions],
      providers: [
        provideRouter([
          { path: 'workspace/patient/prescriptions', component: PatientPrescriptions },
        ]),
        { provide: PatientPrescriptionsStore, useValue: store },
      ],
    }).compileComponents();
  });
  function create() {
    return TestBed.createComponent(PatientPrescriptions);
  }
  function fill(page: PatientPrescriptions) {
    page.add();
    page.startManualEntry();
    page.form.patchValue({
      prescribedOn: '2026-01-01',
      prescriber: 'Dr Example',
      confirmation: true,
    });
    page.medicines[0].patchValue({
      name: 'Example medicine',
      dose: '10 mg',
      frequency: 'Daily',
      instructions: 'As written on the prescription',
    });
  }
  it('has a patient-only route and replaces the placeholder', async () => {
    const route = routes
      .find((r) => r.path === 'workspace')
      ?.children?.find((r) => r.path === 'patient/prescriptions');
    expect(await route?.loadComponent?.()).toBe(PatientPrescriptions);
    expect(route?.canActivate).toContain(roleGuard);
    expect(route?.data?.['allowedRoles']).toEqual(['Patient']);
  });
  it('shows loading then an empty list with no invented clinical records', async () => {
    const fixture = create();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading prescriptions');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No patient-added prescriptions');
  });
  it('explains that evidence is stored and remains clinically unverified', async () => {
    const fixture = create();
    await fixture.whenStable();
    fixture.componentInstance.add();
    fixture.componentInstance.startManualEntry();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Supporting evidence is optional.');
    expect(text).toContain('If you select a file, it will be uploaded and saved');
    expect(text).not.toContain('this file will be uploaded');
    expect(text).toContain('does not clinically verify the prescription');
    expect(text).not.toContain('preview only');
    expect(fixture.nativeElement.querySelector('#prescribed-on').getAttribute('max')).toBe(
      fixture.componentInstance.today,
    );
  });

  it('requires patient review and saves OCR suggestions as a separate unconfirmed draft', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    const add = vi.spyOn(store, 'add');
    const original = new File(['printed original'], 'original.png', { type: 'image/png' });
    page.add();
    page.chooseOcrUpload();
    page.onOcrFileSelected({
      target: { files: [original], value: original.name },
    } as unknown as Event);
    await page.startOcr();

    page.review();
    await page.save();
    expect(page.view()).toBe('ocr-review');
    expect(add).not.toHaveBeenCalled();

    page.form.patchValue({
      prescribedOn: '2026-01-01',
      prescriber: 'Dr Example',
      confirmation: true,
    });
    page.medicines[0].setValue({
      name: 'Example medicine',
      strength: '250 mg',
      dose: '1 tablet',
      frequency: 'Daily',
      instructions: '',
      route: '',
      durationDays: '',
      quantity: '',
      quantityUnit: '',
      isPrn: false,
    });
    page.review();
    page.edit();
    expect(page.view()).toBe('ocr-review');
    page.review();
    await page.save();

    expect(add).not.toHaveBeenCalled();
    expect(store.createOcrDraft).toHaveBeenCalledOnce();
    expect(store.createOcrDraft).toHaveBeenCalledWith(
      sampleOcrJob.id,
      expect.objectContaining({
        prescriber: 'Dr Example',
        evidence: [originalFile],
        medicines: [expect.objectContaining({ strength: '250 mg', dose: '1 tablet' })],
      }),
    );
    expect(page.selected()?.evidenceId).toBe('doc-id');
    expect(page.selected()?.status).toBe('draft');
    expect(page.message()).toContain('not confirmed');
  });

  it('allows OCR directions longer than the old 500-character limit up to 2000 characters', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    page.onOcrFileSelected({
      target: { files: [originalFile], value: originalFile.name },
    } as unknown as Event);
    await page.startOcr();

    const directions = 'A'.repeat(501);
    page.medicines[0].controls.instructions.setValue(directions);
    page.medicines[0].controls.dose.setValue('10 mg');
    page.form.controls.confirmation.setValue(true);
    page.review();
    expect(page.view()).toBe('review');

    await page.save();

    expect(store.createOcrDraft).toHaveBeenCalledWith(
      sampleOcrJob.id,
      expect.objectContaining({
        medicines: [expect.objectContaining({ instructions: directions })],
      }),
    );
  });

  it('shows an accessible error for OCR directions exceeding 2000 characters', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    page.onOcrFileSelected({
      target: { files: [originalFile], value: originalFile.name },
    } as unknown as Event);
    await page.startOcr();

    const directions = page.medicines[0].controls.instructions;
    directions.setValue('A'.repeat(2001));
    page.medicines[0].controls.dose.setValue('10 mg');
    page.form.controls.confirmation.setValue(true);
    page.review();
    fixture.detectChanges();

    const textarea = fixture.nativeElement.querySelector('#instructions-0') as HTMLTextAreaElement;
    expect(page.view()).toBe('ocr-review');
    expect(textarea.maxLength).toBe(2000);
    expect(textarea.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.querySelector('#instructions-error-0')?.textContent).toContain(
      'Additional directions must be 2000 characters or fewer.',
    );
  });

  it('validates OCR files and keeps the original selection when a replacement is invalid', () => {
    const page = create().componentInstance;
    page.add();
    page.chooseOcrUpload();
    const accepted = new File(['prescription'], 'original.pdf', { type: 'application/pdf' });
    const input = { files: [accepted], value: 'original.pdf' } as unknown as HTMLInputElement;
    page.onOcrFileSelected({ target: input } as unknown as Event);
    expect(page.files()).toEqual([accepted]);
    expect(input.value).toBe('');

    const rejected = new File(['not a prescription'], 'replacement.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    page.onOcrFileSelected({
      target: { files: [rejected], value: 'replacement.docx' },
    } as unknown as Event);
    expect(page.files()).toEqual([accepted]);
    expect(page.ocrError()).toContain('PDF, JPEG or PNG');
  });
  it('rejects inherited extension names with an empty MIME type but accepts allowed empty-MIME files', () => {
    const page = create().componentInstance;
    page.add();
    page.chooseOcrUpload();

    const accepted = new File(['prescription'], 'original.png', { type: '' });
    page.onOcrFileSelected({
      target: { files: [accepted], value: 'original.png' },
    } as unknown as Event);
    expect(page.files()).toEqual([accepted]);
    expect(page.ocrError()).toBe('');

    for (const name of ['constructor', 'toString', '__proto__']) {
      const rejected = new File(['synthetic prescription'], `synthetic.${name}`, { type: '' });
      page.onOcrFileSelected({
        target: { files: [rejected], value: rejected.name },
      } as unknown as Event);
      expect(page.files()).toEqual([accepted]);
      expect(page.ocrError()).toContain('PDF, JPEG or PNG');
    }
  });
  it('shows processing, compares the original with editable OCR fields, and retains the evidence', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    const original = new File(['printed prescription'], 'printed-prescription.pdf', {
      type: 'application/pdf',
    });
    page.onOcrFileSelected({
      target: { files: [original], value: 'printed-prescription.pdf' },
    } as unknown as Event);
    const processing = page.startOcr();
    expect(page.view()).toBe('ocr-processing');
    await processing;
    fixture.detectChanges();
    expect(page.view()).toBe('ocr-review');
    expect(page.form.controls.prescriber.value).toBe('Example OCR prescriber');
    expect(page.files()).toEqual([originalFile]);
    expect(fixture.nativeElement.textContent).toContain('Original prescription');
    expect(fixture.nativeElement.textContent).toContain('Editable extracted draft');
    expect(fixture.nativeElement.textContent).toContain(originalFile.name);
    expect(fixture.nativeElement.textContent).toContain('unverified suggestions');
    expect(fixture.nativeElement.textContent).toContain(
      'already been uploaded as private evidence',
    );
    expect(fixture.nativeElement.querySelector('#prescribed-on').getAttribute('max')).toBeNull();
    expect(fixture.nativeElement.querySelector('#prescriber')).not.toBeNull();
  });
  it('restores a processing job after refresh and resumes polling when reopened', async () => {
    const processingJob: PrescriptionOcrJob = { ...sampleOcrJob, status: 'processing' };
    store.listOcrJobs = vi.fn().mockResolvedValue([processingJob]);
    store.getOcrJob = vi
      .fn()
      .mockResolvedValueOnce(processingJob)
      .mockResolvedValueOnce(sampleOcrJob);

    const fixture = create();
    const page = fixture.componentInstance;
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Processing');
    expect(
      fixture.nativeElement.querySelector('[aria-label="Open OCR job in status processing"]'),
    ).not.toBeNull();

    await page.openOcrJob(processingJob);

    expect(page.view()).toBe('ocr-review');
    expect(store.getOcrJob).toHaveBeenCalledTimes(2);
    expect(store.loadOcrOriginal).toHaveBeenCalledWith(processingJob.original_document_id);
  });
  it('keeps OCR comparison evidence tied to the original prescription', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    const original = new File(['first prescription'], 'first.png', { type: 'image/png' });
    page.onOcrFileSelected({
      target: { files: [original], value: 'first.png' },
    } as unknown as Event);

    await page.startOcr();
    fixture.detectChanges();

    expect(page.view()).toBe('ocr-review');
    expect(page.files()).toEqual([originalFile]);
    expect(fixture.nativeElement.textContent).toContain('Original prescription');
    expect(fixture.nativeElement.textContent).toContain(originalFile.name);
    expect(fixture.nativeElement.querySelector('#prescription-evidence')).toBeNull();
    expect(fixture.nativeElement.querySelector('#prescriber')).not.toBeNull();
  });
  it('shows extraction failure, retries, and keeps manual fallback attached to the original', async () => {
    const page = create().componentInstance;
    page.add();
    page.chooseOcrUpload();
    const original = new File(['printed prescription'], 'original.jpg', { type: 'image/jpeg' });
    page.onOcrFileSelected({
      target: { files: [original], value: 'original.jpg' },
    } as unknown as Event);
    const failed: PrescriptionOcrJob = {
      ...sampleOcrJob,
      status: 'failed',
      error_code: 'OCR_NO_TEXT',
    };
    vi.mocked(store.createOcrJob).mockResolvedValueOnce(failed);
    vi.mocked(store.retryOcrJob).mockResolvedValueOnce(sampleOcrJob);

    await page.startOcr();
    expect(page.view()).toBe('ocr-error');
    expect(page.ocrError()).toContain('could not read');
    expect(page.files()).toEqual([originalFile]);
    await page.retryOcr();
    expect(page.view()).toBe('ocr-review');
    expect(store.retryOcrJob).toHaveBeenCalledWith(failed.id);
    expect(page.files()).toEqual([originalFile]);
  });
  it('stops offering OCR retries after the three-attempt limit', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    const exhausted: PrescriptionOcrJob = {
      ...sampleOcrJob,
      status: 'failed',
      attempt_count: 3,
      error_code: 'OCR_UNREADABLE',
    };
    await fixture.whenStable();
    page.ocrJobs.set([exhausted]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('OCR attempts: 3');
    expect(fixture.nativeElement.textContent).toContain('Retry limit reached');
    expect(fixture.nativeElement.textContent).not.toContain('Retry OCR');

    vi.mocked(store.getOcrJob).mockResolvedValueOnce(exhausted);
    await page.openOcrJob(exhausted);
    fixture.detectChanges();
    expect(page.view()).toBe('ocr-error');
    expect(page.ocrError()).toContain('retry limit has been reached');
    expect(fixture.nativeElement.textContent).toContain('upload another file');
    expect(fixture.nativeElement.textContent).not.toContain('Retry failed job');
  });
  it('returns from an exhausted OCR job to the refreshed prescription list', async () => {
    const harness = await RouterTestingHarness.create('/workspace/patient/prescriptions');
    const page = harness.routeDebugElement!.componentInstance as PatientPrescriptions;
    await harness.fixture.whenStable();
    const savedRecord: PatientPrescription = {
      id: 'saved-prescription',
      source: 'Patient-added',
      verification: 'Not clinically verified',
      status: 'active',
      prescribedOn: '2026-01-01',
      prescriber: 'Dr Saved Record',
      endsOn: null,
      evidenceId: null,
      medicines: [],
    };
    vi.spyOn(store, 'list').mockResolvedValue([savedRecord]);
    const exhausted: PrescriptionOcrJob = {
      ...sampleOcrJob,
      status: 'failed',
      attempt_count: 3,
      error_code: 'OCR_UNREADABLE',
    };
    vi.mocked(store.getOcrJob).mockResolvedValueOnce(exhausted);
    page.ocrJobs.set([exhausted]);
    await page.openOcrJob(exhausted);
    harness.detectChanges();

    expect(page.view()).toBe('ocr-error');
    const returnButton = Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Back to prescription list'),
    );
    expect(returnButton).toBeDefined();
    returnButton!.focus();
    expect(harness.routeNativeElement!.ownerDocument.activeElement).toBe(returnButton);
    returnButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(page.view()).toBe('list');
    expect(page.activeOcrJob()).toBeNull();
    expect(page.ocrError()).toBe('');
    expect(page.files()).toEqual([]);
    expect(harness.routeNativeElement!.textContent).toContain('Dr Saved Record');
  });
  it('preserves manual prescription details when the active sidebar link is clicked', async () => {
    const harness = await RouterTestingHarness.create('/workspace/patient/prescriptions');
    const page = harness.routeDebugElement!.componentInstance as PatientPrescriptions;
    await harness.fixture.whenStable();
    page.add();
    page.startManualEntry();
    page.form.controls.prescriber.setValue('Unsaved manual prescriber');
    page.files.set([originalFile]);

    await TestBed.inject(Router).navigateByUrl('/workspace/patient/prescriptions', {
      onSameUrlNavigation: 'reload',
    });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(page.view()).toBe('form');
    expect(page.form.controls.prescriber.value).toBe('Unsaved manual prescriber');
    expect(page.files()).toEqual([originalFile]);
  });
  it('preserves OCR review corrections when the active sidebar link is clicked', async () => {
    const harness = await RouterTestingHarness.create('/workspace/patient/prescriptions');
    const page = harness.routeDebugElement!.componentInstance as PatientPrescriptions;
    await harness.fixture.whenStable();
    await page.openOcrJob(sampleOcrJob);
    page.form.controls.prescriber.setValue('Corrected OCR prescriber');

    await TestBed.inject(Router).navigateByUrl('/workspace/patient/prescriptions', {
      onSameUrlNavigation: 'reload',
    });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(page.view()).toBe('ocr-review');
    expect(page.form.controls.prescriber.value).toBe('Corrected OCR prescriber');
    expect(page.files()).toEqual([originalFile]);
  });
  it('allows a new manual or OCR workflow after returning from the retry limit screen', async () => {
    const harness = await RouterTestingHarness.create('/workspace/patient/prescriptions');
    const page = harness.routeDebugElement!.componentInstance as PatientPrescriptions;
    await harness.fixture.whenStable();
    const exhausted: PrescriptionOcrJob = {
      ...sampleOcrJob,
      status: 'failed',
      attempt_count: 3,
      error_code: 'OCR_UNREADABLE',
    };
    vi.mocked(store.getOcrJob).mockResolvedValueOnce(exhausted);
    await page.openOcrJob(exhausted);
    harness.detectChanges();

    const returnButton = Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Back to prescription list'),
    );
    expect(returnButton).toBeDefined();
    returnButton!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    const addButton = harness.routeNativeElement!.querySelector(
      'app-page-header app-button button',
    ) as HTMLButtonElement;
    addButton.click();
    harness.detectChanges();
    const manualChoice = Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Enter details manually'),
    );
    expect(manualChoice).toBeDefined();
    manualChoice!.click();
    harness.detectChanges();
    expect(page.view()).toBe('form');
    expect(page.activeOcrJob()).toBeNull();

    page.cancel();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const addAgain = harness.routeNativeElement!.querySelector(
      'app-page-header app-button button',
    ) as HTMLButtonElement;
    addAgain.click();
    harness.detectChanges();
    const uploadChoice = Array.from(harness.routeNativeElement!.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Upload a prescription'),
    );
    expect(uploadChoice).toBeDefined();
    uploadChoice!.click();
    harness.detectChanges();

    const replacement = new File(['synthetic replacement'], 'replacement.png', {
      type: 'image/png',
    });
    page.onOcrFileSelected({
      target: { files: [replacement], value: replacement.name },
    } as unknown as Event);
    harness.detectChanges();
    expect(page.view()).toBe('ocr-upload');
    expect(page.files()).toEqual([replacement]);
  });
  it('returns to the list when the active prescriptions route is reloaded', async () => {
    const harness = await RouterTestingHarness.create('/workspace/patient/prescriptions');
    const page = harness.routeDebugElement!.componentInstance as PatientPrescriptions;
    await harness.fixture.whenStable();
    const exhausted: PrescriptionOcrJob = {
      ...sampleOcrJob,
      status: 'failed',
      attempt_count: 3,
      error_code: 'OCR_UNREADABLE',
    };
    vi.mocked(store.getOcrJob).mockResolvedValueOnce(exhausted);
    page.ocrJobs.set([exhausted]);
    await page.openOcrJob(exhausted);
    harness.detectChanges();
    expect(page.view()).toBe('ocr-error');

    await TestBed.inject(Router).navigateByUrl('/workspace/patient/prescriptions', {
      onSameUrlNavigation: 'reload',
    });
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(page.view()).toBe('list');
    expect(page.activeOcrJob()).toBeNull();
    expect(page.ocrError()).toBe('');
    expect(page.files()).toEqual([]);
  });
  it('returns focus to OCR upload after removing its file', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    const original = new File(['printed prescription'], 'original.pdf', {
      type: 'application/pdf',
    });
    page.onOcrFileSelected({
      target: { files: [original], value: 'original.pdf' },
    } as unknown as Event);
    fixture.detectChanges();

    const remove = fixture.nativeElement.querySelector(
      '.selected-file button',
    ) as HTMLButtonElement;
    remove.focus();
    remove.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(page.files()).toEqual([]);
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('#prescription-ocr-file'),
    );
  });
  it('allows choosing a replacement after OCR extraction fails', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.chooseOcrUpload();
    const original = new File(['unreadable'], 'original.pdf', { type: 'application/pdf' });
    const replacement = new File(['readable'], 'replacement.png', { type: 'image/png' });
    page.onOcrFileSelected({
      target: { files: [original], value: 'original.pdf' },
    } as unknown as Event);
    vi.mocked(store.createOcrJob).mockResolvedValueOnce({
      ...sampleOcrJob,
      status: 'failed',
      error_code: 'OCR_NO_TEXT',
    });
    await page.startOcr();
    fixture.detectChanges();

    const chooseAnother = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Choose another file'));
    expect(chooseAnother).not.toBeNull();
    chooseAnother?.click();
    fixture.detectChanges();
    expect(page.view()).toBe('ocr-upload');
    expect(fixture.nativeElement.querySelector('#prescription-ocr-file')).not.toBeNull();

    page.onOcrFileSelected({
      target: { files: [replacement], value: 'replacement.png' },
    } as unknown as Event);
    fixture.detectChanges();
    expect(page.files()).toEqual([replacement]);
    expect(page.ocrError()).toBe('');
    await page.startOcr();
    expect(store.createOcrJob).toHaveBeenLastCalledWith(replacement);
    expect(page.view()).toBe('ocr-review');
  });
  it('blocks incomplete, whitespace-only and future-dated submissions', () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.add();
    page.startManualEntry();
    page.review();
    expect(page.view()).toBe('form');
    fill(page);
    page.form.controls.prescriber.setValue('   ');
    page.review();
    expect(page.view()).toBe('form');
    page.form.controls.prescriber.setValue('Doctor');
    page.form.controls.prescribedOn.setValue('2999-01-01');
    page.review();
    expect(page.view()).toBe('form');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-invalid="true"]')).not.toBeNull();
  });
  it('requires confirmation and supports adding/removing medicine rows', () => {
    const page = create().componentInstance;
    fill(page);
    page.form.controls.confirmation.setValue(false);
    page.review();
    expect(page.view()).toBe('form');
    page.addMedicine();
    expect(page.medicines.length).toBe(2);
    page.removeMedicine(1);
    page.removeMedicine(0);
    expect(page.medicines.length).toBe(1);
    page.form.controls.confirmation.setValue(true);
    page.review();
    expect(page.view()).toBe('review');
  });
  it('keeps labels after confirmation, retains evidence and exposes no clinical action', async () => {
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    fill(page);
    page.files.set([new File(['evidence'], 'prescription.pdf', { type: 'application/pdf' })]);
    page.review();
    await page.save();
    fixture.detectChanges();
    expect(page.view()).toBe('detail');
    expect(page.selected()?.source).toBe('Patient-added');
    expect(page.selected()?.verification).toBe('Not clinically verified');
    expect(fixture.nativeElement.textContent).toContain('Original prescription document attached.');
    const actions = Array.from(fixture.nativeElement.querySelectorAll('button')).map(
      (b) => (b as HTMLButtonElement).textContent,
    );
    expect(actions.some((text) => /dispense|issue|verify/i.test(text ?? ''))).toBe(false);
    page.cancel();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('View details');
  });
  it('clears a saved draft message when opening a different saved prescription', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    fill(page);
    page.review();
    await page.save();
    fixture.detectChanges();

    const savedRecord = page.selected();
    expect(savedRecord).not.toBeNull();
    expect(page.message()).toContain('Saved for personal use.');

    const backButton = fixture.nativeElement.querySelector(
      'app-card footer app-button button',
    ) as HTMLButtonElement;
    expect(backButton).not.toBeNull();
    backButton.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(page.view()).toBe('list');
    expect(page.message()).toContain('Saved for personal use.');

    const differentRecord: PatientPrescription = {
      ...savedRecord!,
      id: 'different-saved-prescription',
      prescriber: 'Dr Different Record',
    };
    page.records.update((records) => [differentRecord, ...records]);
    fixture.detectChanges();

    const differentDetailsButton = fixture.nativeElement.querySelector(
      'button[aria-label="View prescription from Dr Different Record"]',
    ) as HTMLButtonElement;
    expect(differentDetailsButton).not.toBeNull();
    differentDetailsButton.click();
    fixture.detectChanges();

    expect(page.view()).toBe('detail');
    expect(page.selected()?.id).toBe(differentRecord.id);
    expect(page.message()).toBe('');
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
  });
  it('shows list errors and supports retry', async () => {
    const spy = vi.spyOn(store, 'list').mockRejectedValueOnce(new Error('offline'));
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Prescriptions are unavailable');
    (fixture.nativeElement.querySelector('app-ui-state button') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('No patient-added prescriptions');
  });
  it('preserves the draft on save failure and allows a retry without duplicate clicks', async () => {
    const fixture = create();
    const page = fixture.componentInstance;
    fill(page);
    page.review();
    const spy = vi.spyOn(store, 'add').mockRejectedValueOnce(new Error('offline'));
    await page.save();
    expect(page.view()).toBe('review');
    expect(page.error()).toContain('Your entries are still available');
    expect(page.form.controls.prescriber.value).toBe('Dr Example');
    const first = page.save();
    await page.save();
    await first;
    expect(spy).toHaveBeenCalledTimes(2);
    expect(page.records().length).toBe(1);
  });
  it('supports back/edit and cancel without adding a record', async () => {
    const page = create().componentInstance;
    fill(page);
    page.review();
    page.edit();
    expect(page.form.controls.prescriber.value).toBe('Dr Example');
    page.cancel();
    expect(await store.list()).toEqual([]);
  });
  it('accepts native form input and submits through review into details', async () => {
    const fixture = create();
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('app-page-header app-button button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (root.querySelector('app-button.choice:last-child button') as HTMLButtonElement).click();
    fixture.detectChanges();
    for (const [id, value] of Object.entries({
      'prescribed-on': '2026-01-01',
      prescriber: 'Native doctor',
      'dose-0': '10 mg',
      'frequency-0': 'Daily',
      'medicine-0': 'First medicine',
      'instructions-0': 'Written directions',
    })) {
      const input = root.querySelector('#' + id) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    (root.querySelector('#confirmation') as HTMLInputElement).click();
    root
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.view()).toBe('review');
    expect(root.textContent).toContain('Native doctor');
    const confirm = Array.from(root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Confirm and add'),
    )!;
    confirm.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.view()).toBe('detail');
    expect(root.textContent).toContain('First medicine');
  });
});
