import { Component, computed, inject, signal, DestroyRef, OnInit } from '@angular/core';

import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

import { ActiveRoleService } from '../../../core/context/active-role.service';
import { UiState } from '../../../shared/components/ui-state/ui-state';
import { A11yModule } from '@angular/cdk/a11y';

import { AccountSupportApiService, SupportAccountStatus } from '../account-support-api.service';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';

interface AdminAccount {
  id: string;
  name: string;
  email: string;
  status: SupportAccountStatus;
  isAdmin: boolean | null;
}

import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { AppBadge } from '../../../shared/components/badge/badge';
import { AppCard } from '../../../shared/components/card/card';
import { AppPagination } from '../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
import { shortReference } from '../../../shared/utils/short-reference';
import { matchesAllSearchTerms, referenceSearchTerm } from '../../../shared/utils/search-text';
@Component({
  selector: 'app-admin-accounts',
  standalone: true,
  imports: [ShortReferencePipe, ReactiveFormsModule, UiState, A11yModule, AppButton, PageHeader, AppBadge, AppCard, AppPagination, AppSelect],
  templateUrl: './admin-accounts.html',
  styleUrl: './admin-accounts.scss',
})
export class AdminAccounts implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly roleContext = inject(ActiveRoleService);
  private readonly api = inject(AccountSupportApiService);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private requestVersion = 0;
  private summaryVersion = 0;
  private destroyed = false;

  readonly inputQuery = signal('');
  readonly suggestionsOpen = signal(false);
  readonly selectedId = signal<string | null>(null);

  readonly summaryAccounts = signal<AdminAccount[]>([]);
  readonly summaryLoaded = signal(false);
  readonly summaryLoading = signal(false);
  readonly summaryError = signal('');

  readonly totalAdmins = computed(
    () => this.summaryAccounts().filter((account) => account.isAdmin === true).length,
  );

  readonly activeAdmins = computed(
    () =>
      this.summaryAccounts().filter(
        (account) => account.isAdmin === true && account.status === 'active',
      ).length,
  );

  private readonly revokedAccountIds = signal<string[]>([]);

  readonly revokedAdmins = computed(() => this.revokedAccountIds().length);

  readonly adminAccounts = computed(() =>
    this.summaryAccounts().filter((account) => account.isAdmin === true),
  );

  readonly currentPage = signal(1);
  readonly totalAccounts = signal(0);
  readonly pageSize = 20;
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalAccounts() / this.pageSize));
  }
  readonly searched = signal(false);

  readonly canManage = computed(() => this.roleContext.activeRole() === 'Super Admin');

  readonly searchControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(100)],
  });

  readonly reasonControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(1000)],
  });

  readonly accounts = signal<AdminAccount[]>([]);
  readonly query = signal('');
  readonly selectedStatus = signal<SupportAccountStatus | ''>('');
  readonly statusOptions: SelectOption[] = [
    { value: '', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'pending', label: 'Pending' },
    { value: 'suspended', label: 'Suspended' },
    { value: 'disabled', label: 'Disabled' },
  ];
  readonly loading = signal(false);
  readonly searchError = signal('');
  readonly message = signal('');

  readonly pendingAccount = signal<AdminAccount | null>(null);

  readonly pendingAction = signal<'appoint' | 'revoke' | null>(null);

  readonly saving = signal(false);
  readonly actionError = signal('');

  // Filter accounts by name, email or account ID.

  readonly filteredAccounts = computed(() => {
    const searchValue = this.inputQuery().trim().toLowerCase();
    const status = this.selectedStatus();

    return this.accounts().filter((account) => {
      const matchesStatus = !status || account.status === status;
      const matchesSearch =
        searchValue.length < 3 || matchesAllSearchTerms(searchValue, [
          account.name,
          account.email,
          account.id,
          shortReference(account.id, 'USR'),
        ]);
      const defaultList = searchValue.length < 3 && !status;

      return matchesStatus && matchesSearch && (!defaultList || account.isAdmin === true);
    });
  });

  // Initialize automatic live search.

  ngOnInit(): void {
    this.searchControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      clearTimeout(this.timer);

      if (!this.canManage() || this.saving() || this.pendingAccount()) {
        return;
      }

      const searchValue = value.trim();

      this.inputQuery.set(searchValue);
      this.selectedId.set(null);
      this.suggestionsOpen.set(false);

      this.requestVersion++;
      this.loading.set(false);
      this.searchError.set('');
      this.currentPage.set(1);

      if (this.searchControl.invalid) {
        return;
      }

      if (searchValue.length < 3) {
        this.query.set('');

        if (this.selectedStatus()) {
          if (searchValue) {
            this.timer = setTimeout(() => void this.search(), 300);
          } else {
            void this.search();
          }
          return;
        }

        if (this.summaryLoaded()) {
          const admins = this.adminAccounts();

          this.accounts.set(admins);
          this.totalAccounts.set(admins.length);
          this.searched.set(true);
        } else {
          void this.search();
        }

        return;
      }

      this.accounts.set([]);
      this.totalAccounts.set(0);

      this.timer = setTimeout(() => {
        void this.search();
      }, 300);
    });

    this.destroyRef.onDestroy(() => {
      clearTimeout(this.timer);

      this.destroyed = true;
      this.requestVersion++;
      this.summaryVersion++;
    });

    this.inputQuery.set(this.searchControl.value.trim());

    if (this.canManage()) {
      void this.search();
    }
  }

  onStatusChange(value: string): void {
    if (this.saving() || this.pendingAccount()) return;
    this.selectedStatus.set(
      this.statusOptions.some((option) => option.value === value)
        ? (value as SupportAccountStatus | '')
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

  // Load all accounts for the summary cards.

  async loadSummaryAccounts(): Promise<void> {
    if (!this.canManage() || this.destroyed) {
      return;
    }

    const version = ++this.summaryVersion;

    this.summaryLoading.set(true);
    this.summaryLoaded.set(false);
    this.summaryError.set('');

    try {
      const allAccounts = new Map<string, AdminAccount>();

      let page = 1;
      let received = 0;
      let total = 0;

      do {
        const result = await this.api.searchUsers('', page);

        if (version !== this.summaryVersion || this.destroyed || !this.canManage()) {
          return;
        }

        total = result.total;

        if (result.items.length === 0) {
          if (received < total) {
            throw new Error('Incomplete account results.');
          }

          break;
        }

        const previousSize = allAccounts.size;

        for (const user of result.items) {
          allAccounts.set(user.id, {
            id: user.id,
            name: user.display_name,
            email: user.email ?? 'Email not provided',
            status: user.status,
            isAdmin: typeof user.is_admin === 'boolean' ? user.is_admin : null,
          });
        }

        if (allAccounts.size === previousSize) {
          throw new Error('Repeated account page.');
        }

        received += result.items.length;
        page++;
      } while (received < total);

      if (version !== this.summaryVersion || this.destroyed || !this.canManage()) {
        return;
      }

      if (allAccounts.size < total) {
        throw new Error('Incomplete account results.');
      }

      this.summaryAccounts.set(Array.from(allAccounts.values()));

      this.summaryLoaded.set(true);
    } catch {
      if (version === this.summaryVersion) {
        this.summaryAccounts.set([]);
        this.summaryLoaded.set(false);

        this.summaryError.set('Admin summary could not be loaded. Please try again.');
      }
    } finally {
      if (version === this.summaryVersion) {
        this.summaryLoading.set(false);
      }
    }
  }

  selectSuggestion(account: AdminAccount): void {
    if (this.loading() || this.saving() || this.pendingAccount()) {
      return;
    }

    this.selectedId.set(account.id);
    this.suggestionsOpen.set(false);
  }

  // Updated automatic and manual search method.

  async search(page = 1): Promise<void> {
    const searchValue = this.searchControl.value.trim();

    if (
      !this.canManage() ||
      this.destroyed ||
      this.searchControl.invalid ||
      this.saving() ||
      this.pendingAccount()
    ) {
      return;
    }

    clearTimeout(this.timer);

    this.searchControl.markAsTouched();
    this.inputQuery.set(searchValue);

    const version = ++this.requestVersion;
    const effectiveQuery = searchValue.length >= 3 ? searchValue : '';
    const status = this.selectedStatus();

    this.selectedId.set(null);
    this.suggestionsOpen.set(false);
    this.loading.set(true);
    this.searchError.set('');
    this.message.set('');

    this.accounts.set([]);
    this.totalAccounts.set(0);

    this.query.set(referenceSearchTerm(effectiveQuery, 'USR'));
    this.currentPage.set(effectiveQuery || status ? page : 1);

    try {
      if (!this.summaryLoaded()) {
        await this.loadSummaryAccounts();
      }

      if (version !== this.requestVersion || this.destroyed || !this.canManage()) {
        return;
      }

      if (!effectiveQuery && !status) {
        if (!this.summaryLoaded()) {
          throw new Error('Admin accounts unavailable.');
        }

        const admins = this.adminAccounts();

        this.accounts.set(admins);
        this.totalAccounts.set(admins.length);
        this.currentPage.set(1);
        this.searched.set(true);

        return;
      }

      const accounts = await this.loadAccounts(version);

      if (version !== this.requestVersion || this.destroyed || !this.canManage()) {
        return;
      }

      this.accounts.set(accounts);
      this.searched.set(true);
    } catch {
      if (version === this.requestVersion) {
        this.searchError.set('Accounts could not be loaded. Please try again.');
      }
    } finally {
      if (version === this.requestVersion) {
        this.loading.set(false);
      }
    }
  }

  // Load matching accounts from the existing API.

  protected async loadAccounts(version = this.requestVersion): Promise<AdminAccount[]> {
    const status = this.selectedStatus();
    const result = status
      ? await this.api.searchUsers(this.query(), this.currentPage(), status)
      : await this.api.searchUsers(this.query(), this.currentPage());

    if (version !== this.requestVersion || this.destroyed || !this.canManage()) {
      return [];
    }

    this.totalAccounts.set(result.total);

    return result.items.map((user) => ({
      id: user.id,
      name: user.display_name,
      email: user.email ?? 'Email not provided',
      status: user.status,
      isAdmin: typeof user.is_admin === 'boolean' ? user.is_admin : null,
    }));
  }

  // Validate whether Admin access can be changed.

  canChange(account: AdminAccount, action: 'appoint' | 'revoke'): boolean {
    return action === 'revoke'
      ? account.isAdmin === true
      : account.isAdmin === false && account.status === 'active';
  }

  // Open the confirmation popup.

  requestChange(account: AdminAccount, action: 'appoint' | 'revoke' = 'appoint'): void {
    if (
      !this.canManage() ||
      this.loading() ||
      this.saving() ||
      this.pendingAccount() ||
      !this.canChange(account, action)
    ) {
      return;
    }

    clearTimeout(this.timer);

    this.reasonControl.reset('');
    this.actionError.set('');
    this.message.set('');

    this.pendingAction.set(action);
    this.pendingAccount.set(account);
    this.suggestionsOpen.set(false);
  }

  // Close the confirmation popup.

  cancelChange(): void {
    if (this.saving()) {
      return;
    }

    this.pendingAccount.set(null);
    this.pendingAction.set(null);
    this.reasonControl.reset('');
    this.actionError.set('');
  }

  // Confirm Admin appointment or revocation.

  async confirmChange(): Promise<void> {
    const account = this.pendingAccount();
    const action = this.pendingAction();

    if (!this.canManage() || !account || !action || this.saving()) {
      return;
    }

    const current = this.accounts().find((item) => item.id === account.id);

    if (!current || !this.canChange(current, action)) {
      this.actionError.set('The account role or status has changed. Cancel and search again.');

      return;
    }

    this.reasonControl.markAsTouched();

    const reason = this.reasonControl.value.trim();

    if (this.reasonControl.invalid || !reason) {
      this.reasonControl.setErrors({
        required: true,
      });

      return;
    }

    if (reason.includes('\0')) {
      this.actionError.set('The reason contains an invalid character.');

      return;
    }

    this.saving.set(true);
    this.actionError.set('');
    this.message.set('');

    try {
      const result =
        action === 'appoint'
          ? await this.api.appointAdmin(account.id, reason)
          : await this.api.revokeAdmin(account.id, reason);

      const expectedStatus = action === 'appoint' ? 'active' : 'revoked';

      if (result.id !== account.id || result.status !== expectedStatus) {
        this.actionError.set(
          'The result could not be confirmed. Check the account role before retrying.',
        );

        return;
      }

      // Update confirmed revocations for this page session.

      if (action === 'revoke') {
        this.revokedAccountIds.update((ids) =>
          ids.includes(account.id) ? ids : [...ids, account.id],
        );
      } else {
        this.revokedAccountIds.update((ids) => ids.filter((id) => id !== account.id));
      }

      // Display the success message.

      this.message.set(
        action === 'appoint'
          ? `Admin appointment saved for ${account.name}.`
          : `Admin access revoked for ${account.name}.`,
      );

      // Close the confirmation popup.

      this.pendingAccount.set(null);
      this.pendingAction.set(null);
      this.reasonControl.reset('');
      this.selectedId.set(null);

      this.accounts.set([]);
      this.totalAccounts.set(0);
      this.searchError.set('');

      try {
        // Refresh summary cards and account list.

        await this.loadSummaryAccounts();

        if (!this.summaryLoaded()) {
          throw new Error('Admin summary could not be refreshed.');
        }

        if (this.destroyed || !this.canManage()) {
          return;
        }

        if (!this.query()) {
          if (!this.summaryLoaded()) {
            throw new Error('Admin summary unavailable.');
          }

          const admins = this.adminAccounts();

          this.accounts.set(admins);
          this.totalAccounts.set(admins.length);
          this.currentPage.set(1);
        } else {
          const accounts = await this.loadAccounts();

          this.accounts.set(accounts);
        }

        this.searched.set(true);
      } catch {
        this.searchError.set(
          'The change was saved, but account roles could not be refreshed. Search again to see the current state.',
        );
      }
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse) {
        const backendMessage =
          error.error && typeof error.error.message === 'string' ? error.error.message : '';

        switch (error.status) {
          case 401:
            this.actionError.set('Your session has expired. Sign in again.');
            break;

          case 403:
            this.actionError.set(
              backendMessage || 'Only a Super Admin signed in with MFA can perform this action.',
            );
            break;

          case 404:
            this.actionError.set('This account is no longer available.');
            break;

          case 409:
            this.actionError.set(backendMessage || 'The account is not eligible for this action.');
            break;

          case 422:
            this.actionError.set('Check the reason and try again.');
            break;

          case 429:
            this.actionError.set('Too many requests. Wait before trying again.');
            break;

          default:
            this.actionError.set(
              'The result could not be confirmed. Check the account role before retrying.',
            );
        }
      } else {
        this.actionError.set(
          'The result could not be confirmed. Check the account role before retrying.',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
