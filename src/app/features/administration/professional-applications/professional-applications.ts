import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { UiState } from '../../../shared/components/ui-state/ui-state';
import {
  ProfessionalApplication,
  ProfessionalApplicationsService,
} from './professional-applications.service';

import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
import { AppBadge } from '../../../shared/components/badge/badge';
import { AppCard } from '../../../shared/components/card/card';
import { AppPagination } from '../../../shared/components/pagination/app-pagination';
import { AppSelect, SelectOption } from '../../../shared/components/select/app-select';
import { ShortReferencePipe } from '../../../shared/pipes/short-reference.pipe';
import { shortReference } from '../../../shared/utils/short-reference';
import { matchesAllSearchTerms } from '../../../shared/utils/search-text';
@Component({
  selector: 'app-professional-applications',
  imports: [ShortReferencePipe, RouterLink, UiState, AppButton, PageHeader, AppBadge, AppCard, AppPagination, AppSelect],
  templateUrl: './professional-applications.html',
  styleUrl: './professional-applications.scss',
})
export class ProfessionalApplications implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly service = inject(ProfessionalApplicationsService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly workspaceLabel = computed(() =>
    this.router.url.startsWith('/super-admin') ? 'SUPER ADMIN WORKSPACE' : 'ADMIN WORKSPACE',
  );

  private readonly applications = signal<readonly ProfessionalApplication[]>([]);

  protected readonly query = signal('');
  protected readonly searchQuery = signal('');

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  protected readonly pageSize = 20;
  protected readonly currentPage = signal(1);

  protected readonly selectedRole = signal('');
  protected readonly selectedStatus = signal('');

  protected readonly roles = ['Doctor', 'Pharmacist', 'Lab Staff'];

  protected readonly statuses = [
    'Not submitted',
    'Pending',
    'Approved',
    'Rejected',
    'Information requested',
    'Suspended',
  ];
  protected readonly roleOptions: SelectOption[] = [
    { value: '', label: 'All roles' },
    ...this.roles.map((role) => ({ value: role, label: role })),
  ];
  protected readonly statusOptions: SelectOption[] = [
    { value: '', label: 'All statuses' },
    ...this.statuses.map((status) => ({ value: status, label: status })),
  ];

  protected readonly visibleApplications = computed(() => {
    const query = this.query().trim().toLowerCase();
    const role = this.selectedRole();
    const status = this.selectedStatus();

    return this.applications().filter((item) => {
      const matchesSearch = matchesAllSearchTerms(query, [
        item.name,
        item.id,
        shortReference(item.id, 'APP'),
        item.userId,
        item.role,
        item.organization,
        item.registration,
        item.status,
      ]);

      const matchesRole = !role || item.role === role;

      const matchesStatus = !status || item.status === status;

      return matchesSearch && matchesRole && matchesStatus;
    });
  });

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.visibleApplications().length / this.pageSize)),
  );

  protected readonly paginatedApplications = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());

    const start = (page - 1) * this.pageSize;

    return this.visibleApplications().slice(start, start + this.pageSize);
  });

  constructor() {
    afterNextRender(() => this.focusHeading());
  }

  private focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('app-page-header h1')?.focus();
  }

  ngOnInit(): void {
    this.load();
  }

  protected onSearchInput(value: string): void {
    this.query.set(value);
    this.search();
  }

  protected search(): void {
    const value = this.query().trim().toLowerCase();

    this.currentPage.set(1);

    this.searchQuery.set(value);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.searchQuery.set('');
    this.selectedRole.set('');
    this.selectedStatus.set('');
    this.currentPage.set(1);
  }

  protected previousPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update((page) => page - 1);
    }
  }

  protected nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.currentPage.update((page) => page + 1);
    }
  }

  protected load(): void {
    this.currentPage.set(1);
    this.state.set('loading');

    this.service
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (applications) => {
          this.applications.set(applications);
          this.state.set('ready');
        },
        error: () => this.state.set('error'),
      });
  }
}
