import { inject, Injectable, InjectionToken } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PrescriptionDetailResponse } from '../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';

export interface PrescriptionDraft {
  prescribedOn: string;
  prescriber: string;
  medicines: { name: string; dose: string; frequency: string; instructions: string }[];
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
  draftId?: string;
  createUncertain?: boolean;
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

  async add(draft: PrescriptionDraft, attempt: SaveAttempt): Promise<PatientPrescription> {
    const patient = this.patientId();
    if (draft.evidence.length > 1) throw new Error('Select one original prescription document.');
    if (attempt.createUncertain)
      throw new Error('Check the prescription list for a saved draft before creating another.');
    if (draft.evidence[0] && !attempt.documentId) {
      const uploadKey = await this.evidenceKey(patient, draft.evidence[0]);
      this.ensurePatient(patient);
      const form = new FormData();
      form.set('file', draft.evidence[0]);
      form.set('document_type', 'prescription');
      const document = await this.auth.postAuthorizedForm<{ id: string }>(
        `patients/${encodeURIComponent(patient)}/documents`,
        form,
        { 'Idempotency-Key': uploadKey },
      );
      this.ensurePatient(patient);
      attempt.documentId = document.id;
    }

    if (!attempt.draftId) {
      try {
        const result = await this.api.create(patient, {
          consultation_id: null,
          claimed_prescriber: draft.prescriber,
          starts_on: draft.prescribedOn,
          ends_on: null,
          original_document_id: attempt.documentId ?? null,
          items: draft.medicines.map((item) => ({
            medicine_id: null,
            medicine_name_snapshot: item.name,
            dose_text: item.dose,
            frequency: item.frequency,
            instructions: item.instructions || null,
            route: null,
            duration_days: null,
            quantity: null,
            quantity_unit: null,
            is_prn: false,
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

  private async evidenceKey(patient: string, file: File): Promise<string> {
    // Bind retries (including a reselected file after reload) to the same private
    // evidence bytes. No token, filename or clinical content is stored locally.
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(new Error('Unable to read the evidence file.'));
      reader.readAsArrayBuffer(file);
    });
    const hex = (digest: ArrayBuffer) =>
      Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
    const contentHash = hex(await crypto.subtle.digest('SHA-256', bytes));
    const context = new TextEncoder().encode(
      JSON.stringify([patient, file.name, file.type, contentHash]),
    );
    return 'ml164-evidence-v1:' + hex(await crypto.subtle.digest('SHA-256', context));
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
      prescriber: prescription.claimed_prescriber ?? 'Prescriber not provided',
      evidenceId: prescription.original_document_id,
      medicines: items.map((item) => ({
        name: item.medicine_name_snapshot,
        dose: item.dose_text,
        frequency: item.frequency,
        instructions: item.instructions ?? '',
      })),
    };
  }
}

export interface PrescriptionOcrDraft {
  prescribedOn: string;
  prescriber: string;
  clinic: string;
  notes: string;
  medicines: { name: string; strength: string; instructions: string }[];
}
export type PrescriptionOcrResult =
  { status: 'completed'; draft: PrescriptionOcrDraft } | { status: 'unreadable' };
export interface PatientPrescriptionOcrProcessor {
  extract(file: File): Promise<PrescriptionOcrResult>;
}
/** ML-175 replaces this preview with the authenticated OCR API adapter. */
@Injectable()
export class PatientPrescriptionOcrPreviewProcessor implements PatientPrescriptionOcrProcessor {
  async extract(_file: File): Promise<PrescriptionOcrResult> {
    // Keep the processing screen visible in the local UI preview.
    await new Promise((resolve) => setTimeout(resolve, 450));
    return {
      status: 'completed',
      draft: {
        prescribedOn: '',
        prescriber: '',
        clinic: '',
        notes: '',
        medicines: [{ name: '', strength: '', instructions: '' }],
      },
    };
  }
}
export const PATIENT_PRESCRIPTION_OCR_PROCESSOR =
  new InjectionToken<PatientPrescriptionOcrProcessor>('PatientPrescriptionOcrProcessor');
