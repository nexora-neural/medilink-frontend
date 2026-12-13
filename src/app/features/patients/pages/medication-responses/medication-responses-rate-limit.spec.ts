import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../../core/auth.service';
import { DoseOccurrenceResponse } from '../../../dose-occurrences/models/dose-occurrence.model';
import { MedicationResponses } from './medication-responses';
import { MedicationResponse, ResponseInput } from './medication-responses-api.service';

// Keep the real component, occurrence/schedule/prescription adapters
// and response adapter. Only the authenticated transport is replaced. Its quota
// matches the backend default: 120 requests per account per 60-second window.
function quotaTransport() {
  const limit = 120;
  let elapsedSeconds = 0;
  let window = 0;
  let used = 0;
  const requests: string[] = [];
  const histories = new Map<string, MedicationResponse[]>();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
  const rows: DoseOccurrenceResponse[] = Array.from({ length: 132 }, (_, index) => ({
    id: `dose-${index}`,
    schedule_id: 'schedule-1',
    scheduled_for: `${today}T08:00:00+05:30`,
    status: index === 131 ? 'unreported' : index % 2 ? 'skipped' : 'taken',
    snoozed_until: null,
    created_at: '2020-01-01T00:00:00Z',
  }));
  for (const row of rows.filter((item) => item.status !== 'unreported')) {
    histories.set(row.id, [
      {
        id: `root-${row.id}`,
        dose_occurrence_id: row.id,
        response: row.status === 'taken' ? 'taken' : 'skipped',
        reported_taken_at: row.status === 'taken' ? row.scheduled_for : null,
        recorded_at: '2020-01-02T08:00:00Z',
        recorded_by: 'patient-1',
        correction_of_id: null,
        correction_reason: null,
      },
    ]);
  }
  // More than one history page, all timestamps tied: current must follow links.
  const chain: MedicationResponse[] = Array.from({ length: 135 }, (_, index) => ({
    id: `log-${String(index).padStart(3, '0')}`,
    dose_occurrence_id: 'dose-0',
    response: index % 2 ? 'skipped' : 'taken',
    reported_taken_at: index % 2 ? null : '2020-01-01T08:00:42Z',
    recorded_at: '2020-01-02T08:00:00Z',
    recorded_by: 'patient-1',
    correction_of_id: index ? `log-${String(index - 1).padStart(3, '0')}` : null,
    correction_reason: index ? 'Synthetic correction' : null,
  }));
  histories.set('dose-0', chain);

  function consume(path: string) {
    const nextWindow = Math.floor(elapsedSeconds / 60);
    if (nextWindow !== window) {
      window = nextWindow;
      used = 0;
    }
    requests.push(path);
    if (++used > limit) throw new HttpErrorResponse({ status: 429 });
  }
  function page<T>(items: T[], url: URL) {
    const number = Number(url.searchParams.get('page') ?? 1);
    const size = Number(url.searchParams.get('page_size') ?? 100);
    return {
      items: items.slice((number - 1) * size, number * size),
      page: number,
      page_size: size,
      total: items.length,
    };
  }
  const getOwnProfile = vi.fn(async () => {
    consume('me');
    return {
      user: { id: 'patient-1', status: 'active' },
      roles: ['patient'],
      patient_profile: { user_id: 'patient-1' },
    };
  });
  const getAuthorized = vi.fn(async (path: string) => {
    consume(path);
    const url = new URL(path, 'https://synthetic.invalid/');
    if (url.pathname.endsWith('/prescriptions')) {
      return page(
        [
          {
            prescription: { id: 'prescription-1', status: 'active' },
            items: [
              {
                id: 'item-1',
                medicine_name_snapshot: 'Synthetic medicine',
                dose_text: '1 tablet',
                instructions: 'Synthetic instructions',
                frequency: 'once daily',
                is_prn: false,
              },
            ],
          },
        ],
        url,
      );
    }
    if (url.pathname.endsWith('/medication-schedules')) {
      return page(
        [
          {
            schedule: {
              id: 'schedule-1',
              prescription_item_id: 'item-1',
              status: 'active',
              timezone: 'Asia/Colombo',
              starts_at: '2020-01-01T00:00:00Z',
              ends_at: null,
            },
            times: [],
          },
        ],
        url,
      );
    }
    if (url.pathname.endsWith('/dose-occurrences')) return page(rows, url);
    const match = url.pathname.match(/^\/dose-occurrences\/([^/]+)\/responses$/);
    if (match) {
      // Reverse ID order, just like the API's timestamp/UUID ordering, rather
      // than relying on the order in which the correction chain was built.
      const logs = [...(histories.get(match[1]) ?? [])].sort((a, b) => b.id.localeCompare(a.id));
      return page(logs, url);
    }
    throw new Error(`Unexpected GET: ${path}`);
  });
  const postAuthorizedWithKey = vi.fn(async (path: string, body: ResponseInput, key: string) => {
    consume(path);
    if (!key) throw new Error('Missing idempotency key');
    const create = path.match(/^dose-occurrences\/([^/]+)\/responses$/);
    const correction = path.match(/^medication-logs\/([^/]+)\/corrections$/);
    const parent = correction
      ? [...histories.values()].flat().find((entry) => entry.id === correction[1])
      : undefined;
    const id = create?.[1] ?? parent?.dose_occurrence_id;
    const occurrence = rows.find((entry) => entry.id === id);
    if (!occurrence || (!create && !parent)) throw new Error(`Unexpected POST: ${path}`);
    const previous = histories.get(occurrence.id) ?? [];
    if (
      (create && previous.length) ||
      previous.some((entry) => entry.correction_of_id === parent?.id)
    ) {
      throw new HttpErrorResponse({ status: 409 });
    }
    const saved: MedicationResponse = {
      id: `saved-${requests.length}`,
      dose_occurrence_id: occurrence.id,
      response: body.response,
      reported_taken_at: body.reported_taken_at,
      recorded_at: '2020-01-03T08:00:00Z',
      recorded_by: 'patient-1',
      correction_of_id: parent?.id ?? null,
      correction_reason: body.correction_reason ?? null,
    };
    histories.set(occurrence.id, [...previous, saved]);
    occurrence.status = body.response;
    return saved;
  });
  return {
    requests,
    histories,
    rows,
    limit,
    auth: { getOwnProfile, getAuthorized, postAuthorizedWithKey },
    leaveOneRequest: () => {
      used = limit - 1;
    },
    nextWindow: () => {
      elapsedSeconds += 60;
    },
  };
}

describe('ML-206 large schedules under the normal authenticated quota', () => {
  let transport: ReturnType<typeof quotaTransport>;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T06:30:00.000Z'));
    transport = quotaTransport();
    await TestBed.configureTestingModule({
      imports: [MedicationResponses],
      providers: [provideRouter([]), { provide: AuthService, useValue: transport.auth }],
    }).compileComponents();
  });
  afterEach(() => vi.useRealTimers());

  async function setup() {
    const fixture = TestBed.createComponent(MedicationResponses);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.state).not.toBe('loading'));
    fixture.detectChanges();
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      root: fixture.nativeElement as HTMLElement,
    };
  }

  it('loads 131 answered doses without a history fan-out, then opens and corrects only the selected chain', async () => {
    const { fixture, component, root } = await setup();
    expect(component.state).toBe('ready');
    expect(component.occurrences).toHaveLength(132);
    expect(component.reportedCount).toBe(131);
    expect(component.awaitingCount).toBe(1);
    expect(root.querySelectorAll('[data-action="response"]')).toHaveLength(132);
    expect(
      root.querySelector('[data-occurrence="dose-0"][data-action="response"]')?.textContent,
    ).toContain('Correct response');
    expect(
      root.querySelector('[data-occurrence="dose-131"][data-action="response"]')?.textContent,
    ).toContain('Record response');
    expect(transport.requests.filter((path) => path.includes('/responses'))).toEqual([]);
    expect(transport.requests.length).toBeLessThan(20);

    // Use actual rendered controls: full history must be lazy, paginated and current.
    (
      root.querySelector('[data-occurrence="dose-0"][data-action="history"]') as HTMLButtonElement
    ).click();
    await vi.waitFor(() => expect(component.opening).toBe(false));
    fixture.detectChanges();
    expect(component.view).toBe('history');
    expect(component.selected?.versions).toHaveLength(135);
    expect(component.current?.id).toBe('log-134');
    expect(transport.requests.filter((path) => path.includes('/responses'))).toHaveLength(2);
    expect(root.querySelectorAll('.history-item')).toHaveLength(135);
    expect(root.textContent).toContain('Synthetic correction');

    await component.start(component.selected!);
    component.choice = 'skipped';
    component.reason = 'Large-history correction';
    await component.save();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.notice).toBe('Correction saved.');
    expect(component.current?.correction_of_id).toBe('log-134');
    expect(component.selected?.versions).toHaveLength(136);
    expect(component.reportedCount).toBe(131);
    expect(transport.auth.postAuthorizedWithKey.mock.calls[0][0]).toBe(
      'medication-logs/log-134/corrections',
    );
    expect(
      transport.requests.filter((path) => /dose-occurrences\/dose-(?!0\/).*\/responses/.test(path)),
    ).toEqual([]);
    expect(transport.requests.length).toBeLessThan(transport.limit);

    component.back();
    await fixture.whenStable();
    await component.load();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.reportedCount).toBe(131);
    expect(component.occurrences[0].status).toBe('skipped');
    expect(component.occurrences.every((entry) => entry.versions.length === 0)).toBe(true);
    await component.history(component.occurrences[0]);
    expect(component.selected?.versions).toHaveLength(136);
    expect(component.current?.response).toBe('skipped');
    expect(transport.requests.length).toBeLessThan(transport.limit);
  }, 30_000);

  it('records a new response with the same large schedule without reading unrelated histories', async () => {
    const { component, fixture } = await setup();
    await component.start(component.occurrences[131]);
    expect(component.current).toBeUndefined();
    component.choice = 'skipped';
    await component.save();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.notice).toBe('Response saved.');
    expect(component.reportedCount).toBe(132);
    expect(component.awaitingCount).toBe(0);
    expect(transport.auth.postAuthorizedWithKey.mock.calls[0][0]).toBe(
      'dose-occurrences/dose-131/responses',
    );
    expect(transport.requests.filter((path) => path.includes('/responses'))).toEqual([
      'dose-occurrences/dose-131/responses?page=1&page_size=100',
      'dose-occurrences/dose-131/responses',
    ]);
    expect(transport.requests.length).toBeLessThan(transport.limit);
  }, 15_000);

  it('keeps the schedule available after an on-demand 429 and recovers in the next normal quota window', async () => {
    const { fixture, component, root } = await setup();
    // The profile check uses the final slot; the actual history GET returns 429.
    transport.leaveOneRequest();
    await component.history(component.occurrences[0]);
    fixture.detectChanges();
    expect(component.state).toBe('ready');
    expect(component.view).toBe('schedule');
    expect(component.occurrences).toHaveLength(132);
    expect(transport.requests.at(-1)).toBe(
      'dose-occurrences/dose-0/responses?page=1&page_size=100',
    );
    expect(root.textContent).toContain('Unable to load response history');
    expect(root.querySelectorAll('[data-action="response"]')).toHaveLength(132);
    expect(root.querySelector<HTMLButtonElement>('[data-action="response"]')?.disabled).toBe(false);
    expect(transport.auth.postAuthorizedWithKey).not.toHaveBeenCalled();
    transport.nextWindow();
    await component.start(component.occurrences[1]);
    expect(component.view).toBe('form');
    expect(component.current?.id).toBe('root-dose-1');
    expect(component.error).toBe('');
  }, 15_000);
});
