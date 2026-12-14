import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UiState } from '../../../shared/components/ui-state/ui-state';
import { ActiveRoleService } from '../../../core/context/active-role.service';
import { AccountSupportApiService, SupportAccountStatus } from '../account-support-api.service';
import { HttpErrorResponse } from '@angular/common/http';

type AccountStatus = SupportAccountStatus;

interface SupportAccount {
  id: string;
  name: string;
  email: string;
  status: AccountStatus;
}

import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { AppCard } from '../../../shared/components/card/card';
import { AppPagination } from '../../../shared/components/pagination/app-pagination';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
import { AppBadge } from '../../../shared/components/badge/badge';
import { AppSelect, SelectOption } from '../../../shared/components/select/app-select';
import { referenceSearchTerm } from '../../../shared/utils/search-text';
@Component({
  selector: 'app-account-support',
  standalone: true,
  imports: [ShortReferencePipe, ReactiveFormsModule, UiState, A11yModule, AppButton, AppBadge, PageHeader, AppCard, AppPagination, AppSelect],
  templateUrl: './account-support.html',
  styleUrl: './account-support.scss',
})
export class AccountSupport implements OnInit {
  private readonly api = inject(AccountSupportApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly roles = inject(ActiveRoleService);

  readonly workspaceLabel = computed(() =>
    this.roles.activeRole() === 'Super Admin' ? 'SUPER ADMIN WORKSPACE' : 'ADMIN WORKSPACE',
  );

  displayRole(role: string): string {
    return role.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  private timer: ReturnType<typeof setTimeout> | undefined;
  private requestVersion = 0;
  private destroyed = false;

  readonly totalAccounts = signal(0);
  readonly currentPage = signal(1);
  readonly pageSize = 20;
  readonly selectedStatus = signal<AccountStatus | ''>('');
  readonly statusOptions: SelectOption[] = [
    { value: '', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'pending', label: 'Pending' },
    { value: 'suspended', label: 'Suspended' },
    { value: 'disabled', label: 'Disabled' },
  ];
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalAccounts() / this.pageSize));
  }
  readonly searched = signal(false);
  readonly inputQuery = signal('');

  readonly searchControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(100)],
  });

  readonly reasonControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(1000)],
  });

  readonly accounts = signal<SupportAccount[]>([]);
  readonly query = signal('');
  readonly loading = signal(false);
  readonly searchError = signal('');
  readonly message = signal('');
  readonly pendingAccount = signal<SupportAccount | null>(null);
  readonly saving = signal(false);
  readonly actionError = signal('');

  readonly filteredAccounts = computed(() => this.accounts());

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      clearTimeout(this.timer);

      if (this.saving() || this.pendingAccount()) {
        return;
      }

      const searchValue = value.trim();

      this.inputQuery.set(searchValue);

      this.requestVersion++;
      this.loading.set(false);
      this.searchError.set('');
      this.currentPage.set(1);

      if (this.searchControl.invalid) {
        this.accounts.set([]);
        this.totalAccounts.set(0);
        this.searched.set(false);
        return;
      }

      if (searchValue.length < 3) {
        this.query.set('');
        void this.search();

        return;
      }

      this.accounts.set([]);
      this.totalAccounts.set(0);
      this.searched.set(false);

      this.timer = setTimeout(() => {
        void this.search();
      }, 300);
    });

    this.destroyRef.onDestroy(() => {
      clearTimeout(this.timer);
      this.destroyed = true;
      this.requestVersion++;
    });

    void this.search();
  }

  async search(page = 1): Promise<void> {
    this.searchControl.markAsTouched();

    if (this.searchControl.invalid || this.saving() || this.pendingAccount() || this.destroyed) {
      return;
    }

    clearTimeout(this.timer);

    const searchValue = this.searchControl.value.trim();

    if (page === 1) {
      this.inputQuery.set(searchValue);

      this.query.set(searchValue.length >= 3 ? referenceSearchTerm(searchValue, 'USR') : '');
    }

    const version = ++this.requestVersion;

    this.loading.set(true);
    this.searchError.set('');
    this.message.set('');
    this.accounts.set([]);
    this.totalAccounts.set(0);
    this.currentPage.set(page);

    try {
      const accounts = await this.loadAccounts(version);

      if (version !== this.requestVersion || this.destroyed) {
        return;
      }

      this.accounts.set(accounts);
    } catch {
      if (version === this.requestVersion && !this.destroyed) {
        this.searchError.set('Accounts could not be loaded. Please try again.');
      }
    } finally {
      if (version === this.requestVersion && !this.destroyed) {
        this.loading.set(false);
      }
    }
  }

  protected async loadAccounts(version = this.requestVersion): Promise<SupportAccount[]> {
    const status = this.selectedStatus();
    const result = status
      ? await this.api.searchUsers(this.query(), this.currentPage(), status)
      : await this.api.searchUsers(this.query(), this.currentPage());

    if (version !== this.requestVersion || this.destroyed) {
      return [];
    }

    this.totalAccounts.set(result.total);
    this.searched.set(true);

    return result.items.map((user) => ({
      id: user.id,
      name: user.display_name,
      email: user.email ?? 'Email not provided',
      status: user.status,
    }));
  }

  onStatusChange(value: string): void {
    if (this.saving() || this.pendingAccount()) return;
    this.selectedStatus.set(
      this.statusOptions.some((option) => option.value === value)
        ? (value as AccountStatus | '')
        : '',
    );
    this.currentPage.set(1);
    void this.search(1);
  }

  clearFilters(): void {
    if (this.saving() || this.pendingAccount()) return;
    const hasQuery = !!this.searchControl.value;
    this.selectedStatus.set('');
    if (hasQuery) this.searchControl.setValue('');
    else void this.search(1);
  }

  statusAction(status: AccountStatus): 'suspended' | 'active' | null {
    switch (status) {
      case 'active':
        return 'suspended';

      case 'suspended':
        return 'active';

      default:
        return null;
    }
  }

  requestChange(account: SupportAccount): void {
    if (
      this.loading() ||
      this.saving() ||
      this.pendingAccount() !== null ||
      this.statusAction(account.status) === null
    ) {
      return;
    }

    clearTimeout(this.timer);

    this.reasonControl.reset('');
    this.actionError.set('');
    this.message.set('');
    this.pendingAccount.set(account);
  }

  cancelChange(): void {
    if (this.saving()) return;

    this.pendingAccount.set(null);
    this.reasonControl.reset('');
    this.actionError.set('');
  }

  async confirmChange(): Promise<void> {
    const account = this.pendingAccount();

    if (!account || this.saving()) return;

    this.reasonControl.markAsTouched();

    const reason = this.reasonControl.value.trim();

    if (this.reasonControl.invalid || !reason) {
      this.reasonControl.setErrors({
        invalidReason: true,
      });
      return;
    }

    if (reason.includes('\0')) {
      this.actionError.set('The reason contains an invalid character.');
      return;
    }

    const status = this.statusAction(account.status);

    if (status === null) {
      this.actionError.set(
        'Only active accounts can be suspended and suspended accounts can be reactivated. Cancel and search again.',
      );
      return;
    }

    this.saving.set(true);
    this.actionError.set('');
    this.message.set('');

    try {
      const updated = await this.api.updateStatus(account.id, status, reason);

      if (!updated || updated.id !== account.id || updated.status !== status) {
        this.actionError.set(
          'The result could not be confirmed. Cancel and search again to check the account status before retrying.',
        );
        return;
      }

      const leavesActiveFilter = !!this.selectedStatus() && this.selectedStatus() !== updated.status;
      this.accounts.update((accounts) =>
        accounts.flatMap((item) => {
          if (item.id !== updated.id) return [item];
          if (leavesActiveFilter) return [];
          return [{
            ...item,
            name: updated.display_name,
            email: updated.email ?? 'Email not provided',
            status: updated.status,
          }];
        }),
      );
      if (leavesActiveFilter) {
        this.totalAccounts.update((total) => Math.max(0, total - 1));
      }

      this.pendingAccount.set(null);
      this.reasonControl.reset('');

      this.message.set(`Account status saved: ${updated.display_name} is now ${updated.status}.`);
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse) {
        const response = error.error;

        const backendMessage =
          response && typeof response.message === 'string' ? response.message : '';

        switch (error.status) {
          case 401:
            this.actionError.set('Your session has expired. Sign in again.');
            break;

          case 403:
            this.actionError.set(
              backendMessage || 'You do not have permission to change this account.',
            );
            break;

          case 404:
            this.actionError.set('This account is no longer available. Cancel and search again.');
            break;

          case 409:
            this.actionError.set(
              backendMessage || 'The account has changed. Cancel and search again.',
            );
            break;

          case 422:
            this.actionError.set('Check the reason and try again.');
            break;

          case 429:
            this.actionError.set('Too many requests. Wait a moment before trying again.');
            break;

          default:
            this.actionError.set(
              'The result could not be confirmed. Cancel and search again to check the account status before retrying.',
            );
        }
      } else {
        this.actionError.set(
          'The result could not be confirmed. Cancel and search again to check the account status before retrying.',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
