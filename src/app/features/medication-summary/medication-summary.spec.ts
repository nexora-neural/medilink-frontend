import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { MedicationSummary } from './medication-summary';

describe('MedicationSummary', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MedicationSummary],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: {
                audience: 'patient',
              },
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('shows the patient adherence summary and patient-reported label', () => {
    const fixture = TestBed.createComponent(MedicationSummary);

    fixture.detectChanges();

    const content = fixture.nativeElement.textContent;

    expect(content).toContain('Medication adherence');
    expect(content).toContain('Patient-reported');
    expect(content).toContain('50%');
    expect(content).toContain('2 of 4 eligible doses');
  });

  it('shows an error for an invalid date range', () => {
    const fixture = TestBed.createComponent(MedicationSummary);
    const component = fixture.componentInstance;

    component.start = '2026-01-10';
    component.end = '2026-01-01';

    component.apply();
    fixture.detectChanges();

    expect(component.validation).toContain('Enter a valid date range');
    expect(fixture.nativeElement.textContent).toContain('Enter a valid date range');
  });

  it('shows no eligible doses when the selected period has no sample doses', () => {
    const fixture = TestBed.createComponent(MedicationSummary);
    const component = fixture.componentInstance;

    component.start = '2000-01-01';
    component.end = '2000-01-02';

    component.apply();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No eligible doses');
  });

  it('shows the loading preview state', () => {
    const fixture = TestBed.createComponent(MedicationSummary);
    const component = fixture.componentInstance;

    component.state = 'loading';
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Loading summary');
  });

  it('shows the empty preview state', () => {
    const fixture = TestBed.createComponent(MedicationSummary);
    const component = fixture.componentInstance;

    component.state = 'empty';
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No eligible doses');
  });

  it('shows an error and returns to the summary when retry is selected', () => {
    const fixture = TestBed.createComponent(MedicationSummary);
    const component = fixture.componentInstance;

    component.state = 'error';
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Unable to load summary');

    const retryButton = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((button) => button.textContent?.includes('Try again'));

    expect(retryButton).toBeDefined();

    retryButton?.click();
    fixture.detectChanges();

    expect(component.state).toBe('ready');
    expect(fixture.nativeElement.textContent).toContain('Dose summary');
  });
});

describe('MedicationSummary doctor preview', () => {
  it('shows the dispensing summary for the doctor audience', async () => {
    await TestBed.configureTestingModule({
      imports: [MedicationSummary],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: {
                audience: 'doctor',
              },
            },
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MedicationSummary);

    fixture.detectChanges();

    const content = fixture.nativeElement.textContent;

    expect(content).toContain('Patient medication summary');
    expect(content).toContain('Dispensing summary');
    expect(content).toContain('sample data');
  });
});
