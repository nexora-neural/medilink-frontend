import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { ClinicalCorrections } from './clinical-corrections';

describe('ClinicalCorrections', () => {
  const auth = { getAuthorized: vi.fn(), postAuthorizedWithKey: vi.fn() };

  function selectAvailableRecords(component: ClinicalCorrections): void {
    component.availableRecords = [
      {
        id: 'record-1',
        type: 'note',
        title: 'First record',
        description: null,
        clinical_code: null,
        consultation_id: null,
        recorded_at: '2026-11-30T10:00:00Z',
        source: 'doctor',
        status: 'active',
        recorded_by: 'doctor-1',
        supersedes_id: null,
        correction_reason: null,
      },
      {
        id: 'record-2',
        type: 'note',
        title: 'Second record',
        description: null,
        clinical_code: null,
        consultation_id: null,
        recorded_at: '2026-11-30T10:00:00Z',
        source: 'doctor',
        status: 'active',
        recorded_by: 'doctor-1',
        supersedes_id: null,
        correction_reason: null,
      },
    ];
    component.recordsError = '';
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    await TestBed.configureTestingModule({
      imports: [ClinicalCorrections],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: 'request' } } } },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('loads clinical records beyond the first page for the picker', async () => {
    TestBed.inject(ActiveRoleService).setAccountRoles('patient-1', ['patient']);
    const record = {
      id: 'record-101',
      type: 'note',
      title: 'Later record',
      description: null,
      clinical_code: null,
      consultation_id: null,
      recorded_at: '2026-11-30T10:00:00Z',
      source: 'doctor',
      status: 'active',
      recorded_by: 'doctor-1',
      supersedes_id: null,
      correction_reason: null,
    };
    auth.getAuthorized.mockImplementation(async (path: string) =>
      path.includes('page=1&')
        ? {
            items: Array.from({ length: 100 }, (_, i) => ({ ...record, id: `record-${i}` })),
            page: 1,
            page_size: 100,
            total: 101,
          }
        : { items: [record], page: 2, page_size: 100, total: 101 },
    );
    const fixture = TestBed.createComponent(ClinicalCorrections);
    await fixture.whenStable();
    expect(auth.getAuthorized).toHaveBeenCalledWith(
      'patients/patient-1/clinical-records?page=2&page_size=100',
    );
    expect(fixture.componentInstance.availableRecords).toHaveLength(101);
    expect(fixture.componentInstance.availableRecords[100].id).toBe('record-101');
  });

  it('validates and submits the backend request contract', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;

    await component.submit();

    expect(component.isValid).toBe(false);

    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review';

    auth.postAuthorizedWithKey.mockResolvedValue({ id: 'request-1' });

    await component.submit();

    expect(auth.postAuthorizedWithKey).toHaveBeenCalledWith(
      'clinical-records/record-1/correction-requests',
      { reason: 'Please review' },
      expect.any(String),
    );

    expect(component.success).toContain('request-1');
  });

  it('shows the existing open request after the backend rejects a duplicate', async () => {
    const fixture = TestBed.createComponent(ClinicalCorrections);
    const component = fixture.componentInstance;
    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review again';

    auth.postAuthorizedWithKey.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { code: 'DUPLICATE_CORRECTION_REQUEST' } }),
    );
    auth.getAuthorized.mockResolvedValue({
      items: [
        {
          id: 'request-1',
          reason: 'Please review',
          request_status: 'open',
        },
      ],
      page: 1,
      page_size: 100,
      total: 1,
    });

    await component.submit();
    fixture.detectChanges();

    expect(auth.postAuthorizedWithKey).toHaveBeenCalledTimes(1);
    expect(auth.getAuthorized).toHaveBeenCalledWith(
      'clinical-records/record-1/correction-requests?page=1&page_size=100',
    );
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'An open correction request already exists for this record.',
    );
    expect(fixture.nativeElement.textContent).toContain('Status: open');
    expect(fixture.nativeElement.textContent).toContain('Request ID: request-1');
    expect(component.success).toBe('');

    const recordPicker = fixture.nativeElement.querySelector('#record-picker') as HTMLElement;
    recordPicker.querySelector<HTMLButtonElement>('.select-trigger')!.click();
    fixture.detectChanges();
    const recordTwo = component.recordOptions.find((option) => option.value === 'record-2')!;
    const recordTwoOption = Array.from(
      recordPicker.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((option) => option.textContent?.includes(recordTwo.label))!;
    recordTwoOption.click();
    fixture.detectChanges();

    expect(component.recordId).toBe('record-2');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Existing correction request');
    expect(fixture.nativeElement.textContent).not.toContain('Request ID: request-1');
  });

  it('keeps the stale-record message for other conflicts', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;
    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review';

    auth.postAuthorizedWithKey.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { code: 'INVALID_STATE' } }),
    );

    await component.submit();

    expect(component.error).toBe('The record or request has changed. Reload it and try again.');
    expect(auth.getAuthorized).not.toHaveBeenCalled();
  });

  it('reuses the idempotency key after a service failure', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;

    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review';

    auth.postAuthorizedWithKey
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce({ id: 'request-1' });

    await component.submit();

    expect(component.error).toContain('service');

    await component.submit();

    expect(auth.postAuthorizedWithKey.mock.calls[0][2]).toBe(
      auth.postAuthorizedWithKey.mock.calls[1][2],
    );
  });

  it('reports denied access without claiming a save', async () => {
    const component = TestBed.createComponent(ClinicalCorrections).componentInstance;

    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review';

    auth.postAuthorizedWithKey.mockRejectedValue(new HttpErrorResponse({ status: 403 }));

    await component.submit();

    expect(component.error).toContain('Access denied');
    expect(component.success).toBe('');
  });

  it('does not show a validation error when a correction record loads', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          data: { mode: 'correction' },
          queryParamMap: {
            get: () => 'record-1',
          },
        },
      },
    });

    auth.getAuthorized.mockResolvedValue({
      id: 'record-1',
      type: 'note',
      title: 'Test record',
      description: 'Test description',
      clinical_code: null,
      consultation_id: null,
      recorded_at: '2026-11-30T10:00:00Z',
      source: 'doctor',
      status: 'active',
      recorded_by: 'doctor-1',
      supersedes_id: null,
      correction_reason: null,
    });

    const fixture = TestBed.createComponent(ClinicalCorrections);

    await fixture.whenStable();
    fixture.detectChanges();

    expect(auth.getAuthorized).toHaveBeenCalledWith('clinical-records/record-1');
    expect(fixture.componentInstance.record?.title).toBe('Test record');
    expect(fixture.componentInstance.submitted).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Complete all required fields');
  });

  it('clears the validation error after a successful save', async () => {
    const fixture = TestBed.createComponent(ClinicalCorrections);
    const component = fixture.componentInstance;

    await component.submit();
    fixture.detectChanges();

    expect(component.submitted).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Complete all required fields');

    selectAvailableRecords(component);
    component.recordId = 'record-1';
    component.reason = 'Please review';

    auth.postAuthorizedWithKey.mockResolvedValue({ id: 'request-1' });

    await component.submit();
    fixture.detectChanges();

    expect(component.submitted).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Saved successfully');
    expect(fixture.nativeElement.textContent).not.toContain('Complete all required fields');
  });

  it('shows an empty message after loading a record with no requests', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          data: { mode: 'decision' },
          queryParamMap: {
            get: () => null,
          },
        },
      },
    });

    auth.getAuthorized.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 100,
      total: 0,
    });

    const fixture = TestBed.createComponent(ClinicalCorrections);
    const component = fixture.componentInstance;

    selectAvailableRecords(component);
    component.recordId = 'record-1';

    await component.load();
    fixture.detectChanges();

    expect(component.submitted).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('No correction requests found.');
    expect(fixture.nativeElement.textContent).not.toContain('Complete all required fields');
  });

  it('shows a record ID error when load is clicked without an ID', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          data: { mode: 'history' },
          queryParamMap: {
            get: () => null,
          },
        },
      },
    });

    const fixture = TestBed.createComponent(ClinicalCorrections);

    await fixture.componentInstance.load();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Enter a record ID.');
    expect(auth.getAuthorized).not.toHaveBeenCalled();
  });
});
