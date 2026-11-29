import { Injectable, inject } from '@angular/core';
import { AuthService, MeResponse } from '../../../core/auth.service';
import type { ApiPage } from '../../lab-upload-requests/services/lab-upload-request-api.service';
import { ReportApi, SavedReport } from '../../reports/services/report-api.service';

export interface CorrectionReport extends SavedReport {
  upload_request_id: string | null;
  supersedes_id: string | null;
  correction_reason: string | null;
  withdrawal_reason: string | null;
}

export interface CorrectionAttempt {
  report: CorrectionReport;
  file: File;
  body: { report_type: string; report_date: string | null; notes: string | null; reason: string };
  key: string;
  documentId?: string;
}

@Injectable({ providedIn: 'root' })
export class ReportCorrectionApi {
  private readonly auth = inject(AuthService);
  private readonly reports = inject(ReportApi);

  me(): Promise<MeResponse> {
    return this.auth.getAuthorized('me');
  }

  list(patientId: string | null, page: number): Promise<ApiPage<CorrectionReport>> {
    const path = patientId
      ? `patients/${encodeURIComponent(patientId)}/reports`
      : 'me/laboratory-reports';
    return this.auth.getAuthorized(`${path}?page=${page}&page_size=20`);
  }

  get(id: string): Promise<CorrectionReport> {
    return this.auth.getAuthorized(`reports/${encodeURIComponent(id)}`);
  }

  history(id: string, page = 1): Promise<ApiPage<CorrectionReport>> {
    return this.auth.getAuthorized(
      `reports/${encodeURIComponent(id)}/history?page=${page}&page_size=20`,
    );
  }

  async correct(attempt: CorrectionAttempt, current: () => boolean): Promise<CorrectionReport> {
    if (!current()) throw new Error('Workspace changed.');
    if (!attempt.documentId) {
      const form = new FormData();
      form.set('file', attempt.file);
      form.set('document_type', 'report');
      // Stage lab corrections without consuming or renewing the original request.
      // Patient uploads stay independent until the version endpoint commits both records.
      if (attempt.report.laboratory_id !== null) {
        form.set('stage_for_report', 'true');
        form.set('supersedes_id', attempt.report.document_id);
      }
      const document = await this.auth.postAuthorizedForm<{ id: string }>(
        `patients/${encodeURIComponent(attempt.report.patient_user_id)}/documents`,
        form,
        attempt.key,
      );
      attempt.documentId = document.id;
    }
    if (!current()) throw new Error('Workspace changed.');
    return this.auth.postAuthorizedWithKey(
      `reports/${encodeURIComponent(attempt.report.id)}/versions`,
      { ...attempt.body, document_id: attempt.documentId },
      attempt.key,
    );
  }

  withdraw(id: string, reason: string): Promise<CorrectionReport> {
    return this.auth.postAuthorized(`reports/${encodeURIComponent(id)}/withdraw`, { reason });
  }

  download(documentId: string): Promise<Blob> {
    return this.reports.download(documentId);
  }
}
