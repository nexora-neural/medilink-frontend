import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  MedicationScheduleDetail,
  SchedulePrescriptionItem,
} from '../../models/medicine-schedule.model';
import { MedicineScheduleApiService } from '../../services/medicine-schedule-api.service';
import { MedicineSchedule } from './medicine-schedule';

describe('MedicineSchedule live confirmation workflow', () => {
  let fixture: ComponentFixture<MedicineSchedule>;
  let api: {
    load: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    replace: ReturnType<typeof vi.fn>;
    changeStatus: ReturnType<typeof vi.fn>;
  };

  const patientId = '11111111-1111-4111-8111-111111111111';
  const itemId = '22222222-2222-4222-8222-222222222222';

  function entry(): SchedulePrescriptionItem {
    return {
      item: {
        id: itemId,
        prescription_id: '33333333-3333-4333-8333-333333333333',
        medicine_id: null,
        medicine_name_snapshot: 'Synthetic medicine',
        dose_text: '1 tablet',
        route: 'oral',
        frequency: 'once daily',
        duration_days: null,
        instructions: 'Synthetic instruction; test data only.',
        quantity: '10',
        quantity_unit: 'tablet',
        is_prn: false,
        suggested_reminder_times: ['08:00:00'],
        created_at: '2026-11-20T10:00:00Z',
      },
      prescription: {
        id: '33333333-3333-4333-8333-333333333333',
        patient_user_id: patientId,
        consultation_id: null,
        prescriber_user_id: '44444444-4444-4444-8444-444444444444',
        source: 'doctor',
        claimed_prescriber: 'Synthetic clinician',
        review_status: 'not_reviewed',
        reviewed_by: null,
        reviewed_at: null,
        status: 'active',
        issued_at: '2026-11-20T10:00:00Z',
        starts_on: '2026-11-20',
        ends_on: '2026-12-20',
        previous_prescription_id: null,
        original_document_id: null,
        created_by: '44444444-4444-4444-8444-444444444444',
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
        version: 1,
        status_reason: null,
      },
      requiredDailyTimes: 1,
    };
  }

  function savedSchedule(
    time = '08:00:00',
    id = '55555555-5555-4555-8555-555555555555',
    previousScheduleId: string | null = null,
  ): MedicationScheduleDetail {
    return {
      schedule: {
        id,
        prescription_item_id: itemId,
        patient_user_id: patientId,
        timezone: 'Asia/Colombo',
        starts_at: '2026-11-20T10:00:00Z',
        ends_at: '2026-12-20T18:30:00Z',
        confirmed_at: '2026-11-20T10:00:00Z',
        status: 'active',
        created_at: '2026-11-20T10:00:00Z',
        version: 1,
        previous_schedule_id: previousScheduleId,
      },
      times: [
        {
          id: '66666666-6666-4666-8666-666666666666',
          schedule_id: '55555555-5555-4555-8555-555555555555',
          time_of_day: time,
        },
      ],
      prescription_source: 'doctor',
    };
  }

  async function createPage(schedules: MedicationScheduleDetail[] = []) {
    api = {
      load: vi.fn().mockResolvedValue({
        patientId,
        prescriptionItems: [entry()],
        schedules,
      }),
      create: vi.fn().mockResolvedValue(savedSchedule()),
      replace: vi.fn().mockResolvedValue(savedSchedule('09:00:00')),
      changeStatus: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [MedicineSchedule],
      providers: [{ provide: MedicineScheduleApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(MedicineSchedule);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.pageState()).toBe('ready'));
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('loads server prescriptions and leaves clinician suggestions unconfirmed', async () => {
    const component = await createPage();
    const root = fixture.nativeElement as HTMLElement;

    expect(api.load).toHaveBeenCalledOnce();
    expect(root.textContent).toContain('Synthetic medicine');
    expect(root.textContent).toContain('Synthetic instruction; test data only.');
    expect(root.textContent).toContain('Suggested by the prescribing clinician');
    expect(component.confirmedTimes()[`${itemId}:new`]).toBeUndefined();
    expect(root.textContent).not.toContain('Demonstration schedule');
    expect(root.querySelector('.occurrence-actions')).toBeNull();
  });

  it('groups current reminder states and keeps ineligible prescription items visible', async () => {
    const component = await createPage();
    const active = entry();
    const pausedItemId = '77777777-7777-4777-8777-777777777777';
    const awaitingItemId = '88888888-8888-4888-8888-888888888888';
    const draftItemId = '99999999-9999-4999-8999-999999999999';
    const prnItemId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const paused = {
      ...entry(),
      item: { ...entry().item, id: pausedItemId },
    };
    const awaiting = {
      ...entry(),
      item: { ...entry().item, id: awaitingItemId },
    };
    const draft = {
      ...entry(),
      item: { ...entry().item, id: draftItemId },
      prescription: { ...entry().prescription, status: 'draft', issued_at: null },
    };
    const prn = {
      ...entry(),
      item: { ...entry().item, id: prnItemId, is_prn: true },
      requiredDailyTimes: null,
    };
    const activeSchedule = savedSchedule();
    const pausedScheduleId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const pausedSchedule = {
      ...savedSchedule(),
      schedule: {
        ...savedSchedule().schedule,
        id: pausedScheduleId,
        prescription_item_id: pausedItemId,
        status: 'paused' as const,
      },
      times: savedSchedule().times.map((time) => ({ ...time, schedule_id: pausedScheduleId })),
    };

    component.prescriptionItems.set([active, paused, awaiting, draft, prn]);
    component.schedules.set([activeSchedule, pausedSchedule]);
    fixture.detectChanges();

    expect(component.prescriptionGroups().map(({ key, items }) => [key, items.length])).toEqual([
      ['active', 1],
      ['paused', 1],
      ['awaiting', 1],
      ['other', 2],
    ]);
    expect(component.awaitingConfirmationCount()).toBe(1);
    expect(component.statusClass('draft')).toBe('draft');
    expect(component.statusClass('cancelled')).toBe('inactive');
    expect(component.formatTimestamp('2026-11-20T10:00:00Z', 'Asia/Colombo')).toBe(
      'Nov 20, 2026, 3:30 PM',
    );

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.medicine-card')).toHaveLength(5);
    const badgeLabels = Array.from(
      root.querySelectorAll('app-badge .ml-badge'),
      (badge) => badge.textContent?.trim(),
    );
    expect(badgeLabels).toContain('Paused');
    expect(badgeLabels).toContain('Draft prescription');
    expect(root.textContent).toContain('Reminder status');
    expect(root.textContent).toContain('Not Set Up');
    expect(root.textContent).toContain('Unavailable');
  });

  it('requires explicit confirmation and saves the selected time through the API', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
    const component = await createPage();
    const key = `${itemId}:new`;

    expect(component.canSubmit(entry(), key)).toBe(false);
    component.setConfirmed(key, true);
    expect(component.canSubmit(entry(), key)).toBe(true);

    await component.confirmNewSchedule(entry());

    expect(api.create).toHaveBeenCalledOnce();
    expect(api.create.mock.calls[0][0]).toBe(patientId);
    expect(api.create.mock.calls[0][1]).toMatchObject({
      prescription_item_id: itemId,
      times: ['08:00:00'],
      timezone: 'Asia/Colombo',
      confirmed: true,
    });
    expect(component.schedules()).toEqual([savedSchedule()]);
    expect(component.message()).toContain('saved by the server');
  });

  it('replaces saved times using the current server version', async () => {
    const existing = savedSchedule();
    const component = await createPage([existing]);
    const replacement = savedSchedule(
      '09:00:00',
      '77777777-7777-4777-8777-777777777777',
      existing.schedule.id,
    );
    api.replace.mockResolvedValue(replacement);
    component.beginReplacement(entry(), existing);
    const key = `${itemId}:${existing.schedule.id}`;
    component.setSelectedTime(key, 0, '09:00');
    component.setConfirmed(key, true);

    await component.replaceSchedule(entry(), existing);

    expect(api.replace).toHaveBeenCalledOnce();
    expect(api.replace).toHaveBeenCalledWith(
      existing.schedule.id,
      existing.schedule.version,
      expect.objectContaining({ times: ['09:00:00'], confirmed: true }),
    );
    expect(component.schedules()[0].schedule.previous_schedule_id).toBe(existing.schedule.id);
    expect(component.schedules()[0].schedule.id).toBe(replacement.schedule.id);
    expect(component.schedules()[1].schedule.status).toBe('cancelled');
  });

  it('does not offer or submit reminder time changes for an ineligible prescription', async () => {
    const existing = savedSchedule();
    const component = await createPage([existing]);
    const draft = {
      ...entry(),
      prescription: { ...entry().prescription, status: 'draft', issued_at: null },
    };
    component.prescriptionItems.set([draft]);
    fixture.detectChanges();

    component.beginReplacement(draft, existing);
    await component.replaceSchedule(draft, existing);

    expect(component.isEditing(existing)).toBe(false);
    expect(api.replace).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('not eligible for a reminder time change');
    expect(fixture.nativeElement.textContent).toContain('Pause reminders');
    expect(fixture.nativeElement.textContent).toContain('Stop reminders');
    expect(fixture.nativeElement.textContent).not.toContain('Change reminder times');
  });

  it('pauses and resumes from server responses with a reason and current version', async () => {
    const active = savedSchedule();
    const paused = {
      ...active,
      schedule: { ...active.schedule, status: 'paused' as const, version: 2 },
    };
    const resumed = {
      ...active,
      schedule: { ...active.schedule, status: 'active' as const, version: 3 },
    };
    const component = await createPage([active]);
    api.changeStatus.mockResolvedValueOnce(paused).mockResolvedValueOnce(resumed);

    component.beginStatusChange(active, 'paused');
    expect(component.canConfirmStatusChange(active)).toBe(false);
    component.setStatusReason('Temporary reminder pause');
    expect(component.canConfirmStatusChange(active)).toBe(true);
    await component.confirmStatusChange(active);

    expect(api.changeStatus).toHaveBeenNthCalledWith(
      1,
      active.schedule.id,
      active.schedule.version,
      'paused',
      'Temporary reminder pause',
    );
    expect(component.currentSchedule(itemId)?.schedule.status).toBe('paused');
    expect(component.message()).toContain('paused by the server');

    component.beginStatusChange(paused, 'active');
    component.setStatusReason('Resume the usual reminders');
    await component.confirmStatusChange(paused);

    expect(api.changeStatus).toHaveBeenNthCalledWith(
      2,
      paused.schedule.id,
      paused.schedule.version,
      'active',
      'Resume the usual reminders',
    );
    expect(component.currentSchedule(itemId)?.schedule.status).toBe('active');
    expect(component.message()).toContain('resumed by the server');
  });

  it('stops reminders through the versioned API and retains the ended schedule in history', async () => {
    const active = savedSchedule();
    const component = await createPage([active]);
    api.changeStatus.mockResolvedValueOnce({
      ...active,
      schedule: { ...active.schedule, status: 'cancelled', version: 2 },
    });
    component.beginStatusChange(active, 'cancelled');
    expect(component.canConfirmStatusChange(active)).toBe(false);
    component.setStatusReason('Stop this reminder schedule');
    await component.confirmStatusChange(active);
    expect(api.changeStatus).toHaveBeenCalledWith(
      active.schedule.id,
      active.schedule.version,
      'cancelled',
      'Stop this reminder schedule',
    );
    expect(component.currentSchedule(itemId)).toBeNull();
    expect(component.scheduleHistory(itemId)[0].schedule.status).toBe('cancelled');
    expect(component.message()).toContain('Future unanswered doses were cancelled');
  });

  it('clears the schedule when pause access is denied by the server', async () => {
    const active = savedSchedule();
    const component = await createPage([active]);
    api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));

    component.beginStatusChange(active, 'paused');
    component.setStatusReason('Synthetic test reason');
    await component.confirmStatusChange(active);

    expect(component.pageState()).toBe('denied');
    expect(component.prescriptionItems()).toEqual([]);
    expect(component.schedules()).toEqual([]);
    expect(component.message()).toBe('');
    expect(component.error()).toContain('session or access is no longer valid');
  });

  it('reloads the server schedule after a status version conflict', async () => {
    const active = savedSchedule();
    const latest = {
      ...active,
      schedule: { ...active.schedule, version: 2 },
    };
    const component = await createPage([active]);
    api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    api.load.mockResolvedValueOnce({
      patientId,
      prescriptionItems: [entry()],
      schedules: [latest],
    });

    component.beginStatusChange(active, 'paused');
    component.setStatusReason('Synthetic conflict test');
    await component.confirmStatusChange(active);

    expect(component.pageState()).toBe('ready');
    expect(component.currentSchedule(itemId)?.schedule.version).toBe(2);
    expect(component.pendingStatusAction()).toBeNull();
    expect(component.error()).toContain('changed on the server');
  });

  it('does not claim a failed save was reloaded when the follow-up load also fails', async () => {
    const component = await createPage();
    const item = entry();
    component.setConfirmed(`${itemId}:new`, true);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await component.confirmNewSchedule(item);
    fixture.detectChanges();

    expect(component.pageState()).toBe('error');
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('save could not be confirmed');
    expect(component.error()).toContain('latest server state could not be loaded');
    expect(component.error()).not.toContain('reloaded');
    expect(fixture.nativeElement.textContent).toContain('Try again');
    expect(fixture.nativeElement.textContent).not.toContain('Saved reminder times');
  });

  it('shows the persisted schedule if a save response is lost but reload succeeds', async () => {
    const persisted = savedSchedule();
    const component = await createPage();
    component.setConfirmed(`${itemId}:new`, true);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.load.mockResolvedValueOnce({
      patientId,
      prescriptionItems: [entry()],
      schedules: [persisted],
    });

    await component.confirmNewSchedule(entry());
    fixture.detectChanges();

    expect(component.pageState()).toBe('ready');
    expect(component.currentSchedule(itemId)?.schedule.id).toBe(persisted.schedule.id);
    expect(component.error()).toContain('could not be confirmed');
    expect(component.error()).toContain('latest server state was reloaded');
    expect(fixture.nativeElement.textContent).toContain('Saved reminder times');
  });

  it('reports a conflict without claiming a reload when reloading the conflict fails', async () => {
    const component = await createPage([savedSchedule()]);
    api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 409 }));
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const schedule = component.currentSchedule(itemId)!;
    component.beginStatusChange(schedule, 'paused');
    component.setStatusReason('Synthetic conflict test');

    await component.confirmStatusChange(schedule);
    fixture.detectChanges();

    expect(component.pageState()).toBe('error');
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('schedule changed on the server');
    expect(component.error()).toContain('could not be loaded');
    expect(component.error()).not.toContain('reloaded');
    expect(fixture.nativeElement.textContent).toContain('Try again');
  });

  const statusFailureScenarios = [
    { name: 'pause', from: 'active', to: 'paused' },
    { name: 'resume', from: 'paused', to: 'active' },
    { name: 'stop', from: 'active', to: 'cancelled' },
  ] as const;

  it.each(statusFailureScenarios)(
    'shows the reloaded server state after a failed $name request when reload succeeds',
    async ({ from, to }) => {
      const base = savedSchedule();
      const current = { ...base, schedule: { ...base.schedule, status: from } };
      const latest = { ...current, schedule: { ...current.schedule, status: to, version: 2 } };
      const component = await createPage([current]);
      api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
      api.load.mockResolvedValueOnce({
        patientId,
        prescriptionItems: [entry()],
        schedules: [latest],
      });
      component.beginStatusChange(current, to);
      component.setStatusReason(`Synthetic ${to} reload test`);

      await component.confirmStatusChange(current);

      expect(component.pageState()).toBe('ready');
      expect(component.schedules()[0].schedule.status).toBe(to);
      expect(component.error()).toContain('status change could not be confirmed');
      expect(component.error()).toContain('latest server state was reloaded');
    },
  );

  it.each(statusFailureScenarios)(
    'keeps a retryable unavailable state after a failed $name request and failed reload',
    async ({ from, to }) => {
      const base = savedSchedule();
      const current = { ...base, schedule: { ...base.schedule, status: from } };
      const component = await createPage([current]);
      api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
      api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      component.beginStatusChange(current, to);
      component.setStatusReason(`Synthetic ${to} unavailable test`);

      await component.confirmStatusChange(current);
      fixture.detectChanges();

      expect(component.pageState()).toBe('error');
      expect(component.schedules()).toEqual([]);
      expect(component.error()).toContain('status change could not be confirmed');
      expect(component.error()).toContain('latest server state could not be loaded');
      expect(component.error()).not.toContain('reloaded');
      expect(fixture.nativeElement.textContent).toContain('Try again');
    },
  );

  it('reports a validation rejection without claiming a reload when reloading fails', async () => {
    const component = await createPage();
    component.setConfirmed(`${itemId}:new`, true);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 422 }));
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await component.confirmNewSchedule(entry());

    expect(component.pageState()).toBe('error');
    expect(component.error()).toContain('server rejected the save');
    expect(component.error()).toContain('latest schedule could not be loaded');
    expect(component.error()).not.toContain('reloaded');
  });

  it('preserves the patient access message when a failed status change cannot reload access', async () => {
    const component = await createPage([savedSchedule()]);
    api.changeStatus.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    const schedule = component.currentSchedule(itemId)!;
    component.beginStatusChange(schedule, 'paused');
    component.setStatusReason('Synthetic access test');

    await component.confirmStatusChange(schedule);

    expect(component.pageState()).toBe('denied');
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('active patient account');
    expect(component.error()).not.toContain('status change could not be confirmed');
  });

  it('lets the patient retry after a failed save reload and then shows the current server state', async () => {
    const component = await createPage();
    component.setConfirmed(`${itemId}:new`, true);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await component.confirmNewSchedule(entry());
    expect(component.pageState()).toBe('error');

    const persisted = savedSchedule();
    api.load.mockResolvedValueOnce({
      patientId,
      prescriptionItems: [entry()],
      schedules: [persisted],
    });
    component.retry();
    await vi.waitFor(() => expect(component.pageState()).toBe('ready'));

    expect(component.currentSchedule(itemId)?.schedule.id).toBe(persisted.schedule.id);
    expect(component.error()).toBe('');
  });

  it('reloads persisted schedule state instead of using a local confirmation flag', async () => {
    const component = await createPage();
    api.load.mockResolvedValueOnce({
      patientId,
      prescriptionItems: [entry()],
      schedules: [savedSchedule()],
    });

    await component.load();
    fixture.detectChanges();

    expect(component.currentSchedule(itemId)?.times[0].time_of_day).toBe('08:00:00');
    expect(fixture.nativeElement.textContent).toContain('Saved reminder times');
    expect(fixture.nativeElement.textContent).toContain('Synthetic instruction; test data only.');
  });

  it('clears data and denies access when the patient session expires', async () => {
    api = {
      load: vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 401 })),
      create: vi.fn(),
      replace: vi.fn(),
      changeStatus: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [MedicineSchedule],
      providers: [{ provide: MedicineScheduleApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(MedicineSchedule);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.pageState()).toBe('denied'));
    fixture.detectChanges();

    expect(fixture.componentInstance.prescriptionItems()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Patient access required');
  });

  it('clears stale schedule data after access is revoked during a reload', async () => {
    const component = await createPage([savedSchedule()]);
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));

    await component.load();

    expect(component.pageState()).toBe('denied');
    expect(component.prescriptionItems()).toEqual([]);
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('active patient account');
  });

  it('shows a retryable unavailable state without retaining stale server data', async () => {
    const component = await createPage([savedSchedule()]);
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await component.load();
    fixture.detectChanges();

    expect(component.pageState()).toBe('error');
    expect(component.prescriptionItems()).toEqual([]);
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('latest prescription and schedule data');
    expect(fixture.nativeElement.textContent).toContain('Try again');
  });

  it('does not claim success or keep stale state when the save response is unavailable', async () => {
    const component = await createPage();
    const item = entry();
    const key = `${itemId}:new`;
    component.setConfirmed(key, true);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    await component.confirmNewSchedule(item);

    expect(api.create).toHaveBeenCalledOnce();
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(component.message()).toBe('');
    expect(component.schedules()).toEqual([]);
    expect(component.error()).toContain('could not be confirmed');
  });

  it('blocks invalid time input and duplicate submission while a save is pending', async () => {
    const component = await createPage();
    const item = entry();
    const key = `${itemId}:new`;
    component.setSelectedTime(key, 0, '24:00');
    component.setConfirmed(key, true);
    expect(component.canSubmit(item, key)).toBe(false);
    await component.confirmNewSchedule(item);
    expect(api.create).not.toHaveBeenCalled();

    component.setSelectedTime(key, 0, '08:00');
    component.setConfirmed(key, true);
    let resolveCreate!: (value: MedicationScheduleDetail) => void;
    api.create.mockReturnValueOnce(
      new Promise<MedicationScheduleDetail>((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const firstSave = component.confirmNewSchedule(item);
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledOnce());
    await component.confirmNewSchedule(item);
    expect(api.create).toHaveBeenCalledOnce();

    resolveCreate(savedSchedule());
    await firstSave;
    expect(component.message()).toContain('saved by the server');
  });
});
