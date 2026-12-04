import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth.service';
import {
  PrescriptionDetailPageResponse,
  PrescriptionDetailResponse,
  PrescriptionInput,
  PrescriptionReviewResponse,
  PrescriptionStatusAction,
  PrescriptionVersionAction,
} from '../models/prescription-api.model';

export class EvidenceLinkUnavailableError extends Error {}

@Injectable({ providedIn: 'root' })
export class PrescriptionApiService {
  private readonly auth = inject(AuthService);

  list(
    patientId: string,
    page = 1,
    pageSize = 20,
    source?: 'patient',
  ): Promise<PrescriptionDetailPageResponse> {
    const patient = encodeURIComponent(patientId);

    return this.auth.getAuthorized<PrescriptionDetailPageResponse>(
      `patients/${patient}/prescriptions?page=${page}&page_size=${pageSize}${source ? '&source=patient' : ''}`,
    );
  }

  get(prescriptionId: string): Promise<PrescriptionDetailResponse> {
    return this.auth.getAuthorized<PrescriptionDetailResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}`,
    );
  }

  async downloadPdf(prescriptionId: string): Promise<{ blob: Blob; filename: string }> {
    const response = await this.auth.getAuthorizedBlobResponse(
      `prescriptions/${encodeURIComponent(prescriptionId)}/pdf`,
    );
    const contentType = response.contentType?.split(';', 1)[0].trim().toLowerCase();

    if (contentType !== 'application/pdf') {
      throw new Error('The PDF service returned an unexpected file type.');
    }

    return {
      blob: response.blob,
      filename: filenameFromContentDisposition(
        response.contentDisposition,
        `prescription-${prescriptionId}.pdf`,
      ),
    };
  }

  async create(
    patientId: string,
    payload: PrescriptionInput & { evidence_prescription_id?: string },
  ): Promise<PrescriptionDetailResponse> {
    if (payload.evidence_prescription_id) {
      const evidence = await this.get(payload.evidence_prescription_id);
      if (evidence.prescription.evidence_prescription_id === undefined) {
        throw new EvidenceLinkUnavailableError('Linked drafts are unavailable on this server.');
      }
    }
    return this.auth.postAuthorized<PrescriptionDetailResponse>(
      `patients/${encodeURIComponent(patientId)}/prescriptions`,
      payload,
    );
  }
  reviewEvidence(id: string, outcome: string, notes: string | null, key: string) {
    return this.auth.postAuthorizedWithKey<PrescriptionReviewResponse>(
      `prescriptions/${encodeURIComponent(id)}/reviews`,
      { outcome, ...(notes?.trim() ? { notes: notes.trim() } : {}) },
      key,
    );
  }

  update(
    prescriptionId: string,
    version: number,
    payload: PrescriptionInput,
  ): Promise<PrescriptionDetailResponse> {
    return this.auth.putAuthorized<PrescriptionDetailResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/draft`,
      payload,
      { 'If-Match': String(version) },
    );
  }

  confirmPatientDraft(prescriptionId: string): Promise<PrescriptionDetailResponse> {
    return this.auth.postAuthorized<PrescriptionDetailResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/confirm`,
      null,
    );
  }

  issue(prescriptionId: string, version: number): Promise<PrescriptionDetailResponse> {
    return this.auth.postAuthorized<PrescriptionDetailResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/issue?expected_version=${version}`,
      null,
    );
  }

  history(prescriptionId: string, page = 1): Promise<PrescriptionDetailPageResponse> {
    return this.auth.getAuthorized<PrescriptionDetailPageResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/history?page=${page}`,
    );
  }

  lifecycle(
    prescriptionId: string,
    version: number,
    action: PrescriptionStatusAction | PrescriptionVersionAction,
    payload: { reason: string } | (PrescriptionInput & { reason: string }),
  ): Promise<PrescriptionDetailResponse> {
    return this.auth.postAuthorized<PrescriptionDetailResponse>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/${action}`,
      payload,
      { 'If-Match': String(version) },
    );
  }

  discardLinkedDraft(prescriptionId: string, version: number, reason: string): Promise<void> {
    return this.auth.postAuthorized<void>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/discard`,
      { reason },
      { 'If-Match': String(version) },
    );
  }

  deleteDraft(prescriptionId: string): Promise<void> {
    return this.auth.deleteAuthorized<void>(
      `prescriptions/${encodeURIComponent(prescriptionId)}/draft`,
    );
  }
}

function filenameFromContentDisposition(
  contentDisposition: string | null,
  fallback: string,
): string {
  if (!contentDisposition) return fallback;

  const encodedName = contentDisposition.match(/filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i)?.[1];
  const regularName = contentDisposition.match(/filename\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]+))/i);
  const rawName = encodedName ?? regularName?.[1]?.replace(/\\([\\"])/g, '$1') ?? regularName?.[2];
  if (!rawName) return fallback;

  let filename = rawName.trim();
  if (encodedName) {
    try {
      filename = decodeURIComponent(filename);
    } catch {
      return fallback;
    }
  }

  const safeName = filename
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();

  return safeName && /\.pdf$/i.test(safeName) ? safeName : fallback;
}
