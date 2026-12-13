import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../../../core/context/active-role.service';
import {
  PrescriptionDetailPageResponse,
  PrescriptionDetailResponse,
  PrescriptionStatusAction,
  PrescriptionVersionAction,
} from '../../models/prescription-api.model';
import { PrescriptionApiService } from '../../services/prescription-api.service';
import { isPrescriptionPdfExportEligible } from '../../pdf-export/prescription-pdf-export.models';

const lifecycleActions = [
  { id: 'versions', label: 'Create correction draft', draft: true },
  { id: 'renewals', label: 'Create renewal draft', draft: true },
  { id: 'reissues', label: 'Create reissue draft', draft: true },
  { id: 'discard', label: 'Discard linked draft', draft: false },
  { id: 'complete', label: 'Complete prescription', draft: false },
  { id: 'cancel', label: 'Cancel prescription', draft: false },
  { id: 'discontinue', label: 'Discontinue prescription', draft: false },
] as const satisfies readonly {
  id: PrescriptionStatusAction | PrescriptionVersionAction | 'discard';
  label: string;
  draft: boolean;
}[];

import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-prescription-live-detail',
  standalone: true,
  imports: [DatePipe, RouterLink, AppButton, AppCard, AppBadge, PageHeader],
  styleUrl: '../prescription-list/prescription-list.scss',
  template: `
    <section class="prescription-page" aria-labelledby="live-detail-heading">
      <app-page-header eyebrow="Doctor workspace" title="Prescription details" headingId="live-detail-heading">
        <a page-header-action routerLink="/workspace/doctor/prescriptions" [queryParams]="detail() ? { patientId: detail()!.prescription.patient_user_id, consultationId: consultationId() || detail()!.prescription.consultation_id } : null">Back to prescriptions</a>
      </app-page-header>

      @if (state() === 'denied') {
        <app-card class="panel" role="alert" [padding]="'default'">
          <h2>Access unavailable</h2>
          <p>You do not currently have access to this prescription.</p>
        </app-card>
      } @else if (state() === 'loading') {
        <app-card class="panel" role="status" [padding]="'default'">
          <h2>Loading prescription</h2>
          <p>Please wait while the details load.</p>
        </app-card>
      } @else if (state() === 'missing') {
        <app-card class="panel" [padding]="'default'">
          <h2>Prescription unavailable</h2>
          <p>No prescription was found for this reference.</p>
        </app-card>
      } @else if (state() === 'error') {
        <app-card class="panel" role="alert" [padding]="'default'">
          <h2>Unable to load prescription</h2>
          <p>Please try again.</p>
          <app-button type="button" (clicked)="reload()" [variant]="'primary'">Try again</app-button>
        </app-card>
      } @else if (detail(); as result) {
        <app-card class="panel" [padding]="'default'">
          @if (result.prescription.evidence_prescription_id; as evidenceId) {
            <a
              routerLink="/workspace/doctor/prescription-review"
              [queryParams]="{
                prescriptionId: evidenceId,
                consultationId: consultationId() || result.prescription.consultation_id,
              }"
            >
              View linked patient evidence
            </a>
          }
          <div class="card-heading">
            <h2>Prescription</h2>
            <app-badge
              [variant]="result.prescription.status === 'completed' ? 'success' : result.prescription.status === 'cancelled' || result.prescription.status === 'discontinued' ? 'danger' : result.prescription.status === 'active' ? 'info' : 'neutral'"
              [icon]="result.prescription.status === 'completed' ? 'check_circle' : ''"
              [label]="result.prescription.status"
            />
          </div>

          @if (canExportPdf()) {
            <a
              class="button primary"
              [routerLink]="['/workspace/doctor/prescriptions', result.prescription.id, 'export']"
              [queryParams]="{
                consultationId: consultationId() || result.prescription.consultation_id,
              }"
            >
              Export current PDF
            </a>
          }

          <dl>
            <div>
              <dt>Patient reference</dt>
              <dd>{{ result.prescription.patient_user_id }}</dd>
            </div>
            <div>
              <dt>Prescription ID</dt>
              <dd>{{ result.prescription.id }}</dd>
            </div>
            <div>
              <dt>Consultation reference</dt>
              <dd>{{ result.prescription.consultation_id ?? 'Not supplied' }}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{{ result.prescription.source }}</dd>
            </div>
            <div>
              <dt>Starts on</dt>
              <dd>
                {{ (result.prescription.starts_on | date: 'mediumDate') ?? 'Not supplied' }}
              </dd>
            </div>
            <div>
              <dt>Ends on</dt>
              <dd>
                {{ (result.prescription.ends_on | date: 'mediumDate') ?? 'Not supplied' }}
              </dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{{ result.prescription.version }}</dd>
            </div>
            <div>
              <dt>Review status</dt>
              <dd>{{ result.prescription.review_status }}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{{ result.prescription.created_at | date: 'medium' }}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{{ result.prescription.updated_at | date: 'medium' }}</dd>
            </div>
          </dl>

          @if (
            result.prescription.status === 'draft' &&
            result.prescription.source === 'doctor' &&
            result.prescription.issued_at === null
          ) {
            <div class="actions">
              <a [routerLink]="['/workspace/doctor/prescriptions', result.prescription.id, 'edit']">
                Open draft editor
              </a>
              <a
                [routerLink]="['/workspace/doctor/prescriptions', result.prescription.id, 'issue']"
              >
                Review &amp; issue
              </a>
            </div>
          }

          @if (result.prescription.status_reason; as reason) {
            <p><strong>Reason</strong> {{ reason }}</p>
          }

          @if (result.prescription.previous_prescription_id; as previousId) {
            <a
              [routerLink]="['/workspace/doctor/prescriptions', previousId]"
              [queryParamsHandling]="'preserve'"
            >
              View previous prescription
            </a>
          }
        </app-card>

        @if (availableActions().length) {
          <app-card class="panel" aria-labelledby="lifecycle-actions-heading" [padding]="'default'">
            <h2 id="lifecycle-actions-heading">Prescription actions</h2>
            @if (selectedAction(); as action) {
              <form (submit)="$event.preventDefault(); confirmAction()">
                <p>{{ action.label }}</p>
                <label for="lifecycle-reason">Reason (required)</label>
                <textarea
                  id="lifecycle-reason"
                  #reason
                  required
                  maxlength="1000"
                  [value]="actionReason()"
                  (input)="actionReason.set(reason.value)"
                  [disabled]="savingAction()"
                ></textarea>
                <div class="actions">
                  <app-button
                    type="submit"
                    [disabled]="!actionReason().trim() || savingAction() || !!actionError()"
                   [variant]="'primary'">
                    {{ savingAction() ? 'Saving…' : action.label }}
                  </app-button>
                  <app-button type="button" [disabled]="savingAction()" (clicked)="selectAction(null)" [variant]="'primary'">
                    Back
                  </app-button>
                </div>
                @if (actionError()) {
                  <p role="alert">{{ actionError() }}</p>
                  <app-button type="button" (clicked)="reload()" [variant]="'primary'">Reload prescription</app-button>
                }
              </form>
            } @else {
              <div class="actions">
                @for (action of availableActions(); track action.id) {
                  <app-button type="button" (clicked)="selectAction(action)" [variant]="'primary'">{{ action.label }}</app-button>
                }
              </div>
            }
          </app-card>
        }
        @if (actionMessage()) {
          <p role="status">{{ actionMessage() }}</p>
        }

        <app-card class="panel" aria-labelledby="lifecycle-history-heading" [padding]="'default'">
          <h2 id="lifecycle-history-heading">Version history</h2>
          @if (historyError()) {
            <p role="alert">{{ historyError() }}</p>
            <app-button type="button" (clicked)="loadHistory()" [variant]="'primary'">Try history again</app-button>
          } @else if (history(); as page) {
            @for (entry of page.items; track entry.prescription.id) {
              <app-card class="prescription-card" [padding]="'default'">
                <h3>
                  @if (entry.prescription.id === result.prescription.id) {
                    Current record
                  } @else {
                    <a
                      [routerLink]="['/workspace/doctor/prescriptions', entry.prescription.id]"
                      queryParamsHandling="preserve"
                      >View linked prescription</a
                    >
                  }
                </h3>
                <p>{{ entry.prescription.status }} · Version {{ entry.prescription.version }}</p>
                <p>{{ entry.prescription.created_at | date: 'medium' }}</p>
                @for (event of entry.lifecycle_events ?? []; track event.id) {
                  <p>
                    {{ event.action }} · {{ event.reason }} ·
                    {{ event.created_at | date: 'medium' }}
                  </p>
                }
              </app-card>
            } @empty {
              <p>No prescription history is available.</p>
            }
            <div class="actions">
              <app-button
                type="button"
                [disabled]="page.page <= 1 || historyLoading()"
                (clicked)="loadHistory(page.page - 1)"
               [variant]="'primary'">
                Previous
              </app-button>
              <span>Page {{ page.page }}</span>
              <app-button
                type="button"
                [disabled]="page.page * page.page_size >= page.total || historyLoading()"
                (clicked)="loadHistory(page.page + 1)"
               [variant]="'primary'">
                Next
              </app-button>
            </div>
          } @else {
            <p role="status">Loading version history…</p>
          }
        </app-card>

        <app-card class="panel" aria-labelledby="live-medicines-heading" [padding]="'default'">
          <h2 id="live-medicines-heading">Medicines</h2>

          <div class="prescription-list">
            @for (item of result.items; track item.id) {
              <app-card class="prescription-card" [padding]="'default'">
                <h3>{{ $index + 1 }}. {{ item.medicine_name_snapshot }}</h3>

                <dl>
                  <div>
                    <dt>Strength</dt>
                    <dd>{{ item.strength ?? 'Not supplied' }}</dd>
                  </div>
                  <div>
                    <dt>Dose</dt>
                    <dd>{{ item.dose_text }}</dd>
                  </div>
                  <div>
                    <dt>Route</dt>
                    <dd>{{ item.route ?? 'Not supplied' }}</dd>
                  </div>
                  <div>
                    <dt>Frequency</dt>
                    <dd>{{ item.frequency }}</dd>
                  </div>
                  <div>
                    <dt>Duration</dt>
                    <dd>
                      @if (item.duration_days !== null) {
                        {{ item.duration_days }} day(s)
                      } @else {
                        Not supplied
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Quantity</dt>
                    <dd>
                      @if (item.quantity !== null) {
                        {{ item.quantity }} {{ item.quantity_unit }}
                      } @else {
                        Not supplied
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>As needed (PRN)</dt>
                    <dd>{{ item.is_prn ? 'Yes' : 'No' }}</dd>
                  </div>
                  <div>
                    <dt>Instructions</dt>
                    <dd>{{ item.instructions ?? 'No additional instructions.' }}</dd>
                  </div>
                  <div>
                    <dt>Optional reminder time suggestions</dt>
                    <dd>
                      {{
                        item.suggested_reminder_times?.length
                          ? item.suggested_reminder_times?.join(', ')
                          : 'None supplied'
                      }}
                    </dd>
                  </div>
                </dl>
              </app-card>
            } @empty {
              <p>No medicine items are available.</p>
            }
          </div>
        </app-card>

        <app-card class="panel" aria-labelledby="live-reviews-heading" [padding]="'default'">
          <h2 id="live-reviews-heading">Reviews</h2>

          @for (review of result.reviews; track review.id) {
            <app-card class="prescription-card" [padding]="'default'">
              <h3>{{ review.outcome }}</h3>
              <p>{{ review.notes ?? 'No additional notes.' }}</p>
              <p>Reviewed: {{ review.reviewed_at | date: 'medium' }}</p>
              <p>Reviewer reference: {{ review.reviewer_user_id }}</p>
            </app-card>
          } @empty {
            <p>No reviews have been recorded.</p>
          }
        </app-card>
      }
    </section>
  `,
})
export class PrescriptionLiveDetail {
  private readonly api = inject(PrescriptionApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly prescriptionId = signal('');
  private requestNumber = 0;
  private historyRequestNumber = 0;

  readonly detail = signal<PrescriptionDetailResponse | null>(null);
  readonly state = signal<'loading' | 'ready' | 'missing' | 'denied' | 'error'>('loading');
  readonly canExportPdf = computed(() => isPrescriptionPdfExportEligible(this.detail()));

  readonly consultationId = signal('');
  readonly history = signal<PrescriptionDetailPageResponse | null>(null);
  readonly historyLoading = signal(false);
  readonly historyError = signal('');
  readonly selectedAction = signal<(typeof lifecycleActions)[number] | null>(null);
  readonly actionReason = signal('');
  readonly actionMessage = signal('');
  readonly actionError = signal('');
  readonly savingAction = signal(false);

  readonly availableActions = computed(() => {
    const record = this.detail()?.prescription;
    if (
      record?.status === 'draft' &&
      !record.issued_at &&
      record.previous_prescription_id &&
      record.source === 'doctor' &&
      record.prescriber_user_id === this.roles.activeAccountId()
    ) {
      return lifecycleActions.filter((action) => action.id === 'discard');
    }
    if (!record?.issued_at || !['active', 'completed'].includes(record.status)) return [];
    if (record.source === 'patient') {
      return this.consultationId()
        ? lifecycleActions.filter((action) => action.id === 'reissues')
        : [];
    }
    if (record.source !== 'doctor' || record.prescriber_user_id !== this.roles.activeAccountId()) {
      return [];
    }
    return lifecycleActions.filter((action) =>
      action.draft
        ? this.consultationId() || record.consultation_id
        : action.id !== 'discard' && record.status === 'active',
    );
  });

  constructor() {
    this.route.queryParamMap?.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.consultationId.set(params.get('consultationId') ?? '');
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.prescriptionId.set(params.get('id') ?? '');
    });

    effect(() => {
      const id = this.prescriptionId();
      const permitted = !!this.roles.activeAccountId() && this.roles.activeRole() === 'Doctor';

      void this.load(id, permitted);
    });

    this.destroyRef.onDestroy(() => {
      this.requestNumber++;
    });
  }

  reload(): void {
    void this.load(
      this.prescriptionId(),
      !!this.roles.activeAccountId() && this.roles.activeRole() === 'Doctor',
    );
  }

  selectAction(action: (typeof lifecycleActions)[number] | null): void {
    this.selectedAction.set(action);
    this.actionReason.set('');
    this.actionError.set('');
    this.actionMessage.set('');
  }

  async confirmAction(): Promise<void> {
    const detail = this.detail();
    const action = this.selectedAction();
    const reason = this.actionReason().trim();
    if (
      !detail ||
      !action ||
      !this.availableActions().includes(action) ||
      !reason ||
      reason.length > 1000 ||
      this.savingAction() ||
      this.actionError()
    )
      return;

    const requestNumber = this.requestNumber;
    const record = detail.prescription;
    const payload = action.draft
      ? {
          reason,
          consultation_id: this.consultationId() || record.consultation_id,
          claimed_prescriber: null,
          starts_on: record.starts_on,
          ends_on: record.ends_on,
          original_document_id: null,
          items: detail.items.map(
            ({ id, prescription_id, created_at, quantity_unit, ...item }) => ({
              ...item,
              quantity_unit:
                quantity_unit === 'tablet' || quantity_unit === 'capsule' || quantity_unit === 'mL'
                  ? quantity_unit
                  : null,
            }),
          ),
        }
      : { reason };
    this.savingAction.set(true);
    try {
      if (action.id === 'discard') {
        await this.api.discardLinkedDraft(record.id, record.version, reason);
        if (requestNumber === this.requestNumber) this.reload();
        return;
      }
      const result = await this.api.lifecycle(record.id, record.version, action.id, payload);
      if (requestNumber !== this.requestNumber) return;
      this.selectAction(null);
      if (action.draft) {
        const opened = await this.router.navigate(
          ['/workspace/doctor/prescriptions', result.prescription.id, 'edit'],
          { queryParamsHandling: 'preserve' },
        );
        if (!opened && requestNumber === this.requestNumber) {
          this.actionMessage.set('Linked draft saved. Open it from version history.');
          await this.loadHistory();
        }
      } else {
        this.detail.set(result);
        this.actionMessage.set('Prescription status saved.');
        await this.loadHistory();
      }
    } catch (error) {
      if (requestNumber !== this.requestNumber) return;
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.actionError.set(
        [401, 403, 404].includes(status)
          ? 'You do not have access to perform this action.'
          : status === 409
            ? 'The prescription changed or this action is unavailable. Reload to check its current status.'
            : status === 422
              ? 'The prescription or reason did not pass validation.'
              : 'The save could not be confirmed. Reload the prescription before trying again.',
      );
    } finally {
      if (requestNumber === this.requestNumber) this.savingAction.set(false);
    }
  }

  async loadHistory(page = 1): Promise<void> {
    const detail = this.detail();
    if (!detail) return;
    const requestNumber = this.requestNumber;
    const historyRequestNumber = ++this.historyRequestNumber;
    const isCurrent = () =>
      requestNumber === this.requestNumber && historyRequestNumber === this.historyRequestNumber;
    this.historyLoading.set(true);
    this.historyError.set('');
    try {
      const result = await this.api.history(detail.prescription.id, page);
      if (isCurrent()) this.history.set(result);
    } catch (error) {
      if (!isCurrent()) return;
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.historyError.set(
        [401, 403, 404].includes(status)
          ? 'Version history is unavailable for this account.'
          : 'Unable to load version history.',
      );
    } finally {
      if (isCurrent()) this.historyLoading.set(false);
    }
  }

  private async load(id: string, permitted: boolean): Promise<void> {
    const requestNumber = ++this.requestNumber;

    this.detail.set(null);
    this.selectAction(null);
    this.savingAction.set(false);
    this.history.set(null);
    this.historyError.set('');
    this.historyLoading.set(false);

    if (!permitted) {
      this.state.set('denied');
      return;
    }

    if (!id) {
      this.state.set('missing');
      return;
    }

    this.state.set('loading');

    try {
      const detail = await this.api.get(id);

      if (requestNumber !== this.requestNumber) return;

      this.detail.set(detail);
      this.state.set('ready');
      void this.loadHistory();
    } catch (error) {
      if (requestNumber !== this.requestNumber) return;

      const status = error instanceof HttpErrorResponse ? error.status : 0;

      this.state.set(
        status === 401 || status === 403 ? 'denied' : status === 404 ? 'missing' : 'error',
      );
    }
  }
}
