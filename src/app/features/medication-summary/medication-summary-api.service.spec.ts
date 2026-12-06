import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { DoctorPatientQueueApi } from '../doctors/pages/doctor-patient-queue/doctor-patient-queue-api.service';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';
import { MedicationSummaryApi, periodBounds } from './medication-summary-api.service';

function setup() {
  const auth = { getAuthorized: vi.fn() };
  const queue = { list: vi.fn() };
  const prescriptions = { list: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: auth },
      { provide: DoctorPatientQueueApi, useValue: queue },
      { provide: PrescriptionApiService, useValue: prescriptions },
    ],
  });
  return { api: TestBed.inject(MedicationSummaryApi), auth, queue, prescriptions };
}
describe('MedicationSummaryApi', () => {
  it('converts inclusive same-day selection into timezone-aware half-open bounds', () => {
    const bounds = periodBounds('2026-12-01', '2026-12-01');
    expect(bounds.from).toBe(new Date(2026, 11, 1).toISOString());
    expect(bounds.to).toBe(new Date(2026, 11, 2).toISOString());
  });
  it('requests authoritative adherence with encoded dates and optional dose rows', async () => {
    const { api, auth } = setup();
    auth.getAuthorized.mockResolvedValue({ eligible: 4 });
    await api.adherence('patient/1', '2026-12-01', '2026-12-02');
    const path = auth.getAuthorized.mock.calls[0][0] as string;
    expect(path).toContain('patients/patient%2F1/adherence?');
    const query = new URLSearchParams(path.split('?')[1]);
    expect(query.get('include_doses')).toBe('true');
    expect(query.get('to')).toBe(new Date(2026, 11, 3).toISOString());
  });
  it('merges active grants across pages and filters irrelevant or expired grants', async () => {
    const { api, queue } = setup();
    const expires = new Date(Date.now() + 600000).toISOString();
    const grant = (id: string, categories: string[], expires_at = expires) => ({
      patient: { patient_user_id: id, display_name: id },
      categories,
      expires_at,
    });
    queue.list
      .mockResolvedValueOnce({
        items: [grant('p1', ['medication_logs']), grant('p2', ['reports'])],
        total: 4,
        page_size: 2,
      })
      .mockResolvedValueOnce({
        items: [grant('p1', ['prescriptions']), grant('p3', ['medication_logs'], '2000-01-01')],
        total: 4,
        page_size: 2,
      });
    const result = await api.patients(() => true);
    expect(result).toEqual([
      {
        id: 'p1',
        name: 'p1',
        medicationUntil: Date.parse(expires),
        dispensingUntil: Date.parse(expires),
      },
    ]);
  });
  it('filters dispensing by period, deduplicates events, and preserves reversals', async () => {
    const { api, auth, prescriptions } = setup();
    const event = (id: string, day: Date, reversal: string | null = null) => ({
      event: { id, dispensed_at: day.toISOString(), reversal_of_id: reversal },
      items: [
        { id: `item-${id}`, prescription_item_id: 'rx1', quantity: 5, quantity_unit: 'tablet' },
      ],
    });
    const original = event('e1', new Date(2026, 11, 1, 8));
    const reverse = event('e2', new Date(2026, 11, 2, 8), 'e1');
    auth.getAuthorized
      .mockResolvedValueOnce({
        items: [original, event('old', new Date(2026, 10, 30))],
        total: 4,
        page_size: 2,
      })
      .mockResolvedValueOnce({ items: [original, reverse], total: 4, page_size: 2 });
    prescriptions.list.mockResolvedValue({
      items: [{ items: [{ id: 'rx1', medicine_name_snapshot: 'Medicine from storage' }] }],
      total: 1,
      page_size: 100,
    });
    const result = await api.dispensing('p1', '2026-12-01', '2026-12-02', () => true);
    expect(result.count).toBe(2);
    expect(result.supplies.map((row) => row.reversal)).toEqual([true, false]);
    expect(result.supplies[0].medicine).toBe('Medicine from storage');
  });
});
