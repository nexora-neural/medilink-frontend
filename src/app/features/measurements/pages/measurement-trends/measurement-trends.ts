import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MeasurementKind } from '../../models/measurement.model';

type PreviewState = 'ready' | 'loading' | 'empty' | 'error';
type Point = {
  date: string;
  value: number;
  unit: string;
  kind: MeasurementKind;
  component: string;
};
type Chart = {
  label: string;
  unit: string;
  points: Point[];
  dots: { x: number; y: number }[];
  line: string;
  yTicks: { y: number; label: string }[];
  xTicks: { x: number; label: string }[];
  color: string;
};

// Synthetic examples for the ML-203 screen preview. ML-142 will provide authorized records.
const EXAMPLES: Point[] = [
  {
    kind: 'weight',
    date: '2026-09-04',
    value: 63,
    unit: 'kg',
    component: 'Weight',
  },
  {
    kind: 'weight',
    date: '2026-10-10',
    value: 62.5,
    unit: 'kg',
    component: 'Weight',
  },
  {
    kind: 'weight',
    date: '2026-11-15',
    value: 138,
    unit: 'lb',
    component: 'Weight',
  },
  {
    kind: 'blood_pressure',
    date: '2026-09-04',
    value: 120,
    unit: 'mmHg',
    component: 'Systolic',
  },
  {
    kind: 'blood_pressure',
    date: '2026-09-04',
    value: 80,
    unit: 'mmHg',
    component: 'Diastolic',
  },
  {
    kind: 'blood_pressure',
    date: '2026-10-10',
    value: 118,
    unit: 'mmHg',
    component: 'Systolic',
  },
  {
    kind: 'blood_pressure',
    date: '2026-10-10',
    value: 78,
    unit: 'mmHg',
    component: 'Diastolic',
  },
  {
    kind: 'glucose',
    date: '2026-09-04',
    value: 95,
    unit: 'mg/dL',
    component: 'Glucose',
  },
  {
    kind: 'glucose',
    date: '2026-10-10',
    value: 100,
    unit: 'mg/dL',
    component: 'Glucose',
  },
  {
    kind: 'glucose',
    date: '2026-11-15',
    value: 5.4,
    unit: 'mmol/L',
    component: 'Glucose',
  },
];

@Component({
  selector: 'app-measurement-trends',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './measurement-trends.html',
  styleUrl: './measurement-trends.scss',
})
export class MeasurementTrends {
  kind: MeasurementKind = 'weight';
  from = '';
  to = '';
  private appliedFrom = '';
  private appliedTo = '';
  validation = '';
  state: PreviewState = 'ready';

  applyDates(): void {
    if (this.from && this.to && this.from > this.to) {
      this.validation = 'The start date must be on or before the end date.';
      return;
    }
    this.validation = '';
    this.appliedFrom = this.from;
    this.appliedTo = this.to;
  }

  clearDates(): void {
    this.from = '';
    this.to = '';
    this.applyDates();
  }

  get records(): Point[] {
    return EXAMPLES.filter(
      (p) =>
        p.kind === this.kind &&
        (!this.appliedFrom || p.date >= this.appliedFrom) &&
        (!this.appliedTo || p.date <= this.appliedTo),
    ).sort((a, b) => a.date.localeCompare(b.date));
  }

  get charts(): Chart[] {
    const groups = new Map<string, Point[]>();
    for (const point of this.records) {
      const key = `${point.component}|${point.unit}`;
      groups.set(key, [...(groups.get(key) ?? []), point]);
    }
    return [...groups.entries()].map(([key, points], index) => {
      const [label, unit] = key.split('|');
      const values = points.map((point) => point.value);
      const min = Math.min(...values);
      const max = Math.max(...values);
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
        if (!previous || x - previous.x >= 110) xTicks.push({ x, label: date });
        else if (date === dates[dates.length - 1] && xTicks.length > 1) {
          xTicks[xTicks.length - 1] = { x, label: date };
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
}
