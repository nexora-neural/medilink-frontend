/** Matches every query word against any of the supplied searchable fields. */
export function matchesAllSearchTerms(
  query: string,
  fields: readonly (string | null | undefined)[],
): boolean {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!terms.length) return true;

  const searchableFields = fields.map((field) => normalizeSearchText(field ?? '')).filter(Boolean);
  return terms.every((term) => searchableFields.some((field) => field.includes(term)));
}

/** Converts a visible short reference such as #USR-A1B2C3D4 to an ID prefix for APIs. */
export function referenceSearchTerm(query: string, prefix: string): string {
  const safePrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = query.trim().match(new RegExp(`^#?${safePrefix}[-\\s]?([0-9a-f]{4,8})$`, 'i'));
  return match?.[1] ?? query.trim();
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
