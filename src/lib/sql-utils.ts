/**
 * Escapes PostgreSQL LIKE/ILIKE metacharacters so user search tokens are matched
 * literally when paired with `ESCAPE '\\'`.
 */
export function escapeLikePattern(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("%", "\\%")
    .replaceAll("_", "\\_");
}
