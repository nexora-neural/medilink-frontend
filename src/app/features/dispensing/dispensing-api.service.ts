import { inject, Injectable } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { PrescriptionSharingApiService } from '../prescription-sharing/prescription-sharing-api.service';
import {
  currentStatus,
  SharedPrescription,
} from '../prescription-sharing/prescription-sharing.models';

export type DispensingUnit = 'tablet' | 'capsule' | 'mL';

export interface SupplyItem {
  prescription_item_id: string;
  quantity: number;
  quantity_unit: DispensingUnit;
}

export interface DispensingInput {
  share_id: string;
  organization_id: string;
  items: SupplyItem[];
  notes: string | null;
}

export interface DispensingHistoryEvent {
  id: string;
  prescription_reference: string;
  organization_id: string;
  dispensed_at: string;
  reversal_of_id: string | null;
  reason: string | null;
  items: {
    id: string;
    prescription_item_id: string;
    quantity: number;
    quantity_unit: string;
  }[];
}

export interface ConfirmedPrescription {
  shareId: string;
  organizationId: string;
  pharmacy: string;
  expiresAt: string;
  prescription: SharedPrescription;
}

interface HistoryPage {
  items: DispensingHistoryEvent[];
  page_size: number;
  total: number;
}

@Injectable()
export class DispensingApiService {
  private readonly auth = inject(AuthService);
  private readonly role = inject(ActiveRoleService);
  private readonly sharing = inject(PrescriptionSharingApiService);

  async prescription(shareId: string): Promise<ConfirmedPrescription | null> {
    const account = this.role.activeAccountId();
    const share = await this.sharing.share(shareId);
    if (
      !account ||
      this.role.activeAccountId() !== account ||
      this.role.activeRole() !== 'Pharmacist' ||
      share.identity?.pharmacistId !== account ||
      !share.accessExpiresAt ||
      currentStatus(share, Date.now()) !== 'confirmed'
    ) {
      return null;
    }
    const prescription = await this.sharing.prescription(shareId);
    if (currentStatus(share, Date.now()) !== 'confirmed') return null;
    return {
      shareId: share.id,
      organizationId: share.identity.organizationId,
      pharmacy: share.identity.pharmacy,
      expiresAt: share.accessExpiresAt,
      prescription,
    };
  }

  async history(): Promise<DispensingHistoryEvent[]> {
    const account = this.role.activeAccountId();
    const events = new Map<string, DispensingHistoryEvent>();
    for (let page = 1; ; page++) {
      if (
        !account ||
        this.role.activeAccountId() !== account ||
        this.role.activeRole() !== 'Pharmacist'
      ) {
        throw new Error('The pharmacist session changed.');
      }
      const result = await this.auth.getAuthorized<HistoryPage>(
        `me/dispensing-events?page=${page}&page_size=100`,
      );
      for (const event of result.items) events.set(event.id, event);
      if (!result.items.length || page * result.page_size >= result.total) {
        return [...events.values()];
      }
    }
  }

  dispense(payload: DispensingInput, key: string): Promise<unknown> {
    return this.auth.postAuthorizedWithKey('dispensing-events', payload, key);
  }

  reverse(eventId: string, reason: string, key: string): Promise<unknown> {
    return this.auth.postAuthorizedWithKey(
      `dispensing-events/${encodeURIComponent(eventId)}/reversal`,
      { reason },
      key,
    );
  }
}
