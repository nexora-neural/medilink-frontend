import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { ActiveRoleService } from '../../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../../core/context/active-organization.service';
import { MeResponse } from '../../../core/auth.service';
import { LabReport, ReportDraft } from '../models/report-correction.models';
import {
  CorrectionAttempt,
  CorrectionReport,
  ReportCorrectionApi,
} from './report-correction-api.service';

const emptyDraft = (): ReportDraft => ({
  type: '',
  date: '',
  reference: '',
  notes: '',
  file: '',
  url: '',
  mime: '',
});

@Injectable({ providedIn: 'root' })
export class ReportCorrectionStore implements OnDestroy {
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly organizations = inject(ActiveOrganizationService);
  private readonly api = inject(ReportCorrectionApi);
  private lineageWithdrawn = false;
  readonly revision = signal(0);
  reports: LabReport[] = [];
  history: LabReport[] = [];
  historyPage = 1;
  historyTotal = 0;
  page = 1;
  total = 0;
  laboratory = 'your laboratory';
  private patientDisplayName = '';
  selectedId = '';
  base = '/workspace/lab-staff/reports';
  message = '';
  messageKind: 'success' | 'error' = 'success';
  correctionReason = '';
  correctionDraft = emptyDraft();
  showConfirm = false;
  pending = false;
  loading = false;
  loadError = '';
  dirty = false;
  retryLocked = false;
  private editable = false;
  private selectedReport?: CorrectionReport;
  private file?: File;
  private attempt?: CorrectionAttempt;
  private epoch = 0;
  private loadSequence = 0;
  private saved = false;
  private alive = true;
  private readonly ownedUrls = new Set<string>();
  private readonly subscription = this.roles.workspaceChanges$.subscribe(() =>
    this.clearAccountState(),
  );

  get isPatient(): boolean {
    return this.base === '/workspace/patient/reports';
  }
  private get permitted(): boolean {
    const role = this.isPatient ? 'Patient' : 'Lab Staff';
    return (
      !!this.roles.activeAccountId() &&
      this.roles.activeRole() === role &&
      this.roles.roles().includes(role)
    );
  }
  get selected(): LabReport | undefined {
    return this.reports.find((r) => r.id === this.selectedId);
  }
  get canCorrect(): boolean {
    return (
      this.permitted &&
      !this.loading &&
      !this.loadError &&
      this.selected?.status === 'Published' &&
      this.editable
    );
  }
  get downloadBlockedByWithdrawal(): boolean {
    return this.selected?.status === 'Withdrawn' || this.lineageWithdrawn;
  }
  get canWithdraw(): boolean {
    return this.canCorrect;
  }
  private scope(): string {
    return `${this.roles.activeAccountId()}/${this.roles.activeRole()}/${this.organizations.activeOrganizationId()}/${this.base}`;
  }
  private guard(): () => boolean {
    const epoch = this.epoch,
      scope = this.scope();
    return () => this.alive && epoch === this.epoch && scope === this.scope() && this.permitted;
  }
  private touch(): void {
    this.revision.update((value) => value + 1);
  }
  refreshContext(id = this.selectedId): void {
    this.clearAccountState();
    this.selectedId = id;
    void this.reload();
  }
  setMessage(message: string, kind: 'success' | 'error' = 'success'): void {
    this.message = message;
    this.messageKind = kind;
    this.touch();
  }
  async open(id: string): Promise<void> {
    this.selectedId = id;
    this.resetDraft();
    await this.reload();
  }
  async loadPage(page = 1): Promise<void> {
    if (this.pending) return;
    this.selectedId = '';
    this.page = Math.max(1, page);
    await this.reload();
  }
  async reload(): Promise<void> {
    if (this.pending) return;
    const accountCurrent = this.guard(),
      sequence = ++this.loadSequence;
    const current = () => accountCurrent() && sequence === this.loadSequence;
    const id = this.selectedId;
    this.loading = true;
    this.loadError = '';
    this.editable = false;
    this.reports = [];
    this.history = [];
    this.touch();
    if (!this.permitted) {
      this.loading = false;
      this.loadError = 'Access denied. Select the matching workspace.';
      this.touch();
      return;
    }
    try {
      if (!id) {
        const result = await this.api.list(
          this.isPatient ? this.roles.activeAccountId() : null,
          this.page,
        );
        if (!current()) return;
        this.reports = [...result.items]
          .sort((left, right) => {
            const reportDate =
              Date.parse(right.report_date ?? '') - Date.parse(left.report_date ?? '');
            return reportDate || Date.parse(right.created_at) - Date.parse(left.created_at);
          })
          .map((row) => this.map(row));
        this.total = result.total;
        this.page = result.page;
      } else {
        const [report, me, history] = await Promise.all([
          this.api.get(id),
          this.api.me(),
          this.api.history(id),
        ]);
        if (!current()) return;
        this.selectedReport = report;
        this.patientDisplayName =
          this.isPatient && report.patient_user_id === me.user.id
            ? me.user.display_name?.trim() || 'You'
            : '';
        this.reports = [this.map(report)];
        this.applyHistory(history.items, history.page, history.total);
        this.editable = this.canEdit(report, me);
        this.resetDraft();
      }
    } catch (error) {
      if (current()) this.loadError = this.describe(error);
    } finally {
      if (current()) {
        this.loading = false;
        this.touch();
      }
    }
  }
  private canEdit(report: CorrectionReport, me: MeResponse): boolean {
    if (me.user.id !== this.roles.activeAccountId() || me.user.status !== 'active') return false;
    if (this.isPatient)
      return (
        me.roles.includes('patient') &&
        report.source === 'patient' &&
        report.laboratory_id === null &&
        report.patient_user_id === me.user.id
      );
    return (
      me.roles.includes('lab_staff') &&
      ['lab_staff', 'approved_external_system'].includes(report.source) &&
      me.professional_profile?.role === 'lab_staff' &&
      me.professional_profile.verification_status === 'approved' &&
      report.laboratory_id !== null &&
      report.laboratory_id === this.organizations.activeOrganizationId() &&
      me.memberships.some(
        (m) =>
          m.user_id === me.user.id &&
          m.organization_id === report.laboratory_id &&
          m.role === 'lab_staff' &&
          m.status === 'approved',
      )
    );
  }
  private map(row: CorrectionReport): LabReport {
    return {
      id: row.id,
      savedAt: row.created_at,
      patient: this.isPatient
        ? this.patientDisplayName || 'You'
        : row.patient_user_id
          ? '#' + row.patient_user_id.slice(0, 8)
          : 'Not provided',
      request: row.upload_request_id ?? 'Not applicable',
      type: row.report_type,
      date: row.report_date ?? '',
      reference: row.lab_reference ?? '',
      notes: row.notes ?? '',
      file: 'Download report',
      url: '',
      mime: '',
      status:
        row.status === 'active'
          ? 'Published'
          : row.status === 'superseded'
            ? 'Superseded'
            : 'Withdrawn',
      reason: row.withdrawal_reason ?? row.correction_reason ?? undefined,
      previous: row.supersedes_id ?? undefined,
      documentId: row.document_id,
    };
  }
  private applyHistory(rows: CorrectionReport[], page: number, total: number): void {
    if (page === 1) {
      this.lineageWithdrawn = rows.some((row) => row.status === 'withdrawn');
    }
    this.historyPage = page;
    this.historyTotal = total;
    this.history = rows.map((row, index) => ({
      ...this.map(row),
      version: total - (page - 1) * 20 - index,
    }));
    const selected = this.history.find((row) => row.id === this.selectedId);
    if (selected)
      this.reports = this.reports.map((row) =>
        row.id === selected.id ? { ...row, version: selected.version } : row,
      );
  }
  async loadHistory(page: number): Promise<void> {
    if (this.pending || this.loading || !this.selectedReport) return;
    const current = this.guard(),
      id = this.selectedId,
      sequence = ++this.loadSequence;
    this.loading = true;
    this.touch();
    try {
      const result = await this.api.history(id, page);
      if (current() && id === this.selectedId && sequence === this.loadSequence)
        this.applyHistory(result.items, result.page, result.total);
    } catch (error) {
      if (current()) this.setMessage(this.describe(error), 'error');
    } finally {
      if (current() && sequence === this.loadSequence) {
        this.loading = false;
        this.touch();
      }
    }
  }
  resetDraft(): void {
    this.releaseDraft();
    const report = this.selected;
    this.correctionDraft = {
      ...emptyDraft(),
      type: report?.type ?? '',
      date: report?.date ?? '',
      reference: report?.reference ?? '',
      notes: report?.notes ?? '',
    };
    this.file = undefined;
    this.attempt = undefined;
    this.retryLocked = false;
    this.correctionReason = '';
    this.showConfirm = false;
    this.dirty = false;
    this.saved = false;
  }
  markDirty(): void {
    this.dirty = true;
    this.showConfirm = false;
  }
  chooseFile(event: Event): void {
    if (this.pending || this.retryLocked) return;
    const input = event.target as HTMLInputElement,
      file = input.files?.[0];
    if (!file) return;
    this.releaseDraft();
    this.file = undefined;
    this.correctionDraft.file = '';
    this.correctionDraft.url = '';
    this.correctionDraft.mime = '';
    if (
      !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) ||
      file.size === 0 ||
      file.size > 10 * 1024 * 1024
    ) {
      input.value = '';
      this.setMessage('Choose a non-empty PDF, JPEG or PNG file up to 10 MB.', 'error');
      return;
    }
    this.file = file;
    const url = URL.createObjectURL(file);
    this.ownedUrls.add(url);
    Object.assign(this.correctionDraft, { file: file.name, url, mime: file.type });
    this.markDirty();
    this.setMessage('');
  }
  ready(): boolean {
    const draft = this.correctionDraft,
      date = draft.date;
    const validDate =
      !date ||
      (/^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date);
    return (
      !!this.file &&
      !!draft.type.trim() &&
      draft.type.trim().length <= 200 &&
      validDate &&
      draft.notes.trim().length <= 2000 &&
      !!this.correctionReason.trim() &&
      this.correctionReason.trim().length <= 1000
    );
  }
  reviewCorrection(): void {
    if (!this.canCorrect || !this.ready()) {
      this.setMessage(
        'Provide a report type, replacement file and reason (up to 1000 characters).',
        'error',
      );
      return;
    }
    this.setMessage('');
    this.showConfirm = true;
  }
  reviewWithdrawal(): void {
    if (
      !this.canWithdraw ||
      !this.correctionReason.trim() ||
      this.correctionReason.trim().length > 1000
    ) {
      this.setMessage('Enter a reason up to 1000 characters.', 'error');
      return;
    }
    this.setMessage('');
    this.showConfirm = true;
  }
  async correct(): Promise<void> {
    if (
      !this.canCorrect ||
      !this.ready() ||
      !this.showConfirm ||
      this.pending ||
      !this.selectedReport
    )
      return;
    const current = this.guard();
    this.attempt ??= {
      report: this.selectedReport,
      file: this.file!,
      key: crypto.randomUUID(),
      body: {
        report_type: this.correctionDraft.type.trim(),
        report_date: this.correctionDraft.date || null,
        notes: this.correctionDraft.notes.trim() || null,
        reason: this.correctionReason.trim(),
      },
    };
    this.pending = true;
    this.retryLocked = true;
    this.setMessage('');
    try {
      const result = await this.api.correct(this.attempt, current);
      if (!current()) return;
      this.saved = true;
      this.dirty = false;
      this.showConfirm = false;
      this.retryLocked = false;
      this.attempt = undefined;
      this.releaseDraft();
      this.setMessage('Corrected version saved; the original remains in history.');
      this.pending = false;
      await this.router.navigate([this.base, result.id]);
    } catch (error) {
      if (!current()) return;
      this.setMessage(this.describe(error), 'error');
      // Preserve body, key and staged document for uncertain publication retries.
      if (
        error instanceof HttpErrorResponse &&
        error.status >= 400 &&
        error.status < 500 &&
        ![408, 429].includes(error.status)
      ) {
        this.retryLocked = false;
        this.attempt = undefined;
        if ([401, 403, 404, 409].includes(error.status)) this.editable = false;
      }
    } finally {
      if (current()) {
        this.pending = false;
        this.touch();
      }
    }
  }
  async withdraw(): Promise<void> {
    if (
      !this.canWithdraw ||
      !this.showConfirm ||
      this.pending ||
      !this.correctionReason.trim() ||
      this.correctionReason.trim().length > 1000
    )
      return;
    const current = this.guard(),
      id = this.selectedId,
      reason = this.correctionReason.trim();
    this.pending = true;
    this.setMessage('');
    try {
      let result: CorrectionReport;
      try {
        result = await this.api.withdraw(id, reason);
      } catch (error) {
        if (!current()) return;
        if (
          error instanceof HttpErrorResponse &&
          error.status > 0 &&
          error.status < 500 &&
          error.status !== 409
        )
          throw error;
        const saved = await this.api.get(id);
        if (saved.status !== 'withdrawn' || saved.withdrawal_reason !== reason) throw error;
        result = saved;
      }
      if (!current()) return;
      this.selectedReport = result;
      this.reports = [this.map(result)];
      this.editable = false;
      this.saved = true;
      this.dirty = false;
      this.showConfirm = false;
      this.setMessage('Report withdrawn; the record remains in history.');
      this.pending = false;
      await this.router.navigate([this.base, id]);
    } catch (error) {
      if (current()) this.setMessage(this.describe(error), 'error');
    } finally {
      if (current()) {
        this.pending = false;
        this.touch();
      }
    }
  }
  async download(): Promise<void> {
    const report = this.selected;
    if (
      !this.permitted ||
      this.pending ||
      !report?.documentId ||
      report.status === 'Withdrawn' ||
      this.downloadBlockedByWithdrawal
    )
      return;
    const current = this.guard(),
      id = this.selectedId;
    this.pending = true;
    this.setMessage('');
    try {
      const blob = await this.api.download(report.documentId);
      if (!current() || id !== this.selectedId) return;
      const url = URL.createObjectURL(blob),
        link = document.createElement('a');
      this.ownedUrls.add(url);
      link.href = url;
      link.download = `report-${report.id}`;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        this.ownedUrls.delete(url);
      }, 1000);
    } catch (error) {
      if (current()) this.setMessage(this.describe(error), 'error');
    } finally {
      if (current()) {
        this.pending = false;
        this.touch();
      }
    }
  }

  async downloadReport(report: LabReport): Promise<void> {
    if (!this.permitted || this.pending || !report.documentId || report.status === 'Withdrawn') return;
    const current = this.guard();
    this.pending = true;
    this.setMessage('');
    try {
      const blob = await this.api.download(report.documentId);
      if (!current()) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      this.ownedUrls.add(url);
      link.href = url;
      link.download = `report-${report.id}`;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
        this.ownedUrls.delete(url);
      }, 1000);
    } catch (error) {
      if (current()) this.setMessage(this.describe(error), 'error');
    } finally {
      if (current()) {
        this.pending = false;
        this.touch();
      }
    }
  }
  canLeave(): boolean {
    if (this.pending) return false;
    return (
      this.saved || !this.dirty || window.confirm('Leave this page? Unsaved changes will be lost.')
    );
  }
  private describe(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if ([401, 403].includes(error.status)) {
        this.editable = false;
        return 'Access denied. Check your account and verified original laboratory membership.';
      }
      if (error.status === 404) return 'The report or document is unavailable.';
      if (error.status === 409)
        return 'The report state or file has changed. Refresh the report before continuing.';
      if (error.status === 422) return 'Check the report details and reason.';
      if ([413, 415].includes(error.status)) return 'Choose a PDF, JPEG or PNG file up to 10 MB.';
      if (error.status === 429) return 'Too many attempts. Wait before retrying.';
    }
    return 'The service is unavailable. Your form is retained; retry to confirm the saved result.';
  }
  private releaseDraft(): void {
    const url = this.correctionDraft.url;
    if (this.ownedUrls.delete(url)) URL.revokeObjectURL(url);
  }
  clearAccountState(): void {
    this.epoch++;
    this.loadSequence++;
    this.ownedUrls.forEach((url) => URL.revokeObjectURL(url));
    this.ownedUrls.clear();
    this.reports = [];
    this.history = [];
    this.editable = false;
    this.selectedReport = undefined;
    this.selectedId = '';
    this.correctionDraft = emptyDraft();
    this.file = undefined;
    this.attempt = undefined;
    this.correctionReason = '';
    this.message = '';
    this.loadError = '';
    this.showConfirm = false;
    this.pending = false;
    this.loading = false;
    this.saved = false;
    this.dirty = false;
    this.retryLocked = false;
    this.page = 1;
    this.total = 0;
    this.historyPage = 1;
    this.historyTotal = 0;
    this.lineageWithdrawn = false;
    this.touch();
  }
  ngOnDestroy(): void {
    this.alive = false;
    this.subscription.unsubscribe();
    this.clearAccountState();
  }
}
