import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/auth.service';
import { DoctorPatientQueueApi } from '../../../doctors/pages/doctor-patient-queue/doctor-patient-queue-api.service';
import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';
import { DoctorVaccinationEntry } from './doctor-vaccination-entry';

describe('DoctorVaccinationEntry', () => {
  let fixture: ComponentFixture<DoctorVaccinationEntry>;
  let component: DoctorVaccinationEntry;

  const patientId = 'patient-user-001';
  const route = { snapshot: { queryParamMap: convertToParamMap({}) } };
  const doctorId = 'doctor-001';
  const consultationId = 'consultation-001';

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
    add: vi.fn(),
    correct: vi.fn(),
    recordsForPatient: vi.fn((id: string) => (id === patientId ? records : [])),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    route.snapshot.queryParamMap = convertToParamMap({});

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
          id: consultationId,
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
    storeMock.add.mockResolvedValue({ refreshed: true });
    storeMock.correct.mockResolvedValue({ refreshed: true });

    await TestBed.configureTestingModule({
      imports: [DoctorVaccinationEntry, MatDialogModule],
      providers: [
        { provide: ActivatedRoute, useValue: route },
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

  it('opens a closable dialog for the supplied patient and hides the patient picker', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ patientId: 'other-patient' });
    const ref = TestBed.inject(MatDialog).open(DoctorVaccinationEntry, {
      data: { patientId },
      ariaLabel: 'Vaccination Entry',
    });
    await vi.waitFor(() => {
      expect(ref.componentInstance.selectedPatientId()).toBe(patientId);
      expect(ref.componentInstance.canRecord()).toBe(true);
      const dialog = document.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain('Sample Patient');
      expect(dialog?.querySelector('select')).toBeNull();
    });

    const closeButton = document.querySelector<HTMLButtonElement>('[role="dialog"] app-button.dialog-close button');
    closeButton?.click();
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('selects the linked patient over the default active patient', async () => {
    const linkedPatientId = 'linked-patient';
    route.snapshot.queryParamMap = convertToParamMap({ patientId: linkedPatientId });
    const page = await queueMock.list();
    queueMock.list.mockResolvedValueOnce({
      ...page,
      items: [
        ...page.items,
        { ...page.items[0], patient: { patient_user_id: linkedPatientId, display_name: 'Linked' } },
      ],
      total: 2,
    });
    storeMock.load.mockClear();

    const linkedFixture = TestBed.createComponent(DoctorVaccinationEntry);
    linkedFixture.detectChanges();
    await vi.waitFor(() => expect(linkedFixture.componentInstance.loadingPatients()).toBe(false));
    linkedFixture.detectChanges();
    expect(
      linkedFixture.nativeElement.querySelector('#vaccination-patient .selected-value')
        ?.textContent?.trim(),
    ).toBe('Linked');
    expect(linkedFixture.componentInstance.selectedPatientId()).toBe(linkedPatientId);
    expect(storeMock.load).toHaveBeenCalledExactlyOnceWith(linkedPatientId);
  });

  it('leaves the patient unselected when the linked patient is unavailable', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ patientId: 'missing-patient' });
    storeMock.load.mockClear();

    const linkedFixture = TestBed.createComponent(DoctorVaccinationEntry);
    linkedFixture.detectChanges();
    await vi.waitFor(() => expect(linkedFixture.componentInstance.loadingPatients()).toBe(false));
    expect(linkedFixture.componentInstance.selectedPatient()).toBeNull();
    expect(linkedFixture.componentInstance.error()).toContain('no longer available');
    expect(storeMock.load).not.toHaveBeenCalled();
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

  it('does not show baseline success or reset the form when the store did not refresh', async () => {
    storeMock.add.mockResolvedValueOnce({ refreshed: false });

    component.vaccineName.set('Influenza vaccine');
    component.administeredOn.set('2026-12-08');
    component.doseDetails.set('First dose');

    await component.save();

    expect(storeMock.add).toHaveBeenCalledWith(
      expect.objectContaining({
        vaccineName: 'Influenza vaccine',
        administeredOn: '2026-12-08',
        doseDetails: 'First dose',
      }),
      consultationId,
      patientId,
    );

    expect(component.message()).toBe('');
    expect(component.vaccineName()).toBe('Influenza vaccine');
    expect(component.administeredOn()).toBe('2026-12-08');
    expect(component.doseDetails()).toBe('First dose');
    expect(component.saving()).toBe(false);
  });

  it('shows baseline success and resets the form when the store refreshes', async () => {
    storeMock.add.mockResolvedValueOnce({ refreshed: true });

    component.vaccineName.set('Influenza vaccine');

    await component.save();

    expect(component.message()).toBe('Vaccination record saved successfully.');
    expect(component.vaccineName()).toBe('');
    expect(component.saving()).toBe(false);
  });

  it('does not show correction success or reset correction data when the store did not refresh', async () => {
    storeMock.correct.mockResolvedValueOnce({ refreshed: false });

    component.startCorrection(ownDoctorRecord);
    component.correctionReason.set('Incorrect date entered');

    await component.saveCorrection();

    expect(storeMock.correct).toHaveBeenCalledWith(
      ownDoctorRecord.id,
      expect.objectContaining({
        vaccineName: ownDoctorRecord.vaccineName,
      }),
      'Incorrect date entered',
      consultationId,
      patientId,
    );

    expect(component.message()).toBe('');
    expect(component.formMode()).toBe('correction');
    expect(component.correctingRecordId()).toBe(ownDoctorRecord.id);
    expect(component.vaccineName()).toBe(ownDoctorRecord.vaccineName);
    expect(component.correctionReason()).toBe('Incorrect date entered');
    expect(component.saving()).toBe(false);
  });

  it('shows correction success and exits correction mode when the store refreshes', async () => {
    storeMock.correct.mockResolvedValueOnce({ refreshed: true });

    component.startCorrection(ownDoctorRecord);
    component.correctionReason.set('Correcting the administered date');

    await component.saveCorrection();

    expect(component.message()).toBe(
      'Correction saved. The original record is preserved in version history.',
    );
    expect(component.formMode()).toBe('baseline');
    expect(component.correctingRecordId()).toBeNull();
    expect(component.vaccineName()).toBe('');
    expect(component.saving()).toBe(false);
  });
});
