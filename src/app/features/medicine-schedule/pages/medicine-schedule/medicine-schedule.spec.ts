import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MedicineSchedule } from './medicine-schedule';

describe('MedicineSchedule', () => {
  let component: MedicineSchedule;
  let fixture: ComponentFixture<MedicineSchedule>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-22T23:00:00Z'));

    await TestBed.configureTestingModule({
      imports: [MedicineSchedule],
    }).compileComponents();

    fixture = TestBed.createComponent(MedicineSchedule);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('initializes the selected date using the configured timezone', () => {
    expect(component.timezone).toBe('Asia/Colombo');
    expect(component.selectedDate()).toBe('2026-11-23');
  });

  it('restores keyboard focus after Pause and Resume actions', () => {
    const root = fixture.nativeElement as HTMLElement;

    const pauseButton = root.querySelector<HTMLButtonElement>('.pause-button');

    expect(pauseButton).not.toBeNull();

    const medicineId = pauseButton!.dataset['medicineId'];

    expect(medicineId).toBeTruthy();

    pauseButton!.focus();
    pauseButton!.click();
    fixture.detectChanges();

    const resumeButton = root.querySelector<HTMLButtonElement>(
      `button[data-medicine-id="${medicineId}"][data-action="resume"]`,
    );

    expect(resumeButton).not.toBeNull();
    expect(document.activeElement).toBe(resumeButton);

    resumeButton!.click();
    fixture.detectChanges();

    const restoredPauseButton = root.querySelector<HTMLButtonElement>(
      `button[data-medicine-id="${medicineId}"][data-action="pause"]`,
    );

    expect(restoredPauseButton).not.toBeNull();
    expect(document.activeElement).toBe(restoredPauseButton);
  });

  it('restores keyboard focus to Pause after confirming a schedule', () => {
    const root = fixture.nativeElement as HTMLElement;

    const pauseButton = root.querySelector<HTMLButtonElement>('.pause-button');

    expect(pauseButton).not.toBeNull();

    const medicineId = pauseButton!.dataset['medicineId'];

    expect(medicineId).toBeTruthy();

    pauseButton!.focus();

    component.confirmSchedule(medicineId!);
    fixture.detectChanges();

    const restoredPauseButton = root.querySelector<HTMLButtonElement>(
      `button[data-medicine-id="${medicineId}"][data-action="pause"]`,
    );

    expect(restoredPauseButton).not.toBeNull();
    expect(document.activeElement).toBe(restoredPauseButton);
    expect(component.isScheduleConfirmed(medicineId!)).toBe(true);
  });
});
