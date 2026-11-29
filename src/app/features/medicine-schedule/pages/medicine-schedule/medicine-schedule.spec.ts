import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MedicineSchedule } from './medicine-schedule';

describe('MedicineSchedule timezone initialization', () => {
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
});
