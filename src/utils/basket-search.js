/**
 * Collection search
 *
 * Filters saved basket entries in memory by exact digit multiset. It never
 * edits or reorders the persisted entries; the returned array holds the same
 * entry objects in their original order.
 */

const DIGITS_PATTERN = /^[0-9]+$/;
// Store edits replace entry objects, so this cache is invalidated on data changes.
const canonicalDigitsCache = new WeakMap();

/**
 * @param {string} query
 * @returns {string}
 */
export function normalizeCollectionSearchQuery(query) {
  if (typeof query !== 'string') return '';
  return query.trim().replace(/[^0-9]/g, '');
}

/**
 * Sorts digits as characters, preserving their count and leading zeros.
 * @param {string} digits
 * @returns {string}
 */
function canonicalizeDigits(digits) {
  return [...digits].sort().join('');
}

/**
 * @param {Object} entry
 * @returns {string}
 */
function getCanonicalEntryDigits(entry) {
  if (!entry || typeof entry !== 'object') return '';

  if (canonicalDigitsCache.has(entry)) return canonicalDigitsCache.get(entry);

  const digits = entry.digits;
  const canonical =
    typeof digits === 'string' && DIGITS_PATTERN.test(digits)
      ? canonicalizeDigits(digits)
      : '';
  canonicalDigitsCache.set(entry, canonical);
  return canonical;
}

/**
 * Filter saved picks by exact digit multiset, regardless of digit order.
 * Invalid query characters are ignored and leading zeros remain significant.
 *
 * @param {Array<Object>} entries
 * @param {string} query
 * @returns {Array<Object>}
 */
export function filterBasketEntries(entries, query) {
  if (!Array.isArray(entries)) return [];
  const digits = normalizeCollectionSearchQuery(query);
  if (digits.length === 0) return entries;

  const canonicalQuery = canonicalizeDigits(digits);
  return entries.filter(
    (entry) => getCanonicalEntryDigits(entry) === canonicalQuery
  );
}
