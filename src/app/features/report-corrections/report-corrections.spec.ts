import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../core/context/active-organization.service';
import { REPORT_CORRECTION_ROUTES } from './report-corrections.routes';
import { ReportCorrectionApi } from './services/report-correction-api.service';
import { ReportCorrectionStore } from './services/report-correction.store';

describe('live report routes', () => {
  const row = {
    id: 'saved',
    patient_user_id: 'patient',
    laboratory_id: 'lab',
    document_id: 'file',
    report_type: 'FBC',
    status: 'active',
    source: 'lab_staff',
    report_date: null,
    lab_reference: 'REF',
    notes: null,
    created_at: '',
    upload_request_id: 'request',
    supersedes_id: null,
    correction_reason: null,
    withdrawal_reason: null,
  };
  const member = {
    id: 'm',
    user_id: 'staff',
    organization_id: 'lab',
    role: 'lab_staff',
    status: 'approved',
    verified_at: null,
    created_at: '',
  };
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'workspace/lab-staff/reports',
            data: { audience: 'lab' },
            children: REPORT_CORRECTION_ROUTES,
          },
        ]),
        {
          provide: ReportCorrectionApi,
          useValue: {
            list: vi.fn().mockResolvedValue({ items: [row], page: 1, total: 1 }),
            get: vi.fn().mockResolvedValue(row),
            history: vi.fn().mockResolvedValue({ items: [row], total: 1, page: 1 }),
            me: vi.fn().mockResolvedValue({
              user: { id: 'staff', status: 'active' },
              roles: ['lab_staff'],
              memberships: [member],
              professional_profile: { role: 'lab_staff', verification_status: 'approved' },
            }),
          },
        },
      ],
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('staff', ['lab_staff']);
    const organizations = TestBed.inject(ActiveOrganizationService);
    organizations.setAccountMemberships('staff', [member]);
    organizations.selectOrganization('lab');
  });
  async function route(path: string) {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness;
  }
  it('loads a persisted list through the existing workspace URL', async () => {
    const harness = await route('/workspace/lab-staff/reports');
    expect(harness.routeNativeElement?.textContent).toContain('FBC');
    expect(harness.routeNativeElement?.querySelectorAll('.patient-row')).toHaveLength(1);
  });
  it('loads direct correction URLs and keeps the original laboratory reference read-only', async () => {
    const harness = await route('/workspace/lab-staff/reports/saved/correct');
    expect(
      harness.routeNativeElement?.querySelector('app-report-correction-fields'),
    ).not.toBeNull();
    expect(
      harness.routeNativeElement?.querySelector('input[readonly]')?.getAttribute('readonly'),
    ).not.toBeNull();
    expect(TestBed.inject(ReportCorrectionStore).correctionDraft.reference).toBe('REF');
  });
  it('renders saved history and uses a private-download action instead of a stored blob link', async () => {
    const harness = await route('/workspace/lab-staff/reports/saved');
    expect(harness.routeNativeElement?.textContent).toContain('Version history');
    expect(harness.routeNativeElement?.textContent).toContain('Download report');
    expect(harness.routeNativeElement?.querySelector('a[href^="blob:"]')).toBeNull();
  });
  it('shows an API failure on a direct URL and provides refresh', async () => {
    vi.spyOn(TestBed.inject(ReportCorrectionApi), 'get').mockRejectedValue(new Error('offline'));
    const harness = await route('/workspace/lab-staff/reports/saved');
    expect(harness.routeNativeElement?.textContent).toContain('service is unavailable');
    expect(harness.routeNativeElement?.textContent).toContain('Refresh');
  });
});
