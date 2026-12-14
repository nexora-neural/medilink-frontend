import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { Adherence, MedicationSummaryApi } from './medication-summary-api.service';
import { MedicationSummary } from './medication-summary';

const data: Adherence = {
  taken: 2,
  skipped: 1,
  unreported: 1,
  eligible: 4,
  percentage: 50,
  label: 'Patient-reported adherence',
  doses: [
    {
      id: 'dose-1',
      scheduled_for: '2026-01-01T08:00:00Z',
      medicine: 'Stored medicine',
      response: 'taken',
    },
    {
      id: 'dose-2',
      scheduled_for: '2026-02-01T08:00:00Z',
      medicine: 'Newer medicine',
      response: 'skipped',
    },
    {
      id: 'dose-3',
      scheduled_for: '2026-01-10T08:00:00Z',
      medicine: 'Stored medicine',
      response: 'unreported',
    },
    {
      id: 'dose-4',
      scheduled_for: '2025-12-20T08:00:00Z',
      medicine: 'Stored medicine',
      response: 'taken',
    },
  ],
};
const setup = async (doctor = false, patient = '') => {
  const account = signal<string | null>(doctor ? 'doctor-1' : 'patient-1');
  const api = {
    adherence: vi.fn().mockResolvedValue(data),
    patients: vi.fn().mockResolvedValue([
      {
        id: 'patient-2',
        name: 'Authorized patient',
        medicationUntil: Date.now() + 600000,
        dispensingUntil: Date.now() + 600000,
      },
    ]),
    dispensing: vi.fn().mockResolvedValue({
      count: 1,
      supplies: [
        {
          id: 's1',
          day: '2026-01-01T08:00:00Z',
          medicine: 'Stored medicine',
          quantity: 10,
          unit: 'tablet',
          reversal: false,
        },
      ],
    }),
  };
  await TestBed.configureTestingModule({
    imports: [MedicationSummary],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            data: { audience: doctor ? 'doctor' : 'patient' },
            queryParamMap: convertToParamMap({ patient }),
          },
        },
      },
      {
        provide: ActiveRoleService,
        useValue: {
          activeAccountId: account,
          activeRole: () => (doctor ? 'Doctor' : 'Patient'),
          roles: () => [doctor ? 'Doctor' : 'Patient'],
        },
      },
      { provide: MedicationSummaryApi, useValue: api },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(MedicationSummary);
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await Promise.resolve();
    }

    fixture.detectChanges();
  };
  return {
    fixture,
    api,
    account,
    settle,
    component: fixture.componentInstance,
    content: () => fixture.nativeElement.textContent as string,
  };
};

describe('ML-214 live medication summary', () => {
  beforeEach(() => TestBed.resetTestingModule());
  it('loads the last 12 months on entry and shows the patient-reported summary', async () => {
    const t = await setup();
    await t.settle();
    expect(t.api.adherence).toHaveBeenCalledWith(
      'patient-1',
      t.component.period.start,
      t.component.period.end,
    );
    expect(t.content()).toContain('50%');
    expect(t.content()).toContain('2 of 4 eligible doses');
    expect(t.content()).toContain('Patient-reported adherence');
    expect(t.content()).toContain('Stored medicine');
    expect(t.content()).not.toContain('sample data');
    expect(t.content()).not.toContain('Apply filters');
    expect(t.api.dispensing).not.toHaveBeenCalled();
  });
  it('rejects invalid filter dates without loading another data set', async () => {
    const t = await setup();
    await t.settle();
    t.api.adherence.mockClear();
    t.component.setFilterStart('2026-01-10');
    t.component.setFilterEnd('2026-01-01');
    await t.settle();
    expect(t.content()).toContain('Choose dates within the loaded history');
    expect(t.api.adherence).not.toHaveBeenCalled();
  });
  it('filters loaded records locally and keeps the newest dose first', async () => {
    const t = await setup();
    await t.settle();
    t.api.adherence.mockClear();
    expect(t.fixture.nativeElement.querySelector('.clear-filter-inactive')).not.toBeNull();

    const rows = t.fixture.nativeElement.querySelectorAll('.records li') as NodeListOf<HTMLElement>;
    expect(rows[0].textContent).toContain('Newer medicine');
    expect(rows[1].textContent).toContain('Jan 10, 2026');

    t.component.setFilterResponse('skipped');
    t.component.setFilterMedicine('Newer medicine');
    await t.settle();

    expect(t.api.adherence).not.toHaveBeenCalled();
    expect(t.content()).toContain('1 matching loaded dose records');
    expect(t.fixture.nativeElement.querySelector('.clear-filter-action')).not.toBeNull();
    expect(t.content()).toContain('Newer medicine');
    expect(t.content()).not.toContain('Stored medicine');
  });
  it('paginates the filtered dose log and resets to page one when filters change', async () => {
    const t = await setup();
    const doses = Array.from({ length: 12 }, (_, index) => ({
      id: `page-dose-${index + 1}`,
      scheduled_for: `2026-02-${String(index + 1).padStart(2, '0')}T08:00:00Z`,
      medicine: 'Pagination medicine',
      response: index % 2 === 0 ? ('taken' as const) : ('skipped' as const),
    }));
    t.api.adherence.mockResolvedValue({
      ...data,
      taken: 6,
      skipped: 6,
      unreported: 0,
      eligible: 12,
      percentage: 50,
      doses,
    });
    await t.settle();

    const root = t.fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.records li')).toHaveLength(10);
    const next = root.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!;
    next.click();
    await t.settle();
    expect(t.component.dosePage()).toBe(2);
    expect(root.querySelectorAll('.records li')).toHaveLength(2);

    t.component.setFilterResponse('skipped');
    await t.settle();
    expect(t.component.dosePage()).toBe(1);
    expect(root.querySelectorAll('.records li')).toHaveLength(6);
    expect(t.api.adherence).toHaveBeenCalledTimes(1);
  });
  it('resets local filters without making another request', async () => {
    const t = await setup();
    await t.settle();
    t.api.adherence.mockClear();
    t.component.setFilterResponse('skipped');
    await t.settle();
    t.component.resetFilters();
    await t.settle();

    expect(t.api.adherence).not.toHaveBeenCalled();
    expect(t.component.filtersActive()).toBe(false);
    expect(t.fixture.nativeElement.querySelector('.clear-filter-inactive')).not.toBeNull();
    expect(t.fixture.nativeElement.querySelectorAll('.records li')).toHaveLength(4);
  });
  it('rejects an incomplete adherence response and offers retry (ML219-43)', async () => {
    const t = await setup();
    t.api.adherence.mockResolvedValueOnce({
      label: 'Patient-reported adherence',
      doses: [],
    } as unknown as Adherence);

    await t.settle();

    expect(t.content()).toContain('Unable to load summary');
    expect(t.content()).toContain('Please try again.');
    expect(t.content()).not.toContain('Dose summary');
    expect(t.content()).not.toContain('%');
    expect(t.content()).not.toContain('Taken');
    expect(t.content()).not.toContain('Skipped');
    expect(t.content()).not.toContain('Unreported');

    t.component.retry();
    await t.settle();
    expect(t.content()).toContain('50%');
    expect(t.content()).toContain('2 of 4 eligible doses');
  });
  it('shows no eligible doses instead of a false zero percent', async () => {
    const t = await setup();
    t.api.adherence.mockResolvedValue({
      ...data,
      eligible: 0,
      taken: 0,
      skipped: 0,
      unreported: 0,
      percentage: null,
      doses: [],
    });
    await t.settle();
    expect(t.content()).toContain('No eligible doses');
    expect(t.content()).not.toContain('0%');
  });
  it('clears stale totals during service failure and reloads on retry', async () => {
    const t = await setup();
    await t.settle();
    t.api.adherence.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    t.component.retry();
    await t.settle();
    expect(t.content()).toContain('Unable to load summary');
    expect(t.content()).not.toContain('50%');
    t.component.retry();
    await t.settle();
    expect(t.content()).toContain('50%');
  });
  it('shows access denial rather than an empty summary', async () => {
    const t = await setup();
    t.api.adherence.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    await t.settle();
    expect(t.content()).toContain('Medication summary access unavailable');
    expect(t.content()).not.toContain('No eligible doses');
  });
  it('restores an authorized doctor patient selection and shows dispensing', async () => {
    const t = await setup(true, 'patient-2');
    await t.settle();
    expect(t.api.adherence).toHaveBeenCalledWith(
      'patient-2',
      t.component.period.start,
      t.component.period.end,
    );
    expect(t.content()).toContain('Dispensing summary');
    expect(t.content()).toContain('10 tablet');
    expect(t.content()).toContain('50%');
  });
  it('never requests an unauthorized patient from a deep link', async () => {
    const t = await setup(true, 'unauthorized');
    await t.settle();
    expect(t.api.adherence).not.toHaveBeenCalled();
    expect(t.api.dispensing).not.toHaveBeenCalled();
    expect(t.content()).toContain('Access unavailable for the selected patient');
  });
  it('keeps independently authorized adherence when dispensing is denied', async () => {
    const t = await setup(true, 'patient-2');
    t.api.dispensing.mockRejectedValue(new HttpErrorResponse({ status: 403 }));
    await t.settle();
    expect(t.content()).toContain('50%');
    expect(t.content()).toContain('Dispensing access unavailable');
  });
  it('does not display results from a request resolved after logout', async () => {
    const t = await setup();
    let resolve!: (value: Adherence) => void;
    t.api.adherence.mockReturnValue(
      new Promise<Adherence>((r) => {
        resolve = r;
      }),
    );
    await t.settle();
    t.account.set(null);
    await t.settle();
    resolve(data);
    await t.settle();
    expect(t.content()).not.toContain('50%');
    expect(t.content()).toContain('Medication summary access unavailable');
  });
});
