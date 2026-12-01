import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/auth.service';
import { ReportApi } from '../../reports/services/report-api.service';
import {
  CorrectionAttempt,
  CorrectionReport,
  ReportCorrectionApi,
} from './report-correction-api.service';

describe('report correction API', () => {
  const auth = {
    getAuthorized: vi.fn(),
    postAuthorizedForm: vi.fn(),
    postAuthorizedWithKey: vi.fn(),
    postAuthorized: vi.fn(),
  };
  let api: ReportCorrectionApi;
  const attempt = (lab = true): CorrectionAttempt => ({
    report: {
      id: 'report',
      patient_user_id: 'patient',
      document_id: 'original-file',
      laboratory_id: lab ? 'lab' : null,
    } as CorrectionReport,
    file: new File(['pdf'], 'corrected.pdf', { type: 'application/pdf' }),
    body: { report_type: 'FBC', report_date: null, notes: null, reason: 'Correction' },
    key: 'same-key',
  });
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: ReportApi, useValue: { download: vi.fn() } },
      ],
    });
    api = TestBed.inject(ReportCorrectionApi);
    auth.postAuthorizedForm.mockResolvedValue({ id: 'replacement-file' });
    auth.postAuthorizedWithKey.mockResolvedValue({ id: 'replacement-report' });
  });
  it('stages lab corrections using the original document without renewing the upload request', async () => {
    await api.correct(attempt(), () => true);
    const [path, form] = auth.postAuthorizedForm.mock.calls[0];
    expect(path).toBe('patients/patient/documents');
    expect(form.get('supersedes_id')).toBe('original-file');
    expect(form.get('stage_for_report')).toBe('true');
    expect(auth.postAuthorizedForm.mock.calls[0][2]).toBe('same-key');
    expect(form.has('upload_request_id')).toBe(false);
    expect(form.has('correction_reason')).toBe(false);
    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'reports/report/versions',
      {
        report_type: 'FBC',
        report_date: null,
        notes: null,
        reason: 'Correction',
        document_id: 'replacement-file',
      },
      'same-key',
    );
  });
  it('uploads patient replacements independently until the version transaction commits', async () => {
    await api.correct(attempt(false), () => true);
    const form = auth.postAuthorizedForm.mock.calls[0][1] as FormData;
    expect(form.has('stage_for_report')).toBe(false);
    expect(form.has('supersedes_id')).toBe(false);
    expect(form.has('upload_request_id')).toBe(false);
  });
  it('reuses the staged file and same key after an uncertain publication failure', async () => {
    const request = attempt();
    auth.postAuthorizedWithKey.mockRejectedValueOnce(new Error('timeout'));
    await expect(api.correct(request, () => true)).rejects.toThrow('timeout');
    await api.correct(request, () => true);
    expect(auth.postAuthorizedForm).toHaveBeenCalledTimes(1);
    expect(auth.postAuthorizedWithKey.mock.calls[0]).toEqual(
      auth.postAuthorizedWithKey.mock.calls[1],
    );
  });
  it('does not publish after the workspace changes during upload', async () => {
    let current = true;
    auth.postAuthorizedForm.mockImplementationOnce(async () => {
      current = false;
      return { id: 'file' };
    });
    await expect(api.correct(attempt(), () => current)).rejects.toThrow('Workspace changed');
    expect(auth.postAuthorizedWithKey).not.toHaveBeenCalled();
  });
  it('uses real list, detail, history and withdrawal endpoints', async () => {
    await api.list('patient', 2);
    await api.list(null, 3);
    await api.get('report');
    await api.history('report', 2);
    await api.withdraw('report', 'Wrong report');
    expect(auth.getAuthorized.mock.calls.map((call) => call[0])).toEqual([
      'patients/patient/reports?page=2&page_size=20',
      'me/laboratory-reports?page=3&page_size=20',
      'reports/report',
      'reports/report/history?page=2&page_size=20',
    ]);
    expect(auth.postAuthorized).toHaveBeenCalledWith('reports/report/withdraw', {
      reason: 'Wrong report',
    });
  });

  it.each([true, false])(
    'reuses the upload key after a lost upload response (lab=%s)',
    async (lab) => {
      const request = attempt(lab);

      auth.postAuthorizedForm
        .mockRejectedValueOnce(new Error('Upload response lost'))
        .mockResolvedValueOnce({ id: 'committed-file' });

      await expect(api.correct(request, () => true)).rejects.toThrow('Upload response lost');

      expect(request.documentId).toBeUndefined();
      expect(auth.postAuthorizedWithKey).not.toHaveBeenCalled();

      await api.correct(request, () => true);

      expect(auth.postAuthorizedForm).toHaveBeenCalledTimes(2);
      expect(auth.postAuthorizedForm.mock.calls.map((call) => call[2])).toEqual([
        'same-key',
        'same-key',
      ]);

      expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
        'reports/report/versions',
        { ...request.body, document_id: 'committed-file' },
        'same-key',
      );
    },
  );
});
