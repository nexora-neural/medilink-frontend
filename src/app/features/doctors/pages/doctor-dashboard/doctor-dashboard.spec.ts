import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { DoctorDashboardApi } from './doctor-dashboard-api.service';
import { DoctorDashboard } from './doctor-dashboard';
import { DoctorDashboardData } from './models/doctor-dashboard.models';

const data: DoctorDashboardData = {
  doctorName: 'Test Doctor',
  summary: { patientsWithAccess: 1, patientRecords: 2, reviewNeeded: 1, verification: 'Verified' },
  patients: [
    {
      id: 'patient-1',
      name: 'Test Patient',
      initials: 'TP',
      detail: 'history allergies',
      accessLabel: 'Access active',
      route: '/workspace/doctor/patients/patient-1',
    },
  ],
  activities: [],
  expiresAt: null,
};

describe('DoctorDashboard live integration', () => {
  const setup = async (load: DoctorDashboardApi['load']) => {
    await TestBed.configureTestingModule({
      imports: [DoctorDashboard],
      providers: [provideRouter([]), { provide: DoctorDashboardApi, useValue: { load } }],
    }).compileComponents();
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('doctor-1', ['doctor', 'patient']);
    roles.setActiveRole('Doctor');
    const fixture = TestBed.createComponent(DoctorDashboard);
    fixture.detectChanges();
    return { fixture, roles };
  };
  it('maps live data and reloads on refresh without keeping the old patient', async () => {
    const load = vi
      .fn<DoctorDashboardApi['load']>()
      .mockResolvedValueOnce(data)
      .mockResolvedValueOnce({
        ...data,
        patients: [],
        summary: { ...data.summary, patientsWithAccess: 0, patientRecords: 0, reviewNeeded: 0 },
      });
    const { fixture } = await setup(load);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Test Patient');
    expect(fixture.nativeElement.querySelector('a.patient-row').getAttribute('href')).toBe(
      '/workspace/doctor/patients/patient-1',
    );
    fixture.componentInstance.refresh();
    expect(fixture.componentInstance.patients()).toEqual([]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No patients with active access');
    expect(load).toHaveBeenCalledTimes(2);
  });
  for (const [status, expected] of [
    [401, 'Session expired'],
    [403, 'Permission denied'],
    [404, 'Permission denied'],
    [503, 'Dashboard unavailable'],
  ] as const) {
    it(`handles HTTP ${status} without showing private data`, async () => {
      const { fixture } = await setup(vi.fn().mockRejectedValue({ status }));
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(expected);
      expect(fixture.componentInstance.patients()).toEqual([]);
      expect(fixture.nativeElement.querySelector('app-dashboard-summary-cards')).toBeNull();
    });
  }
  it('discards a pending result when the active role changes', async () => {
    let resolve!: (value: DoctorDashboardData) => void;
    const load = vi.fn().mockImplementation(
      () =>
        new Promise<DoctorDashboardData>((done) => {
          resolve = done;
        }),
    );
    const { fixture, roles } = await setup(load);
    expect(fixture.componentInstance.state()).toBe('loading');
    roles.setActiveRole('Patient');
    resolve(data);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('denied');
    expect(fixture.nativeElement.textContent).not.toContain('Test Patient');
  });
});
