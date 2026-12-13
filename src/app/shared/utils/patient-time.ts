export const PATIENT_TIME_ZONE = 'Asia/Colombo';
const DAY_MS = 24 * 60 * 60 * 1000;

export function patientDateKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: PATIENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values['year']}-${values['month']}-${values['day']}`;
}

export function patientMidnight(dateKey = patientDateKey(new Date()), offsetDays = 0): Date {
  const midnight = new Date(`${dateKey}T00:00:00+05:30`);
  midnight.setTime(midnight.getTime() + offsetDays * DAY_MS);
  return midnight;
}

export function formatPatientTimestamp(value: Date | string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PATIENT_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(value instanceof Date ? value : new Date(value));
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${fields['day']} ${fields['month']} ${fields['year']}, ${fields['hour']}:${fields['minute']} ${fields['dayPeriod']}`;
}

export function patientLocalInputDateTime(value: Date | string): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: PATIENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value instanceof Date ? value : new Date(value));
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values['year']}-${values['month']}-${values['day']}T${values['hour']}:${values['minute']}`;
}

export function patientLocalDateTimeToIso(value: string): string {
  return new Date(`${value}:00+05:30`).toISOString();
}
