import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';
import { PrescriptionDetailPageResponse } from '../prescriptions/models/prescription-api.model';
import { FhirMedicationRequestExport, FhirPatientExport } from './fhir-export.models';

@Injectable({ providedIn: 'root' })
export class FhirExportsApiService {
  private readonly auth = inject(AuthService);
  private readonly prescriptions = inject(PrescriptionApiService);

  patient(patientId: string): Promise<FhirPatientExport> {
    return this.auth.getAuthorizedFhir<FhirPatientExport>(
      `Patient/${encodeURIComponent(patientId)}`,
    );
  }

  medicationRequest(itemId: string): Promise<FhirMedicationRequestExport> {
    return this.auth.getAuthorizedFhir<FhirMedicationRequestExport>(
      `MedicationRequest/${encodeURIComponent(itemId)}`,
    );
  }

  async prescriptionItems(patientId: string): Promise<PrescriptionDetailPageResponse['items']> {
    const all: PrescriptionDetailPageResponse['items'] = [];
    let page = 1;
    let total = 0;

    do {
      const result = await this.prescriptions.list(patientId, page, 100);
      all.push(...result.items);
      total = result.total;
      page = result.page + 1;
    } while (all.length < total);

    return all;
  }
}

export function fhirExportFailure(error: unknown): {
  state: 'denied' | 'expired' | 'invalid' | 'unavailable';
  message: string;
} {
  if (!(error instanceof HttpErrorResponse)) {
    return {
      state: 'unavailable',
      message: 'FHIR exports are unavailable. Check the connection and try again.',
    };
  }

  if (error.status === 401) {
    return { state: 'expired', message: 'Your session expired. Sign in again to continue.' };
  }
  if (error.status === 403 || error.status === 404) {
    return {
      state: 'denied',
      message: 'This resource is not available for your account or current access grant.',
    };
  }
  if (error.status === 409) {
    return {
      state: 'invalid',
      message: 'This prescription is not in a state that can be exported.',
    };
  }
  if (error.status === 422) {
    return { state: 'invalid', message: 'Check the patient or item identifier and try again.' };
  }
  if (error.status === 429) {
    return { state: 'unavailable', message: 'Too many export requests. Wait briefly and retry.' };
  }
  if (error.status === 0) {
    return {
      state: 'unavailable',
      message: 'The export service could not be reached. Check that the local backend is running.',
    };
  }
  return {
    state: 'unavailable',
    message: 'The export service is temporarily unavailable. Try again shortly.',
  };
}
