import { DispensingStore } from './dispensing.store';
import { prescription } from './dispensing-test-data';

describe('DispensingStore', () => {
  it('sends only a positive item quantity with the exact backend IDs and unit', () => {
    const store = new DispensingStore();
    store.setPrescription(prescription());
    expect(store.items[0].strength).toBe('500 mg');
    store.quantities = { 'item-1': 8, stale: 5 };
    store.notes = '  supplied  ';
    expect(store.payload()).toEqual({
      share_id: 'share-1',
      organization_id: 'pharmacy-1',
      items: [{ prescription_item_id: 'item-1', quantity: 8, quantity_unit: 'tablet' }],
      notes: 'supplied',
    });
  });

  it('preserves a missing optional medicine strength as null', () => {
    const store = new DispensingStore();
    store.setPrescription(prescription('tablet', null));
    expect(store.items[0].strength).toBeNull();
  });

  it('rejects empty, negative, fractional count and over-remaining quantities', () => {
    const store = new DispensingStore();
    store.setPrescription(prescription());
    for (const quantity of [null, 0, -1, 1.5, 21, Number.NaN]) {
      store.quantities['item-1'] = quantity;
      expect(store.payload()).toBeNull();
    }
  });

  it('accepts fractional mL to three decimal places', () => {
    const store = new DispensingStore();
    store.setPrescription(prescription('mL'));
    store.quantities['item-1'] = 0.125;
    expect(store.payload()?.items[0].quantity).toBe(0.125);
    store.quantities['item-1'] = 0.0125;
    expect(store.payload()).toBeNull();
  });
});
