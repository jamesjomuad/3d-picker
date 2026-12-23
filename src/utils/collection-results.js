import { formatCombination } from '@/services/lottery-normalize';
import { classifyCombinationMatch } from '@/utils/collection-match';

const VALID_COMBINATION = /^\d{3}$/;

function getCombinationKey(digits) {
  return [...digits].sort().join('');
}

function parseDrawTime(value) {
  if (typeof value !== 'string') return 0;
  const match = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(AM|PM)?$/i.exec(value.trim());
  if (!match) return 0;

  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem) {
    hours %= 12;
    if (meridiem === 'PM') hours += 12;
  }
  return hours * 60 + minutes;
}

function compareResultRecency(left, right) {
  const dateDifference = (right.record.drawDate ?? '').localeCompare(left.record.drawDate ?? '');
  if (dateDifference !== 0) return dateDifference;

  const timeDifference = parseDrawTime(right.record.drawTime) - parseDrawTime(left.record.drawTime);
  if (timeDifference !== 0) return timeDifference;
  return String(right.record.id ?? '').localeCompare(String(left.record.id ?? ''));
}

function compareEntryAddedAt(left, right) {
  const leftTime = Date.parse(left.addedAt ?? '') || 0;
  const rightTime = Date.parse(right.addedAt ?? '') || 0;
  return rightTime - leftTime || left.digits.localeCompare(right.digits);
}

function compareMatchRecency(left, right) {
  if (!left) return right ? 1 : 0;
  if (!right) return -1;
  return compareResultRecency(left, right);
}

/**
 * Build match details once for the loaded Collection and Results snapshots.
 * The input entries should be active entries; Trash is deliberately excluded.
 */
export function buildCollectionResultsIndex(entries, results) {
  const resultsByPermutation = new Map();
  const seenResultIds = new Set();

  for (const record of Array.isArray(results) ? results : []) {
    if (record?.id && seenResultIds.has(record.id)) continue;
    if (record?.id) seenResultIds.add(record.id);

    const combination = typeof record?.result === 'string'
      ? record.result.trim()
      : formatCombination(record?.result);
    if (!VALID_COMBINATION.test(combination)) continue;

    const key = getCombinationKey(combination);
    const candidates = resultsByPermutation.get(key) ?? [];
    candidates.push({ record, combination });
    resultsByPermutation.set(key, candidates);
  }

  for (const candidates of resultsByPermutation.values()) {
    candidates.sort(compareResultRecency);
  }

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
    const candidates = VALID_COMBINATION.test(digits)
      ? resultsByPermutation.get(getCombinationKey(digits)) ?? []
      : [];
    const exactMatches = [];
    const rambolMatches = [];

    for (const candidate of candidates) {
      const matchType = classifyCombinationMatch(digits, candidate.combination);
      if (matchType) {
        const match = { ...candidate, matchType };
        if (matchType === 'exact') exactMatches.push(match);
        else rambolMatches.push(match);
      }
    }

    const matches = [...exactMatches, ...rambolMatches].sort(compareResultRecency);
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
      primaryType: exactMatches.length > 0 ? 'exact' : rambolMatches.length > 0 ? 'rambol' : null,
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

export function sortCollectionEntries(entries, matchesByDigits, sortBy = 'default') {
  if (sortBy === 'default') return entries;

  return [...entries].sort((left, right) => {
    const leftMatch = matchesByDigits.get(left.digits);
    const rightMatch = matchesByDigits.get(right.digits);

    if (sortBy === 'recentlyMatched') {
      const matchDifference = compareMatchRecency(
        leftMatch?.latestMatch ?? null,
        rightMatch?.latestMatch ?? null
      );
      if (matchDifference !== 0) return matchDifference;
    } else if (sortBy === 'mostFrequentlyMatched') {
      const countDifference = (rightMatch?.matchCount ?? 0) - (leftMatch?.matchCount ?? 0);
      if (countDifference !== 0) return countDifference;
      const matchDifference = compareMatchRecency(
        leftMatch?.latestMatch ?? null,
        rightMatch?.latestMatch ?? null
      );
      if (matchDifference !== 0) return matchDifference;
    }

    return compareEntryAddedAt(left, right);
  });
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
