import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { ConsultationWorkspace } from '../consultation-workspace/consultation-workspace';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DoctorPatientQueue } from './doctor-patient-queue';
import { DoctorPatientQueueApi } from './doctor-patient-queue-api.service';

describe('DoctorPatientQueue', () => {
  const queryParamMap = new BehaviorSubject(convertToParamMap({}));
  const dialog = { open: vi.fn() };
  const api = { list: vi.fn(), start: vi.fn(), end: vi.fn(), listConsultations: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    queryParamMap.next(convertToParamMap({}));
    api.list.mockResolvedValue({
      items: [
        {
          patient: {
            patient_user_id: 'p1',
            display_name: 'Synthetic Patient',
            date_of_birth: null,
          },
          grant_id: 'g1',
          categories: ['reports'],
          expires_at: '2099-01-01T00:00:00Z',
          allow_consultation: true,
        },
      ],
      page: 1,
      page_size: 100,
      total: 1,
    });
    api.listConsultations.mockResolvedValue({ items: [], page: 1, page_size: 100, total: 0 });
    await TestBed.configureTestingModule({
      imports: [DoctorPatientQueue],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParamMap.asObservable() } },
        { provide: DoctorPatientQueueApi, useValue: api },
      ],
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
  });
  it('loads only server queue entries and displays granted permissions', async () => {
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    f.detectChanges();
    expect(api.list).toHaveBeenCalledOnce();
    expect(f.nativeElement.textContent).toContain('Synthetic Patient');
    expect(f.nativeElement.querySelector('.patient-details').textContent).not.toContain('p1');
    expect(f.nativeElement.querySelector('.consultation-history')).toBeNull();
    expect(f.nativeElement.textContent).toContain('Granted');
    expect(f.nativeElement.textContent).not.toContain('View prescriptions');
    expect(f.nativeElement.textContent).not.toContain('View measurement trends');
    expect(f.nativeElement.textContent).not.toContain('Nadeesha Perera');
  });
  it('prioritizes active consultations and filters by the clickable counts', async () => {
    const original = await api.list();
    api.list.mockResolvedValueOnce({
      ...original,
      items: [
        { ...original.items[0], allow_consultation: false },
        ...['completed', 'active'].map((id) => ({
          ...original.items[0],
          grant_id: id,
          patient: { patient_user_id: id, display_name: id, date_of_birth: null },
        })),
      ],
      total: 3,
    });
    api.listConsultations.mockImplementation(async (patientId: string) => ({
      items:
        patientId === 'p1'
          ? []
          : [
              {
                id: patientId,
                grant_id: patientId,
                ended_at: patientId === 'active' ? null : '2099-01-01',
              },
            ],
      page: 1,
      page_size: 100,
      total: patientId === 'p1' ? 0 : 1,
    }));
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    f.detectChanges();
    const patientIds = () =>
      Array.from(
        (f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('article.patient-item'),
        (element) => element.dataset['patientId'],
      );
    expect(patientIds()).toEqual(['active', 'p1', 'completed']);
    expect(f.componentInstance.queueCounts()).toEqual({
      all: 3,
      'in-consultation': 1,
      waiting: 1,
      completed: 1,
    });

    const counts = (f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'app-button.queue-stat button',
    );
    const results = f.nativeElement.querySelector('#patient-queue-results') as HTMLElement;
    const firstPanel = results.querySelector('.queue-results-panel');
    results.scrollTop = 80;
    counts[2].click();
    f.detectChanges();
    expect(patientIds()).toEqual(['p1']);
    expect(f.nativeElement.querySelector('#patient-queue-results')).toBe(results);
    expect(results.scrollTop).toBe(0);
    expect(results.querySelector('.queue-results-panel')).not.toBe(firstPanel);
    expect(counts[0].getAttribute('aria-pressed')).toBe('false');
    expect(counts[2].getAttribute('aria-pressed')).toBe('true');
    expect(f.nativeElement.textContent).toContain('Consultation permission is still needed.');
    expect(
      f.nativeElement.querySelector('button[aria-label^="Start consultation with"]').disabled,
    ).toBe(true);
  });

  it('combines multiple grants for one patient and starts with a consultable grant', async () => {
    api.list.mockResolvedValue({
      items: [
        {
          patient: {
            patient_user_id: 'p1',
            display_name: 'Synthetic Patient',
            date_of_birth: null,
          },
          grant_id: 'read-only-grant',
          categories: ['reports', 'prescriptions', 'measurements_vaccinations'],
          expires_at: '2099-01-01T00:00:00Z',
          allow_consultation: false,
        },
        {
          patient: {
            patient_user_id: 'p1',
            display_name: 'Synthetic Patient',
            date_of_birth: null,
          },
          grant_id: 'consult-grant',
          categories: ['history_allergies'],
          expires_at: '2099-01-01T00:00:00Z',
          allow_consultation: true,
        },
      ],
      page: 1,
      page_size: 100,
      total: 2,
    });
    api.start.mockResolvedValue({ id: 'consultation-1', ended_at: null });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    f.detectChanges();
    expect(f.componentInstance.patients()).toHaveLength(1);
    expect(f.nativeElement.querySelectorAll('article.patient-item')).toHaveLength(1);
    expect(f.componentInstance.patients()[0].sharedRecordLabels).toEqual([
      'Laboratory reports',
      'Prescriptions',
      'Measurements and vaccinations',
      'Medical history and allergies',
    ]);
    expect(f.nativeElement.querySelector('.patient-actions a')).toBeNull();
    await f.componentInstance.startConsultation('p1');
    expect(api.start).toHaveBeenCalledWith('consult-grant');
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(
      ConsultationWorkspace,
      expect.objectContaining({
        data: expect.objectContaining({
          patientId: 'p1',
          consultationId: 'consultation-1',
          hasMeasurementAccess: true,
          hasPrescriptionAccess: true,
        }),
      }),
    );
  });
  it('stays on the queue when the consultation fails to start', async () => {
    api.start.mockRejectedValueOnce({ status: 403 });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));

    await f.componentInstance.startConsultation('p1');

    expect(dialog.open).not.toHaveBeenCalled();
    expect(f.componentInstance.patients()[0].status).toBe('waiting');
  });

  it('starts and ends consultation only after server confirmation', async () => {
    api.start.mockResolvedValue({ id: 'c1', ended_at: null });
    api.end.mockResolvedValue({ id: 'c1', ended_at: '2099-01-01' });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    await f.componentInstance.startConsultation('p1');
    expect(api.start).toHaveBeenCalledWith('g1');
    expect(dialog.open).toHaveBeenCalledExactlyOnceWith(
      ConsultationWorkspace,
      expect.objectContaining({
        data: expect.objectContaining({
          patientId: 'p1',
          consultationId: 'c1',
          initialSection: 'vaccinations',
        }),
      }),
    );
    expect(f.componentInstance.patients()[0].status).toBe('in-consultation');
    f.detectChanges();
    f.componentInstance.updateSearch('Synthetic');
    f.componentInstance.updateFilter('in-consultation');
    f.detectChanges();
    const reopen = f.nativeElement.querySelector('button[aria-label^="Open consultation for"]');
    reopen.click();
    expect(dialog.open).toHaveBeenCalledTimes(2);
    expect(dialog.open.mock.lastCall?.[1].data.initialSection).toBe('patient-records');
    expect(f.componentInstance.searchTerm()).toBe('Synthetic');
    expect(f.componentInstance.selectedFilter()).toBe('in-consultation');
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(api.end).not.toHaveBeenCalled();
    const endButton = f.nativeElement.querySelector('button[aria-label^="End consultation with"]');
    endButton.click();
    f.detectChanges();
    expect(api.end).not.toHaveBeenCalled();
    f.nativeElement.querySelector('.confirmation-actions app-button.secondary-button button').click();
    f.detectChanges();
    expect(api.end).not.toHaveBeenCalled();
    expect(f.componentInstance.patients()[0].status).toBe('in-consultation');

    endButton.click();
    f.detectChanges();
    f.nativeElement.querySelector('.confirmation-actions app-button.primary-button button').click();
    await vi.waitFor(() => expect(f.componentInstance.patients()[0].status).toBe('completed'));
    expect(api.end).toHaveBeenCalledWith('c1');
    f.componentInstance.updateFilter('completed');
    f.detectChanges();
    f.nativeElement.querySelector('.patient-actions button').click();
    expect(dialog.open.mock.lastCall?.[1].data).toMatchObject({
      consultationId: null,
      initialSection: 'history',
      history: [{ id: 'c1', ended_at: '2099-01-01' }],
    });
    expect(f.componentInstance.patients()[0].status).toBe('completed');
  });
  it('reconstructs an active consultation after reload from the server history', async () => {
    api.listConsultations.mockResolvedValue({
      items: [{ id: 'c-existing', grant_id: 'g1', ended_at: null }],
      page: 1,
      page_size: 100,
      total: 1,
    });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    expect(f.componentInstance.patients()[0].consultationId).toBe('c-existing');
    expect(f.componentInstance.patients()[0].status).toBe('in-consultation');
  });
  it('paginates consultation history before deciding the refreshed queue status', async () => {
    const older = Array.from({ length: 100 }, (_, i) => ({
      id: `old-${i}`,
      grant_id: 'g1',
      ended_at: '2025-01-01T00:00:00Z',
    }));
    api.listConsultations.mockImplementation((_patientId: string, page = 1) =>
      Promise.resolve({
        items: page === 1 ? older : [{ id: 'ongoing', grant_id: 'g1', ended_at: null }],
        page,
        page_size: 100,
        total: 101,
      }),
    );
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    expect(api.listConsultations).toHaveBeenNthCalledWith(1, 'p1', 1);
    expect(api.listConsultations).toHaveBeenNthCalledWith(2, 'p1', 2);
    expect(f.componentInstance.patients()[0].status).toBe('in-consultation');
  });
  it('shows service failures and retries the API', async () => {
    api.list
      .mockRejectedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ items: [], page: 1, page_size: 100, total: 0 });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    expect(f.componentInstance.errorMessage()).toContain('unavailable');
    await f.componentInstance.loadQueue();
    expect(f.componentInstance.errorMessage()).toBe('');
    expect(f.componentInstance.patients()).toEqual([]);
  });
  it('blocks actions when history fails and recovers the actual active status on retry', async () => {
    api.listConsultations.mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce({
      items: [{ id: 'existing', grant_id: 'g1', ended_at: null }],
      page: 1,
      page_size: 100,
      total: 1,
    });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    f.detectChanges();
    expect(f.componentInstance.patients()[0].status).toBe('unknown');
    expect(f.nativeElement.textContent).toContain('Consultation status is unavailable');
    expect(f.nativeElement.querySelector('[aria-label^="Start consultation with"]')).toBeNull();
    await f.componentInstance.startConsultation('p1');
    expect(api.start).not.toHaveBeenCalled();
    await f.componentInstance.refreshPatientHistory('p1');
    expect(f.componentInstance.patients()[0].status).toBe('in-consultation');
    expect(f.componentInstance.patients()[0].consultationId).toBe('existing');
  });
  it('does not permit consultation without patient approval', async () => {
    api.list.mockResolvedValue({
      items: [
        {
          patient: { patient_user_id: 'p2', display_name: 'No Consent', date_of_birth: null },
          grant_id: 'g2',
          categories: ['reports'],
          expires_at: '2099-01-01T00:00:00Z',
          allow_consultation: false,
        },
      ],
      page: 1,
      page_size: 100,
      total: 1,
    });
    const f = TestBed.createComponent(DoctorPatientQueue);
    f.detectChanges();
    await vi.waitFor(() => expect(f.componentInstance.loading()).toBe(false));
    await f.componentInstance.startConsultation('p2');
    expect(api.start).not.toHaveBeenCalled();
    expect(f.componentInstance.validationMessage()).toContain('separate consultation permission');
  });
});
