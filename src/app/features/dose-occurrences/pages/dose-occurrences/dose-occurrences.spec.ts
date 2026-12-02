import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DoseOccurrencesApiService } from '../../services/dose-occurrences-api.service';
import { DoseOccurrences } from './dose-occurrences';

describe('DoseOccurrences live UI', () => {
  const row = {
    id: 'dose-1',
    scheduleId: 'schedule-1',
    medicineName: 'Synthetic medicine',
    dosage: '1 tablet',
    instructions: 'Synthetic instruction',
    scheduledFor: '2020-01-01T09:00:00Z',
    status: 'unreported',
    snoozedUntil: null,
    createdAt: '2020-01-01T08:00:00Z',
    timezone: 'Asia/Colombo',
    scheduleStatus: 'active',
    startsAt: '2020-01-01T08:00:00Z',
    endsAt: null,
  };
  const api = { load: vi.fn(), snooze: vi.fn() };
  beforeEach(async () => {
    api.load.mockReset().mockResolvedValue({ patientId: 'patient-1', occurrences: [row] });
    api.snooze.mockReset().mockImplementation(async (_patient, _id, until) => ({
      id: row.id,
      schedule_id: row.scheduleId,
      scheduled_for: row.scheduledFor,
      status: row.status,
      snoozed_until: until,
      created_at: row.createdAt,
    }));
    await TestBed.configureTestingModule({
      imports: [DoseOccurrences],
      providers: [{ provide: DoseOccurrencesApiService, useValue: api }],
    }).compileComponents();
  });
  afterEach(() => TestBed.resetTestingModule());

  it('shows server content and restores focus after the save is confirmed', async () => {
    const fixture = TestBed.createComponent(DoseOccurrences);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('Synthetic medicine');
      expect(root.textContent).not.toContain('Demo mode');
      expect(root.textContent).toContain('Asia/Colombo');
      const snooze = root.querySelector<HTMLButtonElement>('[data-occurrence="dose-1"]')!;
      snooze.click();
      fixture.detectChanges();
      const duration = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === '10 min',
      )!;
      duration.focus();
      duration.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(api.snooze).toHaveBeenCalledOnce();
      expect(root.textContent).toContain('Reminder snoozed for 10 minutes');
      expect(document.activeElement).toBe(snooze);
      expect(snooze.getAttribute('aria-expanded')).toBe('false');
      api.load.mockResolvedValueOnce({
        patientId: 'patient-1',
        occurrences: [{ ...row, snoozedUntil: api.snooze.mock.calls[0][2] }],
      });
      await fixture.componentInstance.load();
      fixture.detectChanges();
      expect(root.textContent).toContain('Reminder snoozed until');
      expect(fixture.componentInstance.store.occurrences()[0].scheduledFor).toBe(row.scheduledFor);
    } finally {
      fixture.nativeElement.remove();
      fixture.destroy();
    }
  });

  it('restores focus only after a delayed save has rendered an enabled button and closed options', async () => {
    let finishSave!: (value: unknown) => void;
    api.snooze.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSave = resolve;
        }),
    );
    const fixture = TestBed.createComponent(DoseOccurrences);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const toggle = root.querySelector<HTMLButtonElement>('[data-occurrence="dose-1"]')!;
      toggle.focus();
      toggle.click();
      fixture.detectChanges();
      const duration = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent?.trim() === '10 min',
      )!;
      duration.focus();
      const nativeFocus = toggle.focus.bind(toggle);
      const save = vi.spyOn(fixture.componentInstance, 'snooze');
      const focus = vi.spyOn(toggle, 'focus').mockImplementation((options) => {
        expect(toggle.disabled).toBe(false);
        expect(root.querySelector('.snooze-options')).toBeNull();
        nativeFocus(options);
      });
      duration.click();
      fixture.detectChanges();
      expect(toggle.disabled).toBe(true);
      expect(duration.disabled).toBe(true);
      expect(focus).not.toHaveBeenCalled();
      finishSave({
        id: row.id,
        schedule_id: row.scheduleId,
        scheduled_for: row.scheduledFor,
        status: row.status,
        snoozed_until: '2026-12-02T12:10:00Z',
        created_at: row.createdAt,
      });
      await save.mock.results[0].value;
      await fixture.whenStable();
      fixture.detectChanges();
      expect(focus).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
    } finally {
      fixture.nativeElement.remove();
      fixture.destroy();
    }
  });

  it.each([true, false])(
    'does not restore focus after destruction (destroy before response: %s)',
    async (destroyBeforeResponse) => {
      let finishSave!: (value: unknown) => void;
      api.snooze.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishSave = resolve;
          }),
      );
      const fixture = TestBed.createComponent(DoseOccurrences);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const toggle = fixture.nativeElement.querySelector(
        '[data-occurrence="dose-1"]',
      ) as HTMLButtonElement;
      const focus = vi.spyOn(toggle, 'focus');
      const save = fixture.componentInstance.snooze(row.id, 10);
      fixture.detectChanges();
      if (destroyBeforeResponse) fixture.destroy();
      finishSave({
        id: row.id,
        schedule_id: row.scheduleId,
        scheduled_for: row.scheduledFor,
        status: row.status,
        snoozed_until: '2026-12-02T12:10:00Z',
        created_at: row.createdAt,
      });
      await save;
      if (!destroyBeforeResponse) fixture.destroy();
      fixture.nativeElement.remove();
      TestBed.tick();
      expect(focus).not.toHaveBeenCalled();
    },
  );

  it('renders an access error without sample or previous patient data', async () => {
    api.load.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    const fixture = TestBed.createComponent(DoseOccurrences);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Patient access required');
    expect(fixture.nativeElement.textContent).not.toContain('Synthetic medicine');
    fixture.destroy();
  });

  it('keeps failed saves visible as errors without displaying a saved snooze', async () => {
    api.snooze.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const fixture = TestBed.createComponent(DoseOccurrences);
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.componentInstance.snooze('dose-1', 10);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'could not be confirmed',
    );
    expect(fixture.nativeElement.textContent).not.toContain('Reminder snoozed until');
    fixture.destroy();
  });
});
