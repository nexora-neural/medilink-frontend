import { describe, expect, it } from 'vitest';
import { MeasurementReading, MeasurementRecord } from '../../models/measurement.model';
import { buildCharts, selectPoints } from './measurement-trend-series';

function row(id: string, recordedAt: string, reading: MeasurementReading): MeasurementRecord {
  return {
    id,
    rootId: id,
    correctsId: null,
    recordedAt,
    createdAt: recordedAt,
    reading,
    source: 'patient',
    correctionReason: null,
    status: 'active',
  };
}
const first = row('1', '2025-01-01T10:00:00Z', { kind: 'weight', unit: 'kg', value: 60 });
const second = row('2', '2025-01-01T12:00:00Z', { kind: 'weight', unit: 'kg', value: 61 });
const third = row('3', '2025-01-02T00:00:00+05:30', { kind: 'weight', unit: 'lb', value: 140 });

describe('measurement trend series', () => {
  it('keeps empty and single-point series finite and preserves exact values', () => {
    expect(buildCharts([])).toEqual([]);
    const chart = buildCharts(selectPoints([first], 'weight', '', ''))[0];
    expect(chart.points[0].value).toBe(60);
    expect(chart.dots).toHaveLength(1);
    expect(Number.isFinite(chart.dots[0].y)).toBe(true);
    expect(chart.line).not.toMatch(/NaN|Infinity/);
  });
  it('splits mixed units and filters inclusive patient-local dates', () => {
    expect(
      selectPoints([third, second, first], 'weight', '2025-01-01', '2025-01-01').map(
        (point) => point.value,
      ),
    ).toEqual([60, 61]);
    const points = selectPoints([third, second, first], 'weight', '2025-01-01', '2025-01-02');
    expect(points.map((point) => point.value)).toEqual([60, 61, 140]);
    const charts = buildCharts(points);
    expect(charts.map((chart) => chart.unit)).toEqual(['kg', 'lb']);
    expect(charts[0].dots[0].x).toBeLessThan(charts[0].dots[1].x);
  });
  it('separates blood pressure components and excludes superseded/error records', () => {
    const bp = row('bp', first.recordedAt, {
      kind: 'blood_pressure',
      unit: 'mmHg',
      systolic: 120,
      diastolic: 80,
    });
    const points = selectPoints(
      [bp, { ...bp, status: 'superseded' }, { ...bp, status: 'entered_in_error' }],
      'blood_pressure',
      '',
      '',
    );
    expect(buildCharts(points).map((chart) => [chart.label, chart.points[0].value])).toEqual([
      ['Systolic', 120],
      ['Diastolic', 80],
    ]);
  });
  it('never converts glucose units', () => {
    const readings = [
      row('g1', first.recordedAt, { kind: 'glucose', unit: 'mg/dL', value: 95 }),
      row('g2', second.recordedAt, { kind: 'glucose', unit: 'mmol/L', value: 5.4 }),
    ];
    expect(
      buildCharts(selectPoints(readings, 'glucose', '', '')).map((chart) => [
        chart.unit,
        chart.points[0].value,
      ]),
    ).toEqual([
      ['mg/dL', 95],
      ['mmol/L', 5.4],
    ]);
  });
});
