import { describe, expect, it } from 'vitest';

import { PrescriptionDetailResponse } from '../models/prescription-api.model';
import {
  isPrescriptionPdfExportEligible,
  prescriptionPdfExportProblems,
} from './prescription-pdf-export.models';

function record(
  overrides: {
    source?: string;
    status?: string;
    version?: number;
    itemCount?: number;
  } = {},
): PrescriptionDetailResponse {
  const id = 'synthetic-prescription-01';
  return {
    prescription: {
      id,
      patient_user_id: 'synthetic-patient-01',
      consultation_id: 'synthetic-consultation-01',
      prescriber_user_id: 'synthetic-doctor-01',
      source: overrides.source ?? 'doctor',
      claimed_prescriber: null,
      review_status: 'approved',
      reviewed_by: 'synthetic-reviewer-01',
      reviewed_at: '2026-11-30T08:00:00Z',
      status: overrides.status ?? 'active',
      issued_at: '2026-11-30T07:00:00Z',
      starts_on: '2026-11-30',
      ends_on: '2026-12-30',
      previous_prescription_id: null,
      original_document_id: null,
      created_by: 'synthetic-doctor-01',
      created_at: '2026-11-30T06:00:00Z',
      updated_at: '2026-11-30T08:00:00Z',
      version: overrides.version ?? 2,
      status_reason: null,
    },
    items: Array.from({ length: overrides.itemCount ?? 2 }, (_, index) => ({
      id: `synthetic-item-${index + 1}`,
      prescription_id: id,
      medicine_id: `synthetic-medicine-${index + 1}`,
      medicine_name_snapshot: `Synthetic medicine ${index + 1}`,
      dose_text: 'One tablet',
      route: 'Oral',
      frequency: 'Once daily',
      duration_days: 30,
      instructions: 'Take with food',
      quantity: '30.000',
      quantity_unit: 'tablet',
      is_prn: false,
      suggested_reminder_times: [],
      created_at: '2026-11-30T06:00:00Z',
    })),
    reviews: [],
    lifecycle_events: [],
  };
}

describe('doctor prescription PDF export eligibility', () => {
  it('allows the current issued doctor prescription with its persisted items', () => {
    expect(isPrescriptionPdfExportEligible(record())).toBe(true);
  });

  it.each(['draft', 'superseded', 'unknown'])('rejects a %s prescription', (status) => {
    expect(isPrescriptionPdfExportEligible(record({ status }))).toBe(false);
  });

  it('rejects patient-added records and prescriptions without items', () => {
    expect(isPrescriptionPdfExportEligible(record({ source: 'patient' }))).toBe(false);
    expect(isPrescriptionPdfExportEligible(record({ itemCount: 0 }))).toBe(false);
  });

  it('explains why a draft, superseded record, or empty prescription cannot be exported', () => {
    expect(prescriptionPdfExportProblems(record({ status: 'draft' }))).toContain(
      'Issue the prescription before exporting it.',
    );
    expect(prescriptionPdfExportProblems(record({ status: 'superseded' }))).toContain(
      'This prescription version has been superseded. Reload the current version.',
    );
    expect(prescriptionPdfExportProblems(record({ itemCount: 0 }))).toContain(
      'This prescription has no items to export.',
    );
  });
});
