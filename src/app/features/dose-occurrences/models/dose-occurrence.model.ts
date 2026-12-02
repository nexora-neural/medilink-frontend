import { MedicationScheduleStatus } from '../../medicine-schedule/models/medicine-schedule.model';

export type DoseOccurrenceStatus =
  'upcoming' | 'due' | 'unreported' | 'taken' | 'skipped' | 'cancelled';
export type DoseOccurrenceFilter = 'all' | 'upcoming' | 'due' | 'unreported';

export interface DoseOccurrenceResponse {
  id: string;
  schedule_id: string;
  scheduled_for: string;
  status: DoseOccurrenceStatus;
  snoozed_until: string | null;
  created_at: string;
}

export interface DoseOccurrencePage {
  items: DoseOccurrenceResponse[];
  page: number;
  page_size: number;
  total: number;
}

export interface DoseOccurrence {
  id: string;
  scheduleId: string;
  medicineName: string;
  dosage: string;
  instructions: string;
  scheduledFor: string;
  status: DoseOccurrenceStatus;
  snoozedUntil: string | null;
  createdAt: string;
  timezone: string;
  scheduleStatus: MedicationScheduleStatus | null;
  startsAt: string | null;
  endsAt: string | null;
}

export interface SnoozeResult {
  success: boolean;
  message: string;
  occurrence?: DoseOccurrence;
}
