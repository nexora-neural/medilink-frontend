import { inject, Injectable } from '@angular/core';
import { AuthService, MeResponse } from '../../../../core/auth.service';
import { patientDateKey, patientMidnight, PATIENT_TIME_ZONE } from '../../../../shared/utils/patient-time';

interface Page<T> {
  items: T[];
  total: number;
  page_size: number;
}

interface Dose {
  id: string;
  schedule_id: string;
  scheduled_for: string;
  status: string;
}

interface Schedule {
  schedule: { id: string; prescription_item_id: string };
}

interface Prescription {
  prescription: { source: string };
  items: { id: string; medicine_name_snapshot: string; dose_text: string }[];
}

interface Notice {
  id: string;
  title: string;
  body: string;
  created_at: string;
}

@Injectable({ providedIn: 'root' })
export class PatientDashboardApiService {
  private readonly auth = inject(AuthService);

  async load(now: Date) {
    const me = await this.auth.getAuthorized<MeResponse>('me');
    const patient = me.patient_profile;
    if (!patient || patient.user_id !== me.user.id) {
      throw { status: 403 };
    }

    const patientPath = `patients/${encodeURIComponent(patient.user_id)}`;
    const todayKey = patientDateKey(now);
    const days = Array.from({ length: 8 }, (_, index) => patientMidnight(todayKey, index - 6));
    const bounds = new URLSearchParams({ from: days[0].toISOString(), to: days[7].toISOString() });
    const [doses, notices] = await Promise.all([
      this.all<Dose>(`${patientPath}/dose-occurrences?${bounds}`),
      this.auth.getAuthorized<Page<Notice>>('me/notifications?page=1&page_size=5'),
    ]);

    const visible = doses.filter((dose) => dose.status !== 'cancelled');
    const todayDoses = visible.filter((dose) => {
      const scheduled = Date.parse(dose.scheduled_for);
      return scheduled >= +days[6] && scheduled < +days[7];
    });
    const [schedules, prescriptions] = todayDoses.length
      ? await Promise.all([
          this.all<Schedule>(`${patientPath}/medication-schedules`),
          this.all<Prescription>(`${patientPath}/prescriptions`),
        ])
      : [[], []];

    const schedulesById = new Map(schedules.map((item) => [item.schedule.id, item]));
    const itemsById = new Map(
      prescriptions.flatMap((record) =>
        record.items.map(
          (item) => [item.id, { ...item, source: record.prescription.source }] as const,
        ),
      ),
    );
    const timeFormat = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: PATIENT_TIME_ZONE,
    });

    return {
      patientId: patient.user_id,
      name: me.user.display_name,
      medicines: todayDoses.map((dose) => {
        const schedule = schedulesById.get(dose.schedule_id);
        const item = schedule && itemsById.get(schedule.schedule.prescription_item_id);
        const source = item?.source;
        return {
          id: dose.id,
          status: dose.status,
          scheduledFor: dose.scheduled_for,
          name: item?.medicine_name_snapshot ?? 'Medication reminder',
          dose: item?.dose_text ?? '',
          time: timeFormat.format(new Date(dose.scheduled_for)),
          source:
            source === 'doctor'
              ? 'Doctor-issued'
              : source === 'patient'
                ? 'Patient-added · Not clinically verified'
                : source === 'approved_external_system'
                  ? 'External system'
                  : '',
        };
      }),
      takenCount: todayDoses.filter((dose) => dose.status === 'taken').length,
      notices: notices.items.map((notice) => ({
        ...notice,
        date: new Intl.DateTimeFormat('en', {
          dateStyle: 'medium',
          timeZone: PATIENT_TIME_ZONE,
        }).format(
          new Date(notice.created_at),
        ),
      })),
      weekActivity: days.slice(0, 7).map((day, index) => {
        const entries = visible.filter((dose) => {
          const time = Date.parse(dose.scheduled_for);
          return time >= +day && time < +days[index + 1];
        });
        const taken = entries.filter((dose) => dose.status === 'taken').length;
        return {
          label: new Intl.DateTimeFormat('en', {
            weekday: 'short',
            timeZone: PATIENT_TIME_ZONE,
          }).format(day),
          date: patientDateKey(day),
          taken,
          total: entries.length,
          height: entries.length ? (taken / entries.length) * 100 : 0,
        };
      }),
    };
  }

  async recordDoseResponse(occurrenceId: string, response: 'taken' | 'skipped'): Promise<void> {
    const key =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dash-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await this.auth.postAuthorizedWithKey(
      `dose-occurrences/${encodeURIComponent(occurrenceId)}/responses`,
      {
        response,
        reported_taken_at: response === 'taken' ? new Date().toISOString() : null,
      },
      key,
    );
  }

  private async all<T>(path: string): Promise<T[]> {
    const results: T[] = [];
    const separator = path.includes('?') ? '&' : '?';
    for (let page = 1; ; page++) {
      const response = await this.auth.getAuthorized<Page<T>>(
        `${path}${separator}page=${page}&page_size=100`,
      );
      results.push(...response.items);
      if (!response.items.length || page * response.page_size >= response.total) return results;
    }
  }
}
