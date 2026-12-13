import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { DoseOccurrencesApiService } from '../../../dose-occurrences/services/dose-occurrences-api.service';
import { MedicationResponses } from './medication-responses';
import { MedicationHistory } from './medication-history';
import {
  MedicationResponse,
  MedicationResponsesApiService,
  ResponseOccurrence,
} from './medication-responses-api.service';

const original: MedicationResponse = {
  id: 'log-1',
  dose_occurrence_id: 'dose-1',
  response: 'taken',
  reported_taken_at: '2020-01-01T08:00:00Z',
  recorded_at: '2020-01-02T09:00:00Z',
  recorded_by: 'patient-1',
  correction_of_id: null,
  correction_reason: null,
};
const row = (): ResponseOccurrence => ({
  id: 'dose-1',
  scheduleId: 'schedule-1',
  medicineName: 'Synthetic medicine',
  dosage: '1 tablet',
  instructions: '',
  scheduledFor: `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())}T08:00:00+05:30`,
  status: 'unreported',
  snoozedUntil: null,
  createdAt: '2020-01-01T00:00:00Z',
  timezone: 'Asia/Colombo',
  scheduleStatus: 'active',
  startsAt: '2020-01-01T00:00:00Z',
  endsAt: null,
  versions: [],
});

describe('ML-206 medication responses', () => {
  const api = { load: vi.fn(), history: vi.fn(), save: vi.fn() };
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T06:30:00.000Z'));
    vi.resetAllMocks();
    api.load.mockImplementation(async () => ({ patientId: 'patient-1', occurrences: [row()] }));
    api.history.mockResolvedValue([]);
    api.save.mockResolvedValue(original);
    await TestBed.configureTestingModule({
      imports: [MedicationResponses],
      providers: [
        provideRouter([]),
        { provide: MedicationResponsesApiService, useValue: api },
        {
          provide: DoseOccurrencesApiService,
          useValue: { load: async () => ({ patientId: 'patient-1', occurrences: [] }) },
        },
      ],
    }).compileComponents();
    await TestBed.inject(Router).navigateByUrl('/');
  });

  afterEach(() => vi.useRealTimers());

  async function setup() {
    const fixture = TestBed.createComponent(MedicationResponses);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      root: fixture.nativeElement as HTMLElement,
    };
  }

  it('loads real rows, validates before POST and sends a timezone-aware taken time', async () => {
    const { component, root } = await setup();
    expect(root.textContent).toContain('Synthetic medicine');
    expect(root.textContent).not.toContain('Frontend preview');
    await component.start(component.occurrences[0]);
    await component.save();
    component.choice = 'taken';
    component.reportedAt = '2999-01-01T08:00';
    await component.save();
    expect(api.save).not.toHaveBeenCalled();
    component.reportedAt = '2020-01-01T08:00';
    await component.save();
    expect(api.save).toHaveBeenCalledWith(
      'patient-1',
      'dose-1',
      null,
      { response: 'taken', reported_taken_at: new Date('2020-01-01T08:00:00+05:30').toISOString() },
      expect.any(String),
    );
    expect(component.current?.recorded_at).toBe(original.recorded_at);
    expect(component.reportedCount).toBe(1);
  });

  it('corrects only the current log, retains history and reloads saved state', async () => {
    const { component } = await setup();
    api.history.mockResolvedValue([original]);
    await component.start(component.occurrences[0]);
    component.choice = 'skipped';
    component.reason = ' ';
    await component.save();
    expect(api.save).not.toHaveBeenCalled();
    const correction = {
      ...original,
      id: 'log-2',
      response: 'skipped',
      reported_taken_at: null,
      correction_of_id: original.id,
      correction_reason: 'Correcting my entry',
      recorded_at: '2020-01-03T09:00:00Z',
    };
    api.save.mockResolvedValue(correction);
    component.reason = '  Correcting my entry  ';
    await component.save();
    expect(api.save).toHaveBeenCalledWith(
      'patient-1',
      'dose-1',
      'log-1',
      { response: 'skipped', reported_taken_at: null, correction_reason: 'Correcting my entry' },
      expect.any(String),
    );
    expect(component.selected?.versions).toEqual([correction, original]);
    expect(component.reportedCount).toBe(1);
    api.load.mockResolvedValue({
      patientId: 'patient-1',
      occurrences: [{ ...row(), status: 'skipped', versions: [] }],
    });
    component.back();
    await TestBed.inject(Router).navigateByUrl('/');
    await component.load();
    expect(component.occurrences[0].versions).toEqual([]);
    expect(component.reportedCount).toBe(1);
    api.history.mockResolvedValue([correction, original]);
    await component.history(component.occurrences[0]);
    expect(component.selected?.versions).toEqual([correction, original]);
  });

  it('blocks duplicate clicks and reconciles a timeout before another write', async () => {
    const { component } = await setup();
    await component.start(component.occurrences[0]);
    component.choice = 'skipped';
    let reject!: (cause: unknown) => void;
    api.save.mockImplementationOnce(() => new Promise((_resolve, fail) => (reject = fail)));
    const first = component.save();
    await component.save();
    expect(api.save).toHaveBeenCalledOnce();
    reject(new HttpErrorResponse({ status: 503 }));
    await first;
    expect(component.reportedCount).toBe(0);
    expect(component.view).toBe('form');
    expect(component.choice).toBe('skipped');
    expect(component.mustRefresh).toBe(true);
    await component.save();
    expect(api.save).toHaveBeenCalledOnce();
    // The server may have committed before the connection failed.
    api.load.mockResolvedValue({
      patientId: 'patient-1',
      occurrences: [{ ...row(), status: 'taken', versions: [] }],
    });
    await component.load();
    expect(component.mustRefresh).toBe(false);
    expect(component.reportedCount).toBe(1);
  });

  it.each([401, 403])('clears patient data when a write is denied (%i)', async (status) => {
    const { component } = await setup();
    await component.start(component.occurrences[0]);
    component.choice = 'skipped';
    api.save.mockRejectedValue(new HttpErrorResponse({ status }));
    await component.save();
    expect(component.denied).toBe(true);
    expect(component.occurrences).toEqual([]);
    expect(component.selected).toBeNull();
  });

  it('requires refresh after a stale correction and preserves input on validation failure', async () => {
    const { component } = await setup();
    await component.start(component.occurrences[0]);
    component.choice = 'skipped';
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 422 }));
    await component.save();
    expect(component.mustRefresh).toBe(false);
    expect(component.choice).toBe('skipped');
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    await component.save();
    expect(component.mustRefresh).toBe(true);
    expect(component.error).toContain('Refresh');
  });

  it('disables future/cancelled occurrences and handles loading, empty and retry states', async () => {
    const { component, fixture, root } = await setup();
    expect(component.canRespond({ ...row(), scheduledFor: '2999-01-01T00:00:00Z' })).toBe(false);
    expect(component.canRespond({ ...row(), status: 'cancelled' })).toBe(false);
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await component.load();
    fixture.detectChanges();
    expect(root.textContent).toContain('Unable to load responses');
    api.load.mockResolvedValueOnce({ patientId: 'patient-1', occurrences: [] });
    await component.load();
    fixture.detectChanges();
    expect(root.textContent).toContain('No doses scheduled today');
  });

  it('retains the exact reported timestamp when correcting only the reason', async () => {
    const { component } = await setup();
    const precise = { ...original, reported_taken_at: '2020-01-01T08:00:42Z' };
    api.history.mockResolvedValue([precise]);
    await component.start(component.occurrences[0]);
    component.reason = 'Clarifying the entry';
    api.save.mockResolvedValue({
      ...precise,
      id: 'log-2',
      correction_of_id: precise.id,
      correction_reason: component.reason,
    });
    await component.save();
    expect(api.save.mock.calls[0][3].reported_taken_at).toBe(precise.reported_taken_at);
    expect(component.selected?.versions[1].reported_taken_at).toBe(precise.reported_taken_at);
  });

  it('drops a late read after the account changes', async () => {
    const { component } = await setup();
    let resolve!: (value: unknown) => void;
    api.history.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = component.history(component.occurrences[0]);
    TestBed.inject(ActiveRoleService).clear();
    resolve([original]);
    await pending;
    expect(component.occurrences).toEqual([]);
    expect(component.selected).toBeNull();
    expect(component.denied).toBe(true);
  });

  it('restores keyboard focus between schedule, form and history', async () => {
    const { fixture, component, root } = await setup();
    document.body.appendChild(root);
    try {
      await component.history(component.occurrences[0]);
      fixture.detectChanges();
      expect(document.activeElement?.textContent).toContain('Response history');
      component.back();
      fixture.detectChanges();
      expect((document.activeElement as HTMLElement).dataset['action']).toBe('history');
      await component.start(component.occurrences[0]);
      fixture.detectChanges();
      expect(document.activeElement?.textContent).toContain('Record response');
      component.choice = 'taken';
      component.reportedAt = '2020-01-01T08:00';
      await component.save();
      fixture.detectChanges();
      expect(root.textContent).toContain('Response saved.');
      expect(root.textContent).toContain('Entry time');
      expect(document.activeElement?.textContent).toContain('Response history');
    } finally {
      root.remove();
    }
  });

  it('opens a deep-linkable detail drawer without losing history filters or browser state', async () => {
    const { component, fixture, root } = await setup();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?tab=history');
    component.historyRange = 'all';
    fixture.detectChanges();
    const historyList = fixture.debugElement.query(By.directive(MedicationHistory))
      .componentInstance as MedicationHistory;
    historyList.search = 'keep this search';
    fixture.detectChanges(false);

    await component.history(component.occurrences[0]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toContain('responseId=dose-1');
    expect(root.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby')).toBe(
      'response-drawer-title',
    );
    expect(root.querySelector('.page')?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('app-medication-history')).not.toBeNull();
    expect((root.querySelector('.search-control input') as HTMLInputElement).value).toBe(
      'keep this search',
    );

    await router.navigateByUrl('/?tab=history');
    fixture.detectChanges();

    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.querySelector('.page')?.hasAttribute('inert')).toBe(false);
    expect((root.querySelector('.search-control input') as HTMLInputElement).value).toBe(
      'keep this search',
    );
    expect(component.activeTab).toBe('history');
  });

  it('separates recorded-response completion from taken doses and supports Today filters', async () => {
    const { component, root, fixture } = await setup();
    const taken = { ...row(), status: 'taken' as const, versions: [original] };
    const skipped = {
      ...row(),
      id: 'dose-2',
      status: 'skipped' as const,
      versions: [
        { ...original, id: 'log-skip', dose_occurrence_id: 'dose-2', response: 'skipped' as const },
      ],
    };
    component.occurrences = [taken, skipped];
    fixture.detectChanges();

    expect(component.todayEligibleCount).toBe(2);
    expect(component.reportedCount).toBe(2);
    expect(component.reportedTakenCount).toBe(1);
    expect(component.reportedSkippedCount).toBe(1);
    expect(component.todayCompletionPercentage).toBe(100);

    component.todayFilter = 'taken';
    expect(component.filteredTodayOccurrences.map((item) => item.id)).toEqual(['dose-1']);
    component.todayFilter = 'all';
    component.todaySearch = 'missing medicine';
    expect(component.filteredTodayOccurrences).toEqual([]);

    api.load.mockResolvedValue({ patientId: 'patient-1', occurrences: [] });
    await component.load();
    fixture.detectChanges();
    expect(component.todayEligibleCount).toBe(0);
    expect(component.todayCompletionPercentage).toBe(0);
    expect(root.textContent).toContain('No doses scheduled today');
  });
});
