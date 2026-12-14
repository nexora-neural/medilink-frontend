import { inject, Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PrescriptionDetailResponse } from '../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';

export type PrescriptionQuantityUnit = 'tablet' | 'capsule' | 'mL';

export interface PrescriptionMedicineDraft {
  name: string;
  strength?: string | null;
  dose: string;
  frequency: string;
  instructions: string;
  route?: string | null;
  durationDays?: number | null;
  quantity?: string | number | null;
  quantityUnit?: PrescriptionQuantityUnit | null;
  isPrn?: boolean;
}

export interface PrescriptionDraft {
  prescribedOn: string;
  prescriber: string;
  endsOn?: string | null;
  medicines: PrescriptionMedicineDraft[];
  evidence: File[];
}

export interface PatientPrescription extends Omit<PrescriptionDraft, 'evidence'> {
  id: string;
  source: 'Patient-added';
  verification: 'Not clinically verified';
  status: string;
  evidenceId: string | null;
}

export interface SaveAttempt {
  documentId?: string;
  pendingUpload?: { fingerprint: string; key: string };
  draftId?: string;
  createUncertain?: boolean;
}

export type PrescriptionOcrStatus =
  'queued' | 'processing' | 'ready_for_review' | 'failed' | 'draft_created';

export interface PrescriptionOcrItemFields {
  medicine_id: string | null;
  medicine_name_snapshot: string;
  strength?: string | null;
  dose_text: string | null;
  route: string | null;
  frequency: string;
  duration_days: number | null;
  instructions: string | null;
  quantity: number | null;
  quantity_unit: PrescriptionQuantityUnit | null;
  is_prn: boolean;
}

export interface PrescriptionOcrFields {
  claimed_prescriber: string | null;
  starts_on: string | null;
  ends_on: string | null;
  items: PrescriptionOcrItemFields[];
}

export interface PrescriptionOcrJob {
  id: string;
  patient_user_id: string;
  original_document_id: string;
  status: PrescriptionOcrStatus;
  extracted_fields: PrescriptionOcrFields | null;
  attempt_count: number;
  error_code: string | null;
  resulting_prescription_id: string | null;
  created_at: string;
  updated_at: string;
}

interface PrescriptionOcrJobPage {
  items: PrescriptionOcrJob[];
  page: number;
  page_size: number;
  total: number;
}

interface PrescriptionOcrDraftCreated {
  job: PrescriptionOcrJob;
  prescription: PrescriptionDetailResponse;
}

interface PendingOcrSubmission {
  jobKey: string;
  documentId?: string;
}

@Injectable({ providedIn: 'root' })
export class PatientPrescriptionsStore {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PrescriptionApiService);
  private readonly roles = inject(ActiveRoleService);

  async list(): Promise<PatientPrescription[]> {
    const patient = this.patientId();
    const records: PatientPrescription[] = [];
    for (let page = 1; ; page++) {
      const result = await this.api.list(patient, page, 100, 'patient');
      this.ensurePatient(patient);
      records.push(
        ...result.items
          .filter(
            ({ prescription }) =>
              prescription.source === 'patient' && prescription.patient_user_id === patient,
          )
          .map((record) => this.map(record)),
      );
      if (!result.items.length || page * result.page_size >= result.total) return records;
    }
  }

  async listDoctorIssued(): Promise<PrescriptionDetailResponse[]> {
    const patient = this.patientId();
    const records: PrescriptionDetailResponse[] = [];
    try {
      for (let page = 1; ; page++) {
        const result = await this.api.list(patient, page, 100);
        this.ensurePatient(patient);
        records.push(
          ...result.items.filter(
            ({ prescription }) =>
              prescription.source === 'doctor' && prescription.patient_user_id === patient,
          ),
        );
        if (!result.items.length || page * result.page_size >= result.total) return records;
      }
    } catch {
      return [];
    }
  }

  async listOcrJobs(): Promise<PrescriptionOcrJob[]> {
    const patient = this.patientId();
    const jobs: PrescriptionOcrJob[] = [];
    for (let page = 1; ; page++) {
      const result = await this.auth.getAuthorized<PrescriptionOcrJobPage>(
        `patients/${encodeURIComponent(patient)}/prescription-ocr-jobs?page=${page}&page_size=100`,
      );
      this.ensurePatient(patient);
      jobs.push(...result.items.filter((job) => job.patient_user_id === patient));
      if (!result.items.length || page * result.page_size >= result.total) return jobs;
    }
  }

  async getOcrJob(jobId: string): Promise<PrescriptionOcrJob> {
    const patient = this.patientId();
    const job = await this.auth.getAuthorized<PrescriptionOcrJob>(
      `prescription-ocr-jobs/${encodeURIComponent(jobId)}`,
    );
    this.ensurePatient(patient);
    if (job.patient_user_id !== patient) throw new HttpErrorResponse({ status: 404 });
    return job;
  }

  async createOcrJob(file: File): Promise<PrescriptionOcrJob> {
    const patient = this.patientId();
    this.validateOcrFile(file);
    const fingerprint = await this.evidenceFingerprint(patient, file);
    this.ensurePatient(patient);
    const storageKey = `ml175-ocr-submission:${fingerprint}`;
    const pending = this.pendingOcrSubmission(storageKey);

    if (!pending.documentId) {
      const form = new FormData();
      form.set('file', file);
      form.set('document_type', 'prescription');
      const document = await this.auth.postAuthorizedForm<{ id: string }>(
        `patients/${encodeURIComponent(patient)}/documents`,
        form,
      );
      this.ensurePatient(patient);
      if (!document.id)
        throw new Error('The document service did not return a document reference.');
      pending.documentId = document.id;
      this.savePendingOcrSubmission(storageKey, pending);
    }

    const job = await this.auth.postAuthorized<PrescriptionOcrJob>(
      `patients/${encodeURIComponent(patient)}/prescription-ocr-jobs`,
      { original_document_id: pending.documentId },
      { 'Idempotency-Key': pending.jobKey },
    );
    this.ensurePatient(patient);
    if (job.patient_user_id !== patient || job.original_document_id !== pending.documentId) {
      throw new Error('The OCR service returned a job for a different document.');
    }
    this.removePendingOcrSubmission(storageKey);
    return job;
  }

  async retryOcrJob(jobId: string): Promise<PrescriptionOcrJob> {
    const patient = this.patientId();
    const job = await this.auth.postAuthorized<PrescriptionOcrJob>(
      `prescription-ocr-jobs/${encodeURIComponent(jobId)}/retry`,
      { reason: 'Patient requested another OCR attempt after reviewing the previous failure.' },
    );
    this.ensurePatient(patient);
    if (job.patient_user_id !== patient) throw new HttpErrorResponse({ status: 404 });
    return job;
  }

  async loadOcrOriginal(documentId: string): Promise<{ file: File; contentType: string }> {
    const patient = this.patientId();
    const response = await this.auth.getAuthorizedBlobResponse(
      `documents/${encodeURIComponent(documentId)}/content`,
    );
    this.ensurePatient(patient);
    const contentType = response.contentType?.split(';', 1)[0].trim().toLowerCase() ?? '';
    const extensions: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/jpeg': 'jpg',
      'image/png': 'png',
    };
    const extension = extensions[contentType];
    if (!extension || !response.blob.size) {
      throw new Error('The original prescription could not be previewed securely.');
    }
    return {
      file: new File([response.blob], `prescription-original.${extension}`, { type: contentType }),
      contentType,
    };
  }

  async createOcrDraft(
    jobId: string,
    draft: PrescriptionDraft,
  ): Promise<{ job: PrescriptionOcrJob; record: PatientPrescription }> {
    const patient = this.patientId();
    const job = await this.getOcrJob(jobId);
    if (job.status !== 'ready_for_review') {
      throw new Error('This OCR result is no longer available for review. Refresh its status.');
    }
    const idempotencyKey = this.ocrDraftIdempotencyKey(jobId);
    const payload = {
      claimed_prescriber: draft.prescriber.trim() || null,
      starts_on: draft.prescribedOn || null,
      ends_on: draft.endsOn || null,
      items: draft.medicines.map((item) => ({
        medicine_id: null,
        medicine_name_snapshot: item.name.trim(),
        strength: item.strength?.trim() || null,
        dose_text: item.dose.trim(),
        route: item.route?.trim() || null,
        frequency: item.frequency.trim(),
        duration_days: item.durationDays ?? null,
        instructions: item.instructions.trim() || null,
        quantity: this.quantityValue(item.quantity),
        quantity_unit: item.quantityUnit ?? null,
        is_prn: item.isPrn ?? false,
      })),
    };
    const result = await this.auth.postAuthorized<PrescriptionOcrDraftCreated>(
      `patients/${encodeURIComponent(patient)}/prescription-ocr-jobs/${encodeURIComponent(jobId)}/draft`,
      payload,
      { 'Idempotency-Key': idempotencyKey },
    );
    this.ensurePatient(patient);
    if (
      result.job.patient_user_id !== patient ||
      result.job.status !== 'draft_created' ||
      result.prescription.prescription.patient_user_id !== patient ||
      result.prescription.prescription.source !== 'patient'
    ) {
      throw new Error('The OCR draft could not be confirmed by the server.');
    }
    try {
      sessionStorage.removeItem(`ml175-ocr-draft:${jobId}`);
    } catch {
      // The acknowledged draft remains valid when browser storage is unavailable.
    }
    return { job: result.job, record: this.map(result.prescription) };
  }

  async getOcrResultDraft(job: PrescriptionOcrJob): Promise<PatientPrescription> {
    const patient = this.patientId();
    if (job.status !== 'draft_created' || !job.resulting_prescription_id) {
      throw new Error('This OCR job does not have a saved prescription draft.');
    }
    const result = await this.api.get(job.resulting_prescription_id);
    this.ensurePatient(patient);
    if (
      result.prescription.patient_user_id !== patient ||
      result.prescription.source !== 'patient'
    ) {
      throw new HttpErrorResponse({ status: 404 });
    }
    return this.map(result);
  }

  async add(draft: PrescriptionDraft, attempt: SaveAttempt): Promise<PatientPrescription> {
    const patient = this.patientId();
    if (draft.evidence.length > 1) throw new Error('Select one original prescription document.');
    if (attempt.createUncertain)
      throw new Error('Check the prescription list for a saved draft before creating another.');
    if (draft.evidence[0] && !attempt.documentId) {
      const fingerprint = await this.evidenceFingerprint(patient, draft.evidence[0]);
      this.ensurePatient(patient);
      const pending = this.pendingUpload(fingerprint, attempt);
      const form = new FormData();
      form.set('file', draft.evidence[0]);
      form.set('document_type', 'prescription');
      const document = await this.auth.postAuthorizedForm<{ id: string }>(
        `patients/${encodeURIComponent(patient)}/documents`,
        form,
        { 'Idempotency-Key': pending.key },
      );
      this.acknowledgeUpload(pending);
      delete attempt.pendingUpload;
      this.ensurePatient(patient);
      attempt.documentId = document.id;
    }

    if (!attempt.draftId) {
      try {
        const result = await this.api.create(patient, {
          consultation_id: null,
          claimed_prescriber: draft.prescriber,
          starts_on: draft.prescribedOn,
          ends_on: draft.endsOn || null,
          original_document_id: attempt.documentId ?? null,
          items: draft.medicines.map((item) => ({
            medicine_id: null,
            medicine_name_snapshot: item.name,
            strength: item.strength?.trim() || null,
            dose_text: item.dose,
            frequency: item.frequency,
            instructions: item.instructions || null,
            route: item.route?.trim() || null,
            duration_days: item.durationDays ?? null,
            quantity: this.quantityText(item.quantity),
            quantity_unit: item.quantityUnit ?? null,
            is_prn: item.isPrn ?? false,
          })),
        });
        this.ensurePatient(patient);
        attempt.draftId = result.prescription.id;
      } catch (error) {
        attempt.createUncertain =
          !(error instanceof HttpErrorResponse) || !error.status || error.status >= 500;
        throw error;
      }
    }

    return this.confirm(attempt.draftId);
  }

  async confirm(id: string): Promise<PatientPrescription> {
    const patient = this.patientId();
    const result = await this.api.confirmPatientDraft(id);
    this.ensurePatient(patient);
    return this.map(result);
  }

  private async evidenceFingerprint(patient: string, file: File): Promise<string> {
    // Find a pending attempt without storing the file, filename, or patient ID.
    const fileBytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(new Error('Unable to read the evidence file.'));
      reader.readAsArrayBuffer(file);
    });
    // Copy into this realm before passing the bytes to WebCrypto. Test runners and
    // embedded browsers can return an ArrayBuffer from another JavaScript realm.
    const bytes = new Uint8Array(fileBytes);
    const hex = (digest: ArrayBuffer) =>
      Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
    const contentHash = hex(await crypto.subtle.digest('SHA-256', bytes));
    const context = new TextEncoder().encode(
      JSON.stringify([patient, file.name, file.type, contentHash]),
    );
    return 'ml164-pending-evidence:' + hex(await crypto.subtle.digest('SHA-256', context));
  }

  private validateOcrFile(file: File): void {
    if (!file.size || file.size > 10 * 1024 * 1024) {
      throw new Error('Choose a non-empty prescription file up to 10 MiB.');
    }
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const types: Record<string, string> = {
      pdf: 'application/pdf',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
    };
    const expected = types[extension];
    if (!expected || (file.type && file.type.toLowerCase() !== expected)) {
      throw new Error('Choose a PDF, JPEG or PNG prescription with a matching file type.');
    }
  }

  private pendingOcrSubmission(storageKey: string): PendingOcrSubmission {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored) {
        const value = JSON.parse(stored) as Partial<PendingOcrSubmission>;
        if (value.jobKey?.startsWith('ml175-ocr-job-v1:')) {
          return value as PendingOcrSubmission;
        }
      }
    } catch {
      // Continue with an in-memory attempt if session storage is unavailable or malformed.
    }
    const pending: PendingOcrSubmission = {
      jobKey: `ml175-ocr-job-v1:${crypto.randomUUID()}`,
    };
    this.savePendingOcrSubmission(storageKey, pending);
    return pending;
  }

  private savePendingOcrSubmission(storageKey: string, pending: PendingOcrSubmission): void {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(pending));
    } catch {
      // The in-memory request remains usable when browser storage is unavailable.
    }
  }

  private removePendingOcrSubmission(storageKey: string): void {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Successful server writes remain valid when browser storage is unavailable.
    }
  }

  private ocrDraftIdempotencyKey(jobId: string): string {
    const storageKey = `ml175-ocr-draft:${jobId}`;
    try {
      const existing = sessionStorage.getItem(storageKey);
      if (existing?.startsWith('ml175-reviewed-draft-v1:')) return existing;
    } catch {
      // Generate an in-memory key if browser storage is unavailable.
    }
    const key = `ml175-reviewed-draft-v1:${crypto.randomUUID()}`;
    try {
      sessionStorage.setItem(storageKey, key);
    } catch {
      // The current attempt can still be submitted without persistent browser storage.
    }
    return key;
  }

  private quantityValue(value: string | number | null | undefined): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private quantityText(value: string | number | null | undefined): string | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = this.quantityValue(value);
    return parsed === null ? null : String(parsed);
  }

  private pendingUpload(fingerprint: string, attempt: SaveAttempt) {
    if (attempt.pendingUpload?.fingerprint === fingerprint) return attempt.pendingUpload;

    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(fingerprint);
    } catch {
      // An in-memory attempt still supports retries when storage is unavailable.
    }
    const key = saved?.startsWith('ml164-evidence-v2:')
      ? saved
      : 'ml164-evidence-v2:' + crypto.randomUUID();
    attempt.pendingUpload = { fingerprint, key };
    try {
      sessionStorage.setItem(fingerprint, key);
    } catch {
      // The attempt keeps its key for the current page.
    }
    return attempt.pendingUpload;
  }

  private acknowledgeUpload(pending: NonNullable<SaveAttempt['pendingUpload']>): void {
    try {
      if (sessionStorage.getItem(pending.fingerprint) === pending.key) {
        sessionStorage.removeItem(pending.fingerprint);
      }
    } catch {
      // Storage can be unavailable even after an acknowledged upload.
    }
  }

  private patientId(): string {
    const id = this.roles.activeAccountId();
    if (!id || this.roles.activeRole() !== 'Patient') {
      throw new HttpErrorResponse({ status: 403 });
    }
    return id;
  }

  private ensurePatient(expected: string): void {
    if (this.patientId() !== expected) throw new HttpErrorResponse({ status: 403 });
  }

  private map({ prescription, items }: PrescriptionDetailResponse): PatientPrescription {
    return {
      id: prescription.id,
      source: 'Patient-added',
      verification: 'Not clinically verified',
      status: prescription.status,
      prescribedOn: prescription.starts_on ?? '',
      endsOn: prescription.ends_on,
      prescriber: prescription.claimed_prescriber ?? 'Prescriber not provided',
      evidenceId: prescription.original_document_id,
      medicines: items.map((item) => ({
        name: item.medicine_name_snapshot,
        strength: item.strength ?? null,
        dose: item.dose_text,
        frequency: item.frequency,
        instructions: item.instructions ?? '',
        route: item.route,
        durationDays: item.duration_days,
        quantity: item.quantity,
        quantityUnit: item.quantity_unit as PrescriptionQuantityUnit | null,
        isPrn: item.is_prn,
      })),
    };
  }
}
