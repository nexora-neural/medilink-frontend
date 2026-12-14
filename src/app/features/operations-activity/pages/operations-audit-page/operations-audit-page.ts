import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ActivityState } from '../../components/activity-state/activity-state';
import { AuditEventList } from '../../components/audit-event-list/audit-event-list';
import { BackupEvidencePanel } from '../../components/backup-evidence-panel/backup-evidence-panel';
import { JobStatusPanel } from '../../components/job-status-panel/job-status-panel';
import { ActivityPageControls } from '../../components/page-controls/page-controls';
import { AppButton } from '../../../../shared/components/button/button';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppCard } from '../../../../shared/components/card/card';
import { AppDatePicker } from '../../../../shared/components/date-picker/date-picker';
import { OperationsActivityApiService, mapJob } from '../../operations-activity-api.service';
import { shortReference } from '../../../../shared/utils/short-reference';
import {
  AuditEvent,
  BackupEvidence,
  OperationJob,
  OperationalSummary,
  ViewState,
  activityError,
} from '../../operations-activity.models';

@Component({
  selector: 'app-operations-audit-page',
  standalone: true,
  imports: [
    FormsModule,
    ActivityState,
    AuditEventList,
    BackupEvidencePanel,
    JobStatusPanel,
    ActivityPageControls,
    AppButton,
    AppCard,
    PageHeader,
    AppDatePicker,
  ],
  templateUrl: './operations-audit-page.html',
  styleUrl: './operations-audit-page.scss',
})
export class OperationsAuditPage implements OnInit, OnDestroy {
  private readonly api = inject(OperationsActivityApiService);
  readonly privileged = inject(ActivatedRoute).snapshot.data['auditAudience'] === 'super-admin';
  readonly summary = signal<OperationalSummary | null>(null);
  readonly summaryError = signal('');
  readonly events = signal<AuditEvent[]>([]);
  readonly jobs = signal<OperationJob[]>([]);
  readonly backupEvidence = signal<BackupEvidence[]>([]);
  readonly auditState = signal<ViewState>('loading');
  readonly jobsState = signal<ViewState>('loading');
  readonly backupsState = signal<ViewState>('loading');
  readonly auditError = signal('');
  readonly jobsError = signal('');
  readonly backupsError = signal('');
  readonly auditPage = signal(1);
  readonly jobsPage = signal(1);
  readonly backupsPage = signal(1);
  readonly auditTotal = signal(0);
  readonly jobsTotal = signal(0);
  readonly backupsTotal = signal(0);
  readonly refreshing = signal(false);
  readonly retrying = signal(false);
  readonly retryNotice = signal('');
  readonly retryError = signal('');
  actionFilter = '';
  fromDate = '';
  toDate = '';
  dateError = '';
  private appliedAction = '';
  private appliedFrom = '';
  private appliedTo = '';
  private auditRequest = { page: 1, action: '', from: '', to: '' };
  private auditRequestId = 0;
  private actionFilterTimer?: ReturnType<typeof setTimeout>;
  private readonly retryKeys = new Map<string, { reason: string; key: string }>();
  ngOnInit(): void {
    void this.refresh();
  }
  ngOnDestroy(): void {
    this.cancelActionFilterTimer();
  }
  async refresh(): Promise<void> {
    if (this.refreshing() || this.retrying()) return;
    this.refreshing.set(true);
    try {
      await Promise.all([
        this.loadSummary(),
        this.loadAudit(),
        this.loadJobs(),
        this.loadBackups(),
      ]);
    } finally {
      this.refreshing.set(false);
    }
  }
  async loadSummary(): Promise<void> {
    this.summary.set(null);
    this.summaryError.set('');
    try {
      this.summary.set(await this.api.summary());
    } catch (e) {
      this.summaryError.set(activityError(e));
    }
  }
  applyFilter(): void {
    this.cancelActionFilterTimer();
    if (this.fromDate > this.todayDate || this.toDate > this.todayDate) {
      this.dateError = 'Choose a date up to today.';
      return;
    }
    if (this.fromDate && this.toDate && this.fromDate > this.toDate) {
      this.dateError = 'Start date must be on or before the end date.';
      return;
    }
    this.dateError = '';
    this.appliedAction = this.actionFilter.trim();
    this.appliedFrom = this.fromDate;
    this.appliedTo = this.toDate;
    void this.loadAudit(1, this.appliedAction, this.appliedFrom, this.appliedTo);
  }

  scheduleActionFilter(): void {
    this.cancelActionFilterTimer();
    this.actionFilterTimer = setTimeout(() => this.applyFilter(), 350);
  }

  private cancelActionFilterTimer(): void {
    if (this.actionFilterTimer) {
      clearTimeout(this.actionFilterTimer);
      this.actionFilterTimer = undefined;
    }
  }

  clearFilters(): void {
    this.actionFilter = '';
    this.fromDate = '';
    this.toDate = '';
    this.dateError = '';
    this.applyFilter();
  }

  get todayDate(): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date());
    const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return `${value('year')}-${value('month')}-${value('day')}`;
  }

  async loadAudit(
    page = this.auditRequest.page,
    action = this.auditRequest.action,
    from = this.auditRequest.from,
    to = this.auditRequest.to,
  ): Promise<void> {
    const requestId = ++this.auditRequestId;
    this.auditRequest = { page, action, from, to };

    this.auditState.set('loading');
    this.events.set([]);
    this.auditError.set('');

    try {
      let result: Awaited<ReturnType<OperationsActivityApiService['audit']>>;
      if (from || to) {
        const first = await this.api.audit(1, action);
        const all = [...first.items];
        for (let serverPage = 2; all.length < first.total; serverPage++) {
          const next = await this.api.audit(serverPage, action);
          all.push(...next.items);
          if (!next.items.length || serverPage * next.page_size >= next.total) break;
        }
        const fromTime = from ? Date.parse(`${from}T00:00:00+05:30`) : Number.NEGATIVE_INFINITY;
        const toTime = to ? Date.parse(`${to}T23:59:59.999+05:30`) : Number.POSITIVE_INFINITY;
        const filtered = all.filter((row) => {
          const occurredAt = Date.parse(row.created_at);
          return Number.isFinite(occurredAt) && occurredAt >= fromTime && occurredAt <= toTime;
        });
        const pageSize = first.page_size;
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const safePage = Math.min(page, totalPages);
        result = {
          items: filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
          page: safePage,
          page_size: pageSize,
          total: filtered.length,
        };
      } else {
        result = await this.api.audit(page, action);
      }

      if (requestId !== this.auditRequestId) return;

      this.events.set(
        result.items.map((row) => ({
          id: row.id,
          event: row.action,
          actor: row.actor_user_id
            ? `User ${shortReference(row.actor_user_id, 'USR')}`
            : row.actor_client_id
              ? `Client ${shortReference(row.actor_client_id, 'CLI')}`
              : 'System',
          date: new Date(row.created_at).toLocaleString(),
          reason: `${row.target_type} · Request ${shortReference(row.request_id, 'REQ')}`,
          privileged: false,
          outcome: row.outcome,
        })),
      );

      this.auditPage.set(result.page);
      this.auditTotal.set(result.total);
      this.auditState.set(result.items.length ? 'ready' : 'empty');
    } catch (e) {
      if (requestId !== this.auditRequestId) return;

      this.auditError.set(activityError(e));
      this.auditState.set('error');
    }
  }
  async loadJobs(page = this.jobsPage()): Promise<void> {
    this.jobsState.set('loading');
    this.jobs.set([]);
    this.jobsError.set('');
    try {
      const result = await this.api.jobs(page);
      this.jobs.set(result.items.map(mapJob));
      this.jobsPage.set(result.page);
      this.jobsTotal.set(result.total);
      this.jobsState.set(result.items.length ? 'ready' : 'empty');
    } catch (e) {
      this.jobsError.set(activityError(e));
      this.jobsState.set('error');
    }
  }
  async loadBackups(page = this.backupsPage()): Promise<void> {
    this.backupsState.set('loading');
    this.backupEvidence.set([]);
    this.backupsError.set('');
    try {
      const result = await this.api.backups(page);
      this.backupEvidence.set(
        result.items.map((row) => ({
          id: row.id,
          completedAt: row.finished_at
            ? `Finished: ${new Date(row.finished_at).toLocaleString()}`
            : `Started: ${new Date(row.started_at).toLocaleString()}`,
          status: row.status,
          verification: `Restore check: ${row.restore_check_status === 'not_run' ? 'not run' : row.restore_check_status}${row.restore_checked_at ? ' · ' + new Date(row.restore_checked_at).toLocaleString() : ''}`,
          coverage: `Database: ${row.database_included ? 'included' : 'not included'} · Files: ${row.files_included ? 'included' : 'not included'}`,
          errorCode: row.error_code,
        })),
      );
      this.backupsPage.set(result.page);
      this.backupsTotal.set(result.total);
      this.backupsState.set(result.items.length ? 'ready' : 'empty');
    } catch (e) {
      this.backupsError.set(activityError(e));
      this.backupsState.set('error');
    }
  }
  async retryJob(request: { id: string; reason: string }): Promise<void> {
    const job = this.jobs().find((row) => row.id === request.id);
    const reason = request.reason.trim();
    if (
      this.retrying() ||
      this.jobsState() !== 'ready' ||
      !job?.retryable ||
      !reason ||
      reason.length > 1000
    )
      return;
    let saved = this.retryKeys.get(job.id);
    if (!saved || saved.reason !== reason) {
      saved = { reason, key: crypto.randomUUID() };
      this.retryKeys.set(job.id, saved);
    }
    this.retrying.set(true);
    this.retryError.set('');
    this.retryNotice.set('');
    try {
      const result = await this.api.retry(job.id, reason, saved.key);
      this.jobs.update((rows) => rows.map((row) => (row.id === result.id ? mapJob(result) : row)));
      this.retryKeys.delete(job.id);
      this.retryNotice.set('Retry accepted. Refresh to check the background worker result.');
      await Promise.all([this.loadSummary(), this.loadAudit()]);
    } catch (e) {
      this.retryError.set(activityError(e));
    } finally {
      this.retrying.set(false);
    }
  }
}
