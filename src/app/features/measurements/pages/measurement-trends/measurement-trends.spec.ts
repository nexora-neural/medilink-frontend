import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { MeasurementTrends } from './measurement-trends';

describe('MeasurementTrends', () => {
  it('keeps different units and blood pressure components in separate series', () => {
    const component = new MeasurementTrends();
    expect(component.charts.map((chart) => chart.unit)).toEqual(['kg', 'lb']);
    component.kind = 'blood_pressure';
    expect(component.charts.map((chart) => chart.label)).toEqual(['Systolic', 'Diastolic']);
    component.kind = 'glucose';
    expect(component.charts.map((chart) => chart.unit)).toEqual(['mg/dL', 'mmol/L']);
  });

  it('validates date ranges and filters only after a valid selection', () => {
    const component = new MeasurementTrends();
    component.from = '2026-11-01';
    component.to = '2026-10-01';
    component.applyDates();
    expect(component.validation).toBeTruthy();
    expect(component.records).toHaveLength(3);
    component.to = '2026-11-30';
    component.applyDates();
    expect(component.validation).toBe('');
    expect(component.records.map((point) => point.value)).toEqual([138]);
    component.clearDates();
    expect(component.records).toHaveLength(3);
  });

  it('shows preview states and lets the user retry', async () => {
    await TestBed.configureTestingModule({
      imports: [MeasurementTrends],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MeasurementTrends);
    fixture.detectChanges();
    const stateSelect = fixture.nativeElement.querySelector(
      '.preview-select select',
    ) as HTMLSelectElement;

    stateSelect.value = 'loading';
    stateSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading measurements');

    stateSelect.value = 'empty';
    stateSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No measurements found');

    stateSelect.value = 'error';
    stateSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const button: HTMLButtonElement = [...fixture.nativeElement.querySelectorAll('button')].find(
      (item: HTMLButtonElement) => item.textContent?.includes('Try again'),
    )!;
    button.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Recorded values');
    expect(fixture.nativeElement.textContent).toContain('synthetic example');
  });
});
