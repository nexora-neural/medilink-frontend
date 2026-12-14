import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSupportApiService, SupportUser } from '../account-support-api.service';
import { AccountSupport } from './account-support';

describe('AccountSupport API integration', () => {
  let component: AccountSupport;
  let fixture: ComponentFixture<AccountSupport>;

  const user: SupportUser = {
    id: 'test-user-001',
    display_name: 'Sample Patient',
    email: 'patient@example.com',
    phone: null,
    status: 'active',
    is_admin: false,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
  };

  let api: {
    searchUsers: ReturnType<typeof vi.fn<AccountSupportApiService['searchUsers']>>;
    updateStatus: ReturnType<typeof vi.fn<AccountSupportApiService['updateStatus']>>;
  };

  beforeEach(async () => {
    api = {
      searchUsers: vi.fn<AccountSupportApiService['searchUsers']>(),
      updateStatus: vi.fn<AccountSupportApiService['updateStatus']>(),
    };

    api.searchUsers.mockResolvedValue({
      items: [{ ...user }],
      page: 1,
      page_size: 20,
      total: 1,
    });

    await TestBed.configureTestingModule({
      imports: [AccountSupport],
      providers: [
        {
          provide: AccountSupportApiService,
          useValue: api,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountSupport);
    component = fixture.componentInstance;

    fixture.detectChanges();

    await fixture.whenStable();

    await vi.waitFor(() => {
      expect(component.loading()).toBe(false);
      expect(component.searched()).toBe(true);
    });

    fixture.detectChanges();

    api.searchUsers.mockClear();
  });

  it('loads default accounts when the page opens', () => {
    expect(component.accounts()).toHaveLength(1);
    expect(component.totalAccounts()).toBe(1);
    expect(component.currentPage()).toBe(1);
    expect(component.query()).toBe('');
    expect(component.searched()).toBe(true);
    expect(component.loading()).toBe(false);

    expect(fixture.nativeElement.textContent).toContain('Sample Patient');
  });

  it('sends a trimmed query and displays backend results', async () => {
    component.searchControl.setValue('  Sample  ');

    await component.search();
    fixture.detectChanges();

    expect(api.searchUsers).toHaveBeenCalledWith('Sample', 1);
    expect(component.totalAccounts()).toBe(1);

    expect(fixture.nativeElement.textContent).toContain('Sample Patient');

    expect(fixture.nativeElement.querySelectorAll('.account-card').length).toBe(1);
  });

  it('uses the submitted query when loading another page', async () => {
    component.searchControl.setValue('Sample');

    await component.search();

    component.searchControl.setValue('Unsubmitted edit');

    await component.search(2);

    expect(api.searchUsers).toHaveBeenLastCalledWith('Sample', 2);
  });

  it('shows an empty state for an empty API response', async () => {
    api.searchUsers.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 20,
      total: 0,
    });

    await component.search();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No accounts found');

    expect(component.accounts()).toEqual([]);
  });

  it('clears stale results on search failure and can retry', async () => {
    await component.search();

    api.searchUsers.mockRejectedValueOnce(new Error('Unavailable'));

    await component.search();
    fixture.detectChanges();

    expect(component.accounts()).toEqual([]);

    expect(fixture.nativeElement.textContent).toContain('Unable to load accounts');

    await component.search();

    expect(component.searchError()).toBe('');
    expect(component.accounts()).toHaveLength(1);
  });

  it('does not call the API for an invalid search', async () => {
    component.searchControl.setValue('a'.repeat(101));

    await component.search();

    expect(component.searchControl.invalid).toBe(true);
    expect(api.searchUsers).not.toHaveBeenCalled();
  });

  it('does not save when confirmation is cancelled', async () => {
    await component.search();

    component.requestChange(component.accounts()[0]);
    component.cancelChange();

    await component.confirmChange();

    expect(api.updateStatus).not.toHaveBeenCalled();
    expect(component.pendingAccount()).toBeNull();
    expect(component.accounts()[0].status).toBe('active');
  });

  it('requires a nonblank reason', async () => {
    await component.search();

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('   ');

    await component.confirmChange();

    expect(api.updateStatus).not.toHaveBeenCalled();
    expect(component.reasonControl.invalid).toBe(true);
  });

  it('suspends and reactivates using confirmed API responses', async () => {
    await component.search();

    api.updateStatus.mockResolvedValueOnce({
      ...user,
      status: 'suspended',
    });

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('  Review required  ');

    await component.confirmChange();

    expect(api.updateStatus).toHaveBeenLastCalledWith(user.id, 'suspended', 'Review required');

    expect(component.accounts()[0].status).toBe('suspended');
    expect(component.pendingAccount()).toBeNull();

    api.updateStatus.mockResolvedValueOnce({
      ...user,
      status: 'active',
    });

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Review complete');

    await component.confirmChange();

    expect(api.updateStatus).toHaveBeenLastCalledWith(user.id, 'active', 'Review complete');

    expect(component.accounts()[0].status).toBe('active');
  });

  it('shows permission denial without changing account status', async () => {
    await component.search();

    api.updateStatus.mockRejectedValue(
      new HttpErrorResponse({
        status: 403,
        error: {
          message: 'Delegated Admins cannot modify privileged accounts.',
        },
      }),
    );

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Permission test');

    await component.confirmChange();

    fixture.detectChanges();

    expect(component.accounts()[0].status).toBe('active');
    expect(component.message()).toBe('');

    expect(fixture.nativeElement.textContent).toContain(
      'Delegated Admins cannot modify privileged accounts.',
    );

    expect(component.saving()).toBe(false);
  });

  it('prevents duplicate saves while a request is pending', async () => {
    await component.search();

    let finish!: (value: SupportUser) => void;

    api.updateStatus.mockImplementation(
      () =>
        new Promise<SupportUser>((resolve) => {
          finish = resolve;
        }),
    );

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Review required');

    const saving = component.confirmChange();

    await component.confirmChange();

    expect(component.saving()).toBe(true);
    expect(api.updateStatus).toHaveBeenCalledOnce();
    expect(component.accounts()[0].status).toBe('active');

    finish({
      ...user,
      status: 'suspended',
    });

    await saving;

    expect(component.saving()).toBe(false);
    expect(component.accounts()[0].status).toBe('suspended');
  });

  it('does not show success when a save result is uncertain', async () => {
    await component.search();

    api.updateStatus.mockRejectedValue(
      new HttpErrorResponse({
        status: 0,
      }),
    );

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Review required');

    await component.confirmChange();

    expect(component.accounts()[0].status).toBe('active');
    expect(component.message()).toBe('');

    expect(component.actionError()).toContain('result could not be confirmed');
  });

  for (const status of ['pending', 'disabled'] as const) {
    it(`shows a disabled Suspend button and blocks status changes for ${status} accounts`, async () => {
      api.searchUsers.mockResolvedValue({
        items: [{ ...user, status }],
        page: 1,
        page_size: 20,
        total: 1,
      });

      await component.search();
      fixture.detectChanges();

      const card: HTMLElement = fixture.nativeElement.querySelector('.account-card');

      expect(card.textContent).toContain(status.replace(/^./, (letter) => letter.toUpperCase()));

      const button = card.querySelector<HTMLButtonElement>('button');

      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(true);
      expect(button?.textContent?.trim()).toBe('Suspend');

      button?.click();

      expect(component.pendingAccount()).toBeNull();
      expect(api.updateStatus).not.toHaveBeenCalled();

      component.requestChange(component.accounts()[0]);
      component.reasonControl.setValue('Status change test');

      await component.confirmChange();

      expect(component.pendingAccount()).toBeNull();
      expect(api.updateStatus).not.toHaveBeenCalled();
      expect(component.accounts()[0].status).toBe(status);
    });

    it(`blocks submission if a pending confirmation becomes ${status}`, async () => {
      await component.search();

      component.requestChange(component.accounts()[0]);
      component.reasonControl.setValue('Review required');

      const account = component.pendingAccount()!;

      component.pendingAccount.set({
        ...account,
        status,
      });

      await component.confirmChange();

      expect(api.updateStatus).not.toHaveBeenCalled();
      expect(component.message()).toBe('');

      expect(component.actionError()).toContain('Only active accounts can be suspended');

      expect(component.saving()).toBe(false);
    });
  }

  it('shows Suspend for active accounts and Reactivate for suspended accounts', async () => {
    api.searchUsers.mockResolvedValue({
      items: [
        { ...user },
        {
          ...user,
          id: 'suspended-user',
          display_name: 'Suspended Patient',
          status: 'suspended',
        },
      ],
      page: 1,
      page_size: 20,
      total: 2,
    });

    await component.search();
    fixture.detectChanges();

    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.account-card');

    const suspendButton = cards[0].querySelector<HTMLButtonElement>('button');

    const reactivateButton = cards[1].querySelector<HTMLButtonElement>('button');

    expect(suspendButton?.textContent?.trim()).toBe('Suspend');
    expect(suspendButton?.disabled).toBe(false);

    expect(reactivateButton?.textContent?.trim()).toBe('Reactivate');
    expect(reactivateButton?.disabled).toBe(false);
  });

  it('rejects a status response for a different account', async () => {
    await component.search();

    api.updateStatus.mockResolvedValueOnce({
      ...user,
      id: 'another-user',
      status: 'suspended',
    });

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Review required');

    await component.confirmChange();

    expect(component.accounts()[0].status).toBe('active');
    expect(component.message()).toBe('');

    expect(component.actionError()).toContain('result could not be confirmed');

    expect(component.pendingAccount()).not.toBeNull();
    expect(component.saving()).toBe(false);
    expect(api.updateStatus).toHaveBeenCalledOnce();
  });

  it('rejects a status response that does not match the requested change', async () => {
    await component.search();

    api.updateStatus.mockResolvedValueOnce({
      ...user,
      status: 'active',
    });

    component.requestChange(component.accounts()[0]);
    component.reasonControl.setValue('Review required');

    await component.confirmChange();

    expect(component.accounts()[0].status).toBe('active');
    expect(component.message()).toBe('');

    expect(component.actionError()).toContain('result could not be confirmed');

    expect(component.pendingAccount()).not.toBeNull();
    expect(component.saving()).toBe(false);
    expect(api.updateStatus).toHaveBeenCalledOnce();
  });

  it('loads default accounts instead of searching before three characters', async () => {
    component.searchControl.setValue('Sa');

    await vi.waitFor(() => {
      expect(component.loading()).toBe(false);
      expect(component.accounts()).toHaveLength(1);
    });

    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(api.searchUsers).toHaveBeenCalledWith('', 1);
    expect(api.searchUsers).not.toHaveBeenCalledWith('Sa', 1);

    expect(component.query()).toBe('');
    expect(component.totalAccounts()).toBe(1);
    expect(component.searched()).toBe(true);
  });

  it('automatically searches after three characters', async () => {
    component.searchControl.setValue('Sam');

    await vi.waitFor(() => {
      expect(api.searchUsers).toHaveBeenCalledWith('Sam', 1);
      expect(component.accounts()).toHaveLength(1);
    });
  });

  it('automatically updates results when the query changes', async () => {
    component.searchControl.setValue('Sam');

    await vi.waitFor(() => {
      expect(api.searchUsers).toHaveBeenCalledWith('Sam', 1);
    });

    component.searchControl.setValue('Sample');

    await vi.waitFor(() => {
      expect(api.searchUsers).toHaveBeenLastCalledWith('Sample', 1);
      expect(component.loading()).toBe(false);
    });
  });

  it('automatically searches by email', async () => {
    component.searchControl.setValue('patient@example.com');

    await vi.waitFor(() => {
      expect(api.searchUsers).toHaveBeenCalledWith('patient@example.com', 1);
    });
  });

  it('automatically searches by account ID', async () => {
    component.searchControl.setValue('test-user-001');

    await vi.waitFor(() => {
      expect(api.searchUsers).toHaveBeenCalledWith('test-user-001', 1);
    });
  });

  it('restores default accounts when the input is cleared', async () => {
    component.searchControl.setValue('Sample');

    await component.search();

    expect(component.accounts()).toHaveLength(1);

    api.searchUsers.mockClear();

    component.searchControl.setValue('');

    await vi.waitFor(() => {
      expect(component.loading()).toBe(false);
      expect(component.accounts()).toHaveLength(1);
    });

    expect(api.searchUsers).toHaveBeenCalledWith('', 1);
    expect(component.query()).toBe('');
    expect(component.totalAccounts()).toBe(1);
    expect(component.currentPage()).toBe(1);
    expect(component.searched()).toBe(true);
  });

  it('restores default accounts when the query becomes shorter than three characters', async () => {
    component.searchControl.setValue('Sample');

    await component.search();

    api.searchUsers.mockClear();

    component.searchControl.setValue('Sa');

    await vi.waitFor(() => {
      expect(component.loading()).toBe(false);
      expect(component.accounts()).toHaveLength(1);
    });

    expect(api.searchUsers).toHaveBeenCalledWith('', 1);
    expect(api.searchUsers).not.toHaveBeenCalledWith('Sa', 1);

    expect(component.totalAccounts()).toBe(1);
    expect(component.query()).toBe('');
    expect(component.currentPage()).toBe(1);
    expect(component.searched()).toBe(true);
    expect(component.searchError()).toBe('');
  });

  it('ignores outdated search responses', async () => {
    let finish!: (value: Awaited<ReturnType<AccountSupportApiService['searchUsers']>>) => void;

    api.searchUsers.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );

    component.searchControl.setValue('Old');

    const oldSearch = component.search();

    component.searchControl.setValue('Sample');

    await component.search();

    finish({
      items: [],
      page: 1,
      page_size: 20,
      total: 0,
    });

    await oldSearch;

    expect(component.accounts()).toHaveLength(1);
    expect(component.totalAccounts()).toBe(1);
    expect(component.query()).toBe('Sample');
  });
});
