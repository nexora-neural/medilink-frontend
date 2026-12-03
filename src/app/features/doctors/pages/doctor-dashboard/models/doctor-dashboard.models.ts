export type DashboardStatus = 'loading' | 'ready' | 'empty' | 'denied' | 'expired' | 'error';

export type VerificationLabel =
  | 'Verified'
  | 'Pending'
  | 'Not submitted'
  | 'Rejected'
  | 'More information required'
  | 'Suspended'
  | 'Unknown';

export interface DoctorDashboardSummary {
  patientsWithAccess: number;
  patientRecords: number;
  reviewNeeded: number;
  verification: VerificationLabel;
}

export interface DoctorPatient {
  id: string;
  name: string;
  initials: string;
  detail: string;
  accessLabel: string;
  route: string;
}

export interface DoctorActivity {
  id: string;
  icon: string;
  title: string;
  detail: string;
  route: string | null;
  timestamp: string;
}

export interface DoctorDashboardData {
  doctorName: string;
  summary: DoctorDashboardSummary;
  patients: DoctorPatient[];
  activities: DoctorActivity[];
  expiresAt: number | null;
}
