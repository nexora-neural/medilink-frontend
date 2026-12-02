import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/auth.service';
import { MedicineScheduleApiService } from '../../medicine-schedule/services/medicine-schedule-api.service';
import { DoseOccurrencesApiService } from './dose-occurrences-api.service';

// Minimal external-service doubles exercise the fields consumed by this adapter.
describe('DoseOccurrencesApiService', () => {
  const patientId = 'patient-1';
  const row = {
    id: 'dose-1',
    schedule_id: 'schedule-1',
    scheduled_for: '2026-12-01T09:00:00Z',
    status: 'unreported',
    snoozed_until: null,
    created_at: '2026-11-30T10:00:00Z',
  };
  const snapshot = {
    patientId,
    schedules: [
      {
        schedule: {
          id: 'schedule-1',
          prescription_item_id: 'item-1',
          timezone: 'Asia/Colombo',
          status: 'active',
          starts_at: '2026-11-30T10:00:00Z',
          ends_at: null,
        },
      },
    ],
    prescriptionItems: [
      {
        item: {
          id: 'item-1',
          medicine_name_snapshot: 'Synthetic medicine',
          dose_text: '1 tablet',
          instructions: 'Synthetic instruction',
        },
      },
    ],
  };
  const auth = { getAuthorized: vi.fn(), postAuthorized: vi.fn(), getOwnProfile: vi.fn() };
  const scheduleApi = { load: vi.fn() };
  let api: DoseOccurrencesApiService;
  beforeEach(() => {
    auth.getAuthorized
      .mockReset()
      .mockResolvedValue({ items: [row], page: 1, page_size: 100, total: 1 });
    auth.postAuthorized
      .mockReset()
      .mockResolvedValue({ ...row, snoozed_until: '2026-12-01T10:15:00Z' });
    auth.getOwnProfile.mockReset().mockResolvedValue({
      user: { id: patientId, status: 'active' },
      roles: ['patient'],
      patient_profile: { user_id: patientId },
    });
    scheduleApi.load.mockReset().mockResolvedValue(snapshot);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: MedicineScheduleApiService, useValue: scheduleApi },
      ],
    });
    api = TestBed.inject(DoseOccurrencesApiService);
  });
  afterEach(() => TestBed.resetTestingModule());

  it('loads every page, deduplicates IDs and joins real medication/schedule metadata', async () => {
    auth.getAuthorized
      .mockResolvedValueOnce({ items: [row], page: 1, page_size: 1, total: 2 })
      .mockResolvedValueOnce({
        items: [{ ...row, snoozed_until: '2026-12-01T10:15:00Z' }],
        page: 2,
        page_size: 1,
        total: 2,
      });
    const result = await api.load();
    expect(auth.getAuthorized).toHaveBeenNthCalledWith(
      1,
      'patients/patient-1/dose-occurrences?page=1&page_size=100',
    );
    expect(auth.getAuthorized).toHaveBeenNthCalledWith(
      2,
      'patients/patient-1/dose-occurrences?page=2&page_size=100',
    );
    expect(result.occurrences).toHaveLength(1);
    expect(result.occurrences[0]).toMatchObject({
      medicineName: 'Synthetic medicine',
      dosage: '1 tablet',
      timezone: 'Asia/Colombo',
      scheduleStatus: 'active',
      instructions: 'Synthetic instruction',
      scheduledFor: row.scheduled_for,
      snoozedUntil: '2026-12-01T10:15:00Z',
    });
  });

  it('posts only the reminder timestamp with the authorized client', async () => {
    await api.snooze(patientId, row.id, '2026-12-01T10:15:00Z');
    expect(auth.postAuthorized).toHaveBeenCalledWith('dose-occurrences/dose-1/snooze', {
      snoozed_until: '2026-12-01T10:15:00Z',
    });
  });

  it('refuses a save after switching to a different patient', async () => {
    auth.getOwnProfile.mockResolvedValueOnce({
      user: { id: 'patient-2', status: 'active' },
      roles: ['patient'],
      patient_profile: { user_id: 'patient-2' },
    });
    await expect(api.snooze(patientId, row.id, '2026-12-01T10:15:00Z')).rejects.toMatchObject({
      status: 403,
    });
    expect(auth.postAuthorized).not.toHaveBeenCalled();
  });

  it('does not fetch occurrences when patient access fails', async () => {
    scheduleApi.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await expect(api.load()).rejects.toMatchObject({ status: 403 });
    expect(auth.getAuthorized).not.toHaveBeenCalled();
  });

  it('uses a safe fallback and disables snooze eligibility when schedule metadata is missing', async () => {
    scheduleApi.load.mockResolvedValueOnce({ patientId, schedules: [], prescriptionItems: [] });
    const result = await api.load();
    expect(result.occurrences[0]).toMatchObject({
      medicineName: 'Medication reminder',
      scheduleStatus: null,
      startsAt: null,
      dosage: '',
    });
  });
});
