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
  min: number;
  max: number;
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
    return [...groups.entries()].map(([key, points]) => {
      const [label, unit] = key.split('|');
      const values = points.map((point) => point.value);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const first = Date.parse(points[0].date);
      const last = Date.parse(points[points.length - 1].date);
      const dots = points.map((point) => ({
        x: first === last ? 320 : 76 + ((Date.parse(point.date) - first) / (last - first)) * 500,
        y: max === min ? 100 : 160 - ((point.value - min) / (max - min)) * 120,
      }));
      return {
        label,
        unit,
        points,
        min,
        max,
        dots,
        line: dots.map((p) => `${p.x},${p.y}`).join(' '),
      };
    });
  }
}
