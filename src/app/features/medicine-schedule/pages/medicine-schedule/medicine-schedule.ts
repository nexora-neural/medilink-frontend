import { Component, Input, computed, inject, signal } from '@angular/core';

import { UiState } from '../../../../shared/components/ui-state/ui-state';
import {
  buildMedicationScheduleInput,
  httpStatus,
  MEDICATION_SCHEDULE_TIMEZONE,
  MedicineScheduleApiService,
} from '../../services/medicine-schedule-api.service';
import {
  MedicationScheduleDetail,
  SchedulePrescriptionItem,
} from '../../models/medicine-schedule.model';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { AppButton } from '../../../../shared/components/button/button';
import { AppBadge, BadgeVariant } from '../../../../shared/components/badge/badge';
import { AppCard } from '../../../../shared/components/card/card';
import { AppPagination } from '../../../../shared/components/pagination/app-pagination';
import { AppSelect, type SelectOption } from '../../../../shared/components/select/app-select';

type PageState = 'loading' | 'ready' | 'error' | 'denied';
type SchedulableStatus = 'active' | 'paused' | 'cancelled';
type ReminderFilter = 'all' | 'active' | 'paused' | 'awaiting' | 'other';
type PrescriptionFilter = 'all' | 'active' | 'draft' | 'completed' | 'ended';
type PendingStatusAction = {
  schedule: MedicationScheduleDetail;
  status: SchedulableStatus;
};
type ScheduleGroupKey = 'active' | 'paused' | 'awaiting' | 'other';
interface ScheduleGroup {
  key: ScheduleGroupKey;
  title: string;
  description: string;
  items: SchedulePrescriptionItem[];
  totalItems: number;
}

@Component({
  selector: 'app-medicine-schedule',
  standalone: true,
  imports: [UiState, PageHeader, AppButton, AppBadge, AppCard, AppSelect, AppPagination],
  templateUrl: './medicine-schedule.html',
  styleUrl: './medicine-schedule.scss',
})
export class MedicineSchedule {
  @Input() embedded = false;
  private readonly api = inject(MedicineScheduleApiService);

  readonly pageState = signal<PageState>('loading');
  readonly patientId = signal('');
  readonly prescriptionItems = signal<SchedulePrescriptionItem[]>([]);
  readonly schedules = signal<MedicationScheduleDetail[]>([]);
  readonly selectedTimes = signal<Record<string, string[]>>({});
  readonly confirmedTimes = signal<Record<string, boolean>>({});
  readonly editingScheduleIds = signal<string[]>([]);
  readonly pendingStatusAction = signal<PendingStatusAction | null>(null);
  readonly statusReason = signal('');
  readonly searchQuery = signal('');
  readonly reminderFilter = signal<ReminderFilter>('all');
  readonly prescriptionFilter = signal<PrescriptionFilter>('all');
  readonly page = signal(1);
  readonly pageSize = signal(6);
  readonly pageSizeOptions: readonly number[] = [6, 12, 24];
  readonly reminderFilterOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All reminder statuses' },
    { value: 'active', label: 'Active reminders' },
    { value: 'paused', label: 'Paused reminders' },
    { value: 'awaiting', label: 'Awaiting confirmation' },
    { value: 'other', label: 'Other items' },
  ];
  readonly prescriptionFilterOptions: readonly SelectOption[] = [
    { value: 'all', label: 'All prescription statuses' },
    { value: 'active', label: 'Active' },
    { value: 'draft', label: 'Draft' },
    { value: 'completed', label: 'Completed' },
    { value: 'ended', label: 'Ended' },
  ];
  readonly savingKeys = signal<string[]>([]);
  readonly timezone = MEDICATION_SCHEDULE_TIMEZONE;
  readonly message = signal('');
  readonly error = signal('');

  readonly activeScheduleCount = computed(
    () => this.schedules().filter((item) => this.isCurrentSchedule(item)).length,
  );

  readonly awaitingConfirmationCount = computed(
    () =>
      this.prescriptionItems().filter(
        (item) => this.canStartSchedule(item) && !this.currentSchedule(item.item.id),
      ).length,
  );

  readonly prescriptionGroups = computed(() => {
    const groups: ScheduleGroup[] = [
      {
        key: 'active',
        title: 'Active reminders',
        description: 'Reminder delivery is on for these prescriptions.',
        items: [],
        totalItems: 0,
      },
      {
        key: 'paused',
        title: 'Paused reminders',
        description: 'Saved reminder times are kept while delivery is paused.',
        items: [],
        totalItems: 0,
      },
      {
        key: 'awaiting',
        title: 'Awaiting confirmation',
        description: 'Eligible prescriptions that can have a daily reminder schedule set up.',
        items: [],
        totalItems: 0,
      },
      {
        key: 'other',
        title: 'Other prescription items',
        description: 'Draft, as-needed, unsupported, or ended items remain available for review.',
        items: [],
        totalItems: 0,
      },
    ];

    for (const item of this.prescriptionItems()) {
      const schedule = this.currentSchedule(item.item.id);
      const group =
        schedule?.schedule.status === 'active'
          ? groups[0]
          : schedule?.schedule.status === 'paused'
            ? groups[1]
            : this.canStartSchedule(item)
              ? groups[2]
              : groups[3];
      group.items.push(item);
    }

    return groups.filter((group) => group.items.length > 0);
  });

  readonly filteredPrescriptionGroups = computed(() => {
    const query = this.searchQuery().trim().toLocaleLowerCase();
    const groups = this.prescriptionGroups();

    return groups
      .filter((group) => this.reminderFilter() === 'all' || group.key === this.reminderFilter())
      .map((group) => {
        const groupMatches = `${group.title} ${group.description}`
          .toLocaleLowerCase()
          .includes(query);
        const items = group.items.filter(({ item, prescription }) => {
          const matchesSearch =
            !query ||
            groupMatches ||
            [
              item.medicine_name_snapshot,
              item.dose_text,
              item.route ?? '',
              item.frequency,
              item.instructions ?? '',
              prescription.status,
            ].some((value) => value.toLocaleLowerCase().includes(query));
          return matchesSearch && this.matchesPrescriptionFilter(prescription.status);
        });
        return { ...group, items, totalItems: items.length };
      })
      .filter((group) => group.items.length > 0);
  });

  readonly totalFilteredItems = computed(() =>
    this.filteredPrescriptionGroups().reduce((total, group) => total + group.items.length, 0),
  );
  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.totalFilteredItems() / this.pageSize())),
  );
  readonly currentPage = computed(() => Math.min(this.page(), this.totalPages()));
  readonly paginatedPrescriptionGroups = computed(() => {
    const groups = this.filteredPrescriptionGroups();
    let skip = (this.currentPage() - 1) * this.pageSize();
    let remaining = this.pageSize();

    return groups
      .map((group) => {
        const start = Math.min(skip, group.items.length);
        skip = Math.max(0, skip - group.items.length);
        const items = group.items.slice(start, start + remaining);
        remaining -= items.length;
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  });
  readonly hasActiveFilters = computed(
    () =>
      !!this.searchQuery().trim() ||
      this.reminderFilter() !== 'all' ||
      this.prescriptionFilter() !== 'all',
  );

  constructor() {
    void this.load();
  }

  setSearchQuery(value: string): void {
    this.searchQuery.set(value);
    this.page.set(1);
  }

  setReminderFilter(value: string): void {
    if (this.reminderFilterOptions.some((option) => option.value === value)) {
      this.reminderFilter.set(value as ReminderFilter);
      this.page.set(1);
    }
  }

  setPrescriptionFilter(value: string): void {
    if (this.prescriptionFilterOptions.some((option) => option.value === value)) {
      this.prescriptionFilter.set(value as PrescriptionFilter);
      this.page.set(1);
    }
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.reminderFilter.set('all');
    this.prescriptionFilter.set('all');
    this.page.set(1);
  }

  setPage(page: number): void {
    this.page.set(Math.min(Math.max(Math.trunc(page), 1), this.totalPages()));
  }

  setPageSize(value: number): void {
    if (this.pageSizeOptions.includes(value)) {
      this.pageSize.set(value);
      this.page.set(1);
    }
  }

  private matchesPrescriptionFilter(status: string): boolean {
    switch (this.prescriptionFilter()) {
      case 'all':
        return true;
      case 'active':
      case 'draft':
      case 'completed':
        return status === this.prescriptionFilter();
      case 'ended':
        return ['cancelled', 'discontinued', 'superseded'].includes(status);
    }
  }

  async load(): Promise<PageState> {
    this.page.set(1);
    this.pageState.set('loading');
    this.patientId.set('');
    this.prescriptionItems.set([]);
    this.schedules.set([]);
    this.selectedTimes.set({});
    this.confirmedTimes.set({});
    this.editingScheduleIds.set([]);
    this.pendingStatusAction.set(null);
    this.statusReason.set('');
    this.savingKeys.set([]);
    this.message.set('');
    this.error.set('');

    try {
      const snapshot = await this.api.load();
      this.patientId.set(snapshot.patientId);
      this.prescriptionItems.set(snapshot.prescriptionItems);
      this.schedules.set(snapshot.schedules);
      this.selectedTimes.set(
        Object.fromEntries(
          snapshot.prescriptionItems.map(({ item, requiredDailyTimes }) => [
            this.newScheduleKey(item.id),
            this.initialTimes(item.suggested_reminder_times ?? [], requiredDailyTimes),
          ]),
        ),
      );
      this.pageState.set('ready');
      return 'ready';
    } catch (cause) {
      this.prescriptionItems.set([]);
      this.schedules.set([]);
      const status = httpStatus(cause);
      if (status === 401 || status === 403) {
        this.pageState.set('denied');
        this.error.set('Sign in with an active patient account to view your medicine schedules.');
        return 'denied';
      } else {
        this.pageState.set('error');
        this.error.set('The latest prescription and schedule data could not be loaded.');
        return 'error';
      }
    }
  }

  slots(item: SchedulePrescriptionItem, key?: string): number[] {
    const count = item.requiredDailyTimes;
    if (count !== null) {
      return Array.from({ length: count }, (_, index) => index);
    }
    const customLen = this.selectedTimes()[key ?? this.newScheduleKey(item.item.id)]?.length ?? 1;
    return Array.from({ length: Math.max(1, customLen) }, (_, index) => index);
  }

  addCustomTime(key: string): void {
    const defaults = ['08:00', '14:00', '20:00', '22:00', '10:00', '18:00'];
    this.selectedTimes.update((entries) => {
      const current = entries[key] ?? ['08:00'];
      if (current.length >= 6) return entries;
      const next = defaults.find((t) => !current.includes(t)) ?? '12:00';
      return { ...entries, [key]: [...current, next] };
    });
    this.confirmedTimes.update((entries) => ({ ...entries, [key]: false }));
  }

  removeCustomTime(key: string, slot: number): void {
    this.selectedTimes.update((entries) => {
      const current = entries[key] ?? [];
      if (current.length <= 1) return entries;
      return { ...entries, [key]: current.filter((_, idx) => idx !== slot) };
    });
    this.confirmedTimes.update((entries) => ({ ...entries, [key]: false }));
  }

  currentSchedule(itemId: string): MedicationScheduleDetail | null {
    return (
      this.schedules()
        .filter(
          (detail) =>
            detail.schedule.prescription_item_id === itemId && this.isCurrentSchedule(detail),
        )
        .sort((left, right) =>
          right.schedule.created_at.localeCompare(left.schedule.created_at),
        )[0] ?? null
    );
  }

  scheduleHistory(itemId: string): MedicationScheduleDetail[] {
    return this.schedules()
      .filter(
        (detail) =>
          detail.schedule.prescription_item_id === itemId && !this.isCurrentSchedule(detail),
      )
      .sort((left, right) => right.schedule.created_at.localeCompare(left.schedule.created_at));
  }

  isCurrentSchedule(detail: MedicationScheduleDetail): boolean {
    const status = detail.schedule.status;
    if (status !== 'active' && status !== 'paused') return false;
    return !detail.schedule.ends_at || Date.parse(detail.schedule.ends_at) > Date.now();
  }

  canStartSchedule(item: SchedulePrescriptionItem): boolean {
    return (
      item.prescription.status === 'active' &&
      item.prescription.issued_at !== null &&
      !item.item.is_prn &&
      !this.courseEnded(item)
    );
  }

  formatTimes(detail: MedicationScheduleDetail): string {
    return detail.times
      .map(({ time_of_day }) => time_of_day.slice(0, 5))
      .sort()
      .join(', ');
  }

  formatTimestamp(value: string, timezone: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Date unavailable';

    try {
      return new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: timezone,
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    }
  }

  statusClass(status: string): string {
    if (status === 'active' || status === 'paused' || status === 'draft') return status;
    return 'inactive';
  }

  statusVariant(status: string): BadgeVariant {
    if (status === 'active' || status === 'issued' || status === 'completed') return 'success';
    if (status === 'paused') return 'warning';
    if (status === 'draft' || status === 'cancelled') return 'neutral';
    return 'info';
  }

  statusIcon(status: string): string {
    return this.statusVariant(status) === 'success' ? 'check_circle' : '';
  }

  statusLabel(status: string, suffix = ''): string {
    const label = status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
    const titleCaseSuffix = suffix ? suffix.replace(/\b\w/g, (letter) => letter.toUpperCase()) : '';
    return titleCaseSuffix ? `${label} ${titleCaseSuffix}` : label;
  }

  selectionKey(itemId: string, schedule?: MedicationScheduleDetail | null): string {
    return schedule ? `${itemId}:${schedule.schedule.id}` : this.newScheduleKey(itemId);
  }

  isEditing(schedule: MedicationScheduleDetail): boolean {
    return this.editingScheduleIds().includes(schedule.schedule.id);
  }

  beginReplacement(item: SchedulePrescriptionItem, schedule: MedicationScheduleDetail): void {
    if (
      schedule.schedule.status !== 'active' ||
      this.pageState() !== 'ready' ||
      !this.canStartSchedule(item)
    ) {
      return;
    }
    const key = this.selectionKey(item.item.id, schedule);
    const selected = schedule.times.map(({ time_of_day }) => time_of_day.slice(0, 5)).sort();
    this.selectedTimes.update((values) => ({ ...values, [key]: selected }));
    this.confirmedTimes.update((values) => ({ ...values, [key]: false }));
    this.editingScheduleIds.update((ids) =>
      ids.includes(schedule.schedule.id) ? ids : [...ids, schedule.schedule.id],
    );
  }

  cancelReplacement(scheduleId: string): void {
    this.editingScheduleIds.update((ids) => ids.filter((id) => id !== scheduleId));
  }

  beginStatusChange(schedule: MedicationScheduleDetail, status: SchedulableStatus): void {
    if (
      this.pageState() !== 'ready' ||
      (schedule.schedule.status !== 'active' && schedule.schedule.status !== 'paused') ||
      schedule.schedule.status === status
    ) {
      return;
    }
    this.pendingStatusAction.set({ schedule, status });
    this.statusReason.set('');
    this.error.set('');
    this.message.set('');
  }

  setStatusReason(reason: string): void {
    this.statusReason.set(reason);
  }

  cancelStatusChange(): void {
    this.pendingStatusAction.set(null);
    this.statusReason.set('');
  }

  canConfirmStatusChange(schedule: MedicationScheduleDetail): boolean {
    const pending = this.pendingStatusAction();
    return (
      this.pageState() === 'ready' &&
      pending?.schedule.schedule.id === schedule.schedule.id &&
      this.statusReason().trim().length > 0 &&
      !this.isSaving(this.selectionKey(schedule.schedule.prescription_item_id, schedule))
    );
  }

  async confirmStatusChange(schedule: MedicationScheduleDetail): Promise<void> {
    const pending = this.pendingStatusAction();
    if (!pending || !this.canConfirmStatusChange(schedule)) return;

    const key = this.selectionKey(schedule.schedule.prescription_item_id, schedule);
    const reason = this.statusReason().trim();
    this.setSaving(key, true);
    this.message.set('');
    this.error.set('');

    try {
      const updated = await this.api.changeStatus(
        schedule.schedule.id,
        schedule.schedule.version,
        pending.status,
        reason,
      );
      this.schedules.update((current) =>
        current.map((detail) => (detail.schedule.id === updated.schedule.id ? updated : detail)),
      );
      this.pendingStatusAction.set(null);
      this.statusReason.set('');
      this.message.set(
        pending.status === 'cancelled'
          ? 'Reminders stopped. Future unanswered doses were cancelled; past doses and prescription directions are retained.'
          : pending.status === 'paused'
            ? 'The reminder schedule was paused by the server. Confirmed times and prescription directions are unchanged.'
            : 'The reminder schedule was resumed by the server. Confirmed times and prescription directions are unchanged.',
      );
    } catch (cause) {
      const status = httpStatus(cause);
      if (status === 401 || status === 403) {
        this.pageState.set('denied');
        this.prescriptionItems.set([]);
        this.schedules.set([]);
        this.pendingStatusAction.set(null);
        this.statusReason.set('');
        this.error.set(
          'Your patient session or access is no longer valid. Sign in again to continue.',
        );
      } else {
        const reloadState = await this.load();
        this.setActionFailure('status change', status, reloadState);
      }
    } finally {
      this.setSaving(key, false);
    }
  }

  selectedTime(key: string, slot: number): string {
    return this.selectedTimes()[key]?.[slot] ?? '';
  }

  setSelectedTime(key: string, slot: number, value: string): void {
    this.selectedTimes.update((entries) => {
      const times = [...(entries[key] ?? [])];
      times[slot] = value;
      return { ...entries, [key]: times };
    });
    this.confirmedTimes.update((entries) => ({ ...entries, [key]: false }));
    this.message.set('');
    this.error.set('');
  }

  setConfirmed(key: string, confirmed: boolean): void {
    this.confirmedTimes.update((entries) => ({ ...entries, [key]: confirmed }));
  }

  canSubmit(item: SchedulePrescriptionItem, key: string): boolean {
    const times = this.selectedTimes()[key] ?? [];
    const countValid =
      item.requiredDailyTimes !== null
        ? times.length === item.requiredDailyTimes
        : times.length >= 1;
    return (
      this.pageState() === 'ready' &&
      !this.isSaving(key) &&
      this.confirmedTimes()[key] === true &&
      !item.item.is_prn &&
      countValid &&
      times.every((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) &&
      new Set(times).size === times.length
    );
  }

  async confirmNewSchedule(item: SchedulePrescriptionItem): Promise<void> {
    if (!this.canStartSchedule(item)) return;
    await this.save(item, null);
  }

  async replaceSchedule(
    item: SchedulePrescriptionItem,
    schedule: MedicationScheduleDetail,
  ): Promise<void> {
    if (schedule.schedule.status !== 'active' || !this.canStartSchedule(item)) return;
    await this.save(item, schedule);
  }

  retry(): void {
    void this.load();
  }

  private async save(
    item: SchedulePrescriptionItem,
    existing: MedicationScheduleDetail | null,
  ): Promise<void> {
    const key = this.selectionKey(item.item.id, existing);
    if (!this.canSubmit(item, key)) return;

    this.setSaving(key, true);
    this.message.set('');
    this.error.set('');

    try {
      const payload = buildMedicationScheduleInput(item, this.selectedTimes()[key] ?? []);
      const saved = existing
        ? await this.api.replace(existing.schedule.id, existing.schedule.version, payload)
        : await this.api.create(this.patientId(), payload);

      this.schedules.update((current) => {
        const withPredecessor = existing
          ? current.map((detail) =>
              detail.schedule.id === existing.schedule.id
                ? {
                    ...detail,
                    schedule: {
                      ...detail.schedule,
                      status: 'cancelled' as const,
                    },
                  }
                : detail,
            )
          : current;
        return [
          saved,
          ...withPredecessor.filter((detail) => detail.schedule.id !== saved.schedule.id),
        ];
      });
      this.editingScheduleIds.update((ids) => ids.filter((id) => id !== existing?.schedule.id));
      this.confirmedTimes.update((values) => ({ ...values, [key]: false }));
      this.message.set(
        existing
          ? 'Updated reminder times were saved by the server. Prescription instructions remain unchanged.'
          : 'Your reminder schedule was saved by the server. Prescription instructions remain unchanged.',
      );
    } catch (cause) {
      const status = httpStatus(cause);
      if (status === 401 || status === 403) {
        this.pageState.set('denied');
        this.prescriptionItems.set([]);
        this.schedules.set([]);
        this.error.set(
          'Your patient session or access is no longer valid. Sign in again to continue.',
        );
      } else {
        const reloadState = await this.load();
        this.setActionFailure('save', status, reloadState);
      }
    } finally {
      this.setSaving(key, false);
    }
  }

  private setSaving(key: string, saving: boolean): void {
    this.savingKeys.update((keys) =>
      saving
        ? keys.includes(key)
          ? keys
          : [...keys, key]
        : keys.filter((current) => current !== key),
    );
  }

  private setActionFailure(
    action: 'save' | 'status change',
    status: number | null,
    reloadState: PageState,
  ): void {
    if (reloadState === 'denied') return;

    if (reloadState === 'error') {
      this.error.set(
        status === 422
          ? `The server rejected the ${action}. The latest schedule could not be loaded. Check your connection and try again.`
          : status === 409
            ? `The schedule changed on the server, but the latest schedule could not be loaded. Check your connection and try again.`
            : `The ${action} could not be confirmed, and the latest server state could not be loaded. Check your connection and try again.`,
      );
      return;
    }

    this.error.set(
      status === 409
        ? 'The schedule changed on the server. The latest schedule data was reloaded; review it before trying again.'
        : status === 422
          ? action === 'save'
            ? 'The server rejected this reminder schedule. Review the times and prescription dates, then try again.'
            : 'The server rejected the status change. Review the reason and try again.'
          : `The ${action} could not be confirmed. The latest server state was reloaded; review it before trying again.`,
    );
  }

  private isSaving(key: string): boolean {
    return this.savingKeys().includes(key);
  }

  private initialTimes(suggested: string[], count: number | null): string[] {
    const times = suggested.map((time) => time.slice(0, 5));
    if (count === null) {
      return times.length ? times : ['08:00'];
    }
    return times.length === count
      ? times
      : Array.from({ length: count }, (_, index) => times[index] ?? '');
  }

  private courseEnded(item: SchedulePrescriptionItem): boolean {
    if (item.item.is_prn) return false;
    const sampleCount = item.requiredDailyTimes ?? 1;
    try {
      buildMedicationScheduleInput(
        item,
        Array.from(
          { length: sampleCount },
          (_, index) => `${String(8 + index).padStart(2, '0')}:00`,
        ),
      );
      return false;
    } catch (cause) {
      return cause instanceof Error && cause.message.includes('course has ended');
    }
  }

  private newScheduleKey(itemId: string): string {
    return `${itemId}:new`;
  }
}
