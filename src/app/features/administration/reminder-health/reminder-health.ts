import { DatePipe, isPlatformBrowser } from '@angular/common';
import {
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth.service';
import { ActiveRoleService } from '../../../core/context/active-role.service';

type Status = 'unknown' | 'healthy' | 'failed' | 'stale';
type Kind = 'doses' | 'vaccinations';
interface JobHealth {
  status: Status;
  last_completed_at: string | null;
}
type Health = Record<Kind, JobHealth>;
type View =
  { kind: 'loading' | 'unavailable' | 'denied' | 'expired' } | { kind: 'ready'; data: Health };

const expiredAuthCodes = new Set([
  'auth/user-token-expired',
  'auth/id-token-expired',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/invalid-user-token',
  'TOKEN_EXPIRED',
]);

function validHealth(value: unknown): value is Health {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  return (['doses', 'vaccinations'] as const).every((kind) => {
    const item = data[kind];
    if (!item || typeof item !== 'object') return false;
    const job = item as Record<string, unknown>;
    return (
      ['unknown', 'healthy', 'failed', 'stale'].includes(job['status'] as string) &&
      (job['last_completed_at'] === null ||
        (typeof job['last_completed_at'] === 'string' &&
          !Number.isNaN(Date.parse(job['last_completed_at']))))
    );
  });
}

import { AppButton } from '../../../shared/components/button/button';

import { PageHeader } from '../../../shared/components/page-header/page-header';
@Component({
  selector: 'app-reminder-health',
  imports: [DatePipe, RouterLink, AppButton, PageHeader],
  templateUrl: './reminder-health.html',
  styleUrl: './reminder-health.scss',
})
export class ReminderHealth {
  private readonly auth = inject(AuthService);
  private readonly roles = inject(ActiveRoleService);
  protected readonly workspaceLabel = computed(() =>
    this.roles.activeRole() === 'Super Admin' ? 'SUPER ADMIN WORKSPACE' : 'ADMIN WORKSPACE',
  );
  private readonly platform = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly identity = computed(() => {
    const role = this.roles.activeRole();
    return this.roles.activeAccountId() &&
      (role === 'Admin' || role === 'Super Admin') &&
      this.roles.roles().includes(role)
      ? `${this.roles.activeAccountId()}:${role}`
      : null;
  });
  protected readonly view = signal<View>({ kind: 'loading' });
  protected readonly recovered = signal<Record<Kind, boolean>>({
    doses: false,
    vaccinations: false,
  });
  protected readonly loading = signal(false);
  private previous: Partial<Record<Kind, Status | 'unavailable'>> = {};
  private generation = 0;

  constructor() {
    effect((onCleanup) => {
      const identity = this.identity();
      this.generation++;
      this.previous = {};
      this.recovered.set({ doses: false, vaccinations: false });
      this.loading.set(false);
      if (!identity) {
        this.view.set({ kind: 'denied' });
        return;
      }
      this.view.set({ kind: 'loading' });
      untracked(() => void this.refresh());
      if (isPlatformBrowser(this.platform)) {
        const timer = setInterval(() => void this.refresh(), 30000);
        onCleanup(() => clearInterval(timer));
      }
    });
    this.destroyRef.onDestroy(() => this.generation++);
  }

  protected async refresh(): Promise<void> {
    if (
      !this.identity() ||
      this.loading() ||
      this.view().kind === 'denied' ||
      this.view().kind === 'expired'
    )
      return;
    const generation = this.generation;
    this.loading.set(true);
    try {
      const result = await this.auth.getAuthorized<unknown>('admin/operations/reminder-health');
      if (generation !== this.generation) return;
      if (!validHealth(result)) throw new Error('Invalid response');
      const recovered = { ...this.recovered() };
      for (const kind of ['doses', 'vaccinations'] as const) {
        const status = result[kind].status;
        if (
          status === 'healthy' &&
          ['failed', 'stale', 'unavailable'].includes(this.previous[kind] ?? '')
        ) {
          recovered[kind] = true;
        } else if (status !== 'healthy') {
          recovered[kind] = false;
        }
        this.previous[kind] = status;
      }
      this.recovered.set(recovered);
      this.view.set({ kind: 'ready', data: result });
    } catch (error: unknown) {
      if (generation !== this.generation) return;
      const authError = error as { status?: number; code?: string; message?: string } | null;
      const expired =
        authError?.status === 401 ||
        expiredAuthCodes.has(authError?.code ?? '') ||
        authError?.message === 'Please sign in to continue.';
      if (authError?.status === 403 || expired) {
        this.previous = {};
        this.recovered.set({ doses: false, vaccinations: false });
        this.view.set({ kind: authError?.status === 403 ? 'denied' : 'expired' });
      } else {
        this.previous = { doses: 'unavailable', vaccinations: 'unavailable' };
        this.recovered.set({ doses: false, vaccinations: false });
        this.view.set({ kind: 'unavailable' });
      }
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}
