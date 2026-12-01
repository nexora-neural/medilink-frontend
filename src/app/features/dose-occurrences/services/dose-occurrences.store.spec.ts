import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DoseOccurrence } from '../models/dose-occurrence.model';
import { DoseOccurrencesApiService } from './dose-occurrences-api.service';
import { DoseOccurrencesStore } from './dose-occurrences.store';

describe('DoseOccurrencesStore server workflow', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  let store: DoseOccurrencesStore;
  let api: { load: ReturnType<typeof vi.fn>; snooze: ReturnType<typeof vi.fn> };
  const row = (): DoseOccurrence => ({
    id: 'dose-1',
    scheduleId: 'schedule-1',
    medicineName: 'Synthetic medicine',
    dosage: '1 tablet',
    instructions: 'Synthetic instruction',
    scheduledFor: '2026-12-01T09:00:00Z',
    status: 'unreported',
    snoozedUntil: null,
    createdAt: '2026-11-30T10:00:00Z',
    timezone: 'Asia/Colombo',
    scheduleStatus: 'active',
    startsAt: '2026-11-30T10:00:00Z',
    endsAt: '2026-12-05T10:00:00Z',
  });
  const response = (snoozedUntil: string | null = '2026-12-01T10:10:00Z') => ({
    id: 'dose-1',
    schedule_id: 'schedule-1',
    scheduled_for: row().scheduledFor,
    status: 'unreported',
    snoozed_until: snoozedUntil,
    created_at: row().createdAt,
  });
  beforeEach(async () => {
    api = {
      load: vi.fn().mockResolvedValue({ patientId: 'patient-1', occurrences: [row()] }),
      snooze: vi.fn().mockResolvedValue(response()),
    };
    TestBed.configureTestingModule({
      providers: [DoseOccurrencesStore, { provide: DoseOccurrencesApiService, useValue: api }],
    });
    store = TestBed.inject(DoseOccurrencesStore);
    await store.load();
  });
  afterEach(() => TestBed.resetTestingModule());

  it('reloads persisted snooze data from the server with the same dose identity and time', async () => {
    const result = await store.snoozeOccurrence('dose-1', 10, now);
    expect(result.success).toBe(true);
    expect(api.snooze).toHaveBeenCalledWith('patient-1', 'dose-1', '2026-12-01T10:10:00.000Z');
    api.load.mockResolvedValueOnce({
      patientId: 'patient-1',
      occurrences: [{ ...row(), snoozedUntil: response().snoozed_until }],
    });
    await store.load();
    expect(store.occurrences()).toHaveLength(1);
    expect(store.occurrences()[0]).toMatchObject({
      id: 'dose-1',
      scheduledFor: row().scheduledFor,
      status: 'unreported',
      snoozedUntil: response().snoozed_until,
    });
    expect(store.unreportedCount()).toBe(1);
  });

  it('does not change a row or claim success before the save resolves and blocks double clicks', async () => {
    let resolve!: (value: ReturnType<typeof response>) => void;
    api.snooze.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = store.snoozeOccurrence('dose-1', 10, now);
    expect(store.savingId()).toBe('dose-1');
    expect(store.occurrences()[0].snoozedUntil).toBeNull();
    expect((await store.snoozeOccurrence('dose-1', 15, now)).success).toBe(false);
    expect(api.snooze).toHaveBeenCalledOnce();
    resolve(response());
    expect((await pending).success).toBe(true);
    expect(store.savingId()).toBeNull();
  });

  it.each([0, 404, 409, 422, 429, 503])(
    'preserves the row and reports failure for HTTP %s',
    async (status) => {
      api.snooze.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      const result = await store.snoozeOccurrence('dose-1', 10, now);
      expect(result.success).toBe(false);
      expect(result.message).not.toContain('Reminder snoozed');
      expect(store.occurrences()).toEqual([row()]);
      expect(store.savingId()).toBeNull();
    },
  );

  it.each([401, 403])('clears private data when a save is denied with HTTP %s', async (status) => {
    api.snooze.mockRejectedValueOnce(new HttpErrorResponse({ status }));
    expect((await store.snoozeOccurrence('dose-1', 10, now)).success).toBe(false);
    expect(store.denied()).toBe(true);
    expect(store.occurrences()).toEqual([]);
  });

  it('clears stale data after a denied refresh and can recover with a different patient', async () => {
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await store.load();
    expect(store.occurrences()).toEqual([]);
    expect(store.denied()).toBe(true);
    api.load.mockResolvedValueOnce({ patientId: 'patient-2', occurrences: [] });
    await store.load();
    expect(store.denied()).toBe(false);
    expect(store.error()).toBe('');
  });

  it('allows snoozing across the next dose without changing either scheduled dose', async () => {
    api.load.mockResolvedValueOnce({
      patientId: 'patient-1',
      occurrences: [
        row(),
        { ...row(), id: 'dose-2', scheduledFor: '2026-12-01T10:05:00Z', status: 'upcoming' },
      ],
    });
    await store.load();
    expect((await store.snoozeOccurrence('dose-1', 10, now)).success).toBe(true);
    expect(store.occurrences()).toHaveLength(2);
    expect(store.occurrences()[1].scheduledFor).toBe('2026-12-01T10:05:00Z');
  });

  it('blocks ended, paused, answered, future and missing-context doses', async () => {
    for (const change of [
      { scheduleStatus: 'paused' as const },
      { scheduleStatus: 'cancelled' as const },
      { status: 'taken' as const },
      { status: 'skipped' as const },
      { scheduledFor: '2026-12-02T09:00:00Z' },
      { scheduleStatus: null },
      { endsAt: '2026-12-01T09:30:00Z' },
    ]) {
      expect(store.canSnooze({ ...row(), ...change }, now)).toBe(false);
    }
    expect((await store.snoozeOccurrence('dose-1', 5, now)).success).toBe(false);
    expect(api.snooze).not.toHaveBeenCalled();
  });

  it('rejects a snooze at the exclusive schedule end', async () => {
    api.load.mockResolvedValueOnce({
      patientId: 'patient-1',
      occurrences: [{ ...row(), endsAt: '2026-12-01T10:10:00Z' }],
    });
    await store.load();
    expect((await store.snoozeOccurrence('dose-1', 10, now)).success).toBe(false);
    expect(api.snooze).not.toHaveBeenCalled();
  });

  it('ignores an older load that resolves after the newest refresh', async () => {
    let resolve!: (value: { patientId: string; occurrences: DoseOccurrence[] }) => void;
    api.load.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const oldLoad = store.load();
    api.load.mockResolvedValueOnce({ patientId: 'patient-2', occurrences: [] });
    await store.load();
    resolve({ patientId: 'patient-1', occurrences: [row()] });
    await oldLoad;
    expect(store.occurrences()).toEqual([]);
  });
});
