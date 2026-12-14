import { AppBadge } from '../../shared/components/badge/badge';
import { AppButton } from '../../shared/components/button/button';
import { AppCard } from '../../shared/components/card/card';
import { A11yModule } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { AppPagination } from '../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../shared/components/select/app-select';
import { AppTabs } from '../../shared/components/tabs/tabs';
import { UiState } from '../../shared/components/ui-state/ui-state';
import {
  canShare,
  currentStatus,
  PrescriptionShare,
  PRESCRIPTION_SHARING,
  SharingData,
  SharedPrescription,
} from './prescription-sharing.models';
import { PrescriptionSharingApiService } from './prescription-sharing-api.service';

import { ShortReferencePipe } from '../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-prescription-sharing',
  imports: [ShortReferencePipe, A11yModule, DatePipe, RouterLink, PageHeader, AppButton, AppCard, AppBadge, AppPagination, AppSelect, AppTabs, UiState],
  providers: [{ provide: PRESCRIPTION_SHARING, useClass: PrescriptionSharingApiService }],
  templateUrl: './prescription-sharing.html',
  styleUrl: './prescription-sharing.scss',
})
export class PrescriptionSharing implements OnInit, OnDestroy {
  private readonly port = inject(PRESCRIPTION_SHARING);
  private readonly role = inject(ActiveRoleService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly route = inject(ActivatedRoute);
  readonly audience =
    this.route.snapshot.data['audience'] === 'pharmacist' ? 'Pharmacist' : 'Patient';
  readonly authorized = computed(
    () =>
      this.role.activeRole() === this.audience &&
      this.role.roles().includes(this.audience) &&
      !!this.role.activeAccountId(),
  );
  readonly data = signal<SharingData>({ prescriptions: [], shares: [], pharmacies: [] });
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly now = signal(Date.now());
  readonly prescriptionId = signal('');
  readonly tokenInput = signal('');
  readonly organizationId = signal('');
  readonly reason = signal('');
  readonly acknowledged = signal(false);
  readonly attempted = signal(false);
  readonly filter = signal('all');
  readonly patientTab = signal<'create' | 'history'>('create');
  readonly searchText = signal('');
  readonly modal = signal<'code' | 'confirm' | 'revoke' | null>(null);
  readonly selected = signal<PrescriptionShare | null>(null);
  readonly code = signal('');
  readonly displayedPrescription = signal<{
    shareId: string;
    prescription: SharedPrescription;
  } | null>(null);
  readonly claimedShares = computed(() =>
    this.data().shares.filter((s) => this.status(s) === 'claimed'),
  );
  readonly shareablePrescriptions = computed(() => this.data().prescriptions.filter(canShare));
  readonly canCreateShare = computed(
    () =>
      !this.busy() &&
      !this.modal() &&
      this.shareablePrescriptions().some((item) => item.id === this.prescriptionId()),
  );
  readonly copiedCode = signal(false);
  readonly canShare = canShare;
  readonly verificationFilter = signal('all');
  readonly shareStatusFilter = signal('all');
  readonly prescriptionOptions = computed<SelectOption[]>(() =>
    this.data().prescriptions.map((prescription) => ({
      value: prescription.id,
      label: prescription.label,
      description: this.canShare(prescription) ? 'Active doctor-issued prescription' : 'Not available for pharmacy sharing',
      disabled: !this.canShare(prescription),
    })),
  );
  readonly pharmacyOptions = computed<SelectOption[]>(() =>
    this.data().pharmacies.map((pharmacy) => ({
      value: pharmacy.id,
      label: pharmacy.name,
      description: pharmacy.id ? `Reference #${pharmacy.id.slice(0, 8)}` : undefined,
    })),
  );
  readonly patientShareFilterOptions: SelectOption[] = [
    { value: 'all', label: 'All shares' },
    { value: 'created', label: 'Awaiting claim' },
    { value: 'claimed', label: 'Awaiting your confirmation' },
    { value: 'confirmed', label: 'Access confirmed' },
    { value: 'expired', label: 'Expired' },
    { value: 'revoked', label: 'Revoked' },
  ];
  readonly verificationOptions: SelectOption[] = [
    { value: 'all', label: 'All verification statuses' },
    { value: 'approved', label: 'Approved' },
    { value: 'pending', label: 'Pending' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'suspended', label: 'Suspended' },
    { value: 'unknown', label: 'Not available' },
  ];
  readonly shareStatusOptions: SelectOption[] = [
    { value: 'all', label: 'All share statuses' },
    { value: 'created', label: 'Awaiting claim' },
    { value: 'claimed', label: 'Awaiting patient confirmation' },
    { value: 'confirmed', label: 'Access confirmed' },
    { value: 'expired', label: 'Expired' },
    { value: 'revoked', label: 'Revoked' },
  ];

  readonly visibleShares = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase();
    return this.data().shares.filter((share) => {
      if (this.audience === 'Patient') {
        const matchesStatus = this.filter() === 'all' || this.status(share) === this.filter();
        const searchable = `${share.prescriptionLabel} ${share.identity?.name ?? ''} ${share.identity?.pharmacy ?? ''}`.toLocaleLowerCase();
        return matchesStatus && (!query || searchable.includes(query));
      }

      const verification = share.identity?.verification?.trim().toLowerCase() || '';
      const matchesVerification =
        this.verificationFilter() === 'all' ||
        (this.verificationFilter() === 'unknown'
          ? !verification
          : verification === this.verificationFilter());

      const matchesShareStatus =
        this.shareStatusFilter() === 'all' || this.status(share) === this.shareStatusFilter();

      return matchesVerification && matchesShareStatus;
    });
  });

  setClaimFilter(kind: 'verification' | 'share', selected: string): void {
    if (kind === 'verification') {
      this.verificationFilter.set(selected);
    } else {
      this.shareStatusFilter.set(selected);
    }

    this.requestedClaimPage.set(1);
    this.displayedPrescription.set(null);
  }
  readonly claimPageSize = 10;
  readonly requestedClaimPage = signal(1);

  readonly totalClaimPages = computed(() =>
    Math.max(1, Math.ceil(this.visibleShares().length / this.claimPageSize)),
  );

  readonly currentClaimPage = computed(() =>
    Math.min(this.requestedClaimPage(), this.totalClaimPages()),
  );

  readonly displayedShares = computed(() => {
    const shares = this.visibleShares();
    const start = (this.currentClaimPage() - 1) * this.claimPageSize;
    return shares.slice(start, start + this.claimPageSize);
  });

  readonly patientShareTabs = [
    { id: 'create', label: 'Create share' },
    { id: 'history', label: 'Share history' },
  ];

  clearPatientFilters(): void {
    this.searchText.set('');
    this.filter.set('all');
    this.requestedClaimPage.set(1);
  }

  changeClaimPage(page: number): void {
    const next = Math.trunc(page);
    this.requestedClaimPage.set(Math.max(1, Math.min(next, this.totalClaimPages())));
    this.displayedPrescription.set(null);
  }

  private epoch = 0;
  private destroyed = false;
  private timer?: ReturnType<typeof setInterval>;
  private copyResetTimer?: ReturnType<typeof setTimeout>;
  private accessCheck: object | null = null;
  private nextAccessCheck = 0;
  private polling = false;
  private nextSharePoll = 0;
  private focusTarget = signal('');
  private returnFocus: HTMLElement | null = null;
  private session = '';
  constructor() {
    effect(() => {
      const key = this.authorized() ? this.role.activeAccountId() + ':' + this.audience : '';
      if (key !== this.session) {
        this.session = key;
        this.reset();
        if (key) void this.load();
      }
    });
    afterRenderEffect(() => {
      const target = this.focusTarget();
      if (target) {
        this.host.nativeElement.querySelector<HTMLElement>(target)?.focus();
        this.focusTarget.set('');
      }
      if (!this.modal() && this.returnFocus && !this.busy()) {
        this.returnFocus.focus();
        this.returnFocus = null;
      }
    });
  }
  ngOnInit(): void {
    this.timer = setInterval(() => {
      this.now.set(Date.now());
      const shown = this.displayedPrescription();
      if (
        shown &&
        !this.data().shares.some((s) => s.id === shown.shareId && this.status(s) === 'confirmed')
      ) {
        this.displayedPrescription.set(null);
      }
      if (this.displayedPrescription() && Date.now() >= this.nextAccessCheck) {
        void this.refreshOpenPrescription();
      }
      if (
        this.audience === 'Patient' &&
        this.authorized() &&
        this.state() === 'ready' &&
        !this.busy() &&
        !this.polling &&
        !this.modal() &&
        Date.now() >= this.nextSharePoll &&
        this.data().shares.some((s) => ['created', 'claimed'].includes(this.status(s)))
      ) {
        void this.pollShares();
      }
      const selected = this.selected();
      if (this.modal() === 'code' && selected && this.status(selected) === 'expired') {
        this.code.set('');
        this.modal.set(null);
        this.message.set('The 15-minute code expired. Create a new share if needed.');
      }
    }, 1000);
  }
  status(share: PrescriptionShare) {
    return currentStatus(share, this.now());
  }
  verificationLabel(value?: string | null): string {
    const label = value?.trim();
    return label
      ? label.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
      : 'Not provided';
  }
  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
  checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
  private reset(): void {
    this.verificationFilter.set('all');
    this.shareStatusFilter.set('all');
    this.requestedClaimPage.set(1);
    this.epoch++;
    this.accessCheck = null;
    this.nextAccessCheck = 0;
    this.polling = false;
    this.nextSharePoll = 0;
    clearTimeout(this.copyResetTimer);
    this.copiedCode.set(false);
    this.port.clearSession?.();
    this.displayedPrescription.set(null);
    this.data.set({ prescriptions: [], shares: [], pharmacies: [] });
    this.code.set('');
    this.tokenInput.set('');
    this.modal.set(null);
    this.selected.set(null);
    this.reason.set('');
    this.acknowledged.set(false);
    this.error.set('');
    this.message.set('');
    this.busy.set(false);
    this.prescriptionId.set('');
    this.organizationId.set('');
    this.returnFocus = null;
    this.state.set('loading');
  }
  async load(): Promise<void> {
    if (!this.authorized() || this.busy()) return;
    const stamp = ++this.epoch;
    this.state.set('loading');
    this.displayedPrescription.set(null);
    this.error.set('');
    this.code.set('');
    try {
      const data = await this.port.load();
      if (!this.valid(stamp)) return;
      this.data.set(data);
      this.nextSharePoll = Date.now() + 6000;
      const requestedId = this.route.snapshot.queryParamMap?.get('prescriptionId');
      if (requestedId && data.prescriptions.some((p) => p.id === requestedId && canShare(p))) {
        this.prescriptionId.set(requestedId);
      }
      this.state.set('ready');
    } catch (error) {
      if (this.valid(stamp)) {
        this.state.set('error');
        if (this.denied(error)) this.fail('Access denied. Check your account and permissions.');
      }
    }
  }
  private denied(error: unknown): boolean {
    return error instanceof HttpErrorResponse && [401, 403].includes(error.status);
  }
  async viewPrescription(share: PrescriptionShare): Promise<void> {
    if (
      !this.authorized() ||
      this.audience !== 'Pharmacist' ||
      this.busy() ||
      this.status(share) !== 'confirmed'
    )
      return;
    this.displayedPrescription.set(null);
    await this.mutate(async () => {
      const prescription = await this.port.prescription(share.id);
      return () => {
        this.now.set(Date.now());
        if (this.status(share) === 'confirmed') {
          this.displayedPrescription.set({ shareId: share.id, prescription });
          this.nextAccessCheck = Date.now() + 5000;
        }
      };
    }, 'Unable to load the prescription. Reload to check current access.');
  }
  private async refreshOpenPrescription(): Promise<void> {
    const shown = this.displayedPrescription();
    if (!shown || this.accessCheck || this.busy() || !this.authorized()) return;
    const stamp = this.epoch;
    const ticket = {};
    this.accessCheck = ticket;
    this.nextAccessCheck = Date.now() + 5000;
    try {
      const share = await this.port.share(shown.shareId);
      if (!this.valid(stamp) || this.displayedPrescription() !== shown) return;
      this.now.set(Date.now());
      this.upsert(share);
      if (this.status(share) !== 'confirmed') {
        this.displayedPrescription.set(null);
        this.message.set(
          this.status(share) === 'revoked'
            ? 'Share revoked. Pharmacy access has ended.'
            : 'Prescription access has ended.',
        );
      }
    } catch (error) {
      if (this.valid(stamp) && this.displayedPrescription() === shown) {
        this.displayedPrescription.set(null);
        this.fail(
          this.denied(error)
            ? 'Access denied. Check your account and permissions.'
            : 'Unable to verify current access. Prescription cleared. Reload to try again.',
        );
      }
    } finally {
      if (this.accessCheck === ticket) this.accessCheck = null;
    }
  }
  private async pollShares(): Promise<void> {
    if (this.polling || this.busy() || !this.authorized() || this.audience !== 'Patient') return;
    const stamp = this.epoch;
    this.polling = true;
    this.nextSharePoll = Date.now() + 6000;
    try {
      const data = await this.port.load();
      if (!this.valid(stamp) || this.state() !== 'ready') return;
      this.data.set(data);
    } catch {
      // Keep current view during background polling; explicit Reload surfaces persistent errors.
    } finally {
      this.polling = false;
    }
  }
  async copyCode(): Promise<void> {
    const code = this.code();
    if (!code) return;
    try {
      await navigator.clipboard?.writeText(code);
      this.copiedCode.set(true);
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = setTimeout(() => this.copiedCode.set(false), 2000);
    } catch {
      // Clipboard API unavailable in this browser context.
    }
  }
  private valid(stamp: number): boolean {
    return (
      !this.destroyed &&
      this.authorized() &&
      stamp === this.epoch &&
      this.session === this.role.activeAccountId() + ':' + this.audience
    );
  }
  private fail(message: string): void {
    this.error.set(message);
    this.focusTarget.set('[role="alert"]');
  }
  private upsert(share: PrescriptionShare): void {
    this.data.update((data) => ({
      ...data,
      shares: [share, ...data.shares.filter((s) => s.id !== share.id)],
    }));
  }
  async create(event?: Event): Promise<void> {
    if (
      !this.authorized() ||
      this.audience !== 'Patient' ||
      this.busy() ||
      this.state() !== 'ready'
    )
      return;
    if (!this.data().prescriptions.some((p) => p.id === this.prescriptionId() && canShare(p))) {
      this.fail('Choose an active doctor-issued prescription.');
      return;
    }
    this.returnFocus = event?.currentTarget as HTMLElement | null;
    await this.mutate(async () => {
      const result = await this.port.create(this.prescriptionId());
      return () => {
        this.upsert(result.share);
        this.selected.set(result.share);
        this.code.set(result.claimToken);
        this.modal.set('code');
        this.focusTarget.set('#sharing-dialog-title');
      };
    }, 'Unable to create the share. Please try again.');
  }
  async claim(): Promise<void> {
    if (
      !this.authorized() ||
      this.audience !== 'Pharmacist' ||
      this.busy() ||
      this.state() !== 'ready'
    )
      return;
    this.attempted.set(true);
    if (
      !this.tokenInput().trim() ||
      this.tokenInput().trim().length > 256 ||
      !this.data().pharmacies.some((p) => p.id === this.organizationId())
    ) {
      this.fail('Enter a code of 1–256 characters and choose your active pharmacy membership.');
      return;
    }
    const token = this.tokenInput().trim();
    this.tokenInput.set('');
    await this.mutate(async () => {
      const share = await this.port.claim(token, this.organizationId());
      return () => {
        this.selected.set(share);
        this.upsert(share);
        this.requestedClaimPage.set(1);
        this.message.set(
          'Claim received. Waiting for the patient to verify your pharmacy identity and confirm access.',
        );
        this.attempted.set(false);
      };
    }, 'The code could not be claimed. It may be expired, revoked or already claimed. Check with the patient and try a new code.');
  }
  open(kind: 'confirm' | 'revoke', share: PrescriptionShare, event?: Event): void {
    if (
      !this.authorized() ||
      this.audience !== 'Patient' ||
      this.busy() ||
      !this.actionAllowed(kind, share)
    )
      return;
    this.returnFocus = event?.currentTarget as HTMLElement | null;
    this.selected.set(share);
    this.modal.set(kind);
    this.reason.set('');
    this.acknowledged.set(false);
    this.attempted.set(false);
    this.error.set('');
    this.focusTarget.set('#sharing-dialog-title');
  }
  actionAllowed(kind: 'confirm' | 'revoke', share: PrescriptionShare): boolean {
    return kind === 'confirm'
      ? this.status(share) === 'claimed' && !!share.identity
      : ['created', 'claimed', 'confirmed'].includes(this.status(share));
  }
  async submit(): Promise<void> {
    const selected = this.selected(),
      kind = this.modal();
    if (
      !selected ||
      !kind ||
      kind === 'code' ||
      !this.authorized() ||
      this.audience !== 'Patient' ||
      this.busy()
    )
      return;
    this.now.set(Date.now());
    this.attempted.set(true);
    if (!this.actionAllowed(kind, selected)) {
      this.fail('This share is no longer available for that action. Reload the list.');
      return;
    }
    if (kind === 'confirm' && !this.acknowledged()) {
      this.fail('Check the pharmacist and pharmacy identity, then tick the confirmation.');
      return;
    }
    if (kind === 'revoke' && (!this.reason().trim() || this.reason().trim().length > 1000)) {
      this.fail('Enter a reason of 1–1,000 characters.');
      return;
    }
    await this.mutate(async () => {
      const share =
        kind === 'confirm'
          ? await this.port.confirm(selected.id)
          : await this.port.revoke(selected.id, this.reason().trim());
      return () => {
        this.upsert(share);
        this.modal.set(null);
        this.selected.set(null);
        this.reason.set('');
        this.code.set('');
        this.message.set(
          kind === 'confirm'
            ? 'Access confirmed for this prescription only, for 24 hours from confirmation.'
            : 'Share revoked. Pharmacy access has ended.',
        );
      };
    }, 'Unable to update this share. Reload to check its current state before retrying.');
  }
  private async mutate(work: () => Promise<() => void>, failure: string): Promise<void> {
    const stamp = this.epoch;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const apply = await work();
      if (this.valid(stamp)) apply();
    } catch (error) {
      if (this.valid(stamp)) {
        if (this.denied(error)) this.displayedPrescription.set(null);
        this.fail(
          this.denied(error) ? 'Access denied. Check your account and permissions.' : failure,
        );
      }
    } finally {
      if (this.valid(stamp)) this.busy.set(false);
    }
  }
  close(): void {
    if (this.busy()) return;
    this.modal.set(null);
    this.code.set('');
    clearTimeout(this.copyResetTimer);
    this.copiedCode.set(false);
    this.selected.set(null);
    this.reason.set('');
    this.acknowledged.set(false);
    this.error.set('');
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    clearInterval(this.timer);
    clearTimeout(this.copyResetTimer);
    this.reset();
  }
}
