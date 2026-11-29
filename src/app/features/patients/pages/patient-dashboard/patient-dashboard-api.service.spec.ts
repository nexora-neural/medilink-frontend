import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { PatientDashboardApiService } from './patient-dashboard-api.service';

describe('PatientDashboardApiService prescription provenance', () => {
  const request = vi.fn();
  const now = new Date(2026, 10, 29, 12);
  const scheduledFor = new Date(2026, 10, 29, 9).toISOString();
  const page = (items: unknown[]) => ({ items, page: 1, total: items.length, page_size: 100 });
  const profile = {
    user: { id: 'self', display_name: 'Patient A' },
    patient_profile: { user_id: 'self' },
  };

  beforeEach(() => {
    request.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { getAuthorized: request } }],
    });
  });

  function respond(sources: string[], missing: 'schedule' | 'item' | null = null) {
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      if (path.startsWith('me/notifications?')) return page([]);
      if (path.includes('/dose-occurrences?'))
        return page(
          sources.map((_, index) => ({
            id: `dose-${index}`,
            schedule_id: `schedule-${index}`,
            status: 'due',
            scheduled_for: scheduledFor,
          })),
        );
      // ScheduleDetail from the reviewed contract has schedule/times, with no source.
      if (path.includes('/medication-schedules?'))
        return page(
          missing === 'schedule'
            ? []
            : sources
                .map((_, index) => ({
                  schedule: { id: `schedule-${index}`, prescription_item_id: `item-${index}` },
                  times: [],
                }))
                .reverse(),
        );
      if (path.includes('/prescriptions?'))
        return page(
          sources
            .map((source, index) => ({
              prescription: { id: `prescription-${index}`, source },
              items:
                missing === 'item'
                  ? []
                  : [
                      {
                        id: `item-${index}`,
                        medicine_name_snapshot: `Medicine ${index}`,
                        dose_text: `${index + 1} mg`,
                      },
                    ],
              reviews: [],
            }))
            .reverse(),
        );
      throw new Error(`Unexpected dashboard endpoint: ${path}`);
    });
  }

  it('joins each dose to its prescription source by item ID, independent of response order', async () => {
    respond(['doctor', 'patient', 'approved_external_system']);
    const data = await TestBed.inject(PatientDashboardApiService).load(now);
    expect(data.medicines.map(({ name, source }) => ({ name, source }))).toEqual([
      { name: 'Medicine 0', source: 'Doctor-issued' },
      { name: 'Medicine 1', source: 'Patient-added · Not clinically verified' },
      { name: 'Medicine 2', source: 'External system' },
    ]);
  });

  it.each(['schedule', 'item'] as const)(
    'does not invent a source when the matching %s is absent',
    async (missing) => {
      respond(['doctor'], missing);
      const data = await TestBed.inject(PatientDashboardApiService).load(now);
      expect(data.medicines[0]).toMatchObject({
        name: 'Medication reminder',
        dose: '',
        source: '',
      });
    },
  );

  it('keeps an unfamiliar source unlabelled', async () => {
    respond(['future_source']);
    expect((await TestBed.inject(PatientDashboardApiService).load(now)).medicines[0].source).toBe(
      '',
    );
  });

  it('uses the owning prescription even if a schedule supplies a conflicting source', async () => {
    respond(['patient']);
    const implementation = request.getMockImplementation()!;
    request.mockImplementation(async (path: string) => {
      const result = await implementation(path);
      if (path.includes('/medication-schedules?')) result.items[0].prescription_source = 'doctor';
      return result;
    });
    expect((await TestBed.inject(PatientDashboardApiService).load(now)).medicines[0].source).toBe(
      'Patient-added · Not clinically verified',
    );
  });

  it('does not hide missing backend routes behind empty or sample data', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === 'me') return profile;
      throw { status: 404 };
    });
    await expect(TestBed.inject(PatientDashboardApiService).load(now)).rejects.toEqual({
      status: 404,
    });
  });
});
