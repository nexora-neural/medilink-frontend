const DAILY_DOSE_COUNTS: Readonly<Record<string, number>> = {
  daily: 1,
  'once daily': 1,
  'once a day': 1,
  '1/day': 1,
  od: 1,
  'twice daily': 2,
  'twice a day': 2,
  '2/day': 2,
  bd: 2,
  bid: 2,
  'three times daily': 3,
  'three times a day': 3,
  '3/day': 3,
  tds: 3,
  tid: 3,
  'four times daily': 4,
  'four times a day': 4,
  '4/day': 4,
  qid: 4,
};

export function dailyDoseCount(frequency: string, isPrn = false): number | null {
  if (isPrn) return null;
  return DAILY_DOSE_COUNTS[frequency.trim().toLowerCase().replace(/\s+/g, ' ')] ?? null;
}
