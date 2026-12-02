import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import {
  PatientPrescriptionsStore,
  PrescriptionDraft,
  SaveAttempt,
} from './patient-prescriptions.store';

describe('Patient prescription API workflow', () => {
  const patient = 'self';
  const id = 'saved-prescription';
  const medicine = {
    name: 'Sample tablet',
    dose: '1 tablet',
    frequency: 'Daily',
    instructions: '',
  };
  const draft: PrescriptionDraft = {
    prescribedOn: '2026-01-01',
    prescriber: 'Example doctor',
    medicines: [medicine],
    evidence: [],
  };
  const saved = {
    prescription: {
      id,
      patient_user_id: patient,
      source: 'patient',
      status: 'active',
      starts_on: draft.prescribedOn,
      claimed_prescriber: draft.prescriber,
      original_document_id: 'doc',
    },
    items: [
      {
        medicine_name_snapshot: medicine.name,
        dose_text: medicine.dose,
        frequency: medicine.frequency,
        instructions: null,
      },
    ],
    reviews: [],
  };
  const auth = { getAuthorized: vi.fn(), postAuthorized: vi.fn(), postAuthorizedForm: vi.fn() };

  function configureStore() {
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    TestBed.inject(ActiveRoleService).setAccountRoles(patient, ['patient']);
    return TestBed.inject(PatientPrescriptionsStore);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
    configureStore();
  });

  it('uploads evidence, creates a patient draft and confirms with no request body', async () => {
    auth.postAuthorizedForm.mockResolvedValue({ id: 'doc' });
    auth.postAuthorized.mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
    const file = new File(['sample'], 'evidence.pdf', { type: 'application/pdf' });

    const result = await TestBed.inject(PatientPrescriptionsStore).add(
      { ...draft, evidence: [file] },
      {},
    );
    expect(auth.postAuthorizedForm).toHaveBeenCalledWith(
      'patients/self/documents',
      expect.any(FormData),
      { 'Idempotency-Key': expect.stringMatching(/^ml164-evidence-v2:[a-f0-9-]{36}$/) },
    );
    expect(auth.postAuthorizedForm.mock.calls[0][1].get('document_type')).toBe('prescription');
    expect(auth.postAuthorized).toHaveBeenNthCalledWith(
      1,
      'patients/self/prescriptions',
      expect.objectContaining({
        original_document_id: 'doc',
        consultation_id: null,
        items: [expect.objectContaining({ dose_text: '1 tablet', frequency: 'Daily' })],
      }),
    );
    expect(auth.postAuthorized).toHaveBeenNthCalledWith(
      2,
      'prescriptions/saved-prescription/confirm',
      null,
    );
    expect(result).toMatchObject({
      id,
      status: 'active',
      source: 'Patient-added',
      verification: 'Not clinically verified',
      evidenceId: 'doc',
    });
  });

  it('recovers a confirmation failure by retrying only the saved draft ID', async () => {
    auth.postAuthorized
      .mockResolvedValueOnce(saved)
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce(saved);
    const store = TestBed.inject(PatientPrescriptionsStore);
    const attempt: SaveAttempt = {};
    await expect(store.add(draft, attempt)).rejects.toMatchObject({ status: 503 });
    await expect(store.add(draft, attempt)).resolves.toMatchObject({ id });
    expect(auth.postAuthorized.mock.calls.map(([path]) => path)).toEqual([
      'patients/self/prescriptions',
      'prescriptions/saved-prescription/confirm',
      'prescriptions/saved-prescription/confirm',
    ]);
  });

  it('does not replay an uncertain draft creation', async () => {
    auth.postAuthorized.mockRejectedValue(new HttpErrorResponse({ status: 503 }));
    const store = TestBed.inject(PatientPrescriptionsStore);
    const attempt: SaveAttempt = {};
    await expect(store.add(draft, attempt)).rejects.toMatchObject({ status: 503 });
    await expect(store.add(draft, attempt)).rejects.toThrow('Check the prescription list');
    expect(auth.postAuthorized).toHaveBeenCalledTimes(1);
  });

  it('reuses the same upload key after a committed response is lost, after recreating the store', async () => {
    auth.postAuthorizedForm
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
      .mockResolvedValueOnce({ id: 'doc' });
    auth.postAuthorized.mockResolvedValue(saved);
    const store = TestBed.inject(PatientPrescriptionsStore);
    const evidence = new File(['committed evidence'], 'original.pdf', {
      type: 'application/pdf',
      lastModified: 1,
    });
    await expect(store.add({ ...draft, evidence: [evidence] }, {})).rejects.toMatchObject({
      status: 0,
    });
    TestBed.resetTestingModule();
    const reloadedStore = configureStore();
    const reselected = new File(['committed evidence'], 'original.pdf', {
      type: 'application/pdf',
      lastModified: 2,
    });
    await expect(
      reloadedStore.add({ ...draft, evidence: [reselected] }, {}),
    ).resolves.toMatchObject({
      evidenceId: 'doc',
    });
    expect(auth.postAuthorizedForm.mock.calls[0][2]).toEqual(
      auth.postAuthorizedForm.mock.calls[1][2],
    );
    expect(auth.postAuthorized).toHaveBeenCalledTimes(2); // one draft, one confirmation
  });

  it('uses separate uploads for independent submissions with identical evidence', async () => {
    auth.postAuthorizedForm
      .mockResolvedValueOnce({ id: 'doc-one' })
      .mockResolvedValueOnce({ id: 'doc-two' });
    auth.postAuthorized.mockImplementation(async (path, body) =>
      path.endsWith('/confirm')
        ? saved
        : { ...saved, prescription: { ...saved.prescription, id: body.original_document_id } },
    );
    const store = TestBed.inject(PatientPrescriptionsStore);
    const evidence = new File(['identical evidence'], 'original.pdf', { type: 'application/pdf' });
    for (let i = 0; i < 2; i++) await store.add({ ...draft, evidence: [evidence] }, {});
    const keys = auth.postAuthorizedForm.mock.calls.map((call) => call[2]['Idempotency-Key']);
    expect(new Set(keys).size).toBe(2);
    expect(auth.postAuthorized.mock.calls[0][1]).toMatchObject({ original_document_id: 'doc-one' });
    expect(auth.postAuthorized.mock.calls[2][1]).toMatchObject({ original_document_id: 'doc-two' });
    expect(
      Object.keys(sessionStorage).some((key) => key.startsWith('ml164-pending-evidence:')),
    ).toBe(false);
  });

  it('binds upload keys to the patient, filename, type and actual evidence bytes', async () => {
    auth.postAuthorizedForm.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const store = TestBed.inject(PatientPrescriptionsStore);
    for (const [contents, name, type, account] of [
      ['first', 'a.pdf', 'application/pdf', 'self'],
      ['second', 'a.pdf', 'application/pdf', 'self'],
      ['first', 'b.pdf', 'application/pdf', 'self'],
      ['first', 'a.pdf', 'image/png', 'self'],
      ['first', 'a.pdf', 'application/pdf', 'other'],
    ]) {
      TestBed.inject(ActiveRoleService).setAccountRoles(account, ['patient']);
      await expect(
        store.add({ ...draft, evidence: [new File([contents], name, { type })] }, {}),
      ).rejects.toMatchObject({ status: 0 });
    }
    const keys = auth.postAuthorizedForm.mock.calls.map((call) => call[2]['Idempotency-Key']);
    expect(new Set(keys).size).toBe(5);
  });

  it('reads persisted data again and filters other patients and clinical records', async () => {
    auth.getAuthorized
      .mockResolvedValueOnce({
        items: [
          saved,
          {
            ...saved,
            prescription: { ...saved.prescription, id: 'foreign', patient_user_id: 'other' },
          },
        ],
        page_size: 2,
        total: 3,
      })
      .mockResolvedValueOnce({
        items: [
          { ...saved, prescription: { ...saved.prescription, id: 'clinical', source: 'doctor' } },
        ],
        page_size: 2,
        total: 3,
      });
    const records = await TestBed.inject(PatientPrescriptionsStore).list();
    expect(auth.getAuthorized).toHaveBeenNthCalledWith(
      1,
      'patients/self/prescriptions?page=1&page_size=100&source=patient',
    );
    expect(auth.getAuthorized).toHaveBeenNthCalledWith(
      2,
      'patients/self/prescriptions?page=2&page_size=100&source=patient',
    );
    expect(records).toEqual([
      expect.objectContaining({ id, medicines: [medicine], evidenceId: 'doc' }),
    ]);
  });

  it('blocks API calls without a Patient role', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('doctor', ['doctor']);
    const store = TestBed.inject(PatientPrescriptionsStore);
    await expect(store.list()).rejects.toMatchObject({ status: 403 });
    await expect(store.add(draft, {})).rejects.toMatchObject({ status: 403 });
    expect(auth.getAuthorized).not.toHaveBeenCalled();
    expect(auth.postAuthorized).not.toHaveBeenCalled();
  });
});
