import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PrescriptionLiveList } from './prescription-live-list';

import { ActiveRoleService } from '../../../../core/context/active-role.service';
import { SAMPLE_DOCTOR_ID } from '../../data/prescription-draft.samples';
import {
  canEditPrescriptionDraft,
  PrescriptionDraft,
  PrescriptionPageState,
  PrescriptionStatus,
} from '../../models/prescription-draft.model';
import { PrescriptionDraftPreviewStore } from '../../services/prescription-draft-preview.store';

import { AppButton } from '../../../../shared/components/button/button';
import { AppCard } from '../../../../shared/components/card/card';
import { AppBadge } from '../../../../shared/components/badge/badge';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppSelect, SelectOption } from '../../../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../../../shared/pipes/short-reference.pipe';
@Component({
  selector: 'app-prescription-list',
  standalone: true,
  imports: [ShortReferencePipe, DatePipe, RouterLink, PrescriptionLiveList, AppButton, AppCard, AppBadge, PageHeader, AppSelect],
  templateUrl: './prescription-list.html',
  styleUrl: './prescription-list.scss',
})
export class PrescriptionList {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly roles = inject(ActiveRoleService);
  private readonly store = inject(PrescriptionDraftPreviewStore);

  readonly pageState = signal<PrescriptionPageState>('ready');
  readonly searchTerm = signal('');
  readonly statusFilter = signal('all');
  readonly statusOptions: SelectOption[] = [
    { value: 'all', label: 'All statuses' },
    { value: 'draft', label: 'Draft' },
    { value: 'active', label: 'Active' },
    { value: 'superseded', label: 'Superseded' },
    { value: 'completed', label: 'Completed' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'discontinued', label: 'Discontinued' },
  ];
  readonly favorites = computed(() => {
    const doctorId = this.roles.activeAccountId();
    return doctorId ? this.store.listFavorites(doctorId) : [];
  });
  readonly templates = computed(() => {
    const doctorId = this.roles.activeAccountId();
    return doctorId ? this.store.listTemplates(doctorId) : [];
  });
  readonly renewalId = signal('');
  readonly renewalReason = signal('');
  readonly renewalError = signal('');
  readonly renewalPending = signal(false);
  readonly statusLabels: Record<PrescriptionStatus, string> = {
    draft: 'Draft',
    active: 'Active',
    superseded: 'Superseded',
    completed: 'Completed',
    cancelled: 'Cancelled',
    discontinued: 'Discontinued',
  };

  readonly permitted = computed(() => this.roles.activeRole() === 'Doctor');
  readonly previewMode = computed(() => this.routePreview());

  private readonly routePreview = signal(false);

  readonly prescriptions = computed(() => {
    if (!this.permitted() || this.pageState() !== 'ready') return [];

    const query = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();

    return this.store
      .list()
      .filter(
        (prescription) =>
          (status === 'all' || prescription.status === status) &&
          (!query ||
            [prescription.id, prescription.patientName, prescription.patientReference].some(
              (value) => value.toLowerCase().includes(query),
            )),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const preview = params.get('preview');
      this.routePreview.set(
        preview === 'ready' ||
          preview === 'loading' ||
          preview === 'empty' ||
          preview === 'error' ||
          preview === 'denied',
      );

      this.pageState.set(
        preview === 'loading' || preview === 'empty' || preview === 'error' || preview === 'denied'
          ? preview
          : 'ready',
      );
    });
  }

  search(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  filterStatus(value: string): void {
    this.statusFilter.set(value);
  }

  canEdit(prescription: PrescriptionDraft): boolean {
    return this.permitted() && canEditPrescriptionDraft(prescription, SAMPLE_DOCTOR_ID);
  }

  canRenew(prescription: PrescriptionDraft): boolean {
    return (
      this.permitted() &&
      prescription.source === 'doctor' &&
      prescription.ownerDoctorId === SAMPLE_DOCTOR_ID &&
      (prescription.status === 'active' || prescription.status === 'completed')
    );
  }

  openRenewal(prescription: PrescriptionDraft): void {
    if (!this.canRenew(prescription)) return;
    this.renewalId.set(prescription.id);
    this.renewalReason.set('');
    this.renewalError.set('');
  }

  cancelRenewal(): void {
    if (this.renewalPending()) return;
    this.renewalId.set('');
    this.renewalReason.set('');
    this.renewalError.set('');
  }

  async createRenewalDraft(prescription: PrescriptionDraft): Promise<void> {
    if (!this.canRenew(prescription) || this.renewalId() !== prescription.id) return;
    const reason = this.renewalReason().trim();
    if (!reason || reason.length > 1000) {
      this.renewalError.set('Enter a reason between 1 and 1000 characters.');
      return;
    }

    this.renewalPending.set(true);
    this.renewalError.set('');
    try {
      const draft = this.store.createLinkedDraft(prescription.id, 'renew', reason);
      const navigated = await this.router.navigate(
        ['/workspace/doctor/prescriptions', draft.id, 'edit'],
        { queryParams: { preview: 'ready' } },
      );
      if (!navigated) {
        this.renewalError.set(
          'A sample draft was created. Open it from the prescription list to continue editing.',
        );
      }
    } catch (error) {
      this.renewalError.set(
        error instanceof Error ? error.message : 'Unable to prepare a sample renewal draft.',
      );
    } finally {
      this.renewalPending.set(false);
    }
  }

  removeFavorite(id: string): void {
    const doctorId = this.roles.activeAccountId();
    if (!this.permitted() || !doctorId) return;
    this.store.removeFavorite(doctorId, id);
  }

  removeTemplate(id: string): void {
    const doctorId = this.roles.activeAccountId();
    if (!this.permitted() || !doctorId) return;
    this.store.removeTemplate(doctorId, id);
  }

  retry(): void {
    if (!this.permitted() || this.pageState() !== 'error') return;

    this.pageState.set('ready');
  }
}
