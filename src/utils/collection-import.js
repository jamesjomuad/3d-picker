/**
 * Extract standalone three-digit strings. A period touching digits on both
 * sides (or starting a number) is treated as part of a decimal-like token.
 */
export function parseCollectionImport(text) {
  const combinations = [];
  const seen = new Set();
  let duplicateCount = 0;
  let ignoredCount = 0;
  const numericTokens = text.matchAll(/(?:\d|\.(?=\d))[\d.]*/g);

  for (const match of numericTokens) {
    const token = match[0];
    const digits = token.replace(/\.+$/, '');
    const before = text[match.index - 1] ?? '';
    const after = text[match.index + token.length] ?? '';
    if (!/^\d{3}$/.test(digits) || /[\p{L}\p{N}_]/u.test(before) ||
      /[\p{L}\p{N}_]/u.test(after)) {
      ignoredCount += 1;
    } else if (seen.has(digits)) {
      duplicateCount += 1;
    } else {
      seen.add(digits);
      combinations.push(digits);
    }
  }
  return { combinations, duplicateCount, ignoredCount };
}

export function previewCollectionImport(parsed, activeEntries, trashedEntries) {
  const existing = new Set([...activeEntries, ...trashedEntries].map((entry) => entry.digits));
  const newCombinations = parsed.combinations.filter((digits) => !existing.has(digits));
  return {
    ...parsed,
    existingCount: parsed.combinations.length - newCombinations.length,
    newCombinations,
  };
}
