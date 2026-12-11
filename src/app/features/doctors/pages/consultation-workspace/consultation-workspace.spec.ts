import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';
import { VaccinationStore } from '../../../vaccinations/services/vaccination-store';
import { DoctorPatientQueueApi } from '../doctor-patient-queue/doctor-patient-queue-api.service';
import { ConsultationWorkspace, ConsultationWorkspaceData } from './consultation-workspace';

describe('ConsultationWorkspace', () => {
  it('opens the three patient views in the same dialog and keeps the prescription patient context', async () => {
    const listPrescriptions = vi.fn().mockResolvedValue({ items: [], total: 0 });
    await TestBed.configureTestingModule({
      imports: [MatDialogModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: AuthService,
          useValue: { getOwnProfile: vi.fn().mockRejectedValue(new Error()) },
        },
        {
          provide: DoctorPatientQueueApi,
          useValue: { list: vi.fn().mockResolvedValue({ items: [], total: 0, page_size: 100 }) },
        },
        { provide: VaccinationStore, useValue: {} },
        { provide: PrescriptionApiService, useValue: { list: listPrescriptions } },
      ],
    }).compileComponents();
    TestBed.inject(ActiveRoleService).setAccountRoles('doctor-id', ['doctor']);
    const ref = TestBed.inject(MatDialog).open<ConsultationWorkspace, ConsultationWorkspaceData>(
      ConsultationWorkspace,
      {
        data: {
          patientId: 'queue-patient',
          initialSection: 'patient-records',
          patientName: 'Queue Patient',
          consultationId: 'active-consultation',
          history: [
            {
              id: 'active-consultation',
              patient_user_id: 'queue-patient',
              doctor_user_id: 'doctor-id',
              organization_id: null,
              grant_id: 'grant-id',
              started_at: '2026-12-10T09:00:00Z',
              ended_at: null,
              summary: null,
            },
          ],
          hasMeasurementAccess: true,
          hasPrescriptionAccess: true,
        },
      },
    );

    function select(label: string): void {
      const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[role="dialog"] nav button'),
      ).find((item) => item.textContent.trim() === label);
      expect(button).toBeDefined();
      button?.click();
    }

    await vi.waitFor(() =>
      expect(document.querySelector('app-doctor-patient-records')).toBeTruthy(),
    );
    const buttons = document.querySelectorAll('[role="dialog"] nav button');
    expect(Array.from(buttons, (button) => button.textContent.trim())).toEqual([
      'Patient records',
      'Prescriptions',
      'Measurement trends',
      'Vaccinations',
      'Consultation history',
    ]);
    const content = document.querySelector<HTMLElement>('.consultation-content')!;
    const recordsPanel = content.querySelector('.consultation-panel');
    content.scrollTop = 120;
    select('Vaccinations');
    expect(content.scrollTop).toBe(0);
    await vi.waitFor(() =>
      expect(content.querySelector('.consultation-panel')).not.toBe(recordsPanel),
    );
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"] app-doctor-vaccination-entry')).toBeTruthy(),
    );
    select('Measurement trends');
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"] app-measurement-trends')).toBeTruthy(),
    );
    select('Prescriptions');
    await vi.waitFor(() => expect(listPrescriptions).toHaveBeenCalledWith('queue-patient', 1, 20));
    select('Consultation history');
    await vi.waitFor(() => {
      const history = document.querySelector('[role="dialog"] .workspace-history');
      expect(history?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10T09:00:00Z');
      expect(history?.textContent).toContain('Active');
    });
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    ref.close();
  });
});
