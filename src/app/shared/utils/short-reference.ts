const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keeps opaque identifiers readable in UI without exposing a full UUID. */
export function shortReference(value: string | null | undefined, prefix?: string): string {
  if (!value) return '—';
  if (!UUID_PATTERN.test(value)) return value;
  const short = value.replaceAll('-', '').slice(0, 8).toUpperCase();
  return prefix ? `#${prefix}-${short}` : `#${short}`;
}
