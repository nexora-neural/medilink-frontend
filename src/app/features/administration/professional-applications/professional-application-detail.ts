import { DatePipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, skip, startWith, Subject, switchMap, takeUntil } from 'rxjs';
import { UiState } from '../../../shared/components/ui-state/ui-state';
import {
  ApplicationDecision,
  applicationDecisions,
  canReview,
  ProfessionalApplication,
  ProfessionalApplicationsService,
} from './professional-applications.service';

import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { AppBadge } from '../../../shared/components/badge/badge';
import { AppCard } from '../../../shared/components/card/card';
import { AppSelect, SelectOption } from '../../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-professional-application-detail',
  imports: [ShortReferencePipe, DatePipe, ReactiveFormsModule, RouterLink, UiState, AppButton, PageHeader, AppBadge, AppCard, AppSelect],
  templateUrl: './professional-application-detail.html',
  styleUrl: './professional-application-detail.scss',
})
export class ProfessionalApplicationDetail implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly service = inject(ProfessionalApplicationsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly retry = new Subject<void>();
  protected readonly decisions = applicationDecisions;
  protected readonly decisionOptions: SelectOption[] = [
    { value: '', label: 'Select a decision' },
    { value: applicationDecisions[0], label: 'Approve' },
    { value: applicationDecisions[1], label: 'Reject' },
    { value: applicationDecisions[2], label: 'Request more information' },
  ];
  protected readonly canReview = canReview;
  protected readonly application = signal<ProfessionalApplication | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly saveError = signal(false);
  protected readonly saved = signal(false);
  protected readonly detailsReloadError = signal(false);
  protected readonly submitted = signal(false);
  protected readonly downloading = signal<string | null>(null);
  protected readonly downloadError = signal(false);
  protected readonly form = new FormGroup({
    decision: new FormControl<ApplicationDecision | ''>('', {
      nonNullable: true,
      validators: Validators.required,
    }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.maxLength(1000),
        Validators.pattern(/[\s\S]*\S[\s\S]*/),
      ],
    }),
  });

  constructor() {
    afterNextRender(() => this.focusHeading());
  }

  private focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('app-page-header h1')?.focus();
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        switchMap((params) =>
          this.retry.pipe(
            startWith(undefined),
            switchMap(() => {
              this.state.set('loading');
              this.application.set(null);
              this.form.reset();
              this.submitted.set(false);
              this.saveError.set(false);
              this.saved.set(false);
              this.detailsReloadError.set(false);
              this.saving.set(false);
              return this.service.get(params.get('id') ?? '').pipe(
                map((application) => ({ state: 'ready' as const, application })),
                catchError(() => of({ state: 'error' as const, application: null })),
              );
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ state, application }) => {
        this.application.set(application);
        this.state.set(state);
      });
  }

  protected load(): void {
    this.retry.next();
  }

  protected downloadEvidence(id: string): void {
    if (this.downloading()) return;
    this.downloading.set(id);
    this.downloadError.set(false);
    this.service
      .downloadEvidence(id)
      .then(({ blob, fileName }) => {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = fileName;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        try {
          anchor.click();
        } finally {
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      })
      .catch(() => {
        this.downloadError.set(true);
      })
      .finally(() => this.downloading.set(null));
  }

  protected submit(): void {
    const application = this.application();
    if (!application || !canReview(application.status) || this.saving()) return;

    this.submitted.set(true);
    this.saveError.set(false);
    const { decision, reason } = this.form.getRawValue();
    if (this.form.invalid || !decision) return;

    this.saving.set(true);
    this.service
      .recordDecision(application.id, decision, reason)
      .pipe(takeUntil(this.route.paramMap.pipe(skip(1))), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ application, detailsReloaded }) => {
          this.application.set(application);
          this.saving.set(false);
          this.saved.set(true);
          this.detailsReloadError.set(!detailsReloaded);
          this.focusHeading();
        },
        error: () => {
          this.saving.set(false);
          this.saveError.set(true);
        },
      });
  }
}
