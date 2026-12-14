import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';

interface ClinicalRecord {
  id: string;
  type: string;
  title: string;
  description: string | null;
  clinical_code: string | null;
  consultation_id: string | null;
  recorded_at: string;
  source: string;
  status: string;
  recorded_by: string;
  supersedes_id: string | null;
  correction_reason: string | null;
}

interface CorrectionRequest {
  id: string;
  reason: string;
  request_status: string;
  resolution_reason: string | null;
  replacement_record_id: string | null;
  created_at: string;
}

interface Page<T> {
  items: T[];
  page: number;
  total: number;
  page_size: number;
}

import { AppButton } from '../../shared/components/button/button';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { AppCard } from '../../shared/components/card/card';
import { AppSelect, SelectOption } from '../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-clinical-corrections',
  standalone: true,
  imports: [ShortReferencePipe, DatePipe, FormsModule, RouterLink, AppButton, PageHeader, AppCard, AppSelect],
  templateUrl: './clinical-corrections.html',
  styleUrl: './clinical-corrections.scss',
})
export class ClinicalCorrections {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  get mode(): 'request' | 'decision' | 'correction' | 'history' {
    return this.route.snapshot.data['mode'];
  }

  get pageTitle(): string {
    switch (this.mode) {
      case 'request': return 'Request a correction';
      case 'decision': return 'Review correction requests';
      case 'correction': return 'Correct a record';
      default: return 'Version history';
    }
  }

  recordId = this.route.snapshot.queryParamMap?.get('record') ?? '';
  recordTypeFilter = '';
  recordSearch = '';
  reason = '';
  decision = '';
  replacementId = '';
  title = '';
  details = '';
  clinicalCode = '';
  consultationId = '';

  record: ClinicalRecord | null = null;
  availableRecords: ClinicalRecord[] = [];
  recordsLoading = false;
  recordsError = '';
  requests: CorrectionRequest[] = [];
  recordHistory: ClinicalRecord[] = [];
  requestId = '';
  loading = false;
  submitted = false;
  loadAttempted = false;
  loadCompleted = false;
  error = '';
  success = '';

  private duplicateRequest: { recordId: string; request: CorrectionRequest } | null = null;
  private loadedRecordId = '';
  private pending: { signature: string; key: string } | null = null;

  constructor() {
    if (this.recordId && this.mode !== 'request') void this.load();
    if (this.mode === 'request') void this.loadAvailableRecords();
  }

  selectPatientRecord(id: string): void {
    this.recordsError = '';
    this.recordId = id;
    this.recordSearch = this.availableRecords.find((item) => item.id === id)?.title ?? '';
    this.onRecordIdChange();
  }

  get recordTypes(): string[] {
    return [...new Set(this.availableRecords.map((item) => item.type))].sort();
  }

  get filteredPatientRecords(): ClinicalRecord[] {
    const term = this.recordSearch.trim().toLowerCase();
    return this.availableRecords.filter(
      (item) =>
        (!this.recordTypeFilter || item.type === this.recordTypeFilter) &&
        (!term ||
          `${item.title} ${item.type} ${item.description ?? ''}`.toLowerCase().includes(term)),
    );
  }

  get recordTypeOptions(): SelectOption[] {
    return [{ value: '', label: 'All record types' }, ...this.recordTypes.map((type) => ({ value: type, label: type }))];
  }

  get recordOptions(): SelectOption[] {
    return [
      { value: '', label: 'Select a clinical record' },
      ...this.filteredPatientRecords.map((item) => ({
        value: item.id,
        label: item.title,
        description: `${item.type} · ${new Date(item.recorded_at).toLocaleDateString()} · #${item.id.slice(0, 8)}`,
      })),
    ];
  }

  readonly decisionOptions: SelectOption[] = [
    { value: '', label: 'Select a decision' },
    { value: 'accepted', label: 'Accept' },
    { value: 'rejected', label: 'Reject' },
    { value: 'resolved', label: 'Resolve' },
  ];

  private async loadAvailableRecords(): Promise<void> {
    const patientId = this.roles.activeRole() === 'Patient' ? this.roles.activeAccountId() : null;
    if (!patientId) {
      this.recordsError = 'Sign in with your patient account to choose a clinical record.';
      return;
    }
    this.recordsLoading = true;
    this.recordsError = '';
    try {
      this.availableRecords = await this.allPages<ClinicalRecord>(
        'patients/' + encodeURIComponent(patientId) + '/clinical-records',
      );
      if (this.recordId) {
        const linkedRecord = this.availableRecords.find((item) => item.id === this.recordId);
        if (linkedRecord) {
          this.recordTypeFilter = linkedRecord.type;
          this.recordSearch = linkedRecord.title;
        } else {
          this.recordId = '';
          this.recordsError =
            'The record linked to this request is unavailable. Choose an available record below.';
        }
      }
    } catch {
      this.availableRecords = [];
      this.recordsError = 'Clinical records could not be loaded. Please try again.';
    } finally {
      this.recordsLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  get existingRequest(): CorrectionRequest | null {
    return this.duplicateRequest?.recordId === this.recordId.trim()
      ? this.duplicateRequest.request
      : null;
  }

  onRecordIdChange(): void {
    this.duplicateRequest = null;
    this.error = '';
    this.success = '';
  }
  get selectedRecordAvailable(): boolean {
    return this.availableRecords.some((item) => item.id === this.recordId);
  }

  get isValid(): boolean {
    if (!this.recordId.trim() || !this.reason.trim() || this.reason.trim().length > 1000)
      return false;

    if (this.mode === 'decision')
      return (
        !!this.requestId &&
        !!this.decision &&
        this.requests.some((r) => r.id === this.requestId && r.request_status === 'open') &&
        this.loadedRecordId === this.recordId.trim()
      );

    if (this.mode === 'correction') return !!this.record && !!this.title.trim();

    return this.mode === 'request' && this.selectedRecordAvailable;
  }

  private message(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) return 'Please sign in again.';
      if (error.status === 403) return 'Access denied. You do not have permission for this action.';
      if (error.status === 404) return 'Record or request not found, or you do not have access.';
      if (error.status === 409)
        return 'The record or request has changed. Reload it and try again.';
      if (error.status === 422)
        return 'Some information is invalid. Check the fields and try again.';
    }

    return 'The service could not complete this action. Please try again.';
  }

  private async allPages<T>(path: string): Promise<T[]> {
    const items: T[] = [];

    for (let page = 1; ; page++) {
      const result = await this.auth.getAuthorized<Page<T>>(`${path}?page=${page}&page_size=100`);

      items.push(...result.items);

      if (items.length >= result.total || !result.items.length) return items;
    }
  }

  async load(): Promise<void> {
    this.submitted = false;
    this.loadAttempted = true;
    this.loadCompleted = false;
    this.error = '';
    this.success = '';
    this.record = null;
    this.requests = [];
    this.recordHistory = [];
    this.requestId = '';
    this.decision = '';
    this.replacementId = '';

    const id = this.recordId.trim();

    if (!id) return;

    this.loadedRecordId = '';
    this.loading = true;

    try {
      if (this.mode === 'history')
        this.recordHistory = await this.allPages<ClinicalRecord>(
          `clinical-records/${encodeURIComponent(id)}/history`,
        );
      else if (this.mode === 'decision')
        this.requests = await this.allPages<CorrectionRequest>(
          `clinical-records/${encodeURIComponent(id)}/correction-requests`,
        );
      else if (this.mode === 'correction') {
        const record = await this.auth.getAuthorized<ClinicalRecord>(
          `clinical-records/${encodeURIComponent(id)}`,
        );

        this.record = record;
        this.title = record.title;
        this.details = record.description ?? '';
        this.clinicalCode = record.clinical_code ?? '';
        this.consultationId = record.consultation_id ?? '';
      }

      this.loadedRecordId = id;
      this.loadCompleted = true;
    } catch (e) {
      this.error = this.message(e);
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  async submit(): Promise<void> {
    if (this.loading) return;

    this.duplicateRequest = null;
    this.submitted = true;
    this.error = '';
    this.success = '';

    if (!this.isValid) return;

    const recordId = this.recordId.trim();
    const id = encodeURIComponent(recordId);
    let path: string;
    let body: object;

    if (this.mode === 'request') {
      path = `clinical-records/${id}/correction-requests`;
      body = { reason: this.reason.trim() };
    } else if (this.mode === 'decision') {
      path = `correction-requests/${encodeURIComponent(this.requestId)}/decision`;

      body = {
        request_status: this.decision,
        reason: this.reason.trim(),
        replacement_record_id:
          this.decision === 'accepted' ? this.replacementId.trim() || null : null,
      };
    } else {
      if (!this.record || this.record.id !== this.recordId.trim()) {
        this.error = 'Load the record again before saving.';
        return;
      }

      path = `clinical-records/${id}/versions`;

      body = {
        type: this.record.type,
        title: this.title.trim(),
        description: this.details || null,
        clinical_code: this.clinicalCode || null,
        consultation_id: this.consultationId.trim() || null,
        recorded_at: this.record.recorded_at,
        reason: this.reason.trim(),
      };
    }

    const signature = JSON.stringify([path, body]);

    if (!this.pending || this.pending.signature !== signature)
      this.pending = { signature, key: crypto.randomUUID() };

    this.loading = true;

    try {
      const result = await this.auth.postAuthorizedWithKey<{ id: string }>(
        path,
        body,
        this.pending.key,
      );

      this.pending = null;
      this.success = `Saved successfully. ID: ${result.id}`;
      this.reason = '';
      this.submitted = false;

      if (this.mode === 'decision') {
        this.requests = [];
        this.requestId = '';
        this.loadedRecordId = '';
        this.loadCompleted = false;
      }

      if (this.mode === 'correction') this.record = null;
      this.loadedRecordId = id;
    } catch (e) {
      if (
        this.mode === 'request' &&
        e instanceof HttpErrorResponse &&
        e.status === 409 &&
        e.error?.code === 'DUPLICATE_CORRECTION_REQUEST'
      ) {
        this.pending = null;
        await this.loadExistingRequest(recordId, path);
      } else {
        this.error = this.message(e);
      }
    } finally {
      this.loading = false;
      this.changeDetector.markForCheck();
    }
  }

  private async loadExistingRequest(recordId: string, path: string): Promise<void> {
    this.error = 'An open correction request already exists for this record.';

    try {
      const requests = await this.allPages<CorrectionRequest>(path);
      const openRequest = requests.find((request) => request.request_status === 'open');
      const request = openRequest ?? requests[0];

      if (request) this.duplicateRequest = { recordId, request };
      if (!openRequest) {
        this.error = request
          ? 'The correction request status has changed. Check its current status below.'
          : 'No open correction request was found. You can try submitting again.';
      }
    } catch {
      this.error += ' The existing request details could not be loaded.';
    }
  }
}
