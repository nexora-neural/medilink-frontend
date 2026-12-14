import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Organization, OrganizationStatus, OrganizationsService } from './organizations.service';
import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { AppPagination } from '../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../shared/components/select/app-select';
import { AppBadge, BadgeVariant } from '../../../shared/components/badge/badge';
import { AppCard } from '../../../shared/components/card/card';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
import { shortReference } from '../../../shared/utils/short-reference';
import { matchesAllSearchTerms } from '../../../shared/utils/search-text';
@Component({
  selector: 'app-admin-organizations',
  standalone: true,
  imports: [RouterLink, AppButton, AppBadge, AppCard, PageHeader, AppPagination, AppSelect, ShortReferencePipe],
  templateUrl: './organizations.html',
  styleUrl: './organizations.scss',
})
export class Organizations implements OnInit {
  private readonly organizationsApi = inject(OrganizationsService);

  readonly organizations = signal<Organization[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly query = signal('');
  readonly searchQuery = signal('');
  readonly selectedType = signal('');
  readonly selectedStatus = signal('');

  readonly pageSize = 20;
  readonly currentPage = signal(1);

  readonly organizationTypes = computed(() =>
    [...new Set(this.organizations().map((item) => item.type))].sort(),
  );
  readonly typeOptions = computed<SelectOption[]>(() => [
    { value: '', label: 'All types' },
    ...this.organizationTypes().map((type) => ({ value: type, label: this.typeLabel(type) })),
  ]);

  readonly statuses: OrganizationStatus[] = [
    'pending',
    'active',
    'rejected',
    'suspended',
    'inactive',
  ];
  readonly statusOptions: SelectOption[] = [
    { value: '', label: 'All statuses' },
    ...this.statuses.map((status) => ({ value: status, label: this.statusLabel(status) })),
  ];

  readonly filteredOrganizations = computed(() => {
    const query = this.searchQuery();
    const type = this.selectedType();
    const status = this.selectedStatus();

    return this.organizations().filter((organization) => {
      const matchesSearch = matchesAllSearchTerms(query, [
        organization.name,
        organization.id,
        shortReference(organization.id, 'ORG'),
        organization.registration_ref,
        organization.type,
        organization.status,
      ]);

      const matchesType = !type || organization.type === type;

      const matchesStatus = !status || organization.status === status;

      return matchesSearch && matchesType && matchesStatus;
    });
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredOrganizations().length / this.pageSize)),
  );

  readonly paginatedOrganizations = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;

    return this.filteredOrganizations().slice(start, start + this.pageSize);
  });

  ngOnInit(): void {
    void this.loadOrganizations();
  }

  async loadOrganizations(): Promise<void> {
    this.loading.set(true);
    this.error.set('');

    try {
      this.organizations.set(await this.organizationsApi.listOrganizations());

      this.currentPage.set(1);
    } catch {
      this.error.set('Organizations could not be loaded. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }

  onSearchInput(value: string): void {
    this.query.set(value);
    this.search();
  }

  search(): void {
    const value = this.query().trim();

    this.searchQuery.set(value);
    this.currentPage.set(1);
  }

  onTypeChange(value: string): void {
    this.selectedType.set(value);
    this.currentPage.set(1);
  }

  onStatusChange(value: string): void {
    this.selectedStatus.set(value);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.query.set('');
    this.searchQuery.set('');
    this.selectedType.set('');
    this.selectedStatus.set('');
    this.currentPage.set(1);
  }

  previousPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update((page) => page - 1);
    }
  }

  nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update((page) => page + 1);
    }
  }

  statusLabel(status: OrganizationStatus): string {
    if (status === 'active') return 'Approved';

    return status.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
  }

  statusVariant(status: OrganizationStatus): BadgeVariant {
    if (status === 'active') return 'success';
    if (status === 'pending') return 'warning';
    if (status === 'rejected' || status === 'suspended') return 'danger';
    return 'neutral';
  }

  typeLabel(type: string): string {
    return type.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
}
