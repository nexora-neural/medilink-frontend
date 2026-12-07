import { Injectable } from '@angular/core';
import {
  ConfirmedPrescription,
  DispensingInput,
  DispensingUnit,
  SupplyItem,
} from './dispensing-api.service';

interface Medicine {
  id: string;
  name: string;
  strength: string | null;
  dose: string;
  instructions: string | null;
  remaining: number;
  unit: DispensingUnit;
}

@Injectable()
export class DispensingStore {
  details: ConfirmedPrescription | null = null;
  items: Medicine[] = [];
  quantities: Record<string, number | null> = {};
  notes = '';

  setPrescription(details: ConfirmedPrescription | null): void {
    this.details = details;
    this.items =
      details?.prescription.items.flatMap(({ item, remaining_quantity }) => {
        const unit = item.quantity_unit;
        const remaining = Number(remaining_quantity);
        if (
          (unit !== 'tablet' && unit !== 'capsule' && unit !== 'mL') ||
          item.quantity === null ||
          !Number.isFinite(remaining) ||
          remaining < 0
        ) {
          return [];
        }
        return [
          {
            id: item.id,
            name: item.medicine_name_snapshot,
            strength: item.strength ?? null,
            dose: item.dose_text,
            instructions: item.instructions,
            remaining,
            unit,
          },
        ];
      }) ?? [];
  }

  clearDraft(): void {
    this.quantities = {};
    this.notes = '';
  }

  validate(): string {
    if (!this.details || Date.parse(this.details.expiresAt) <= Date.now()) {
      return 'A current confirmed prescription share is required.';
    }
    for (const item of this.items) {
      const quantity = this.quantities[item.id] ?? 0;
      if (
        !Number.isFinite(quantity) ||
        quantity < 0 ||
        quantity > item.remaining ||
        (item.unit === 'mL'
          ? !/^\d+(\.\d{1,3})?$/.test(String(quantity))
          : !Number.isInteger(quantity))
      ) {
        return 'Enter whole tablet or capsule counts, or mL to three decimal places, within the remaining amount.';
      }
    }
    if (!this.items.some((item) => (this.quantities[item.id] ?? 0) > 0)) {
      return 'Enter a positive quantity for at least one medicine.';
    }
    return this.notes.trim().length > 1000 ? 'Use 1,000 characters or fewer for notes.' : '';
  }

  payload(): DispensingInput | null {
    if (this.validate() || !this.details) return null;
    const items: SupplyItem[] = this.items.flatMap(({ id, unit }) => {
      const quantity = this.quantities[id] ?? 0;
      return quantity > 0 ? [{ prescription_item_id: id, quantity, quantity_unit: unit }] : [];
    });
    return {
      share_id: this.details.shareId,
      organization_id: this.details.organizationId,
      items,
      notes: this.notes.trim() || null,
    };
  }
}
