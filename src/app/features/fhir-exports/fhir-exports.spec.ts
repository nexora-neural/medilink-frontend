import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { AuthService } from '../../core/auth.service';
import { PrescriptionDetailResponse } from '../prescriptions/models/prescription-api.model';
import { FhirExportsApiService } from './fhir-exports-api.service';
import { FhirExports } from './fhir-exports';

const patientId = 'a1111111-1111-4111-8111-1111111111af';
const otherPatientId = 'b2222222-2222-4222-8222-2222222222bf';
const doctorItemId = 'c3333333-3333-4333-8333-33333333333c';
const patientItemId = 'd4444444-4444-4444-8444-44444444444d';
const secondDoctorItemId = 'e5555555-5555-4555-8555-55555555555e';
const uppercasePatientId = patientId.toUpperCase();
const mixedCasePatientId = `${patientId.slice(0, 1).toUpperCase()}${patientId.slice(1)}`;
const uppercaseDoctorItemId = doctorItemId.toUpperCase();

const patientResource = {
  resourceType: 'Patient' as const,
  id: patientId,
  identifier: [],
  name: [],
};
const medicationResource = {
  resourceType: 'MedicationRequest' as const,
  id: doctorItemId,
  status: 'active' as const,
  intent: 'order' as const,
  subject: { reference: `Patient/${patientId}` },
  medicationCodeableConcept: { text: 'Synthetic medicine' },
  authoredOn: '2026-11-29T10:00:00Z',
  dosageInstruction: [{ text: 'Dose: one tablet', asNeededBoolean: false }],
};
const secondMedicationResource = {
  ...medicationResource,
  id: secondDoctorItemId,
  medicationCodeableConcept: { text: 'Synthetic second medicine' },
};

function prescription(source: string, itemId: string): PrescriptionDetailResponse {
  return {
    prescription: {
      id: `${source}-prescription`,
      patient_user_id: patientId,
      consultation_id: null,
      prescriber_user_id: source === 'doctor' ? 'synthetic-doctor' : null,
      source,
      claimed_prescriber: null,
      review_status: 'not_required',
      reviewed_by: null,
      reviewed_at: null,
      status: 'active',
      issued_at: '2026-11-29T10:00:00Z',
      starts_on: null,
      ends_on: null,
      previous_prescription_id: null,
      original_document_id: null,
      created_by: 'synthetic-user',
      created_at: '2026-11-29T10:00:00Z',
      updated_at: '2026-11-29T10:00:00Z',
      version: 1,
      status_reason: null,
    },
    items: [
      {
        id: itemId,
        prescription_id: `${source}-prescription`,
        medicine_id: null,
        medicine_name_snapshot: 'Synthetic medicine',
        dose_text: 'one tablet',
        route: 'oral',
        frequency: 'once daily',
        duration_days: 5,
        instructions: null,
        quantity: '5',
        quantity_unit: 'tablet',
        is_prn: false,
        created_at: '2026-11-29T10:00:00Z',
      },
    ],
    reviews: [],
  };
}

describe('FhirExports', () => {
  const auth = { getOwnProfile: vi.fn() };
  const api = {
    patient: vi.fn(),
    medicationRequest: vi.fn(),
    prescriptionItems: vi.fn(),
  };
  let fixture: ComponentFixture<FhirExports>;
  let page: FhirExports;
  let roles: ActiveRoleService;

  async function setup(role: 'Patient' | 'Doctor' = 'Patient'): Promise<void> {
    TestBed.configureTestingModule({
      imports: [FhirExports],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: FhirExportsApiService, useValue: api },
      ],
    });
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('synthetic-user', [role.toLowerCase()]);
    fixture = TestBed.createComponent(FhirExports);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      if (role === 'Patient') expect(page.patientId()).toBe(patientId);
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    auth.getOwnProfile.mockResolvedValue({ user: { id: patientId }, patient_profile: null });
    api.prescriptionItems.mockResolvedValue([
      prescription('doctor', doctorItemId),
      prescription('patient', patientItemId),
    ]);
    api.patient.mockResolvedValue(patientResource);
    api.medicationRequest.mockResolvedValue(medicationResource);
  });

  it('loads the signed-in patient and saved items again after refresh', async () => {
    api.prescriptionItems.mockResolvedValue([
      prescription('doctor', doctorItemId),
      prescription('doctor', secondDoctorItemId),
      prescription('patient', patientItemId),
    ]);
    api.medicationRequest.mockImplementation(async (id: string) =>
      id === secondDoctorItemId ? secondMedicationResource : medicationResource,
    );
    await setup();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.listState()).toBe('ready');
    });

    expect(api.prescriptionItems).toHaveBeenCalledExactlyOnceWith(patientId);
    expect(fixture.nativeElement.textContent).toContain('Patient-created');
    await page.exportAllEligible();
    fixture.detectChanges();
    expect(api.medicationRequest).toHaveBeenCalledTimes(2);
    expect(api.medicationRequest).toHaveBeenNthCalledWith(1, doctorItemId);
    expect(api.medicationRequest).toHaveBeenNthCalledWith(2, secondDoctorItemId);
    expect(page.itemResults()[doctorItemId].subject.reference).toBe(`Patient/${patientId}`);
    expect(page.itemResults()[secondDoctorItemId].id).toBe(secondDoctorItemId);
    expect(page.itemResults()[secondDoctorItemId].medicationCodeableConcept.text).toBe(
      'Synthetic second medicine',
    );
    expect(page.itemResults()[patientItemId]).toBeUndefined();

    await page.loadOwnPatientData();
    expect(auth.getOwnProfile).toHaveBeenCalledTimes(2);
    expect(api.prescriptionItems).toHaveBeenCalledTimes(2);
    expect(page.itemResults()).toEqual({});
  });

  it.each([patientId, uppercasePatientId, mixedCasePatientId, ` ${uppercasePatientId} `])(
    'normalizes a %s patient UUID before exporting the Patient resource',
    async (enteredId) => {
      await setup('Doctor');
      page.patientId.set(enteredId);
      api.patient.mockResolvedValueOnce({ ...patientResource, id: uppercasePatientId });

      await page.exportPatient();

      expect(api.patient).toHaveBeenCalledExactlyOnceWith(patientId);
      expect(page.patientState()).toBe('ready');
      expect(page.patientResult()?.id.toLowerCase()).toBe(patientId);
    },
  );

  it.each([
    ['a different patient UUID', { ...patientResource, id: otherPatientId }],
    ['an unexpected resource type', { ...patientResource, resourceType: 'Observation' }],
  ])('rejects a Patient export with %s', async (_reason, response) => {
    await setup('Doctor');
    page.patientId.set(uppercasePatientId);
    api.patient.mockResolvedValueOnce(response);

    await page.exportPatient();

    expect(api.patient).toHaveBeenCalledExactlyOnceWith(patientId);
    expect(page.patientResult()).toBeNull();
    expect(page.patientState()).toBe('error');
    expect(page.patientMessage()).toContain('FHIR exports are unavailable');
  });

  it('normalizes the patient UUID before loading saved prescription items', async () => {
    await setup('Doctor');
    page.patientId.set(` ${uppercasePatientId} `);

    await page.loadPrescriptions();

    expect(api.prescriptionItems).toHaveBeenCalledExactlyOnceWith(patientId);
    expect(page.listState()).toBe('ready');
  });

  it.each([uppercasePatientId, mixedCasePatientId])(
    'accepts equivalent patient and item UUID casing for an individual MedicationRequest',
    async (enteredPatientId) => {
      await setup('Doctor');
      page.patientId.set(enteredPatientId);
      api.medicationRequest.mockResolvedValueOnce({
        ...medicationResource,
        id: uppercaseDoctorItemId,
        subject: { reference: `Patient/${uppercasePatientId}` },
      });

      await page.exportMedicationRequest(` ${uppercaseDoctorItemId} `);

      expect(api.medicationRequest).toHaveBeenCalledExactlyOnceWith(doctorItemId);
      expect(page.itemResults()[` ${uppercaseDoctorItemId} `].id).toBe(uppercaseDoctorItemId);
      expect(page.itemMessages()).toEqual({});
    },
  );

  it('exports a batch with mixed-case patient references and item IDs using canonical request IDs', async () => {
    await setup('Doctor');
    page.patientId.set(uppercasePatientId);
    api.prescriptionItems.mockResolvedValueOnce([
      prescription('doctor', uppercaseDoctorItemId),
      prescription('doctor', secondDoctorItemId),
    ]);
    api.medicationRequest.mockImplementation(async (id: string) =>
      id === doctorItemId
        ? {
            ...medicationResource,
            id: uppercaseDoctorItemId,
            subject: { reference: `Patient/${mixedCasePatientId}` },
          }
        : {
            ...secondMedicationResource,
            subject: { reference: `Patient/${patientId}` },
          },
    );
    await page.loadPrescriptions();

    await page.exportAllEligible();

    expect(api.medicationRequest).toHaveBeenNthCalledWith(1, doctorItemId);
    expect(api.medicationRequest).toHaveBeenNthCalledWith(2, secondDoctorItemId);
    expect(page.itemResults()[uppercaseDoctorItemId].id).toBe(uppercaseDoctorItemId);
    expect(page.itemResults()[secondDoctorItemId].subject.reference).toBe(`Patient/${patientId}`);
    expect(page.listMessage()).toContain('2 MedicationRequest');
  });

  it.each([
    ['a different item UUID', { ...medicationResource, id: secondDoctorItemId }],
    [
      'a different patient UUID',
      {
        ...medicationResource,
        subject: { reference: `Patient/${otherPatientId}` },
      },
    ],
    [
      'a malformed patient reference',
      {
        ...medicationResource,
        subject: { reference: `Patient/${patientId}/_history/1` },
      },
    ],
    ['a malformed item UUID', { ...medicationResource, id: 'not-a-uuid' }],
    ['an unexpected resource type', { ...medicationResource, resourceType: 'Observation' }],
  ])('rejects an individual MedicationRequest with %s', async (_reason, response) => {
    await setup('Doctor');
    page.patientId.set(uppercasePatientId);
    api.medicationRequest.mockResolvedValueOnce(response);

    await page.exportMedicationRequest(uppercaseDoctorItemId);

    expect(page.itemResults()).toEqual({});
    expect(page.itemMessages()[uppercaseDoctorItemId]).toBeTruthy();
  });

  it.each([
    ['a mismatched item ID', { ...secondMedicationResource, id: doctorItemId }],
    [
      'a mismatched patient reference',
      {
        ...secondMedicationResource,
        subject: { reference: `Patient/${otherPatientId}` },
      },
    ],
    [
      'a malformed patient reference',
      {
        ...secondMedicationResource,
        subject: { reference: `Patient/${patientId}/extra` },
      },
    ],
    ['an unexpected resource type', { ...secondMedicationResource, resourceType: 'Observation' }],
  ])('rejects the entire batch when one resource has %s', async (_reason, badResource) => {
    await setup('Doctor');
    page.patientId.set(uppercasePatientId);
    api.prescriptionItems.mockResolvedValueOnce([
      prescription('doctor', doctorItemId),
      prescription('doctor', secondDoctorItemId),
    ]);
    api.medicationRequest.mockImplementation(async (id: string) =>
      id === doctorItemId ? medicationResource : badResource,
    );
    await page.loadPrescriptions();

    await page.exportAllEligible();

    expect(page.itemResults()).toEqual({});
    expect(page.listMessage()).toContain('FHIR exports are unavailable');
  });

  it('clears displayed data when an item is unavailable by source or access policy', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    page.itemResults.set({ [doctorItemId]: medicationResource });
    api.medicationRequest.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));

    await page.exportMedicationRequest(patientItemId);

    expect(page.listState()).toBe('denied');
    expect(page.prescriptions()).toEqual([]);
    expect(page.itemResults()).toEqual({});
    expect(page.listMessage()).toContain('not available');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Synthetic medicine');
  });

  it('clears all displayed FHIR resources when a batch export session expires', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    await page.exportPatient();
    page.itemResults.set({ [doctorItemId]: medicationResource });
    page.itemMessages.set({ [doctorItemId]: 'A previous item error' });
    api.medicationRequest.mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));

    await page.exportAllEligible();

    expect(page.patientResult()).toBeNull();
    expect(page.patientState()).toBe('expired');
    expect(page.patientMessage()).toContain('session expired');
    expect(page.itemResults()).toEqual({});
    expect(page.itemMessages()).toEqual({});
    expect(page.prescriptions()).toEqual([]);
    expect(page.listState()).toBe('expired');
    expect(page.listMessage()).toContain('session expired');
    expect(page.exportingEligibleItems()).toBe(false);
    expect(page.busyItemIds()).toEqual([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Synthetic medicine');
  });

  it('recovers batch controls when Patient export starts during a batch', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    let resolveBatch!: (resource: typeof medicationResource) => void;
    api.medicationRequest.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBatch = resolve;
        }),
    );

    const batch = page.exportAllEligible();
    expect(page.exportingEligibleItems()).toBe(true);
    expect(page.busyItemIds()).toEqual([doctorItemId]);

    await page.exportPatient();

    expect(page.patientResult()).toEqual(patientResource);
    expect(page.exportingEligibleItems()).toBe(false);
    expect(page.busyItemIds()).toEqual([]);

    resolveBatch(medicationResource);
    await batch;

    expect(page.patientResult()).toEqual(patientResource);
    expect(page.itemResults()).toEqual({});
    expect(page.exportingEligibleItems()).toBe(false);
    expect(page.busyItemIds()).toEqual([]);
  });

  it('prevents Patient export while prescription items load and restores controls', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    let resolveList!: (items: PrescriptionDetailResponse[]) => void;
    api.prescriptionItems.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    const loading = page.loadPrescriptions();
    fixture.detectChanges();
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    );
    const patientButton = buttons.find((button) => button.textContent?.includes('Export Patient'));
    const reloadButton = buttons.find((button) => button.textContent?.includes('Loading items'));
    const patientInput = fixture.nativeElement.querySelector(
      '#fhir-patient-id',
    ) as HTMLInputElement;
    expect(patientButton?.disabled).toBe(true);
    await page.exportPatient();
    expect(api.patient).not.toHaveBeenCalled();

    resolveList([prescription('doctor', doctorItemId)]);
    await loading;
    fixture.detectChanges();
    expect(page.listState()).toBe('ready');
    expect(patientButton?.disabled).toBe(false);
    expect(reloadButton?.disabled).toBe(false);
    expect(patientInput.disabled).toBe(false);
    await page.exportPatient();
    expect(page.patientResult()).toEqual(patientResource);
  });

  it('prevents batch export while a Patient export is running', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    let resolvePatient!: (resource: typeof patientResource) => void;
    api.patient.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePatient = resolve;
      }),
    );

    const patientExport = page.exportPatient();
    fixture.detectChanges();

    const batchButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Export all eligible items'));
    expect(batchButton?.disabled).toBe(true);

    await page.exportAllEligible();

    expect(api.medicationRequest).not.toHaveBeenCalled();
    expect(page.exportingEligibleItems()).toBe(false);

    resolvePatient(patientResource);
    await patientExport;
    fixture.detectChanges();

    expect(page.patientResult()).toEqual(patientResource);
    expect(batchButton?.disabled).toBe(false);
  });

  it('clears a prior Patient resource after an export service failure', async () => {
    await setup();
    await page.exportPatient();
    expect(page.patientResult()).toEqual(patientResource);
    api.patient.mockRejectedValueOnce(new HttpErrorResponse({ status: 503, error: 'private' }));

    await page.exportPatient();

    expect(page.patientResult()).toBeNull();
    expect(page.patientState()).toBe('error');
    expect(page.patientMessage()).toContain('temporarily unavailable');
    expect(page.patientMessage()).not.toContain('private');
  });

  it('ignores an old response after the patient changes', async () => {
    await setup('Doctor');
    page.patientId.set(patientId);
    let resolvePatient!: (resource: typeof patientResource) => void;
    api.patient.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePatient = resolve;
      }),
    );

    const pending = page.exportPatient();
    page.patientId.set(otherPatientId);
    page.patientChanged();
    resolvePatient(patientResource);
    await pending;

    expect(page.patientResult()).toBeNull();
    expect(page.patientState()).toBe('idle');
  });

  it('requires a valid identifier before making requests', async () => {
    await setup('Doctor');
    page.patientId.set('not-a-uuid');

    await page.exportPatient();
    expect(page.patientState()).toBe('invalid');
    await page.loadPrescriptions();

    expect(page.listState()).toBe('invalid');
    expect(api.patient).not.toHaveBeenCalled();
    expect(api.prescriptionItems).not.toHaveBeenCalled();
  });

  it('rejects a malformed prescription item ID before requesting the FHIR resource', async () => {
    await setup('Doctor');
    page.patientId.set(patientId);

    await page.exportMedicationRequest('not-a-uuid');

    expect(api.medicationRequest).not.toHaveBeenCalled();
    expect(page.itemResults()).toEqual({});
    expect(page.itemMessages()['not-a-uuid']).toBeTruthy();
  });

  it('clears account-specific results when the authenticated account changes', async () => {
    await setup();
    await vi.waitFor(() => expect(page.listState()).toBe('ready'));
    page.patientResult.set(patientResource);

    roles.setAccountRoles('another-synthetic-user', ['patient']);

    expect(page.patientId()).toBe('');
    expect(page.patientResult()).toBeNull();
    expect(page.prescriptions()).toEqual([]);
  });
});
