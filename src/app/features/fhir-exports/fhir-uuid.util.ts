const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Trim user supplied UUIDs and canonicalize their hexadecimal characters. */
export function normalizeFhirUuid(value: string): string | null {
  const trimmed = value.trim();
  return UUID_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

/** Match an unmodified UUID returned as a FHIR resource id. */
export function fhirResourceIdMatches(value: string, expectedUuid: string): boolean {
  return UUID_PATTERN.test(value) && value.toLowerCase() === expectedUuid;
}

/** Match only a literal Patient/{uuid} reference with an equivalent UUID. */
export function fhirPatientReferenceMatches(reference: string, expectedPatientId: string): boolean {
  const match = /^Patient\/(.+)$/.exec(reference);
  return Boolean(match && fhirResourceIdMatches(match[1], expectedPatientId));
}
