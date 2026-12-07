import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/auth.service';
import { DoctorPatientQueueApi } from '../../../doctors/pages/doctor-patient-queue/doctor-patient-queue-api.service';
import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';
import { DoctorVaccinationEntry } from './doctor-vaccination-entry';

describe('DoctorVaccinationEntry correction permissions', () => {
  let fixture: ComponentFixture<DoctorVaccinationEntry>;
  let component: DoctorVaccinationEntry;

  const patientId = 'patient-user-001';
  const doctorId = 'doctor-001';

  const patientAuthoredRecord: VaccinationRecord = {
    id: 'vaccination-patient',
    patientUserId: patientId,
    patientReferenceId: patientId,
    vaccineName: 'Patient-entered vaccine',
    administeredOn: '2025-06-15',
    doseDetails: 'First dose',
    nextDoseOn: null,
    recordedBy: patientId,
    source: 'patient',
    organizationId: null,
    notes: null,
    createdAt: '2025-06-15T10:00:00Z',
    supersedesId: null,
    correctionReason: null,
  };

  const otherDoctorRecord: VaccinationRecord = {
    ...patientAuthoredRecord,
    id: 'vaccination-other-doctor',
    vaccineName: 'Other doctor vaccine',
    source: 'doctor',
    recordedBy: 'doctor-002',
  };

  const ownDoctorRecord: VaccinationRecord = {
    ...patientAuthoredRecord,
    id: 'vaccination-own-doctor',
    vaccineName: 'My vaccine record',
    source: 'doctor',
    recordedBy: doctorId,
  };

  const records = [patientAuthoredRecord, otherDoctorRecord, ownDoctorRecord];

  const authMock = {
    getOwnProfile: vi.fn(),
  };

  const queueMock = {
    list: vi.fn(),
    listConsultations: vi.fn(),
  };

  const storeMock = {
    load: vi.fn(),
    recordsForPatient: vi.fn((id: string) => (id === patientId ? records : [])),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    authMock.getOwnProfile.mockResolvedValue({
      user: {
        id: doctorId,
        status: 'active',
      },
      roles: ['doctor'],
    });

    queueMock.list.mockResolvedValue({
      items: [
        {
          patient: {
            patient_user_id: patientId,
            display_name: 'Sample Patient',
            date_of_birth: '1995-01-01',
          },
          grant_id: 'grant-001',
          categories: ['measurements_vaccinations'],
          expires_at: '2027-01-01T00:00:00Z',
          allow_consultation: true,
        },
      ],
      page: 1,
      page_size: 100,
      total: 1,
    });

    queueMock.listConsultations.mockResolvedValue({
      items: [
        {
          id: 'consultation-001',
          patient_user_id: patientId,
          doctor_user_id: doctorId,
          organization_id: 'organization-001',
          grant_id: 'grant-001',
          started_at: '2026-12-07T08:00:00Z',
          ended_at: null,
          summary: null,
        },
      ],
      page: 1,
      page_size: 100,
      total: 1,
    });

    storeMock.load.mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [DoctorVaccinationEntry],
      providers: [
        { provide: AuthService, useValue: authMock },
        { provide: DoctorPatientQueueApi, useValue: queueMock },
        { provide: VaccinationStore, useValue: storeMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DoctorVaccinationEntry);
    component = fixture.componentInstance;

    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(component.loadingPatients()).toBe(false);
    });

    fixture.detectChanges();
  });

  it('does not offer correction for patient-authored records', () => {
    expect(component.canCorrect(patientAuthoredRecord)).toBe(false);

    const recordItems = fixture.nativeElement.querySelectorAll(
      '.record-item',
    ) as NodeListOf<HTMLElement>;

    const recordElement = Array.from(recordItems).find((element: HTMLElement) =>
      element.textContent?.includes('Patient-entered vaccine'),
    );

    expect(recordElement).toBeTruthy();

    expect(recordElement?.textContent).toContain(
      'Patient-entered records cannot be corrected from the doctor workspace.',
    );

    expect(recordElement?.querySelector('.correction-button')).toBeNull();
  });

  it('does not offer correction for records created by another doctor', () => {
    expect(component.canCorrect(otherDoctorRecord)).toBe(false);

    const recordItems = fixture.nativeElement.querySelectorAll(
      '.record-item',
    ) as NodeListOf<HTMLElement>;

    const recordElement = Array.from(recordItems).find((element: HTMLElement) =>
      element.textContent?.includes('Other doctor vaccine'),
    );

    expect(recordElement).toBeTruthy();

    expect(recordElement?.textContent).toContain(
      'Only the doctor who originally recorded this vaccination can correct it.',
    );

    expect(recordElement?.querySelector('.correction-button')).toBeNull();
  });

  it('offers correction only for records created by the authenticated doctor', () => {
    expect(component.canCorrect(ownDoctorRecord)).toBe(true);

    const recordItems = fixture.nativeElement.querySelectorAll(
      '.record-item',
    ) as NodeListOf<HTMLElement>;

    const recordElement = Array.from(recordItems).find((element: HTMLElement) =>
      element.textContent?.includes('My vaccine record'),
    );

    expect(recordElement).toBeTruthy();

    expect(recordElement?.querySelector('.correction-button')).not.toBeNull();
  });

  it('does not enter correction mode for a patient-authored record', () => {
    component.startCorrection(patientAuthoredRecord);
    fixture.detectChanges();

    expect(component.formMode()).toBe('baseline');
    expect(component.correctingRecordId()).toBeNull();

    expect(component.error()).toContain(
      'You can only correct vaccination records that you originally recorded.',
    );
  });
});
