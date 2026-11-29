import { formatCombination } from '@/services/lottery-normalize';

const THREE_DIGITS = /^\d{3}$/;
const SOURCE_KEYS = ['drawDate', 'drawTime', 'slot', 'gameCode', 'gameName'];

function optionalText(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

/**
 * Convert one normalized Results record into a Collection entry payload.
 *
 * `addedAt` is intentionally absent: the store stamps the time the user adds
 * the pick. No Angle Board coordinates are invented for Results draws.
 */
export function buildResultsCollectionEntry(record) {
  if (!record || typeof record !== 'object') return null;

  const digits = formatCombination(record.result);
  if (!THREE_DIGITS.test(digits)) return null;

  const source = { type: 'results' };
  for (const key of SOURCE_KEYS) {
    const value = optionalText(record[key]);
    if (value) source[key] = value;
  }

  return { digits, path: [], source };
}
