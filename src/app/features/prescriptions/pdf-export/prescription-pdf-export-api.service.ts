import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';

import { PrescriptionApiService } from '../services/prescription-api.service';
import {
  PrescriptionPdfArtifact,
  PrescriptionPdfExportPort,
  PrescriptionPdfExportRecord,
} from './prescription-pdf-export.models';

@Injectable()
export class PrescriptionPdfExportApiService implements PrescriptionPdfExportPort {
  constructor(private readonly prescriptions: PrescriptionApiService) {}

  async load(id: string): Promise<PrescriptionPdfExportRecord | null> {
    try {
      return await this.prescriptions.get(id);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) return null;
      throw error;
    }
  }

  download(id: string): Promise<PrescriptionPdfArtifact> {
    return this.prescriptions.downloadPdf(id);
  }
}
