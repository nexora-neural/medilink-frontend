import {
  PrescriptionItemResponse,
  PrescriptionRecordResponse,
} from '../../prescriptions/models/prescription-api.model';

export type MedicationScheduleStatus = 'active' | 'paused' | 'completed' | 'cancelled';

export interface MedicationScheduleRecord {
  id: string;
  prescription_item_id: string;
  patient_user_id: string;
  timezone: string;
  starts_at: string;
  ends_at: string | null;
  confirmed_at: string;
  status: MedicationScheduleStatus;
  created_at: string;
  version: number;
  previous_schedule_id: string | null;
}

export interface MedicationScheduleTime {
  id: string;
  schedule_id: string;
  time_of_day: string;
}

export interface MedicationScheduleDetail {
  schedule: MedicationScheduleRecord;
  times: MedicationScheduleTime[];
  prescription_source: string | null;
}

export interface MedicationSchedulePage {
  items: MedicationScheduleDetail[];
  page: number;
  page_size: number;
  total: number;
}

export interface MedicationScheduleInput {
  prescription_item_id: string;
  timezone: string;
  starts_at: string;
  ends_at: string | null;
  times: string[];
  confirmed: true;
}

export interface SchedulePrescriptionItem {
  item: PrescriptionItemResponse;
  prescription: PrescriptionRecordResponse;
  requiredDailyTimes: number | null;
}

export interface MedicineScheduleSnapshot {
  patientId: string;
  prescriptionItems: SchedulePrescriptionItem[];
  schedules: MedicationScheduleDetail[];
}
