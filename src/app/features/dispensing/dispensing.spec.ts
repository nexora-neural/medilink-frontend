import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { DispensingApiService, DispensingHistoryEvent } from './dispensing-api.service';
import { Dispensing } from './dispensing';
import { DispensingStore } from './dispensing.store';
import { prescription } from './dispensing-test-data';

const original: DispensingHistoryEvent = {
  id: 'event-1',
  prescription_reference: 'rx-1',
  organization_id: 'pharmacy-1',
  dispensed_at: '2026-12-01T08:00:00Z',
  reversal_of_id: null,
  reason: null,
  items: [{ id: 'line-1', prescription_item_id: 'item-1', quantity: 8, quantity_unit: 'tablet' }],
};

describe('Dispensing integration UI', () => {
  const api = {
    prescription: vi.fn(),
    history: vi.fn(),
    dispense: vi.fn(),
    reverse: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
    api.prescription.mockImplementation(() => Promise.resolve(prescription()));
    api.history.mockResolvedValue([original]);
    api.dispense.mockResolvedValue(undefined);
    api.reverse.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'dispensing', component: Dispensing },
          { path: '', children: [] },
        ]),
      ],
    }).overrideComponent(Dispensing, {
      set: { providers: [{ provide: DispensingApiService, useValue: api }, DispensingStore] },
    });
    TestBed.inject(ActiveRoleService).setAccountRoles('pharmacist-1', ['pharmacist']);
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(url, Dispensing);
    await harness.fixture.whenStable();
    return { harness, component };
  }

  async function openReview() {
    const context = await open('/dispensing?shareId=share-1#dispense');
    context.component.store.quantities['item-1'] = 8;
    context.component.review();
    await context.harness.fixture.whenStable();
    expect(context.component.page).toBe('confirm');
    return context;
  }

  it('retries an uncertain save using the same key and payload and loads persisted history', async () => {
    const { component, harness } = await openReview();
    api.dispense.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await component.save();
    const first = api.dispense.mock.calls[0];
    expect(component.pending).not.toBeNull();
    expect(component.error).toContain('could not be confirmed');
    await component.submitPending();
    await harness.fixture.whenStable();
    expect(api.dispense.mock.calls[1]).toEqual(first);
    expect(first[1]).toHaveLength(36);
    expect(component.page).toBe('history');
    expect(component.history).toEqual([original]);
    expect(component.message).toBe('Dispensing recorded.');
  });

  it('reuses an unconfirmed dispensing key after leaving and reopening the page', async () => {
    const { component, harness } = await openReview();
    api.dispense.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await component.save();
    const first = api.dispense.mock.calls[0];

    await harness.navigateByUrl('/');
    const reopened = await harness.navigateByUrl(
      '/dispensing?shareId=share-1#dispense',
      Dispensing,
    );
    await harness.fixture.whenStable();
    reopened.store.quantities['item-1'] = 8;
    reopened.review();
    await harness.fixture.whenStable();
    await reopened.save();

    expect(reopened).not.toBe(component);
    expect(api.dispense.mock.calls[1]).toEqual(first);
    expect(
      Object.keys(sessionStorage).some((key) => key.startsWith('ml188-pending-dispense:')),
    ).toBe(false);
  });

  it('clears prescription details when the save is denied after review', async () => {
    const { component } = await openReview();
    api.dispense.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await component.save();
    expect(component.error).toContain('Access denied');
    expect(component.store.details).toBeNull();
    expect(component.pending).toBeNull();
    expect(api.history).not.toHaveBeenCalled();
  });

  it('loads history without a share, reverses a whole event and renders the persisted reason', async () => {
    const { component, harness } = await open('/dispensing#history');
    expect(api.prescription).not.toHaveBeenCalled();
    component.selectReversal(original);
    await harness.fixture.whenStable();
    expect(component.page).toBe('reversal');
    await component.reverse();
    expect(api.reverse).not.toHaveBeenCalled();
    component.reason = ' Incorrect supply ';
    api.history.mockResolvedValue([
      { ...original, id: 'event-2', reversal_of_id: original.id, reason: 'Incorrect supply' },
      original,
    ]);
    await component.reverse();
    await harness.fixture.whenStable();
    expect(api.reverse).toHaveBeenCalledWith('event-1', 'Incorrect supply', expect.any(String));
    expect(component.canReverse(original)).toBe(false);
    expect(harness.routeNativeElement?.textContent).toContain('Incorrect supply');
  });

  it('loads the prescription but redirects a refreshed confirmation with no draft', async () => {
    const { component } = await open('/dispensing?shareId=share-1#confirm');
    expect(TestBed.inject(Router).url).toBe('/dispensing?shareId=share-1#dispense');
    expect(component.prescriptionState).toBe('ready');
    expect(api.dispense).not.toHaveBeenCalled();
  });

  it('shows a separate medicine strength to pharmacists', async () => {
    const { component, harness } = await open('/dispensing?shareId=share-1');
    const text = () => harness.routeNativeElement?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(text()).toContain('Test Medicine · 500 mg · 1 tablet');
    expect(component.store.items[0].strength).toBe('500 mg');
  });

  it('handles prescriptions with no supplied strength in the pharmacist view', async () => {
    api.prescription.mockResolvedValueOnce(prescription('tablet', null));
    const { harness } = await open('/dispensing?shareId=share-1');
    const text = () => harness.routeNativeElement?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(text()).toContain('Test Medicine · 1 tablet');
    expect(text()).not.toContain('Test Medicine · 500 mg');
    expect(text()).not.toMatch(/undefined|null/);
  });

  it('ignores an earlier history response when the account changes', async () => {
    let resolve!: (events: DispensingHistoryEvent[]) => void;
    api.history.mockReturnValueOnce(
      new Promise<DispensingHistoryEvent[]>((done) => {
        resolve = done;
      }),
    );
    const { component, harness } = await open('/dispensing#history');
    api.history.mockResolvedValue([]);
    TestBed.inject(ActiveRoleService).setAccountRoles('other-pharmacist', ['pharmacist']);
    resolve([original]);
    await harness.fixture.whenStable();
    expect(component.history).toEqual([]);
  });
});
