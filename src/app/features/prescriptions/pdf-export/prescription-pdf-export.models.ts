import { InjectionToken } from '@angular/core';
import { PrescriptionDetailResponse } from '../models/prescription-api.model';

export type PrescriptionPdfExportRecord = PrescriptionDetailResponse;

export interface PrescriptionPdfArtifact {
  blob: Blob;
  filename: string;
}

export interface PrescriptionPdfExportPort {
  load(id: string): Promise<PrescriptionPdfExportRecord | null>;
  download(id: string): Promise<PrescriptionPdfArtifact>;
}

export const PRESCRIPTION_PDF_EXPORT = new InjectionToken<PrescriptionPdfExportPort>(
  'PrescriptionPdfExportPort',
);

const exportableStatuses = new Set(['active', 'completed', 'cancelled', 'discontinued']);

export function isPrescriptionPdfExportEligible(
  record: PrescriptionPdfExportRecord | null | undefined,
): boolean {
  return (
    record?.prescription.source === 'doctor' &&
    exportableStatuses.has(record.prescription.status) &&
    Number.isInteger(record.prescription.version) &&
    record.prescription.version >= 1 &&
    record.items.length > 0
  );
}

export function prescriptionPdfExportProblems(record: PrescriptionPdfExportRecord): string[] {
  const { prescription } = record;
  const problems: string[] = [];

  if (prescription.source !== 'doctor') {
    problems.push('Only doctor-issued prescriptions can be exported from this workflow.');
  }
  if (prescription.status === 'draft') {
    problems.push('Issue the prescription before exporting it.');
  } else if (prescription.status === 'superseded') {
    problems.push('This prescription version has been superseded. Reload the current version.');
  } else if (!exportableStatuses.has(prescription.status)) {
    problems.push('This prescription lifecycle status cannot be exported.');
  }
  if (!Number.isInteger(prescription.version) || prescription.version < 1) {
    problems.push('The prescription version is invalid. Reload the prescription and try again.');
  }
  if (!record.items.length) {
    problems.push('This prescription has no items to export.');
  }

  return problems;
}
