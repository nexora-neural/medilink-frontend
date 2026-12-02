export type PharmacistDashboardState =
  'ready' | 'loading' | 'empty' | 'error' | 'denied' | 'expired';

export interface PharmacistDashboardSummary {
  claimedShares: number;
  dispensingEvents: number;
  pharmacy: string;
  verification: string;
}

export interface PharmacistDashboardShare {
  id: string;
  reference: string;
  detail: string;
  status: string;
}

export interface PharmacistDashboardEvent {
  id: string;
  item: string;
  quantity: number;
  unit: string;
  date: string;
  status: string;
}
