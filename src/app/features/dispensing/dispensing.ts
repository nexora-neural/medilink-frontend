import { AppButton } from '../../shared/components/button/button';
import { AppCard } from '../../shared/components/card/card';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { AppTabs } from '../../shared/components/tabs/tabs';
import { AppPagination } from '../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../shared/components/select/app-select';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEveryRender, ChangeDetectorRef, Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, startWith } from 'rxjs';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PrescriptionSharingApiService } from '../prescription-sharing/prescription-sharing-api.service';
import {
  DispensingApiService,
  DispensingHistoryEvent,
  DispensingInput,
} from './dispensing-api.service';
import { DispensingStore } from './dispensing.store';

type Page = 'prescription' | 'dispense' | 'confirm' | 'history' | 'reversal';
type LoadState = 'idle' | 'loading' | 'ready' | 'error' | 'denied';
type PendingWrite =
  | { kind: 'dispense'; key: string; payload: DispensingInput }
  | { kind: 'reverse'; key: string; eventId: string; reason: string };

import { ShortReferencePipe } from '../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-dispensing',
  imports: [ShortReferencePipe, DatePipe, FormsModule, AppButton, AppCard, PageHeader, AppTabs, AppPagination, AppSelect],
  providers: [DispensingApiService, DispensingStore, PrescriptionSharingApiService],
  templateUrl: './dispensing.html',
  styleUrl: './dispensing.scss',
})
export class Dispensing {
  readonly workflowTabs = [
    { id: 'shares', label: 'Prescription shares' },
    { id: 'history', label: 'Dispensing history' },
  ];
  readonly store = inject(DispensingStore);
  private readonly api = inject(DispensingApiService);
  private readonly role = inject(ActiveRoleService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  get selectedWorkflowTab(): string { return this.page === 'history' ? 'history' : 'shares'; }

  selectWorkflowTab(id: string): void {
    if (id === 'history') this.go('history');
    else void this.router.navigate(['/workspace/pharmacist/prescription-shares']);
  }

  page: Page = 'prescription';
  shareId: string | null = null;
  authorized = false;
  prescriptionState: LoadState = 'idle';
  historyState: LoadState = 'idle';
  history: DispensingHistoryEvent[] = [];
  historyPage = 1;
  historyPageSize = 10;
  historySearch = '';
  historyFilter = 'all';
  readonly historyFilterOptions: SelectOption[] = [
    { value: 'all', label: 'All events' },
    { value: 'recorded', label: 'Recorded' },
    { value: 'reversed', label: 'Reversed' },
    { value: 'reversal', label: 'Reversal events' },
  ];
  readonly historyPageSizes = [10, 20, 50];
  reversedIds = new Set<string>();
  selected: DispensingHistoryEvent | null = null;
  reason = '';
  busy = false;
  pending: PendingWrite | null = null;
  error = '';
  message = '';

  private account: string | null = null;
  private context = 0;
  private historyRequest = 0;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private focusHeading = false;

  get visibleHistory(): DispensingHistoryEvent[] {
    const query = this.historySearch.trim().toLowerCase();
    return [...this.history]
      .sort((left, right) => right.dispensed_at.localeCompare(left.dispensed_at))
      .filter((event) => {
        const type = event.reversal_of_id ? 'reversal' : this.reversedIds.has(event.id) ? 'reversed' : 'recorded';
        return (this.historyFilter === 'all' || type === this.historyFilter) &&
          (!query || `${event.prescription_reference} ${event.id} ${event.organization_id}`.toLowerCase().includes(query));
      });
  }

  get displayedHistory(): DispensingHistoryEvent[] {
    const start = (this.historyPage - 1) * this.historyPageSize;
    return this.visibleHistory.slice(start, start + this.historyPageSize);
  }

  get historyPages(): number { return Math.max(1, Math.ceil(this.visibleHistory.length / this.historyPageSize)); }

  setHistoryFilter(value: string): void {
    if (this.historyFilterOptions.some((option) => option.value === value)) this.historyFilter = value;
    this.historyPage = 1;
  }

  setHistoryPageSize(value: number): void {
    if (this.historyPageSizes.includes(value)) this.historyPageSize = value;
    this.historyPage = 1;
  }

  pageTitle(): string {
    if (!this.authorized) return 'Dispensing access denied';
    if (this.page === 'history') return 'Dispensing history';
    if (this.page === 'reversal') return this.selected ? 'Review reversal' : 'Select a dispensing event';
    if (!this.shareId) return 'Select a prescription share';
    if (this.prescriptionState === 'loading') return 'Loading prescription';
    if (this.prescriptionState === 'denied') return 'Prescription access unavailable';
    if (this.prescriptionState === 'error') return 'Unable to load prescription';
    if (this.page === 'confirm') return 'Review dispensing';
    if (this.page === 'dispense') return 'Record dispensing';
    return 'Prescription details';
  }

  constructor() {
    combineLatest([
      this.route.queryParamMap,
      this.route.fragment,
      this.role.workspaceChanges$.pipe(startWith(undefined)),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([params, fragment]) => {
        const account = this.pharmacistAccount();
        const shareId = params.get('shareId');
        const changed = account !== this.account || shareId !== this.shareId;
        if (changed) this.reset(account, shareId);

        const pages: Page[] = ['prescription', 'dispense', 'confirm', 'history', 'reversal'];
        const page = pages.find((candidate) => candidate === fragment) ?? 'prescription';
        if (page === 'confirm' && !this.store.payload() && this.pending?.kind !== 'dispense') {
          this.go('dispense', true);
          return;
        }

        const previous = this.page;
        this.page = page;
        if (page !== previous) {
          if (!this.pending) this.error = '';
          this.focusHeading = true;
        }
        if (page === 'history' && (changed || page !== previous)) {
          void this.loadHistory();
        } else if (
          ['prescription', 'dispense'].includes(page) &&
          (changed ||
            this.prescriptionState === 'idle' ||
            previous === 'history' ||
            previous === 'reversal')
        ) {
          void this.loadPrescription();
        }
        this.changeDetector.markForCheck();
      });

    afterEveryRender(() => {
      if (this.focusHeading) {
        this.focusHeading = false;
        this.element.nativeElement.querySelector<HTMLElement>('h1')?.focus();
      }
    });
  }

  ngOnDestroy(): void {
    ++this.context;
    clearTimeout(this.expiryTimer);
  }

  go(page: Page, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve',
      fragment: page === 'prescription' ? undefined : page,
      replaceUrl,
    });
  }

  async loadPrescription(): Promise<void> {
    if (!this.authorized || !this.shareId || this.prescriptionState === 'loading') return;
    const context = this.context;
    this.prescriptionState = 'loading';
    this.changeDetector.markForCheck();
    try {
      const details = await this.api.prescription(this.shareId);
      if (!this.isCurrent(context)) return;
      this.store.setPrescription(details);
      this.prescriptionState = details ? 'ready' : 'denied';
      clearTimeout(this.expiryTimer);
      if (details) {
        this.expiryTimer = setTimeout(
          () => {
            if (this.isCurrent(context)) {
              this.hidePrescription();
              this.changeDetector.markForCheck();
            }
          },
          Math.max(0, Date.parse(details.expiresAt) - Date.now()),
        );
      }
    } catch (error) {
      if (!this.isCurrent(context)) return;
      if (this.denied(error)) {
        this.hidePrescription();
      } else {
        this.store.setPrescription(null);
        this.prescriptionState = 'error';
      }
    } finally {
      if (this.isCurrent(context)) this.changeDetector.markForCheck();
    }
  }

  async loadHistory(refresh = false): Promise<void> {
    if (!this.authorized || (!refresh && this.historyState === 'loading')) return;
    const context = this.context;
    const request = ++this.historyRequest;
    const isCurrent = () => this.isCurrent(context) && request === this.historyRequest;
    this.historyState = 'loading';
    this.changeDetector.markForCheck();
    try {
      const history = await this.api.history();
      if (!isCurrent()) return;
      this.history = history;
      this.historyPage = 1;
      this.reversedIds = new Set(history.flatMap((event) => event.reversal_of_id ?? []));
      this.historyState = 'ready';
    } catch (error) {
      if (!isCurrent()) return;
      this.history = [];
      this.reversedIds.clear();
      this.historyState = this.denied(error) ? 'denied' : 'error';
    } finally {
      if (isCurrent()) this.changeDetector.markForCheck();
    }
  }

  review(): void {
    if (this.pending || this.prescriptionState !== 'ready') return;
    this.message = '';
    this.error = this.store.validate();
    if (!this.error) this.go('confirm');
  }

  async save(): Promise<void> {
    if (this.pending || !this.authorized || this.page !== 'confirm') return;
    const payload = this.store.payload();
    if (!payload) {
      this.error = this.store.validate();
      return;
    }
    this.pending = { kind: 'dispense', key: crypto.randomUUID(), payload };
    await this.submitPending();
  }

  selectReversal(event: DispensingHistoryEvent): void {
    if (this.pending || this.historyState !== 'ready' || !this.canReverse(event)) return;
    this.selected = event;
    this.reason = '';
    this.message = '';
    this.go('reversal');
  }

  canReverse(event: DispensingHistoryEvent): boolean {
    return !event.reversal_of_id && !this.reversedIds.has(event.id);
  }

  async reverse(): Promise<void> {
    if (this.pending || !this.authorized || this.page !== 'reversal' || !this.selected) return;
    const reason = this.reason.trim();
    if (!reason || reason.length > 1000) {
      this.error = 'Enter a reversal reason of 1–1,000 characters.';
      return;
    }
    this.pending = { kind: 'reverse', key: crypto.randomUUID(), eventId: this.selected.id, reason };
    await this.submitPending();
  }

  async submitPending(): Promise<void> {
    const write = this.pending;
    if (!write || this.busy || !this.authorized) return;
    const context = this.context;
    this.busy = true;
    this.error = '';
    this.message = '';
    try {
      if (write.kind === 'dispense') {
        const bytes = new TextEncoder().encode(JSON.stringify([this.account, write.payload]));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        if (!this.isCurrent(context)) return;
        const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
        const storageKey = 'ml188-pending-dispense:' + fingerprint;
        write.key = this.rememberDispensingKey(storageKey, write.key);
        await this.api.dispense(write.payload, write.key);
        this.forgetDispensingKey(storageKey, write.key);
      } else {
        await this.api.reverse(write.eventId, write.reason, write.key);
      }
      if (!this.isCurrent(context)) return;
      this.pending = null;
      this.store.clearDraft();
      this.selected = null;
      this.reason = '';
      this.message = write.kind === 'dispense' ? 'Dispensing recorded.' : 'Reversal recorded.';
      if (this.page === 'history') {
        void this.loadHistory(true);
      } else {
        this.go('history', true);
      }
    } catch (error) {
      if (this.isCurrent(context)) this.handleWriteError(error, write);
    } finally {
      if (this.isCurrent(context)) {
        this.busy = false;
        this.changeDetector.markForCheck();
      }
    }
  }

  private rememberDispensingKey(storageKey: string, key: string): string {
    // Store the request fingerprint and key for tab reloads.
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) return saved;
      sessionStorage.setItem(storageKey, key);
    } catch {
      // In-page retries still use the key held by the pending write.
    }
    return key;
  }

  private forgetDispensingKey(storageKey: string, key: string): void {
    try {
      if (sessionStorage.getItem(storageKey) === key) sessionStorage.removeItem(storageKey);
    } catch {
      // The API has already confirmed the save.
    }
  }

  private handleWriteError(error: unknown, write: PendingWrite): void {
    if (
      !(error instanceof HttpErrorResponse) ||
      error.status === 0 ||
      error.status >= 500 ||
      [408, 429].includes(error.status)
    ) {
      this.error =
        'The save could not be confirmed. Retry the same request when the service is available.';
      return;
    }
    this.pending = null;
    if (this.denied(error)) {
      if (write.kind === 'dispense') this.hidePrescription();
      this.error =
        'Access denied. Check the current share or pharmacy membership and review history before trying again.';
      return;
    }
    if (error.status === 409 && write.kind === 'reverse') {
      this.selected = null;
      this.reason = '';
      this.go('history', true);
      return;
    }
    if (error.status === 409 && write.kind === 'dispense') {
      void this.loadPrescription();
    }
    this.error =
      error.error?.code === 'QUANTITY_EXCEEDED'
        ? 'The quantity exceeds the current remaining amount. Go back and review the updated quantities.'
        : 'The request was declined. Check the latest prescription or history before trying again.';
  }

  private denied(error: unknown): boolean {
    return error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status);
  }

  private pharmacistAccount(): string | null {
    return this.role.activeRole() === 'Pharmacist' && this.role.roles().includes('Pharmacist')
      ? this.role.activeAccountId()
      : null;
  }

  private isCurrent(context: number): boolean {
    return this.context === context && this.account === this.pharmacistAccount();
  }

  private hidePrescription(): void {
    clearTimeout(this.expiryTimer);
    this.store.setPrescription(null);
    this.store.clearDraft();
    this.prescriptionState = 'denied';
  }

  private reset(account: string | null, shareId: string | null): void {
    ++this.context;
    clearTimeout(this.expiryTimer);
    this.account = account;
    this.authorized = !!account;
    this.shareId = shareId;
    this.store.setPrescription(null);
    this.store.clearDraft();
    this.history = [];
    this.reversedIds = new Set();
    this.prescriptionState = 'idle';
    this.historyState = 'idle';
    this.selected = null;
    this.reason = '';
    this.pending = null;
    this.busy = false;
    this.error = '';
    this.message = '';
  }
}
