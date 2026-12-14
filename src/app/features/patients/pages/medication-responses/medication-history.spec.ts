import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ResponseOccurrence } from './medication-responses-api.service';
import { MedicationHistory } from './medication-history';

const row = (
  id: string,
  daysAgo: number,
  status: ResponseOccurrence['status'] = 'taken',
): ResponseOccurrence => ({
  id,
  scheduleId: 'schedule-1',
  medicineName: `Medicine ${id}`,
  dosage: '1 tablet',
  instructions: '',
  scheduledFor: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  status,
  snoozedUntil: null,
  createdAt: '2020-01-01T00:00:00Z',
  timezone: 'Asia/Colombo',
  scheduleStatus: 'active',
  startsAt: '2020-01-01T00:00:00Z',
  endsAt: null,
  versions: [],
});

describe('MedicationHistory', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MedicationHistory] }).compileComponents();
  });

  async function setup(rows: ResponseOccurrence[]) {
    const fixture = TestBed.createComponent(MedicationHistory);
    fixture.componentRef.setInput('rows', rows);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      root: fixture.nativeElement as HTMLElement,
    };
  }

  it('sorts newest first and filters by medicine and response status', async () => {
    const { component } = await setup([
      row('old', 8, 'skipped'),
      row('new', 2, 'taken'),
      row('none', 5, 'unreported'),
    ]);

    expect(component.filteredRows.map((item) => item.id)).toEqual(['new', 'none', 'old']);
    component.search = 'old';
    component.status = 'skipped';
    component.filtersChanged();
    expect(component.filteredRows.map((item) => item.id)).toEqual(['old']);
    component.search = 'missing';
    expect(component.filteredRows).toHaveLength(0);
  });

  it('starts with all loaded history and no active filters', async () => {
    const { component, root } = await setup([row('older', 45), row('recent', 2)]);

    expect(component.range).toBe('all');
    expect(component.filteredRows.map((item) => item.id)).toEqual(['recent', 'older']);
    expect(component.hasActiveFilters).toBe(false);
    expect(root.querySelector('.clear-filter-inactive')).not.toBeNull();

    component.status = 'skipped';
    component.filtersChanged();
    expect(component.hasActiveFilters).toBe(true);
    component.resetFilters();
    expect(component.range).toBe('all');
    expect(component.hasActiveFilters).toBe(false);
  });

  it('paginates the filtered set and clamps page size and page changes', async () => {
    const { component, fixture } = await setup(
      Array.from({ length: 25 }, (_, index) => row(String(index), index + 1)),
    );

    component.setPage(2);
    expect(component.pageRows).toHaveLength(5);
    expect(component.showingStart).toBe(21);
    expect(component.showingEnd).toBe(25);
    component.setPageSize(10);
    expect(component.page).toBe(1);
    expect(component.pageRows).toHaveLength(10);
    component.setPage(99);
    expect(component.page).toBe(3);
    fixture.componentRef.setInput('range', 'all');
    fixture.detectChanges();
    expect(component.page).toBe(1);
    component.setPageSize(999);
    expect(component.pageSize).toBe(20);
  });

  it('shows a useful empty state and treats unreported doses as no response', async () => {
    const { component, root } = await setup([]);
    expect(root.textContent).toContain('No medication history found');
    expect(component.totalPages).toBe(1);
    expect(component.showingStart).toBe(0);
    expect(component.statusLabel(row('none', 1, 'unreported'))).toBe('No response');
  });
});
