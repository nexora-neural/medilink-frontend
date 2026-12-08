import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth.service';
import { VaccinationDraft } from '../models/vaccination.model';
import { VaccinationStore } from './vaccination-store';

interface ApiRecord {
  id: string;
  patient_user_id: string;
  vaccine_name: string;
  administered_on: string;
  dose_details: string | null;
  next_dose_on: string | null;
  recorded_by: string;
  source: 'doctor' | 'patient';
  organization_id: string | null;
  notes: string | null;
  created_at: string;
  supersedes_id: string | null;
  correction_reason: string | null;
}

interface ApiPage {
  items: ApiRecord[];
  page: number;
  page_size: number;
  total: number;
}

describe('VaccinationStore', () => {
  const patientId = 'patient-user-001';
  const consultationId = 'consultation-001';

  const draft: VaccinationDraft = {
    vaccineName: 'Hepatitis B',
    administeredOn: '2025-10-20',
    doseDetails: 'Second dose',
    nextDoseOn: '2026-04-20',
    source: 'doctor',
    notes: 'Sample vaccination',
  };

  let store: VaccinationStore;

  const authSessionListeners = new Set<() => void>();

  const authMock = {
    getAuthorized: vi.fn(),
    postAuthorized: vi.fn(),
    postAuthorizedWithKey: vi.fn(),
    getOwnProfile: vi.fn(),
    onAuthSessionChanged: vi.fn((listener: () => void) => {
      authSessionListeners.add(listener);

      return () => {
        authSessionListeners.delete(listener);
      };
    }),
  };

  function createRecord(overrides: Partial<ApiRecord> = {}): ApiRecord {
    return {
      id: 'vaccination-001',
      patient_user_id: patientId,
      vaccine_name: 'COVID-19',
      administered_on: '2025-06-15',
      dose_details: 'First dose',
      next_dose_on: null,
      recorded_by: 'doctor-001',
      source: 'doctor',
      organization_id: 'organization-001',
      notes: 'Sample vaccination record',
      created_at: '2025-06-15T10:00:00Z',
      supersedes_id: null,
      correction_reason: null,
      ...overrides,
    };
  }

  function createPage(items: ApiRecord[], overrides: Partial<ApiPage> = {}): ApiPage {
    return {
      items,
      page: 1,
      page_size: 100,
      total: items.length,
      ...overrides,
    };
  }

  function setupStore(): void {
    TestBed.configureTestingModule({
      providers: [
        VaccinationStore,
        {
          provide: AuthService,
          useValue: authMock,
        },
      ],
    });

    store = TestBed.inject(VaccinationStore);
  }

  beforeEach(() => {
    authSessionListeners.clear();
    vi.clearAllMocks();

    authMock.getAuthorized.mockResolvedValue(createPage([]));
    authMock.postAuthorized.mockResolvedValue(createRecord());

    authMock.getOwnProfile.mockResolvedValue({
      user: {
        id: 'doctor-001',
        status: 'active',
      },
      roles: ['doctor'],
    });

    authMock.postAuthorizedWithKey.mockResolvedValue(
      createRecord({
        id: 'vaccination-corrected-001',
        supersedes_id: 'vaccination-001',
        correction_reason: 'Corrected dose details',
      }),
    );

    setupStore();
  });

  it('starts with empty vaccination records', () => {
    expect(store.current()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.totalCount()).toBe(0);
  });

  it('loads vaccination records from the patient API', async () => {
    const record = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));

    await store.load(patientId);

    expect(authMock.getAuthorized).toHaveBeenCalledWith(
      `patients/${patientId}/vaccinations?page=1&page_size=100`,
    );

    expect(store.current()).toHaveLength(1);
    expect(store.current()[0].id).toBe(record.id);
    expect(store.current()[0].vaccineName).toBe('COVID-19');
    expect(store.current()[0].patientUserId).toBe(patientId);
    expect(store.history()).toEqual([]);
    expect(store.totalCount()).toBe(1);
  });

  it('loads all patient vaccination pages', async () => {
    const first = createRecord();

    const second = createRecord({
      id: 'vaccination-002',
      vaccine_name: 'Influenza',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([first], { total: 101 }));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([second], { page: 2, total: 101 }));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([first]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([second]));

    await store.load(patientId);

    expect(authMock.getAuthorized).toHaveBeenCalledWith(
      `patients/${patientId}/vaccinations?page=2&page_size=100`,
    );

    expect(store.current().map((record) => record.id)).toEqual([first.id, second.id]);
  });

  it('loads previous versions from the history API', async () => {
    const original = createRecord();

    const previous = createRecord({
      id: 'vaccination-previous-001',
      vaccine_name: 'COVID-19',
      dose_details: 'Original dose',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original, previous]));

    await store.load(patientId);

    expect(authMock.getAuthorized).toHaveBeenCalledWith(
      `vaccinations/${original.id}/history?page=1&page_size=100`,
    );

    expect(store.current()).toHaveLength(1);
    expect(store.history()).toHaveLength(1);
    expect(store.history()[0].id).toBe(previous.id);
    expect(store.totalCount()).toBe(2);
  });

  it('loads all vaccination history pages', async () => {
    const current = createRecord();

    const firstPrevious = createRecord({
      id: 'vaccination-previous-001',
      dose_details: 'First previous version',
    });

    const secondPrevious = createRecord({
      id: 'vaccination-previous-002',
      dose_details: 'Second previous version',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([current]));
    authMock.getAuthorized.mockResolvedValueOnce(
      createPage([current, firstPrevious], { total: 101 }),
    );
    authMock.getAuthorized.mockResolvedValueOnce(
      createPage([secondPrevious], { page: 2, total: 101 }),
    );

    await store.load(patientId);

    expect(authMock.getAuthorized).toHaveBeenCalledWith(
      `vaccinations/${current.id}/history?page=2&page_size=100`,
    );

    expect(store.history().map((record) => record.id)).toEqual([
      firstPrevious.id,
      secondPrevious.id,
    ]);
  });

  it('does not include the current record twice in history', async () => {
    const record = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));

    await store.load(patientId);

    expect(store.current()).toHaveLength(1);
    expect(store.history()).toHaveLength(0);
    expect(store.totalCount()).toBe(1);
  });

  it('does not allow an older patient request to overwrite newer patient data', async () => {
    const firstPatientId = 'patient-user-001';
    const secondPatientId = 'patient-user-002';

    const firstPatientRecord = createRecord({
      id: 'vaccination-first-patient',
      patient_user_id: firstPatientId,
    });

    const secondPatientRecord = createRecord({
      id: 'vaccination-second-patient',
      patient_user_id: secondPatientId,
    });

    let resolveFirstRequest!: (page: ApiPage) => void;

    const firstRequest = new Promise<ApiPage>((resolve) => {
      resolveFirstRequest = resolve;
    });

    authMock.getAuthorized.mockImplementation((path: string) => {
      if (path.startsWith(`patients/${firstPatientId}/vaccinations`)) {
        return firstRequest;
      }

      if (path.startsWith(`patients/${secondPatientId}/vaccinations`)) {
        return Promise.resolve(createPage([secondPatientRecord]));
      }

      return Promise.resolve(createPage([]));
    });

    const firstLoad = store.load(firstPatientId);

    await store.load(secondPatientId);

    resolveFirstRequest(createPage([firstPatientRecord]));

    await firstLoad;

    expect(store.current()).toHaveLength(1);
    expect(store.current()[0].id).toBe(secondPatientRecord.id);
    expect(store.current()[0].patientUserId).toBe(secondPatientId);
  });

  it('rejects loading records without a patient account ID', async () => {
    await expect(store.load('   ')).rejects.toThrow(
      'A valid patient account is required to load vaccinations.',
    );

    expect(authMock.getAuthorized).not.toHaveBeenCalled();
  });

  it('maps API records to the vaccination model', async () => {
    const record = createRecord({
      dose_details: 'Booster dose',
      next_dose_on: '2026-10-10',
      notes: 'Updated notes',
      supersedes_id: 'vaccination-original-001',
      correction_reason: 'Previous entry was incorrect',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([record]));

    await store.load(patientId);

    const mapped = store.current()[0];

    expect(mapped).toMatchObject({
      id: record.id,
      patientUserId: patientId,
      patientReferenceId: patientId,
      vaccineName: 'COVID-19',
      administeredOn: '2025-06-15',
      doseDetails: 'Booster dose',
      nextDoseOn: '2026-10-10',
      recordedBy: 'doctor-001',
      source: 'doctor',
      organizationId: 'organization-001',
      notes: 'Updated notes',
      supersedesId: 'vaccination-original-001',
      correctionReason: 'Previous entry was incorrect',
    });
  });

  it('does not expose records belonging to another patient', async () => {
    const first = createRecord();

    const second = createRecord({
      id: 'vaccination-002',
      patient_user_id: 'patient-user-002',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([first, second]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([first]));

    await store.load(patientId);

    expect(store.recordsForPatient(patientId)).toHaveLength(1);
    expect(store.recordsForPatient('patient-user-002')).toHaveLength(0);
    expect(store.current().map((record) => record.patientUserId)).toEqual([patientId]);
  });

  it('clears vaccination data when the authentication session changes', async () => {
    const current = createRecord();

    const previous = createRecord({
      id: 'vaccination-previous-001',
      dose_details: 'Previous version',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([current]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([current, previous]));

    await store.load(patientId);

    expect(store.current()).toHaveLength(1);
    expect(store.history()).toHaveLength(1);
    expect(store.totalCount()).toBe(2);

    for (const listener of authSessionListeners) {
      listener();
    }

    expect(store.current()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.totalCount()).toBe(0);
    expect(store.recordsForPatient(patientId)).toEqual([]);
    expect(store.historyForPatient(patientId)).toEqual([]);
  });

  it('does not apply a delayed save response after switching patients', async () => {
    const firstPatientId = 'patient-user-001';
    const secondPatientId = 'patient-user-002';

    const firstPatientRecord = createRecord({
      id: 'vaccination-first-patient',
      patient_user_id: firstPatientId,
    });

    const secondPatientRecord = createRecord({
      id: 'vaccination-second-patient',
      patient_user_id: secondPatientId,
    });

    await store.load(firstPatientId);

    let resolveSave!: (record: ApiRecord) => void;

    const pendingSave = new Promise<ApiRecord>((resolve) => {
      resolveSave = resolve;
    });

    authMock.postAuthorized.mockReturnValueOnce(pendingSave);

    const saveRequest = store.add(draft, consultationId, firstPatientId);

    authMock.getAuthorized.mockResolvedValue(createPage([secondPatientRecord]));

    await store.load(secondPatientId);

    resolveSave(firstPatientRecord);

    const result = await saveRequest;

    expect(result).toEqual({ refreshed: false });
    expect(store.current().map((record) => record.id)).toEqual([secondPatientRecord.id]);
    expect(store.recordsForPatient(firstPatientId)).toEqual([]);
    expect(store.recordsForPatient(secondPatientId).map((record) => record.id)).toEqual([
      secondPatientRecord.id,
    ]);
  });

  it('does not apply a delayed save response after sign out', async () => {
    await store.load(patientId);

    let resolveSave!: (record: ApiRecord) => void;

    const pendingSave = new Promise<ApiRecord>((resolve) => {
      resolveSave = resolve;
    });

    authMock.postAuthorized.mockReturnValueOnce(pendingSave);

    const saveRequest = store.add(draft, consultationId, patientId);

    for (const listener of authSessionListeners) {
      listener();
    }

    resolveSave(
      createRecord({
        id: 'vaccination-delayed-save',
      }),
    );

    const result = await saveRequest;

    expect(result).toEqual({ refreshed: false });
    expect(store.current()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.totalCount()).toBe(0);
  });

  it('does not apply a delayed correction response after switching patients', async () => {
    const firstPatientId = 'patient-user-001';
    const secondPatientId = 'patient-user-002';

    const original = createRecord({
      id: 'vaccination-first-patient-original',
      patient_user_id: firstPatientId,
    });

    const secondPatientRecord = createRecord({
      id: 'vaccination-second-patient-record',
      patient_user_id: secondPatientId,
    });

    authMock.getAuthorized.mockResolvedValue(createPage([original]));

    await store.load(firstPatientId);

    let resolveCorrection!: (record: ApiRecord) => void;

    const pendingCorrection = new Promise<ApiRecord>((resolve) => {
      resolveCorrection = resolve;
    });

    authMock.postAuthorizedWithKey.mockReturnValueOnce(pendingCorrection);

    const correctionRequest = store.correct(
      original.id,
      draft,
      'Delayed correction',
      consultationId,
      firstPatientId,
    );

    await vi.waitFor(() => {
      expect(authMock.postAuthorizedWithKey).toHaveBeenCalledTimes(1);
    });

    authMock.getAuthorized.mockResolvedValue(createPage([secondPatientRecord]));

    await store.load(secondPatientId);

    resolveCorrection(
      createRecord({
        id: 'vaccination-delayed-correction',
        patient_user_id: firstPatientId,
        supersedes_id: original.id,
        correction_reason: 'Delayed correction',
      }),
    );

    const result = await correctionRequest;

    expect(result).toEqual({ refreshed: false });
    expect(store.current().map((record) => record.id)).toEqual([secondPatientRecord.id]);
    expect(store.recordsForPatient(firstPatientId)).toEqual([]);
    expect(store.recordsForPatient(secondPatientId).map((record) => record.id)).toEqual([
      secondPatientRecord.id,
    ]);
  });

  it('does not apply a delayed correction response after sign out', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValue(createPage([original]));

    await store.load(patientId);

    let resolveCorrection!: (record: ApiRecord) => void;

    const pendingCorrection = new Promise<ApiRecord>((resolve) => {
      resolveCorrection = resolve;
    });

    authMock.postAuthorizedWithKey.mockReturnValueOnce(pendingCorrection);

    const correctionRequest = store.correct(
      original.id,
      draft,
      'Delayed correction',
      consultationId,
      patientId,
    );

    await vi.waitFor(() => {
      expect(authMock.postAuthorizedWithKey).toHaveBeenCalledTimes(1);
    });

    for (const listener of authSessionListeners) {
      listener();
    }

    resolveCorrection(
      createRecord({
        id: 'vaccination-correction-after-signout',
        supersedes_id: original.id,
        correction_reason: 'Delayed correction',
      }),
    );

    const result = await correctionRequest;

    expect(result).toEqual({ refreshed: false });
    expect(store.current()).toEqual([]);
    expect(store.history()).toEqual([]);
    expect(store.totalCount()).toBe(0);
  });

  it('adds a vaccination using the patient API', async () => {
    const response = createRecord({
      id: 'vaccination-new-001',
      vaccine_name: 'Hepatitis B',
      administered_on: draft.administeredOn,
      dose_details: draft.doseDetails,
      next_dose_on: draft.nextDoseOn,
      notes: draft.notes,
    });

    authMock.postAuthorized.mockResolvedValueOnce(response);

    const result = await store.add(draft, consultationId, patientId);

    expect(authMock.postAuthorized).toHaveBeenCalledWith(`patients/${patientId}/vaccinations`, {
      consultation_id: consultationId,
      vaccine_name: 'Hepatitis B',
      administered_on: '2025-10-20',
      dose_details: 'Second dose',
      next_dose_on: '2026-04-20',
      notes: 'Sample vaccination',
    });

    expect(result).toEqual({ refreshed: true });
    expect(store.current()).toHaveLength(1);
    expect(store.current()[0].vaccineName).toBe('Hepatitis B');
    expect(store.current()[0].supersedesId).toBeNull();
  });

  it('omits blank optional fields from the create request', async () => {
    const minimalDraft: VaccinationDraft = {
      vaccineName: 'Influenza',
      administeredOn: '2025-10-20',
      doseDetails: '   ',
      nextDoseOn: null,
      source: 'doctor',
      notes: '   ',
    };

    await store.add(minimalDraft, consultationId, patientId);

    expect(authMock.postAuthorized).toHaveBeenCalledWith(`patients/${patientId}/vaccinations`, {
      consultation_id: consultationId,
      vaccine_name: 'Influenza',
      administered_on: '2025-10-20',
    });
  });

  it('rejects adding a vaccination without a consultation', async () => {
    await expect(store.add(draft, '   ', patientId)).rejects.toThrow(
      'An active consultation is required to add a vaccination.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('rejects adding a vaccination without a patient ID', async () => {
    await expect(store.add(draft, consultationId, '   ')).rejects.toThrow(
      'Select a valid patient before adding a vaccination.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('rejects an empty vaccine name', async () => {
    const invalidDraft = {
      ...draft,
      vaccineName: '   ',
    };

    await expect(store.add(invalidDraft, consultationId, patientId)).rejects.toThrow(
      'Enter the vaccine name.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('rejects a future vaccination date', async () => {
    const invalidDraft = {
      ...draft,
      administeredOn: '2099-01-01',
    };

    await expect(store.add(invalidDraft, consultationId, patientId)).rejects.toThrow(
      'Vaccination date cannot be in the future.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('rejects a next-dose date before the administered date', async () => {
    const invalidDraft = {
      ...draft,
      nextDoseOn: '2025-01-01',
    };

    await expect(store.add(invalidDraft, consultationId, patientId)).rejects.toThrow(
      'Next-dose date cannot be before the vaccination date.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('rejects non-doctor vaccination entries', async () => {
    const invalidDraft = {
      ...draft,
      source: 'patient' as const,
    };

    await expect(store.add(invalidDraft, consultationId, patientId)).rejects.toThrow(
      'Only doctors can add vaccination records here.',
    );

    expect(authMock.postAuthorized).not.toHaveBeenCalled();
  });

  it('corrects a vaccination and preserves the original in history', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    const correctionDraft: VaccinationDraft = {
      ...draft,
      vaccineName: 'COVID-19',
      administeredOn: '2025-06-15',
      doseDetails: 'Corrected booster dose',
      nextDoseOn: null,
    };

    const corrected = createRecord({
      id: 'vaccination-corrected-001',
      vaccine_name: 'COVID-19',
      administered_on: '2025-06-15',
      dose_details: 'Corrected booster dose',
      next_dose_on: null,
      supersedes_id: original.id,
      correction_reason: 'Corrected dose details',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(corrected);

    const result = await store.correct(
      original.id,
      correctionDraft,
      'Corrected dose details',
      consultationId,
      patientId,
    );

    expect(authMock.getOwnProfile).toHaveBeenCalledTimes(1);

    expect(authMock.postAuthorizedWithKey).toHaveBeenCalledWith(
      `vaccinations/${original.id}/versions`,
      {
        consultation_id: consultationId,
        vaccine_name: 'COVID-19',
        administered_on: '2025-06-15',
        dose_details: 'Corrected booster dose',
        notes: 'Sample vaccination',
        reason: 'Corrected dose details',
      },
      expect.any(String),
    );

    const idempotencyKey = authMock.postAuthorizedWithKey.mock.calls[0][2] as string;

    expect(idempotencyKey.length).toBeGreaterThanOrEqual(8);
    expect(idempotencyKey.length).toBeLessThanOrEqual(128);

    expect(result).toEqual({ refreshed: true });
    expect(store.current()).toHaveLength(1);
    expect(store.history()).toContainEqual(expect.objectContaining({ id: original.id }));

    expect(store.current()[0].id).toBe(corrected.id);
    expect(store.current()[0].supersedesId).toBe(original.id);
    expect(store.current()[0].correctionReason).toBe('Corrected dose details');
    expect(store.totalCount()).toBe(2);
  });

  it('rejects correcting a patient-authored vaccination record', async () => {
    const original = createRecord({
      id: 'vaccination-patient-authored',
      source: 'patient',
      recorded_by: patientId,
    });

    authMock.getAuthorized.mockResolvedValue(createPage([original]));

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, 'Correction reason', consultationId, patientId),
    ).rejects.toThrow('You can only correct vaccination records that you originally recorded.');

    expect(authMock.getOwnProfile).toHaveBeenCalledTimes(1);
    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects correcting a vaccination recorded by another doctor', async () => {
    const original = createRecord({
      recorded_by: 'doctor-002',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, 'Correction reason', consultationId, patientId),
    ).rejects.toThrow('You can only correct vaccination records that you originally recorded.');

    expect(authMock.getOwnProfile).toHaveBeenCalledTimes(1);
    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects correction when the current user is not an active doctor', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    authMock.getOwnProfile.mockResolvedValueOnce({
      user: {
        id: 'doctor-001',
        status: 'inactive',
      },
      roles: ['doctor'],
    });

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, 'Correction reason', consultationId, patientId),
    ).rejects.toThrow('You can only correct vaccination records that you originally recorded.');

    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('reuses the same idempotency key when retrying a failed correction', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    const corrected = createRecord({
      id: 'vaccination-corrected-retry',
      supersedes_id: original.id,
      correction_reason: 'Retry correction',
    });

    authMock.postAuthorizedWithKey
      .mockRejectedValueOnce(new Error('Request timed out'))
      .mockResolvedValueOnce(corrected);

    await expect(
      store.correct(original.id, draft, 'Retry correction', consultationId, patientId),
    ).rejects.toThrow('Request timed out');

    await store.correct(original.id, draft, 'Retry correction', consultationId, patientId);

    expect(authMock.postAuthorizedWithKey).toHaveBeenCalledTimes(2);

    const firstKey = authMock.postAuthorizedWithKey.mock.calls[0][2];
    const retryKey = authMock.postAuthorizedWithKey.mock.calls[1][2];

    expect(firstKey).toEqual(expect.any(String));
    expect(retryKey).toBe(firstKey);

    expect(store.current()[0].id).toBe(corrected.id);
  });

  it('uses a new idempotency key when the correction payload changes', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    authMock.postAuthorizedWithKey
      .mockRejectedValueOnce(new Error('Request timed out'))
      .mockResolvedValueOnce(
        createRecord({
          id: 'vaccination-corrected-new-payload',
          supersedes_id: original.id,
        }),
      );

    await expect(
      store.correct(original.id, draft, 'First correction reason', consultationId, patientId),
    ).rejects.toThrow('Request timed out');

    await store.correct(
      original.id,
      { ...draft, doseDetails: 'Different dose details' },
      'Second correction reason',
      consultationId,
      patientId,
    );

    const firstKey = authMock.postAuthorizedWithKey.mock.calls[0][2];
    const secondKey = authMock.postAuthorizedWithKey.mock.calls[1][2];

    expect(secondKey).not.toBe(firstKey);
  });

  it('rejects a correction without a consultation', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, 'Correction reason', '  ', patientId),
    ).rejects.toThrow('An active consultation is required to correct a vaccination.');

    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects an empty correction reason', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, '   ', consultationId, patientId),
    ).rejects.toThrow('Enter a correction reason of 1-500 characters.');

    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects correcting an unknown vaccination', async () => {
    await expect(
      store.correct('unknown-vaccination', draft, 'Correction reason', consultationId, patientId),
    ).rejects.toThrow('Only an active vaccination record can be corrected.');

    expect(authMock.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects correcting a record belonging to another patient', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    await expect(
      store.correct(original.id, draft, 'Correction reason', consultationId, 'another-patient'),
    ).rejects.toThrow('Only an active vaccination record can be corrected.');
  });

  it('returns linked newer vaccination versions', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    const corrected = createRecord({
      id: 'vaccination-corrected-001',
      supersedes_id: original.id,
      correction_reason: 'Updated details',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(corrected);

    await store.correct(original.id, draft, 'Updated details', consultationId, patientId);

    const versions = store.versionsFor(original.id);

    expect(versions).toHaveLength(1);
    expect(versions[0].supersedesId).toBe(original.id);
    expect(versions[0].id).toBe(corrected.id);
  });

  it('returns previous versions for one current vaccination', async () => {
    const original = createRecord();

    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([original]));

    await store.load(patientId);

    const corrected = createRecord({
      id: 'vaccination-corrected-001',
      supersedes_id: original.id,
      correction_reason: 'Updated details',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(corrected);

    await store.correct(original.id, draft, 'Updated details', consultationId, patientId);

    const previousVersions = store.previousVersionsFor(corrected.id);

    expect(previousVersions).toHaveLength(1);
    expect(previousVersions[0].id).toBe(original.id);
  });

  it('keeps successive correction chains separate for identical vaccine names', async () => {
    const firstOriginal = createRecord();

    const secondOriginal = createRecord({
      id: 'vaccination-002',
      vaccine_name: 'COVID-19',
      administered_on: '2025-07-15',
      dose_details: 'Second booster dose',
    });

    authMock.getAuthorized.mockResolvedValueOnce(createPage([firstOriginal, secondOriginal]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([firstOriginal]));
    authMock.getAuthorized.mockResolvedValueOnce(createPage([secondOriginal]));

    await store.load(patientId);

    const firstCorrection = createRecord({
      id: 'vaccination-first-correction',
      supersedes_id: firstOriginal.id,
      dose_details: 'First correction',
      correction_reason: 'First correction reason',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(firstCorrection);

    await store.correct(
      firstOriginal.id,
      draft,
      'First correction reason',
      consultationId,
      patientId,
    );

    const firstLatest = createRecord({
      id: 'vaccination-first-latest',
      supersedes_id: firstCorrection.id,
      dose_details: 'Second correction',
      correction_reason: 'Second correction reason',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(firstLatest);

    await store.correct(
      firstCorrection.id,
      draft,
      'Second correction reason',
      consultationId,
      patientId,
    );

    const secondCorrection = createRecord({
      id: 'vaccination-second-correction',
      supersedes_id: secondOriginal.id,
      dose_details: 'Second record correction',
      correction_reason: 'Second record correction reason',
    });

    authMock.postAuthorizedWithKey.mockResolvedValueOnce(secondCorrection);

    await store.correct(
      secondOriginal.id,
      draft,
      'Second record correction reason',
      consultationId,
      patientId,
    );

    const firstChain = store.previousVersionsFor(firstLatest.id);
    const secondChain = store.previousVersionsFor(secondCorrection.id);

    expect(firstChain.map((record) => record.id)).toEqual([firstCorrection.id, firstOriginal.id]);

    expect(firstChain.map((record) => record.doseDetails)).toEqual([
      'First correction',
      firstOriginal.dose_details,
    ]);

    expect(secondChain.map((record) => record.id)).toEqual([secondOriginal.id]);

    expect(secondChain.map((record) => record.doseDetails)).toEqual(['Second booster dose']);

    expect(firstLatest.vaccine_name).toBe(secondCorrection.vaccine_name);
    expect(firstLatest.id).not.toBe(secondCorrection.id);

    expect(firstChain.some((record) => record.id === secondOriginal.id)).toBe(false);

    expect(
      secondChain.some(
        (record) => record.id === firstOriginal.id || record.id === firstCorrection.id,
      ),
    ).toBe(false);
  });

  it('returns no previous versions for an unknown current record', () => {
    expect(store.previousVersionsFor('unknown-record')).toEqual([]);
  });
});
