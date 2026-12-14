import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth.service';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PrescriptionDetailResponse } from '../../../prescriptions/models/prescription-api.model';
import { PrescriptionApiService } from '../../../prescriptions/services/prescription-api.service';

import { AppButton } from '../../../../shared/components/button/button';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-doctor-evidence-review',
  imports: [ShortReferencePipe, DatePipe, FormsModule, RouterLink, AppButton, PageHeader, AppCard, AppBadge, AppSelect],
  templateUrl: './doctor-evidence-review.html',
  styleUrl: './doctor-evidence-review.scss',
})
export class DoctorEvidenceReview {
  private readonly api = inject(PrescriptionApiService);
  private readonly auth = inject(AuthService);
  private readonly role = inject(ActiveRoleService);
  private readonly route = inject(ActivatedRoute);
  private readonly id = signal('');
  private readonly retryCount = signal(0);
  private request = 0;
  private pending?: { body: string; key: string };

  readonly consultationId = signal('');
  readonly record = signal<PrescriptionDetailResponse | null>(null);
  readonly state = signal<'loading' | 'ready' | 'empty' | 'denied' | 'error'>('empty');
  readonly saving = signal(false);
  readonly downloading = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly outcomes: Record<string, string> = {
    reviewed: 'Reviewed',
    approved: 'Evidence accepted',
    needs_clarification: 'Needs clarification',
    not_accepted: 'Unable to verify',
  };
  readonly outcomeOptions: SelectOption[] = [
    { value: '', label: 'Select an outcome' },
    { value: 'reviewed', label: 'Reviewed' },
    { value: 'approved', label: 'Evidence accepted' },
    { value: 'needs_clarification', label: 'Needs clarification' },
    { value: 'not_accepted', label: 'Unable to verify' },
  ];
  outcome = '';
  notes = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id.set(params.get('prescriptionId') ?? '');
      this.consultationId.set(params.get('consultationId') ?? '');
    });

    effect((onCleanup) => {
      this.retryCount();
      const account = this.role.activeAccountId();
      const allowed = account && this.role.activeRole() === 'Doctor';
      const id = this.id();
      const request = ++this.request;
      onCleanup(() => this.request++);
      this.record.set(null);
      this.pending = undefined;
      this.outcome = '';
      this.notes = '';
      this.saving.set(false);
      this.downloading.set(false);
      this.error.set('');
      this.message.set('');
      this.state.set(!allowed ? 'denied' : id ? 'loading' : 'empty');
      if (allowed && id) void this.load(id, request, account);
    });
  }

  private current(request: number, id: string, account: string | null): boolean {
    return (
      request === this.request &&
      id === this.id() &&
      account === this.role.activeAccountId() &&
      this.role.activeRole() === 'Doctor'
    );
  }

  private async load(id: string, request: number, account: string): Promise<void> {
    try {
      const detail = await this.api.get(id);
      if (!this.current(request, id, account)) return;
      if (detail.prescription.source !== 'patient') {
        this.state.set('empty');
        return;
      }
      this.record.set(detail);
      this.state.set('ready');
    } catch (error) {
      if (this.current(request, id, account))
        this.state.set(this.denied(error) ? 'denied' : 'error');
    }
  }

  retry(): void {
    this.retryCount.update((count) => count + 1);
  }

  private denied(error: unknown): boolean {
    return error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status);
  }

  async saveReview(): Promise<void> {
    const detail = this.record();
    const id = this.id();
    const account = this.role.activeAccountId();
    const request = this.request;
    if (
      !detail ||
      detail.prescription.status !== 'active' ||
      this.saving() ||
      !account ||
      !this.current(request, id, account)
    )
      return;

    this.message.set('');
    if (!Object.hasOwn(this.outcomes, this.outcome)) {
      this.error.set('Select a review outcome before saving.');
      return;
    }
    const notes = this.notes.trim() || null;
    if ((notes?.length ?? 0) > 2000) {
      this.error.set('Review notes must be 2000 characters or fewer.');
      return;
    }
    const body = JSON.stringify([this.outcome, notes]);
    if (this.pending?.body !== body) this.pending = { body, key: crypto.randomUUID() };
    this.saving.set(true);
    this.error.set('');
    try {
      const review = await this.api.reviewEvidence(id, this.outcome, notes, this.pending.key);
      if (!this.current(request, id, account)) return;
      this.record.set({
        ...detail,
        reviews: [...detail.reviews.filter((item) => item.id !== review.id), review],
      });
      this.pending = undefined;
      this.outcome = '';
      this.notes = '';
      this.message.set('Review saved.');
    } catch (error) {
      if (!this.current(request, id, account)) return;
      this.error.set(
        this.denied(error)
          ? 'Review permission denied. Check that your consultation and prescription access are active.'
          : 'Unable to save the review. Retry with the same outcome and notes.',
      );
    } finally {
      if (this.current(request, id, account)) this.saving.set(false);
    }
  }

  async downloadEvidence(): Promise<void> {
    const documentId = this.record()?.prescription.original_document_id;
    const id = this.id();
    const account = this.role.activeAccountId();
    const request = this.request;
    if (!documentId || this.downloading() || !this.current(request, id, account)) return;
    this.downloading.set(true);
    this.error.set('');
    try {
      const blob = await this.auth.getAuthorizedBlob(
        `documents/${encodeURIComponent(documentId)}/content`,
      );
      if (!this.current(request, id, account)) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const contentType = blob.type.split(';', 1)[0].trim().toLowerCase();
      const extensions: Record<string, string> = {
        'application/pdf': 'pdf',
        'image/jpeg': 'jpg',
        'image/png': 'png',
      };
      link.download = `prescription-evidence.${extensions[contentType] ?? 'bin'}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      if (this.current(request, id, account)) {
        this.error.set(
          this.denied(error)
            ? 'Evidence access denied.'
            : 'Unable to download the evidence. Try again.',
        );
      }
    } finally {
      if (this.current(request, id, account)) this.downloading.set(false);
    }
  }
}
