import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../../core/auth.service';
import { ClinicalRecordApiService } from '../../../medical-records/services/clinical-record-api.service';
import { ReportApi } from '../../../reports/services/report-api.service';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';
import { DoctorPatientQueueApi } from '../doctor-patient-queue/doctor-patient-queue-api.service';
import { DoctorDashboardApi } from './doctor-dashboard-api.service';

const profile = {
  user: { id: 'd1', status: 'active', display_name: 'Test Doctor' },
  roles: ['doctor'],
  professional_profile: { role: 'doctor', verification_status: 'approved' },
};
const grant = (
  id: string,
  patientId: string,
  categories: string[],
  expiresAt = new Date(Date.now() + 60000).toISOString(),
) => ({
  grant_id: id,
  patient: { patient_user_id: patientId, display_name: `Patient ${patientId}` },
  categories,
  expires_at: expiresAt,
  allow_consultation: false,
});
const page = (items: unknown[], total = items.length, number = 1, size = 100) => ({
  items,
  page: number,
  page_size: size,
  total,
});

describe('DoctorDashboardApi', () => {
  const auth = { getAuthorized: vi.fn() };
  const queue = { list: vi.fn() };
  const clinical = { list: vi.fn() };
  const prescriptions = { list: vi.fn() };
  const reports = { list: vi.fn() };
  let api: DoctorDashboardApi;
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: DoctorPatientQueueApi, useValue: queue },
        { provide: ClinicalRecordApiService, useValue: clinical },
        { provide: PrescriptionApiService, useValue: prescriptions },
        { provide: ReportApi, useValue: reports },
      ],
    });
    api = TestBed.inject(DoctorDashboardApi);
    auth.getAuthorized.mockResolvedValue(profile);
    queue.list.mockResolvedValue(page([]));
    clinical.list.mockResolvedValue({ items: [], total: 3 });
    prescriptions.list.mockResolvedValue(page([]));
    reports.list.mockResolvedValue(page([]));
  });
  it('merges paginated duplicate patients, skips expired grants and calls only granted categories', async () => {
    queue.list
      .mockResolvedValueOnce(
        page([grant('g1', 'p1', ['history_allergies']), grant('g2', 'p2', ['reports'])], 4, 1, 2),
      )
      .mockResolvedValueOnce(
        page(
          [
            grant('g3', 'p1', ['prescriptions']),
            grant('g4', 'p3', ['prescriptions'], new Date(0).toISOString()),
          ],
          4,
          2,
          2,
        ),
      );
    prescriptions.list.mockResolvedValue(
      page([
        {
          prescription: {
            id: 'rx1',
            source: 'patient',
            status: 'active',
            issued_at: '2026-01-01',
            prescriber_user_id: null,
            consultation_id: null,
            review_status: 'not_reviewed',
            updated_at: '2026-01-02',
          },
        },
      ]),
    );
    const result = await api.load('d1', () => true);
    expect(auth.getAuthorized).toHaveBeenCalledWith('me');
    expect(queue.list).toHaveBeenCalledTimes(2);
    expect(result.summary).toEqual({
      patientsWithAccess: 2,
      patientRecords: 4,
      reviewNeeded: 1,
      verification: 'Verified',
    });
    expect(clinical.list).toHaveBeenCalledExactlyOnceWith('p1', 1);
    expect(prescriptions.list).toHaveBeenCalledExactlyOnceWith('p1', 1, 100);
    expect(reports.list).toHaveBeenCalledExactlyOnceWith('p2', 1);
    expect(result.activities[0].route).toBe('/workspace/doctor/prescriptions/rx1');
    expect(result.patients.find((p) => p.id === 'p2')?.route).toBe('/workspace/doctor/patients');
  });
  it('starts independent patient requests concurrently with a bounded batch', async () => {
    queue.list.mockResolvedValue(
      page(
        Array.from({ length: 5 }, (_, index) =>
          grant('g' + index, 'p' + index, ['history_allergies']),
        ),
      ),
    );
    let releaseBatch = () => {};
    const firstBatch = new Promise<{ items: []; total: number }>((resolve) => {
      releaseBatch = () => resolve({ items: [], total: 1 });
    });
    clinical.list.mockReturnValue(firstBatch);

    const dashboard = api.load('d1', () => true);
    try {
      await vi.waitFor(() => expect(clinical.list).toHaveBeenCalledTimes(4));
      expect(clinical.list).not.toHaveBeenCalledWith('p4', 1);
    } finally {
      releaseBatch();
    }

    const result = await dashboard;
    expect(clinical.list).toHaveBeenCalledWith('p4', 1);
    expect(result.summary.patientRecords).toBe(5);
  });

  it('blocks unverified doctors before loading the queue', async () => {
    auth.getAuthorized.mockResolvedValue({
      ...profile,
      professional_profile: { role: 'doctor', verification_status: 'pending' },
    });
    await expect(api.load('d1', () => true)).rejects.toMatchObject({ verification: 'Pending' });
    expect(queue.list).not.toHaveBeenCalled();
  });
  it('blocks account mismatches', async () => {
    await expect(api.load('different-account', () => true)).rejects.toThrow();
    expect(queue.list).not.toHaveBeenCalled();
  });
  it('returns verified empty results without clinical calls', async () => {
    const result = await api.load('d1', () => true);
    expect(result.summary.patientsWithAccess).toBe(0);
    expect(result.summary.verification).toBe('Verified');
    expect(clinical.list).not.toHaveBeenCalled();
    expect(prescriptions.list).not.toHaveBeenCalled();
    expect(reports.list).not.toHaveBeenCalled();
  });
  it('fails closed when access is revoked during a clinical request', async () => {
    queue.list.mockResolvedValue(page([grant('g1', 'p1', ['history_allergies'])]));
    clinical.list.mockRejectedValue({ status: 403 });
    await expect(api.load('d1', () => true)).rejects.toMatchObject({ status: 403 });
  });
  it('stops issuing requests when the workspace changes', async () => {
    let current = true;
    queue.list.mockImplementation(async () => {
      current = false;
      return page([grant('g1', 'p1', ['history_allergies'])]);
    });
    await expect(api.load('d1', () => current)).rejects.toThrow();
    expect(clinical.list).not.toHaveBeenCalled();
  });
});
