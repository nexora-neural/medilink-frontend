import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';
import { FhirExportsApiService, fhirExportFailure } from './fhir-exports-api.service';

describe('FhirExportsApiService', () => {
  const auth = { getAuthorizedFhir: vi.fn() };
  const prescriptions = { list: vi.fn() };
  let api: FhirExportsApiService;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        FhirExportsApiService,
        { provide: AuthService, useValue: auth },
        { provide: PrescriptionApiService, useValue: prescriptions },
      ],
    });
    api = TestBed.inject(FhirExportsApiService);
  });

  it('uses the exact Patient and MedicationRequest resource paths', async () => {
    auth.getAuthorizedFhir.mockResolvedValueOnce({ resourceType: 'Patient' });
    auth.getAuthorizedFhir.mockResolvedValueOnce({ resourceType: 'MedicationRequest' });

    await api.patient('patient-id');
    await api.medicationRequest('item/id');

    expect(auth.getAuthorizedFhir).toHaveBeenNthCalledWith(1, 'Patient/patient-id');
    expect(auth.getAuthorizedFhir).toHaveBeenNthCalledWith(2, 'MedicationRequest/item%2Fid');
  });

  it('reloads every prescription-list page from the API', async () => {
    prescriptions.list
      .mockResolvedValueOnce({ items: [{ id: 'first' }], page: 1, total: 2 })
      .mockResolvedValueOnce({ items: [{ id: 'second' }], page: 2, total: 2 });

    await expect(api.prescriptionItems('patient-id')).resolves.toEqual([
      { id: 'first' },
      { id: 'second' },
    ]);
    expect(prescriptions.list).toHaveBeenNthCalledWith(1, 'patient-id', 1, 100);
    expect(prescriptions.list).toHaveBeenNthCalledWith(2, 'patient-id', 2, 100);
  });

  it.each([
    [401, 'expired'],
    [403, 'denied'],
    [404, 'denied'],
    [409, 'invalid'],
    [422, 'invalid'],
    [429, 'unavailable'],
    [503, 'unavailable'],
  ] as const)('maps HTTP %s to a safe user-facing state', (status, state) => {
    const failure = fhirExportFailure(
      new HttpErrorResponse({ status, error: { message: 'private server detail' } }),
    );

    expect(failure.state).toBe(state);
    expect(failure.message).not.toContain('private server detail');
  });

  it('maps a network outage without exposing the underlying exception', () => {
    const failure = fhirExportFailure(new Error('token or server detail'));
    expect(failure.state).toBe('unavailable');
    expect(failure.message).not.toContain('token');
  });
});
