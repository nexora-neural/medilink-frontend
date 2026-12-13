import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { PrescriptionDetailResponse } from '../../models/prescription-api.model';
import { PrescriptionApiService } from '../../services/prescription-api.service';

import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-prescription-live-list',
  standalone: true,
  imports: [DatePipe, RouterLink, AppButton, AppCard, AppBadge, PageHeader],
  template: `
    <section class="prescription-page" aria-labelledby="live-prescription-heading">
      <app-page-header eyebrow="Doctor workspace" title="Prescriptions" subtitle="View prescriptions for the selected patient." headingId="live-prescription-heading" />

      @if (state() === 'denied') {
        <app-card class="panel" role="alert" [padding]="'default'">
          <h2>Access unavailable</h2>
          <p>You do not currently have access to these prescriptions.</p>
        </app-card>
      } @else if (!patientId()) {
        <app-card class="panel" [padding]="'default'">
          <h2>Select a patient</h2>
          <p>Open prescriptions from a patient record to view their prescriptions.</p>
        </app-card>
      } @else if (state() === 'loading') {
        <app-card class="panel" role="status" [padding]="'default'">
          <h2>Loading prescriptions</h2>
          <p>Please wait while the list loads.</p>
        </app-card>
      } @else if (state() === 'error') {
        <app-card class="panel" role="alert" [padding]="'default'">
          <h2>Unable to load prescriptions</h2>
          <p>Please try again.</p>
          <app-button type="button" (clicked)="reload()" [variant]="'primary'">Try again</app-button>
        </app-card>
      } @else {
        <app-card class="panel" [padding]="'default'">
          <h2>Patient prescriptions</h2>
          @if (patientId() && consultationId()) {
            <div class="actions">
              <a
                class="primary-button"
                routerLink="/workspace/doctor/prescriptions/new/edit"
                [queryParams]="{
                  patientId: patientId(),
                  consultationId: consultationId(),
                }"
              >
                Create draft
              </a>
            </div>
          }
          <p>Patient reference: {{ patientId() }}</p>
          <p role="status">{{ prescriptions().length }} of {{ total() }} prescription(s) shown</p>

          <div class="prescription-list">
            @for (detail of prescriptions(); track detail.prescription.id) {
              <app-card class="prescription-card" [padding]="'default'">
                <div class="card-heading">
                  <h3>Prescription</h3>
                  <app-badge
                    [variant]="detail.prescription.status === 'completed' ? 'success' : detail.prescription.status === 'cancelled' || detail.prescription.status === 'discontinued' ? 'danger' : detail.prescription.status === 'active' ? 'info' : 'neutral'"
                    [icon]="detail.prescription.status === 'completed' ? 'check_circle' : ''"
                    [label]="detail.prescription.status"
                  />
                </div>

                <dl>
                  <div>
                    <dt>Prescription ID</dt>
                    <dd>{{ detail.prescription.id }}</dd>
                  </div>
                  <div>
                    <dt>Source</dt>
                    <dd>{{ detail.prescription.source }}</dd>
                  </div>
                  <div>
                    <dt>Medicines</dt>
                    <dd>{{ detail.items.length }}</dd>
                  </div>
                  <div>
                    <dt>Updated</dt>
                    <dd>{{ detail.prescription.updated_at | date: 'medium' }}</dd>
                  </div>
                </dl>
                <a
                  [routerLink]="['/workspace/doctor/prescriptions', detail.prescription.id]"
                  [queryParams]="{ consultationId: consultationId() || null }"
                  [attr.aria-label]="'View prescription ' + detail.prescription.id"
                >
                  View details
                </a>
                @if (
                  detail.prescription.source === 'patient' &&
                  detail.prescription.status === 'active'
                ) {
                  <a
                    routerLink="/workspace/doctor/prescription-review"
                    [queryParams]="{
                      prescriptionId: detail.prescription.id,
                      consultationId: consultationId() || null,
                    }"
                  >
                    Review evidence
                  </a>
                }
              </app-card>
            } @empty {
              <p>No prescriptions are available for this patient.</p>
            }
          </div>

          <nav class="actions workspace-pagination" aria-label="Prescription pages">
            <app-button type="button" [disabled]="page() <= 1" (clicked)="changePage(-1)" [variant]="'primary'">
              Previous
            </app-button>
            <span class="workspace-page-count" role="status">Page {{ page() }}</span>
            <app-button type="button" [disabled]="page() * pageSize >= total()" (clicked)="changePage(1)" [variant]="'primary'">
              Next
            </app-button>
          </nav>
        </app-card>
      }
    </section>
  `,
  styleUrl: './prescription-list.scss',
})
export class PrescriptionLiveList {
  private readonly api = inject(PrescriptionApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);

  private requestNumber = 0;

  readonly patientId = signal('');
  readonly consultationId = signal('');
  readonly prescriptions = signal<PrescriptionDetailResponse[]>([]);
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly total = signal(0);
  readonly state = signal<'ready' | 'loading' | 'error' | 'denied'>('ready');

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.patientId.set(params.get('patientId')?.trim() ?? '');
      this.consultationId.set(params.get('consultationId')?.trim() ?? '');
      this.page.set(1);
    });

    effect(() => {
      const patientId = this.patientId();
      const page = this.page();
      const role = this.roles.activeRole();

      void this.load(patientId, page, role === 'Doctor');
    });

    this.destroyRef.onDestroy(() => {
      this.requestNumber++;
    });
  }

  reload(): void {
    void this.load(this.patientId(), this.page(), this.roles.activeRole() === 'Doctor');
  }

  changePage(direction: -1 | 1): void {
    const nextPage = this.page() + direction;

    if (nextPage < 1 || (direction === 1 && this.page() * this.pageSize >= this.total())) {
      return;
    }

    this.page.set(nextPage);
  }

  private async load(patientId: string, page: number, permitted: boolean): Promise<void> {
    const requestNumber = ++this.requestNumber;

    this.prescriptions.set([]);
    this.total.set(0);

    if (!permitted) {
      this.state.set('denied');
      return;
    }

    if (!patientId) {
      this.state.set('ready');
      return;
    }

    this.state.set('loading');

    try {
      const result = await this.api.list(patientId, page, this.pageSize);

      if (requestNumber !== this.requestNumber) return;

      this.prescriptions.set(result.items);
      this.total.set(result.total);
      this.state.set('ready');
    } catch (error) {
      if (requestNumber !== this.requestNumber) return;

      const denied =
        error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);

      this.state.set(denied ? 'denied' : 'error');
    }
  }
}
