import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { MeasurementRecord } from '../../models/measurement.model';
import { MeasurementApiService } from '../../services/measurement-api.service';
import { MeasurementTrends } from './measurement-trends';

const patient = 'patient-123';
const reading = (
  id: string,
  value: number,
  unit: 'kg' | 'lb',
  recordedAt: string,
): MeasurementRecord => ({
  id,
  rootId: id,
  correctsId: null,
  recordedAt,
  createdAt: recordedAt,
  source: 'patient',
  reading: { kind: 'weight', value, unit },
  correctionReason: null,
  status: 'active',
});
const rows = [
  reading('one', 63, 'kg', '2026-09-04T10:00:00Z'),
  reading('two', 62.5, 'kg', '2026-10-10T10:00:00Z'),
  reading('three', 138, 'lb', '2026-11-15T10:00:00Z'),
];

describe('MeasurementTrends live workflow', () => {
  const api = { getPatientId: vi.fn(), loadTrendRecords: vi.fn() };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let roles: ActiveRoleService;
  async function setup(doctor = false) {
    params = new BehaviorSubject(convertToParamMap(doctor ? { id: patient } : {}));
    await TestBed.configureTestingModule({
      imports: [MeasurementTrends],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params,
            snapshot: { paramMap: params.value, data: { audience: doctor ? 'doctor' : 'patient' } },
          },
        },
      ],
    })
      .overrideComponent(MeasurementTrends, {
        set: { providers: [{ provide: MeasurementApiService, useValue: api }] },
      })
      .compileComponents();
    roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles(doctor ? 'doctor-123' : patient, [doctor ? 'doctor' : 'patient']);
    const fixture = TestBed.createComponent(MeasurementTrends);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  beforeEach(() => {
    vi.resetAllMocks();
    api.getPatientId.mockResolvedValue(patient);
    api.loadTrendRecords.mockResolvedValue(rows);
  });
  async function waitForState(
    fixture: ComponentFixture<MeasurementTrends>,
    expected: 'ready' | 'empty' | 'error' | 'denied' | 'expired',
  ) {
    await vi.waitFor(() => {
      fixture.detectChanges();

      expect(fixture.componentInstance.view().state).toBe(expected);
    });
  }
  it('loads authorized records, groups units, and refreshes from the API', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    expect(api.loadTrendRecords).toHaveBeenCalledWith(patient, 'weight');
    expect(component.charts.map((chart) => chart.unit)).toEqual(['kg', 'lb']);
    expect(fixture.nativeElement.textContent).not.toContain('synthetic example');
    api.loadTrendRecords.mockResolvedValue([reading('new', 64, 'kg', '2026-12-01T11:00:00Z')]);
    component.refresh();
    fixture.detectChanges();

    await waitForState(fixture, 'ready');

    expect(component.records.map((point) => point.value)).toEqual([64]);
    expect(api.loadTrendRecords).toHaveBeenCalledTimes(2);
    expect(api.loadTrendRecords).toHaveBeenCalledTimes(2);
  });
  it('validates dates and supports inclusive single-ended filtering', async () => {
    const fixture = await setup();
    const component = fixture.componentInstance;
    component.from = '2026-11-15';
    component.to = '2026-10-01';
    component.applyDates();
    expect(component.validation).toBeTruthy();
    expect(component.records).toHaveLength(3);
    component.to = '';
    component.applyDates();
    fixture.detectChanges();

    await waitForState(fixture, 'ready');

    expect(component.records.map((point) => point.value)).toEqual([138]);
  });
  it.each([401, 403, 404, 503])('does not show stale readings on HTTP %i', async (status) => {
    const fixture = await setup(true);
    const component = fixture.componentInstance;
    expect(api.getPatientId).not.toHaveBeenCalled();
    expect(component.records).toHaveLength(3);
    api.loadTrendRecords.mockRejectedValue(new HttpErrorResponse({ status }));
    component.refresh();
    expect(component.records).toEqual([]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.records).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain(
      status === 401
        ? 'Session expired'
        : status === 503
          ? 'Measurements unavailable'
          : 'Access unavailable',
    );
  });
  it('can retry a service failure, then show empty results', async () => {
    api.loadTrendRecords.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const fixture = await setup();
    expect(fixture.componentInstance.view().state).toBe('error');
    api.loadTrendRecords.mockResolvedValue([]);
    fixture.componentInstance.refresh();
    fixture.detectChanges();

    await waitForState(fixture, 'empty');

    expect(fixture.nativeElement.textContent).toContain('No measurements found');
  });
  it('discards data when patient context changes or account signs out', async () => {
    const fixture = await setup(true);
    let finish!: (value: MeasurementRecord[]) => void;
    api.loadTrendRecords.mockReturnValueOnce(
      new Promise<MeasurementRecord[]>((resolve) => {
        finish = resolve;
      }),
    );
    fixture.componentInstance.refresh();
    fixture.detectChanges();
    roles.clear();
    expect(fixture.componentInstance.records).toEqual([]);
    finish(rows);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.records).toEqual([]);
  });
});
