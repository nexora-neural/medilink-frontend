import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { DoseOccurrencesApiService } from '../../../dose-occurrences/services/dose-occurrences-api.service';
import {
  MedicationResponse,
  MedicationResponsesApiService,
  orderResponses,
} from './medication-responses-api.service';

const original: MedicationResponse = {
  id: 'old',
  dose_occurrence_id: 'dose-1',
  response: 'taken',
  reported_taken_at: '2020-01-01T08:00:00Z',
  recorded_at: '2020-01-02T08:00:00Z',
  recorded_by: 'patient-1',
  correction_of_id: null,
  correction_reason: null,
};
const correction: MedicationResponse = {
  ...original,
  id: 'new',
  response: 'skipped',
  reported_taken_at: null,
  correction_of_id: 'old',
  correction_reason: 'Correcting entry',
};

describe('ML-206 response API contract', () => {
  const auth = { getOwnProfile: vi.fn(), getAuthorized: vi.fn(), postAuthorizedWithKey: vi.fn() };
  const doses = { load: vi.fn() };
  let api: MedicationResponsesApiService;
  beforeEach(() => {
    vi.resetAllMocks();
    auth.getOwnProfile.mockResolvedValue({
      user: { id: 'patient-1', status: 'active' },
      roles: ['patient'],
      patient_profile: { user_id: 'patient-1' },
    });
    auth.getAuthorized.mockResolvedValue({ items: [], total: 0, page_size: 100 });
    auth.postAuthorizedWithKey.mockResolvedValue(original);
    doses.load.mockResolvedValue({ patientId: 'patient-1', occurrences: [] });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: DoseOccurrencesApiService, useValue: doses },
      ],
    });
    api = TestBed.inject(MedicationResponsesApiService);
  });

  it('uses the response POST and preserves the supplied idempotency key', async () => {
    const payload = { response: 'taken' as const, reported_taken_at: original.reported_taken_at };
    await api.save('patient-1', 'dose-1', null, payload, 'stable-request-key');
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'dose-occurrences/dose-1/responses',
      payload,
      'stable-request-key',
    );
  });

  it('uses the current log correction POST with a reason and null taken time for Skipped', async () => {
    const payload = {
      response: 'skipped' as const,
      reported_taken_at: null,
      correction_reason: 'Wrong choice',
    };
    await api.save('patient-1', 'dose-1', 'old', payload, 'correction-key');
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'medication-logs/old/corrections',
      payload,
      'correction-key',
    );
  });

  it('reads every history page and resolves equal-timestamp corrections by their links', async () => {
    auth.getAuthorized
      .mockResolvedValueOnce({ items: [original], total: 2, page_size: 1 })
      .mockResolvedValueOnce({ items: [correction], total: 2, page_size: 1 });
    expect(await api.history('patient-1', 'dose-1')).toEqual([correction, original]);
    expect(auth.getAuthorized.mock.calls.map(([path]) => path)).toEqual([
      'dose-occurrences/dose-1/responses?page=1&page_size=100',
      'dose-occurrences/dose-1/responses?page=2&page_size=100',
    ]);
  });

  it('loads answered occurrence statuses without fetching their histories', async () => {
    doses.load.mockResolvedValue({
      patientId: 'patient-1',
      occurrences: [{ id: 'dose-1', status: 'taken' }],
    });
    auth.getAuthorized.mockResolvedValue({
      items: [correction, original],
      total: 2,
      page_size: 100,
    });
    const snapshot = await api.load();
    expect(snapshot.occurrences[0]).toMatchObject({ status: 'taken', versions: [] });
    expect(auth.getAuthorized).not.toHaveBeenCalled();
  });

  it('rejects a different account before sending a write', async () => {
    auth.getOwnProfile.mockResolvedValue({
      user: { id: 'patient-2', status: 'active' },
      roles: ['patient'],
      patient_profile: { user_id: 'patient-2' },
    });
    await expect(
      api.save(
        'patient-1',
        'dose-1',
        null,
        { response: 'skipped', reported_taken_at: null },
        'request-key',
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(auth.postAuthorizedWithKey).not.toHaveBeenCalled();
  });

  it('rejects a changed account after a delayed history read', async () => {
    auth.getOwnProfile
      .mockResolvedValueOnce({
        user: { id: 'patient-1', status: 'active' },
        roles: ['patient'],
        patient_profile: { user_id: 'patient-1' },
      })
      .mockResolvedValueOnce({
        user: { id: 'patient-2', status: 'active' },
        roles: ['patient'],
        patient_profile: { user_id: 'patient-2' },
      });
    await expect(api.history('patient-1', 'dose-1')).rejects.toMatchObject({ status: 403 });
  });

  it.each([
    { ...original, id: 'dangling', correction_of_id: 'missing' },
    { ...original, id: 'another-root' },
  ])('rejects incomplete or branched response history', (invalid) => {
    expect(() => orderResponses([original, invalid])).toThrow();
  });
});
