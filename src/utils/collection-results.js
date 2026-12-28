import { classifyCombinationMatch } from '@/utils/collection-match';

const VALID_COMBINATION = /^\d{3}$/;

/**
 * Build match details from persisted Collection match records. Results are
 * matched when they are saved through the Results workflow, never as a side
 * effect of adding or importing Collection entries.
 */
export function buildCollectionResultsIndex(entries) {
  const matchesByDigits = new Map();
  const uniqueEntries = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (
      !entry?.deletedAt &&
      typeof entry?.digits === 'string' &&
      !uniqueEntries.has(entry.digits)
    ) {
      uniqueEntries.set(entry.digits, entry);
    }
  }

  let matchedCount = 0;
  let exactCount = 0;
  let rambolCount = 0;

  for (const digits of uniqueEntries.keys()) {
    const entry = uniqueEntries.get(digits);
    const storedMatch = entry.match;
    const numbers = storedMatch?.numbers;
    const matchType = VALID_COMBINATION.test(digits) && VALID_COMBINATION.test(numbers ?? '')
      ? classifyCombinationMatch(digits, numbers)
      : null;
    const matches = storedMatch?.resultId
      ? [{
          record: {
            id: storedMatch.resultId,
            drawDate: storedMatch.drawDate ?? '',
            drawTime: storedMatch.drawTime ?? storedMatch.slot ?? null,
            result: VALID_COMBINATION.test(numbers ?? '') ? [...numbers] : null,
          },
          combination: numbers ?? '',
          matchType,
        }]
      : [];
    const exactMatches = matches.filter((match) => match.matchType === 'exact');
    const rambolMatches = matches.filter((match) => match.matchType === 'rambol');
    const isMatched = matches.length > 0;
    if (isMatched) matchedCount += 1;
    if (exactMatches.length > 0) exactCount += 1;
    if (rambolMatches.length > 0) rambolCount += 1;

    matchesByDigits.set(digits, {
      exactMatches,
      rambolMatches,
      matches,
      exactCount: exactMatches.length,
      rambolCount: rambolMatches.length,
      matchCount: matches.length,
      isMatched,
      primaryType: matchType,
      latestMatch: matches[0] ?? null,
    });
  }

  return {
    matchesByDigits,
    summary: {
      totalCount: uniqueEntries.size,
      matchedCount,
      exactCount,
      rambolCount,
    },
  };
}

export function countUnreadCollectionMatches(entries) {
  const unreadDigits = new Set();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (
      !entry?.deletedAt &&
      entry?.isMatchUnread === true &&
      typeof entry?.digits === 'string'
    ) {
      unreadDigits.add(entry.digits);
    }
  }
  return unreadDigits.size;
}

export function formatCollectionMatchDate(value) {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!dateParts) return value || 'Date unavailable';

  const date = new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
