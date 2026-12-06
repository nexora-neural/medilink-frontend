import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthService, MeResponse } from '../../../core/auth.service';
import {
  PrescriptionDetailResponse,
  PrescriptionRecordResponse,
} from '../../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../../prescriptions/services/prescription-api.service';
import {
  buildMedicationScheduleInput,
  MedicineScheduleApiService,
  PatientScheduleAccessError,
} from './medicine-schedule-api.service';

const patientId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

afterEach(() => {
  TestBed.resetTestingModule();
});

function profile(roles = ['patient'], accountId = patientId): MeResponse {
  return {
    user: {
      id: accountId,
      email: 'synthetic.patient@example.test',
      display_name: 'Synthetic patient',
      phone: null,
      status: 'active',
    },
    roles,
    memberships: [],
    patient_profile: {
      user_id: accountId,
      date_of_birth: '1990-01-01',
      sex: 'unknown',
      emergency_contact_name: null,
      emergency_contact_phone: null,
      notification_preferences: {},
    },
    professional_profile: null,
  };
}

function prescription(): PrescriptionDetailResponse {
  const record: PrescriptionRecordResponse = {
    id: '33333333-3333-4333-8333-333333333333',
    patient_user_id: patientId,
    consultation_id: null,
    prescriber_user_id: '44444444-4444-4444-8444-444444444444',
    source: 'doctor',
    claimed_prescriber: 'Synthetic clinician',
    review_status: 'not_reviewed',
    reviewed_by: null,
    reviewed_at: null,
    status: 'active',
    issued_at: '2026-11-20T10:00:00Z',
    starts_on: '2026-11-25',
    ends_on: '2026-12-05',
    previous_prescription_id: null,
    original_document_id: null,
    created_by: '44444444-4444-4444-8444-444444444444',
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    version: 1,
    status_reason: null,
  };
  return {
    prescription: record,
    items: [
      {
        id: itemId,
        prescription_id: record.id,
        medicine_id: null,
        medicine_name_snapshot: 'Synthetic medicine',
        dose_text: '1 tablet',
        route: 'oral',
        frequency: 'twice daily',
        duration_days: 10,
        instructions: 'Synthetic instruction.',
        quantity: '20',
        quantity_unit: 'tablet',
        is_prn: false,
        suggested_reminder_times: ['08:00:00', '20:00:00'],
        created_at: '2026-11-20T10:00:00Z',
      },
    ],
    reviews: [],
  };
}

describe('MedicineScheduleApiService', () => {
  const getAuthorized = vi.fn();
  const postAuthorized = vi.fn();
  const postAuthorizedWithHeaders = vi.fn();
  const getOwnProfile = vi.fn();
  const listPrescriptions = vi.fn();

  function setup() {
    getAuthorized.mockReset();
    postAuthorized.mockReset();
    postAuthorizedWithHeaders.mockReset();
    getOwnProfile.mockReset();
    listPrescriptions.mockReset();
    TestBed.configureTestingModule({
      providers: [
        MedicineScheduleApiService,
        {
          provide: AuthService,
          useValue: { getAuthorized, postAuthorized, postAuthorizedWithHeaders, getOwnProfile },
        },
        { provide: PrescriptionApiService, useValue: { list: listPrescriptions } },
      ],
    });
    return TestBed.inject(MedicineScheduleApiService);
  }

  it('loads every prescription and schedule page for the signed-in patient only', async () => {
    const service = setup();
    const first = prescription();
    const second = {
      ...prescription(),
      prescription: { ...prescription().prescription, id: 'other-rx' },
    };
    getOwnProfile.mockResolvedValue(profile());
    listPrescriptions
      .mockResolvedValueOnce({ items: [first], page: 1, page_size: 1, total: 2 })
      .mockResolvedValueOnce({ items: [second], page: 2, page_size: 1, total: 2 });
    getAuthorized.mockResolvedValueOnce({ items: [], page: 1, page_size: 100, total: 0 });

    const snapshot = await service.load();

    expect(snapshot.patientId).toBe(patientId);
    expect(snapshot.prescriptionItems).toHaveLength(2);
    expect(snapshot.prescriptionItems[0].requiredDailyTimes).toBe(2);
    expect(listPrescriptions).toHaveBeenNthCalledWith(1, patientId, 1, 100);
    expect(listPrescriptions).toHaveBeenNthCalledWith(2, patientId, 2, 100);
    expect(getAuthorized).toHaveBeenCalledWith(
      `patients/${patientId}/medication-schedules?page=1&page_size=100`,
    );
  });

  it('fails closed when the account does not own an active patient profile', async () => {
    const service = setup();
    getOwnProfile.mockResolvedValue(profile(['doctor']));

    await expect(service.load()).rejects.toBeInstanceOf(PatientScheduleAccessError);
    expect(listPrescriptions).not.toHaveBeenCalled();
    expect(getAuthorized).not.toHaveBeenCalled();
  });

  it('posts confirmation and replacement using the contract paths and If-Match version', async () => {
    const service = setup();
    const payload = {
      prescription_item_id: itemId,
      timezone: 'Asia/Colombo',
      starts_at: '2026-11-24T10:00:00.000Z',
      ends_at: null,
      times: ['08:00:00'],
      confirmed: true as const,
    };
    postAuthorized.mockResolvedValue({});
    postAuthorizedWithHeaders.mockResolvedValue({});

    await service.create(patientId, payload);
    await service.replace('55555555-5555-4555-8555-555555555555', 4, payload);
    await service.changeStatus(
      '55555555-5555-4555-8555-555555555555',
      5,
      'paused',
      'Synthetic pause for testing',
    );

    expect(postAuthorized).toHaveBeenCalledWith(
      `patients/${patientId}/medication-schedules`,
      payload,
    );
    expect(postAuthorizedWithHeaders).toHaveBeenCalledWith(
      'medication-schedules/55555555-5555-4555-8555-555555555555/replacement',
      payload,
      { 'If-Match': '4' },
    );
    expect(postAuthorizedWithHeaders).toHaveBeenCalledWith(
      'medication-schedules/55555555-5555-4555-8555-555555555555/status',
      { status: 'paused', reason: 'Synthetic pause for testing' },
      { 'If-Match': '5' },
    );
  });
});

describe('stop reminder schedule API', () => {
  it('sends the current version, cancellation and reason without changing clinical data', async () => {
    const post = vi.fn().mockResolvedValue({});
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { postAuthorizedWithHeaders: post } },
        { provide: PrescriptionApiService, useValue: {} },
      ],
    });
    const api = TestBed.inject(MedicineScheduleApiService);
    await api.changeStatus('schedule-1', 7, 'cancelled', 'Stop reminders');
    expect(post).toHaveBeenCalledWith(
      'medication-schedules/schedule-1/status',
      { status: 'cancelled', reason: 'Stop reminders' },
      { 'If-Match': '7' },
    );
  });
});

describe('buildMedicationScheduleInput', () => {
  it('keeps course bounds in Asia/Colombo and turns the doctor suggestions into explicit times', () => {
    const item = {
      item: {
        id: itemId,
        prescription_id: '33333333-3333-4333-8333-333333333333',
        medicine_id: null,
        medicine_name_snapshot: 'Synthetic medicine',
        dose_text: '1 tablet',
        route: 'oral',
        frequency: 'twice daily',
        duration_days: 10,
        instructions: null,
        quantity: '20',
        quantity_unit: 'tablet',
        is_prn: false,
        suggested_reminder_times: ['08:00:00', '20:00:00'],
        created_at: '2026-11-20T10:00:00Z',
      },
      prescription: prescription().prescription,
      requiredDailyTimes: 2,
    };

    const input = buildMedicationScheduleInput(
      item,
      ['20:00', '08:00'],
      new Date('2026-11-24T10:00:00Z'),
    );

    expect(input).toMatchObject({
      prescription_item_id: itemId,
      timezone: 'Asia/Colombo',
      starts_at: '2026-11-24T18:30:00.000Z',
      ends_at: '2026-12-04T18:30:00.000Z',
      times: ['08:00:00', '20:00:00'],
      confirmed: true,
    });
  });

  it('rejects ended courses, duplicate times, and a count that does not match frequency', () => {
    const item = {
      item: {
        id: itemId,
        prescription_id: '33333333-3333-4333-8333-333333333333',
        medicine_id: null,
        medicine_name_snapshot: 'Synthetic medicine',
        dose_text: '1 tablet',
        route: 'oral',
        frequency: 'twice daily',
        duration_days: 10,
        instructions: null,
        quantity: '20',
        quantity_unit: 'tablet',
        is_prn: false,
        suggested_reminder_times: [],
        created_at: '2026-11-20T10:00:00Z',
      },
      prescription: prescription().prescription,
      requiredDailyTimes: 2,
    };

    expect(() =>
      buildMedicationScheduleInput(item, ['08:00', '20:00'], new Date('2026-12-05T12:00:00Z')),
    ).toThrow('course has ended');
    expect(() =>
      buildMedicationScheduleInput(item, ['08:00', '08:00'], new Date('2026-11-25T12:00:00Z')),
    ).toThrow('Choose a unique reminder time');
    expect(() =>
      buildMedicationScheduleInput(item, ['08:00'], new Date('2026-11-25T12:00:00Z')),
    ).toThrow('Choose a unique reminder time');
    expect(() =>
      buildMedicationScheduleInput(item, ['24:00', '20:00'], new Date('2026-11-25T12:00:00Z')),
    ).toThrow('Enter a valid time');
    expect(() =>
      buildMedicationScheduleInput(item, ['08:60', '20:00'], new Date('2026-11-25T12:00:00Z')),
    ).toThrow('Enter a valid time');

    const startsAtCourseBoundary = buildMedicationScheduleInput(
      item,
      ['08:00', '20:00'],
      new Date('2026-11-24T18:30:00Z'),
    );
    expect(startsAtCourseBoundary.starts_at).toBe('2026-11-24T18:30:00.000Z');
    expect(startsAtCourseBoundary.ends_at).toBe('2026-12-04T18:30:00.000Z');
  });
});
