import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../../core/auth.service';
import { VaccinationRecord } from '../../models/vaccination.model';
import { VaccinationStore } from '../../services/vaccination-store';
import { PatientVaccinationHistory } from './patient-vaccination-history';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

describe('PatientVaccinationHistory', () => {
  let fixture: ComponentFixture<PatientVaccinationHistory>;
  let component: PatientVaccinationHistory;

  let sessionListener: (() => void) | undefined;

  const patientA = 'patient-user-A';
  const patientB = 'patient-user-B';

  const patientARecord: VaccinationRecord = {
    id: 'vaccination-A',
    patientUserId: patientA,
    patientReferenceId: patientA,
    vaccineName: 'Patient A private vaccine',
    administeredOn: '2025-06-15',
    doseDetails: 'First dose',
    nextDoseOn: null,
    recordedBy: 'doctor-001',
    source: 'doctor',
    organizationId: null,
    notes: null,
    createdAt: '2025-06-15T10:00:00Z',
    supersedesId: null,
    correctionReason: null,
  };

  const patientBRecord: VaccinationRecord = {
    ...patientARecord,
    id: 'vaccination-B',
    patientUserId: patientB,
    patientReferenceId: patientB,
    vaccineName: 'Patient B private vaccine',
  };

  let records: VaccinationRecord[];

  const authMock = {
    getOwnProfile: vi.fn(),
    onAuthSessionChanged: vi.fn((listener: () => void) => {
      sessionListener = listener;

      return () => {
        sessionListener = undefined;
      };
    }),
  };

  const storeMock = {
    load: vi.fn(),
    recordsForPatient: vi.fn((patientId: string) =>
      records.filter((record) => record.patientUserId === patientId),
    ),
    historyForPatient: vi.fn(() => []),
    previousVersionsFor: vi.fn(() => []),
  };

  function profile(userId: string) {
    return {
      user: {
        id: userId,
        status: 'active',
      },
      roles: ['patient'],
    };
  }

  beforeEach(async () => {
    records = [patientARecord, patientBRecord];
    sessionListener = undefined;

    vi.clearAllMocks();

    authMock.getOwnProfile.mockResolvedValue(profile(patientA));
    storeMock.load.mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      imports: [PatientVaccinationHistory],
      providers: [
        { provide: AuthService, useValue: authMock },
        { provide: VaccinationStore, useValue: storeMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PatientVaccinationHistory);
    component = fixture.componentInstance;
  });

  it('does not expose patient A records after switching to patient B during a delayed load', async () => {
    const delayedPatientALoad = deferred<void>();
    const delayedPatientBLoad = deferred<void>();

    storeMock.load
      .mockReturnValueOnce(delayedPatientALoad.promise)
      .mockReturnValueOnce(delayedPatientBLoad.promise);

    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(storeMock.load).toHaveBeenCalledWith(patientA);
    });

    // Patient A's load is still pending.
    expect(component.patientUserId()).toBe(patientA);

    // Simulate an authenticated account change.
    authMock.getOwnProfile.mockResolvedValueOnce(profile(patientB));
    sessionListener?.();

    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(storeMock.load).toHaveBeenCalledWith(patientB);
    });

    // The previous patient's identity must no longer be displayed.
    expect(component.patientUserId()).toBe(patientB);
    expect(fixture.nativeElement.textContent).not.toContain('Patient A private vaccine');

    // Patient A's delayed response arrives after the account switch.
    delayedPatientALoad.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Patient A private vaccine');

    // Patient B's load completes.
    delayedPatientBLoad.resolve();
    await vi.waitFor(() => {
      expect(component.pageState()).toBe('ready');
    });

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Patient B private vaccine');
    expect(fixture.nativeElement.textContent).not.toContain('Patient A private vaccine');
  });

  it('hides the previous patient records immediately when the session signs out', async () => {
    fixture.detectChanges();

    await vi.waitFor(() => {
      expect(component.pageState()).toBe('ready');
    });

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Patient A private vaccine');

    // Simulate sign-out/profile lookup failure.
    authMock.getOwnProfile.mockRejectedValueOnce(new Error('Please sign in to continue.'));

    sessionListener?.();

    fixture.detectChanges();

    expect(component.patientUserId()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Patient A private vaccine');

    await vi.waitFor(() => {
      expect(component.pageState()).toBe('error');
    });

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Patient A private vaccine');
  });
});
