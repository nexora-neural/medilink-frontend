import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../core/context/active-organization.service';
import { OrganizationsService } from '../administration/organizations/organizations.service';
import { PrescriptionSharing } from './prescription-sharing';
import { PrescriptionSharingApiService } from './prescription-sharing-api.service';
import { SharedPrescription } from './prescription-sharing.models';

const prescription: SharedPrescription = {
  prescription_id: 'rx-179',
  patient: {
    patient_user_id: 'patient-179',
    display_name: 'Nimal Sample',
    date_of_birth: '1990-03-12',
  },
  issuer: {
    user_id: 'doctor-179',
    display_name: 'Dr Sample Perera',
    role: 'doctor',
    verification_status: 'verified',
    organization_id: 'clinic-179',
    organization_name: 'Sample Clinic',
  },
  source: 'doctor',
  status: 'active',
  items: [
    {
      item: {
        id: 'item-179',
        prescription_id: 'rx-179',
        medicine_id: null,
        medicine_name_snapshot: 'Sample medicine',
        strength: '500 mg',
        dose_text: '1 tablet',
        route: 'oral',
        frequency: 'Twice daily',
        duration_days: 7,
        instructions: 'Take after meals',
        quantity: '14.000',
        quantity_unit: 'tablet',
        is_prn: false,
        created_at: '2026-12-02T00:00:00Z',
      },
      dispensed_quantity: '4.000',
      remaining_quantity: '10.000',
    },
  ],
};

describe('live shared prescription review and revocation', () => {
  let fixture: ComponentFixture<PrescriptionSharing>;
  let page: PrescriptionSharing;
  let serverStatus: 'confirmed' | 'revoked';
  let response: SharedPrescription;
  let get: ReturnType<typeof vi.fn>;
  let detail: () => object;
  const text = () => fixture.nativeElement.textContent as string;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    serverStatus = 'confirmed';
    response = structuredClone(prescription);
    const expires = new Date(Date.now() + 60_000).toISOString();
    detail = () => ({
      share: {
        id: 'share-179',
        prescription_id: 'rx-179',
        status: serverStatus,
        created_at: new Date().toISOString(),
        claim_expires_at: expires,
        confirmed_at: new Date().toISOString(),
        confirmed_access_expires_at: expires,
      },
      pharmacist: null,
    });
    get = vi.fn(async (path: string) => {
      if (path.startsWith('me/prescription-share-claims?')) {
        return { items: [detail()], page: 1, page_size: 100, total: 1 };
      }
      if (path === 'prescription-shares/share-179/prescription') return structuredClone(response);
      if (path === 'prescription-shares/share-179') return detail();
      throw new Error('Unexpected endpoint: ' + path);
    });
    TestBed.configureTestingModule({
      imports: [PrescriptionSharing],
      providers: [
        provideRouter([]),
        PrescriptionSharingApiService,
        { provide: ActivatedRoute, useValue: { snapshot: { data: { audience: 'pharmacist' } } } },
        { provide: AuthService, useValue: { getAuthorized: get } },
        { provide: ActiveOrganizationService, useValue: { availableMemberships: () => [] } },
        { provide: OrganizationsService, useValue: { listPublicOrganizations: async () => [] } },
      ],
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('pharmacist-179', ['pharmacist']);
    fixture = TestBed.createComponent(PrescriptionSharing);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });
  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
  });
  async function open() {
    await page.viewPrescription(page.data().shares[0]);
    fixture.detectChanges();
  }
  async function tick(ms = 5000) {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }
  it('retains the full API response and renders patient, prescriber and dispensing details', async () => {
    const api = TestBed.inject(PrescriptionSharingApiService);
    expect(await api.prescription('share-179')).toEqual(response);
    await open();
    for (const value of [
      'rx-179',
      'Nimal Sample',
      'patient-179',
      'Mar 12, 1990',
      'Dr Sample Perera',
      'doctor-179',
      'verified',
      'Sample Clinic',
      'Sample medicine',
      '500 mg',
      'Strength',
      '1 tablet',
      'oral',
      'Twice daily',
      '7 days',
      'Take after meals',
      '14.000',
      '4.000',
      '10.000',
      'tablet',
    ]) {
      expect(text()).toContain(value);
    }
    for (const label of [
      'Patient',
      'Prescriber',
      'Duration',
      'Instructions',
      'Prescribed quantity',
      'Dispensed quantity',
      'Remaining quantity',
      'As needed',
    ])
      expect(text()).toContain(label);
  });
  it('handles absent optional values and preserves zero dispensing balances', async () => {
    response.patient.date_of_birth = null;
    response.issuer.organization_name = null;
    Object.assign(response.items[0].item, {
      strength: null,
      route: null,
      duration_days: null,
      instructions: null,
      quantity: null,
      quantity_unit: null,
    });
    response.items[0].dispensed_quantity = '0';
    response.items[0].remaining_quantity = '0';
    await open();
    const panel = fixture.nativeElement.querySelector('[aria-label="Shared prescription details"]');
    expect(panel.textContent).toContain('Not provided');
    expect(panel.textContent).not.toMatch(/undefined|null/);
    const strengthLabel = panel.querySelector('ul.prescription-medicines .identity dt');
    expect(strengthLabel?.textContent?.trim()).toBe('Strength');
    expect(strengthLabel?.nextElementSibling?.textContent?.trim()).toBe('Not provided');
    const values = Array.from(panel.querySelectorAll('dd')).map((node) =>
      (node as HTMLElement).textContent!.trim(),
    );
    expect(values.filter((value) => value === '0')).toHaveLength(2);
  });
  it('detects patient revocation on the server while the pharmacist prescription is open', async () => {
    await open();
    expect(text()).toContain('Nimal Sample');
    serverStatus = 'revoked';
    await tick();
    expect(get).toHaveBeenCalledWith('prescription-shares/share-179');
    expect(page.data().shares[0].status).toBe('revoked');
    expect(page.displayedPrescription()).toBeNull();
    expect(text()).toContain('Revoked');
    expect(text()).toContain('Pharmacy access has ended');
    for (const value of ['Nimal Sample', 'Dr Sample Perera', 'Sample medicine'])
      expect(text()).not.toContain(value);
  });
  it('keeps an authorized prescription open after a successful server check', async () => {
    await open();
    await tick();
    expect(page.displayedPrescription()).not.toBeNull();
    expect(text()).toContain('Sample medicine');
  });
  it.each([401, 403, 404, 503])(
    'clears sensitive details when access revalidation fails with %s',
    async (status) => {
      await open();
      get.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await tick();
      expect(page.displayedPrescription()).toBeNull();
      expect(text()).not.toContain('Nimal Sample');
      expect(text()).not.toContain('Sample medicine');
      expect(page.error()).toContain(
        [401, 403].includes(status) ? 'Access denied' : 'Unable to verify current access',
      );
    },
  );
  it('does not overlap status checks or apply a late response after session loss', async () => {
    await open();
    let resolve!: (value: object) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    await tick(15_000);
    expect(
      get.mock.calls.filter(([path]) => path === 'prescription-shares/share-179'),
    ).toHaveLength(1);
    TestBed.inject(ActiveRoleService).clear();
    fixture.detectChanges();
    await fixture.whenStable();
    resolve(detail());
    await Promise.resolve();
    fixture.detectChanges();
    expect(page.displayedPrescription()).toBeNull();
    expect(page.data().shares).toEqual([]);
  });
  it('clears at access expiry and stops revalidation after destruction', async () => {
    await open();
    page.data.update((data) => ({
      ...data,
      shares: data.shares.map((share) => ({
        ...share,
        accessExpiresAt: new Date(Date.now() + 1000).toISOString(),
      })),
    }));
    await tick(1000);
    expect(page.displayedPrescription()).toBeNull();
    fixture.destroy();
    const calls = get.mock.calls.length;
    await tick(10_000);
    expect(get).toHaveBeenCalledTimes(calls);
  });
});
