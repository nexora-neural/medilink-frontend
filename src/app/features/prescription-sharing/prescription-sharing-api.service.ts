import { inject, Injectable } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { ActiveRoleService } from '../../core/context/active-role.service';
import { ActiveOrganizationService } from '../../core/context/active-organization.service';
import { OrganizationsService } from '../administration/organizations/organizations.service';
import { PrescriptionApiService } from '../prescriptions/services/prescription-api.service';
import {
  PrescriptionShare,
  PrescriptionSharingPort,
  SharingData,
  SharedPrescription,
} from './prescription-sharing.models';

interface ShareRow {
  id: string;
  prescription_id: string;
  status: PrescriptionShare['status'];
  created_at: string;
  claim_expires_at: string;
  confirmed_at: string | null;
  confirmed_access_expires_at: string | null;
}

interface ShareDetail {
  share: ShareRow;
  pharmacist: {
    user_id: string;
    display_name: string;
    verification_status: string;
    organization_id: string;
    organization_name: string;
  } | null;
}

interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

@Injectable()
export class PrescriptionSharingApiService implements PrescriptionSharingPort {
  private readonly auth = inject(AuthService);
  private readonly role = inject(ActiveRoleService);
  private readonly membership = inject(ActiveOrganizationService);
  private readonly organizations = inject(OrganizationsService);
  private readonly prescriptions = inject(PrescriptionApiService);

  async load(): Promise<SharingData> {
    const account = this.role.activeAccountId();
    const role = this.role.activeRole();
    if (!account || (role !== 'Patient' && role !== 'Pharmacist')) throw new Error('Access denied');
    const isPatient = role === 'Patient';
    const path = isPatient ? 'me/prescription-shares' : 'me/prescription-share-claims';
    const collect = async <T>(getPage: (page: number) => Promise<Page<T>>): Promise<T[]> => {
      const all: T[] = [];
      for (let page = 1; ; page++) {
        if (this.role.activeAccountId() !== account || this.role.activeRole() !== role) {
          throw new Error('Session changed');
        }
        const result = await getPage(page);
        all.push(...result.items);
        if (!result.items.length || page * result.page_size >= result.total) return all;
      }
    };
    const shares = collect((page) =>
      this.auth.getAuthorized<Page<ShareDetail>>(`${path}?page=${page}&page_size=100`),
    );
    if (isPatient) {
      const [records, history] = await Promise.all([
        collect((page) => this.prescriptions.list(account, page, 100)),
        shares,
      ]);
      const dateFmt = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const labelById = new Map<string, string>();
      const prescriptions = records.flatMap(({ prescription: rx, items }) => {
        const meds = items
          .map((item) => [item.medicine_name_snapshot, item.strength].filter(Boolean).join(' '))
          .filter(Boolean)
          .join(', ');
        const dateValue = rx.issued_at ?? rx.created_at;
        const formattedDate =
          dateValue && !Number.isNaN(Date.parse(dateValue))
            ? dateFmt.format(new Date(dateValue))
            : '';
        const humanLabel = meds
          ? `${meds}${formattedDate ? ` (${formattedDate})` : ''} · #${rx.id.slice(0, 8)}`
          : this.label(rx.id);
        labelById.set(rx.id, humanLabel);

        return rx.source === 'doctor' && rx.status === 'active'
          ? [
              {
                id: rx.id,
                label: humanLabel,
                source: 'doctor' as const,
                status: 'active' as const,
              },
            ]
          : [];
      });
      return {
        prescriptions,
        shares: history.map(({ share, pharmacist }) =>
          this.map(share, pharmacist, labelById.get(share.prescription_id)),
        ),
        pharmacies: [],
      };
    }

    const approved = new Set(this.membership.availableMemberships().map((m) => m.organization_id));
    const [organizations, history] = await Promise.all([
      this.organizations.listPublicOrganizations(),
      shares,
    ]);
    return {
      prescriptions: [],
      pharmacies: organizations.filter((org) => org.type === 'pharmacy' && approved.has(org.id)),
      shares: history.map(({ share, pharmacist }) => this.map(share, pharmacist)),
    };
  }

  async create(prescriptionId: string) {
    const result = await this.auth.postAuthorized<{ share: ShareRow; claim_token: string }>(
      'prescription-shares',
      { prescription_id: prescriptionId },
    );
    return { share: this.map(result.share, null), claimToken: result.claim_token };
  }

  claim(token: string, organizationId: string) {
    return this.update('prescription-shares/claim', {
      claim_token: token,
      organization_id: organizationId,
    });
  }

  async confirm(id: string) {
    const { share, pharmacist } = await this.auth.postAuthorizedWithoutBody<ShareDetail>(
      `prescription-shares/${encodeURIComponent(id)}/confirm`,
    );
    return this.map(share, pharmacist);
  }

  revoke(id: string, reason: string) {
    return this.update(`prescription-shares/${encodeURIComponent(id)}/revoke`, { reason });
  }

  prescription(id: string): Promise<SharedPrescription> {
    return this.auth.getAuthorized<SharedPrescription>(
      `prescription-shares/${encodeURIComponent(id)}/prescription`,
    );
  }

  async share(id: string): Promise<PrescriptionShare> {
    const { share, pharmacist } = await this.auth.getAuthorized<ShareDetail>(
      `prescription-shares/${encodeURIComponent(id)}`,
    );
    return this.map(share, pharmacist);
  }

  private async update(path: string, body: unknown): Promise<PrescriptionShare> {
    const { share, pharmacist } = await this.auth.postAuthorized<ShareDetail>(path, body);
    return this.map(share, pharmacist);
  }

  private label(id: string): string {
    return `Doctor-issued prescription · ${id.slice(0, 8)}`;
  }

  private map(
    row: ShareRow,
    pharmacist: ShareDetail['pharmacist'],
    customLabel?: string,
  ): PrescriptionShare {
    return {
      id: row.id,
      prescriptionId: row.prescription_id,
      prescriptionLabel: customLabel ?? this.label(row.prescription_id),
      status: row.status,
      createdAt: row.created_at,
      claimExpiresAt: row.claim_expires_at,
      confirmedAt: row.confirmed_at ?? undefined,
      accessExpiresAt: row.confirmed_access_expires_at ?? undefined,
      identity: pharmacist
        ? {
            pharmacistId: pharmacist.user_id,
            name: pharmacist.display_name,
            organizationId: pharmacist.organization_id,
            pharmacy: pharmacist.organization_name,
            verification: pharmacist.verification_status,
          }
        : undefined,
    };
  }
}
