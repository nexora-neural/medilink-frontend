import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../../core/context/active-organization.service';
import { MeResponse } from '../../../core/auth.service';
import { CorrectionReport, ReportCorrectionApi } from './report-correction-api.service';
import { ReportCorrectionStore } from './report-correction.store';

const report = (values: Partial<CorrectionReport> = {}): CorrectionReport => ({
  id: 'original',
  patient_user_id: 'patient',
  laboratory_id: 'lab',
  document_id: 'original-file',
  report_type: 'FBC',
  report_date: null,
  lab_reference: 'REF',
  notes: null,
  source: 'lab_staff',
  status: 'active',
  created_at: '2026-11-29T00:00:00Z',
  upload_request_id: 'expired-request',
  supersedes_id: null,
  correction_reason: null,
  withdrawal_reason: null,
  ...values,
});
const member = {
  id: 'membership',
  user_id: 'staff',
  organization_id: 'lab',
  role: 'lab_staff',
  status: 'approved',
  verified_at: null,
  created_at: '',
};
const staff = (): MeResponse =>
  ({
    user: { id: 'staff', status: 'active' },
    roles: ['lab_staff'],
    memberships: [member],
    professional_profile: { role: 'lab_staff', verification_status: 'approved' },
  }) as MeResponse;

describe('live report correction store', () => {
  let store: ReportCorrectionStore;
  let api: {
    get: ReturnType<typeof vi.fn>;
    me: ReturnType<typeof vi.fn>;
    history: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    correct: ReturnType<typeof vi.fn>;
    withdraw: ReturnType<typeof vi.fn>;
    download: ReturnType<typeof vi.fn>;
  };
  beforeEach(() => {
    sessionStorage.clear();
    api = {
      get: vi.fn().mockResolvedValue(report()),
      me: vi.fn().mockResolvedValue(staff()),
      history: vi.fn().mockResolvedValue({ items: [report()], total: 1, page: 1 }),
      list: vi.fn().mockResolvedValue({ items: [report()], total: 21, page: 1 }),
      correct: vi.fn().mockResolvedValue(report({ id: 'replacement', supersedes_id: 'original' })),
      withdraw: vi
        .fn()
        .mockResolvedValue(report({ status: 'withdrawn', withdrawal_reason: 'Wrong report' })),
      download: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ReportCorrectionApi, useValue: api }],
    });
    const roles = TestBed.inject(ActiveRoleService);
    roles.setAccountRoles('staff', ['lab_staff', 'patient']);
    roles.setActiveRole('Lab Staff');
    const organizations = TestBed.inject(ActiveOrganizationService);
    organizations.setAccountMemberships('staff', [member]);
    organizations.selectOrganization('lab');
    store = TestBed.inject(ReportCorrectionStore);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:replacement');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const prepare = async () => {
    await store.open('original');
    store.chooseFile({
      target: {
        files: [new File(['pdf'], 'replacement.pdf', { type: 'application/pdf' })],
        value: '',
      },
    } as unknown as Event);
    store.correctionReason = 'Correct result';
    store.reviewCorrection();
  };
  it('loads saved details on a direct URL and permits the verified original lab after request expiry', async () => {
    await store.open('original');
    expect(api.get).toHaveBeenCalledWith('original');
    expect(store.canCorrect).toBe(true);
    expect(store.selected?.request).toBe('expired-request');
    expect(store.selected?.version).toBe(1);
    expect(store.correctionDraft.reference).toBe('REF');
  });
  it('publishes through the API and uses the persisted replacement ID', async () => {
    await prepare();
    await store.correct();
    expect(api.correct).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([store.base, 'replacement']);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:replacement');
    expect(store.dirty).toBe(false);
    api.get.mockResolvedValue(report({ id: 'replacement', supersedes_id: 'original' }));
    api.history.mockResolvedValue({
      items: [
        report({ id: 'replacement', supersedes_id: 'original' }),
        report({ status: 'superseded' }),
      ],
      page: 1,
      total: 2,
    });
    await store.open('replacement');
    expect(store.selected?.version).toBe(2);
    expect(store.selected?.previous).toBe('original');
    expect(store.history[1].status).toBe('Superseded');
  });
  it('retains the original report and exact attempt for an uncertain-save retry', async () => {
    await prepare();
    api.correct.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await store.correct();
    expect(store.selected?.status).toBe('Published');
    expect(store.dirty).toBe(true);
    expect(store.retryLocked).toBe(true);
    expect(store.messageKind).toBe('error');
    const attempt = api.correct.mock.calls[0][0];
    await store.correct();
    expect(api.correct.mock.calls[1][0]).toBe(attempt);
  });
  it('does not publish twice while a save is pending', async () => {
    await prepare();
    let finish!: (value: CorrectionReport) => void;
    api.correct.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const saving = store.correct();
    await store.correct();
    expect(api.correct).toHaveBeenCalledTimes(1);
    expect(store.canLeave()).toBe(false);
    finish(report({ id: 'replacement' }));
    await saving;
  });
  it.each([408, 429])(
    'retains the upload key after a lost response followed by HTTP %s',
    async (status) => {
      await prepare();
      api.correct
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
        .mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await store.correct();
      const attempt = api.correct.mock.calls[0][0];
      const key = attempt.key;
      await store.correct();
      expect(store.retryLocked).toBe(true);
      expect(store.showConfirm).toBe(true);
      expect(store.dirty).toBe(true);
      expect(store.correctionReason).toBe('Correct result');
      await store.correct();
      expect(api.correct.mock.calls.map(([value]) => value)).toEqual([attempt, attempt, attempt]);
      expect(api.correct.mock.calls.every(([value]) => value === attempt)).toBe(true);
      expect(attempt.key).toBe(key);
    },
  );
  it('retains the staged document when publication is rate limited', async () => {
    await prepare();
    api.correct.mockImplementationOnce(async (attempt) => {
      attempt.documentId = 'already-staged';
      throw new HttpErrorResponse({ status: 429 });
    });
    await store.correct();
    const attempt = api.correct.mock.calls[0][0];
    expect(store.retryLocked).toBe(true);
    await store.correct();
    expect(api.correct.mock.calls[1][0]).toBe(attempt);
    expect(api.correct.mock.calls[1][0].documentId).toBe('already-staged');
  });
  it.each(['patient', 'other lab', 'unverified', 'suspended membership'] as const)(
    'denies lab editing for %s',
    async (kind) => {
      const me = staff();
      if (kind === 'patient') {
        store.base = '/workspace/patient/reports';
        TestBed.inject(ActiveRoleService).setAccountRoles('patient', ['patient']);
        me.user.id = 'patient';
        me.roles = ['patient'];
      }
      if (kind === 'other lab') api.get.mockResolvedValue(report({ laboratory_id: 'other' }));
      if (kind === 'unverified') me.professional_profile!.verification_status = 'pending';
      if (kind === 'suspended membership') me.memberships = [{ ...member, status: 'suspended' }];
      api.me.mockResolvedValue(me);
      await store.open('original');
      expect(store.canCorrect).toBe(false);
      expect(store.canWithdraw).toBe(false);
      store.showConfirm = true;
      await store.correct();
      await store.withdraw();
      expect(api.correct).not.toHaveBeenCalled();
      expect(api.withdraw).not.toHaveBeenCalled();
    },
  );
  it('allows only the owner to correct patient-source reports without a laboratory reference or date', async () => {
    store.base = '/workspace/patient/reports';
    TestBed.inject(ActiveRoleService).setAccountRoles('patient', ['patient']);
    api.get.mockResolvedValue(
      report({ laboratory_id: null, source: 'patient', lab_reference: null }),
    );
    api.me.mockResolvedValue({
      ...staff(),
      user: { id: 'patient', status: 'active' },
      roles: ['patient'],
      memberships: [],
      professional_profile: null,
    });
    await prepare();
    expect(store.canCorrect).toBe(true);
    expect(store.ready()).toBe(true);
    api.get.mockResolvedValue(
      report({ laboratory_id: null, source: 'patient', patient_user_id: 'other' }),
    );
    await store.open('original');
    expect(store.canCorrect).toBe(false);
  });
  it('ignores an old account response and a completed save after a role switch', async () => {
    await prepare();
    let finish!: (value: CorrectionReport) => void;
    api.correct.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const saving = store.correct();
    TestBed.inject(ActiveRoleService).setActiveRole('Patient');
    finish(report({ id: 'replacement' }));
    await saving;
    expect(store.reports).toEqual([]);
    expect(store.correctionDraft.file).toBe('');
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });
  it('does not display a stale detail response after another report was selected', async () => {
    let finish!: (value: CorrectionReport) => void;
    api.get.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = store.open('original');
    api.get.mockResolvedValue(report({ id: 'new' }));
    await store.open('new');
    finish(report());
    await first;
    expect(store.selected?.id).toBe('new');
  });
  it('recovers a committed withdrawal after a timeout and reloads its persisted state', async () => {
    await store.open('original');
    store.correctionReason = 'Wrong report';
    store.reviewWithdrawal();
    api.withdraw.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.get.mockResolvedValue(report({ status: 'withdrawn', withdrawal_reason: 'Wrong report' }));
    await store.withdraw();
    expect(store.selected?.status).toBe('Withdrawn');
    expect(store.dirty).toBe(false);
    await store.open('original');
    expect(store.selected?.reason).toBe('Wrong report');
    expect(store.canWithdraw).toBe(false);
  });
  it('keeps the report active when withdrawal fails without committing', async () => {
    await store.open('original');
    store.correctionReason = 'Wrong report';
    store.markDirty();
    store.reviewWithdrawal();
    api.withdraw.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await store.withdraw();
    expect(store.selected?.status).toBe('Published');
    expect(store.dirty).toBe(true);
    expect(store.messageKind).toBe('error');
  });
  it('shows denied reads and does not expose cached report details', async () => {
    await store.open('original');
    api.get.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await store.open('original');
    expect(store.reports).toEqual([]);
    expect(store.canCorrect).toBe(false);
    expect(store.loadError).toContain('Access denied');
  });
  it('loads report and history pages from the server', async () => {
    await store.loadPage(2);
    expect(api.list).toHaveBeenCalledWith(null, 2);
    await store.open('original');
    api.history.mockResolvedValueOnce({ items: [report()], page: 2, total: 21 });
    await store.loadHistory(2);
    expect(api.history).toHaveBeenCalledWith('original', 2);
    expect(store.history[0].version).toBe(1);
  });
});
