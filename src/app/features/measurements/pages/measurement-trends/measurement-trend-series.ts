import type { MeasurementKind, MeasurementRecord } from '../../models/measurement.model';
import { PATIENT_TIME_ZONE, patientDateKey } from '../../../../shared/utils/patient-time';

export type Point = {
  date: string;
  value: number;
  unit: string;
  component: string;
};
export type Chart = {
  label: string;
  unit: string;
  points: Point[];
  dots: { x: number; y: number }[];
  line: string;
  yTicks: { y: number; label: string }[];
  xTicks: { x: number; label: string }[];
  color: string;
};

/** Use the patient account timezone for filtering and axis labels. */
function day(timestamp: string): string {
  return patientDateKey(timestamp);
}

function dayLabel(timestamp: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PATIENT_TIME_ZONE,
    day: '2-digit',
    month: 'short',
  }).format(new Date(timestamp));
}

function pointsFor(record: MeasurementRecord): Point[] {
  const reading = record.reading;
  const common = { date: record.recordedAt, unit: reading.unit };
  if (reading.kind === 'blood_pressure') {
    return [
      { ...common, component: 'Systolic', value: reading.systolic },
      { ...common, component: 'Diastolic', value: reading.diastolic },
    ];
  }
  return [
    {
      ...common,
      component: reading.kind === 'weight' ? 'Weight' : 'Glucose',
      value: reading.value,
    },
  ];
}

export function selectPoints(
  records: MeasurementRecord[],
  kind: MeasurementKind,
  from: string,
  to: string,
): Point[] {
  return records
    .filter((record) => record.status === 'active' && record.reading.kind === kind)
    .filter((record) => {
      const date = day(record.recordedAt);
      return (!from || date >= from) && (!to || date <= to);
    })
    .flatMap(pointsFor)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

export function buildCharts(records: Point[]): Chart[] {
  const groups = new Map<string, Point[]>();
  for (const point of records) {
    const key = `${point.component}|${point.unit}`;
    const group = groups.get(key) ?? [];
    group.push(point);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, points], index) => {
    const [label, unit] = key.split('|');
    const min = points.reduce((value, point) => Math.min(value, point.value), Infinity);
    const max = points.reduce((value, point) => Math.max(value, point.value), -Infinity);
    // Use labelled, padded scales instead of normalizing values to an unlabeled 0–100 range.
    const span = max - min || Math.max(Math.abs(max) * 0.1, 0.1);
    const rawStep = span / 3;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step = ([1, 2, 2.5, 5, 10].find((n) => n * magnitude >= rawStep) ?? 10) * magnitude;
    const lower = Math.floor((min - span * 0.1) / step) * step;
    const upper = Math.ceil((max + span * 0.1) / step) * step;
    const tickCount = Math.round((upper - lower) / step);
    const yFor = (value: number) => 238 - ((value - lower) / (upper - lower)) * 212;
    const first = Date.parse(points[0].date);
    const last = Date.parse(points[points.length - 1].date);
    const xFor = (date: string) =>
      first === last ? 396 : 68 + ((Date.parse(date) - first) / (last - first)) * 656;
    const dots = points.map((point) => ({ x: xFor(point.date), y: yFor(point.value) }));
    const dates = [...new Set(points.map((point) => point.date))];
    // Keep date labels readable, while retaining the true time position of every point.
    const xTicks: Chart['xTicks'] = [];
    for (const date of dates) {
      const x = xFor(date);
      const previous = xTicks[xTicks.length - 1];
      if (!previous || x - previous.x >= 110) {
        xTicks.push({ x, label: dayLabel(date) });
      } else if (date === dates[dates.length - 1] && xTicks.length > 1) {
        xTicks[xTicks.length - 1] = { x, label: dayLabel(date) };
      }
    }
    // Cubic segments stay within adjacent recorded values (no overshoot).
    const line = dots.reduce((path, point, i) => {
      if (i === 0) return `M ${point.x} ${point.y}`;
      const prev = dots[i - 1];
      const midX = (prev.x + point.x) / 2;
      return `${path} C ${midX} ${prev.y}, ${midX} ${point.y}, ${point.x} ${point.y}`;
    }, '');
    return {
      label,
      unit,
      points,
      dots,
      line,
      yTicks: Array.from({ length: tickCount + 1 }, (_, i) => {
        const value = lower + i * step;
        return { y: yFor(value), label: String(Number(value.toPrecision(10))) };
      }),
      xTicks,
      color: index % 2 === 0 ? '#3865ce' : '#8474c5',
    };
  });
}
