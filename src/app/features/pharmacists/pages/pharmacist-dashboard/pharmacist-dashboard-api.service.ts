import { inject, Injectable } from '@angular/core';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { OrganizationsService } from '../../../administration/organizations/organizations.service';
import {
  PharmacistDashboardEvent,
  PharmacistDashboardShare,
  PharmacistDashboardSummary,
} from './models/pharmacist-dashboard.models';

interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

interface ShareClaim {
  share: {
    id: string;
    prescription_id: string;
    status: 'created' | 'claimed' | 'confirmed' | 'expired' | 'revoked';
    claim_expires_at: string;
    confirmed_access_expires_at: string | null;
  };
}

interface DispensingHistory {
  id: string;
  prescription_reference: string;
  dispensed_at: string;
  reversal_of_id: string | null;
  items: {
    id: string;
    quantity: number;
    quantity_unit: string;
  }[];
}

export interface PharmacistDashboardData {
  pharmacistName: string;
  summary: PharmacistDashboardSummary;
  shares: PharmacistDashboardShare[];
  events: PharmacistDashboardEvent[];
}

@Injectable({ providedIn: 'root' })
export class PharmacistDashboardApiService {
  private readonly auth = inject(AuthService);
  private readonly organizations = inject(OrganizationsService);

  async load(accountId: string, isCurrent: () => boolean): Promise<PharmacistDashboardData> {
    const me = await this.auth.getOwnProfile();

    if (
      me.user.id !== accountId ||
      !isCurrent() ||
      !me.roles.includes('pharmacist') ||
      me.professional_profile?.role !== 'pharmacist' ||
      me.professional_profile.verification_status !== 'approved'
    ) {
      throw new DashboardPermissionError();
    }

    const memberships = me.memberships.filter(
      (membership) => membership.role === 'pharmacist' && membership.status === 'approved',
    );

    if (!memberships.length) {
      throw new DashboardPermissionError();
    }

    const [organizations, claims, history] = await Promise.all([
      this.organizations.listPublicOrganizations(),
      this.allPages<ShareClaim>('me/prescription-share-claims', isCurrent),
      this.auth.getAuthorized<Page<DispensingHistory>>('me/dispensing-events?page=1&page_size=3'),
    ]);

    const pharmacies = organizations.filter(
      (organization) =>
        organization.type === 'pharmacy' &&
        memberships.some((membership) => membership.organization_id === organization.id),
    );

    if (!pharmacies.length) {
      throw new DashboardPermissionError();
    }

    const pharmacyName = pharmacies.length === 1 ? pharmacies[0].name : 'Multiple pharmacies';

    const now = Date.now();

    const liveClaims = claims.filter(({ share }) => {
      if (share.status !== 'claimed' && share.status !== 'confirmed') {
        return false;
      }

      const expiresAt =
        share.status === 'confirmed' ? share.confirmed_access_expires_at : share.claim_expires_at;

      return !!expiresAt && Date.parse(expiresAt) > now;
    });

    const shares: PharmacistDashboardShare[] = liveClaims.map(({ share }) => ({
      id: share.id,
      reference: `Prescription #${share.prescription_id.slice(0, 8)}`,
      detail: share.status === 'confirmed' ? 'Confirmed access' : 'Awaiting patient confirmation',
      status: share.status === 'confirmed' ? 'Confirmed' : 'Claimed',
    }));

    const events: PharmacistDashboardEvent[] = history.items
      .flatMap((event) =>
        event.items.map((item) => ({
          id: `${event.id}:${item.id}`,
          item: `Prescription #${event.prescription_reference.slice(0, 8)}`,
          quantity: Number(item.quantity),
          unit: item.quantity_unit,
          date: event.dispensed_at,
          status: event.reversal_of_id ? 'Reversal' : 'Recorded',
        })),
      )
      .slice(0, 3);

    return {
      pharmacistName: this.firstName(me),
      summary: {
        claimedShares: liveClaims.length,
        dispensingEvents: history.total,
        pharmacy: pharmacyName,
        verification: 'Verified',
      },
      shares,
      events,
    };
  }

  private firstName(me: MeResponse): string {
    return me.user.display_name.trim().split(/\s+/)[0] || 'Pharmacist';
  }

  private async allPages<T>(path: string, isCurrent: () => boolean): Promise<T[]> {
    const items: T[] = [];

    for (let page = 1; ; page++) {
      if (!isCurrent()) throw new DashboardPermissionError();
      const result = await this.auth.getAuthorized<Page<T>>(`${path}?page=${page}&page_size=100`);

      items.push(...result.items);

      if (!result.items.length || page * result.page_size >= result.total) {
        return items;
      }
    }
  }
}

export class DashboardPermissionError extends Error {}
