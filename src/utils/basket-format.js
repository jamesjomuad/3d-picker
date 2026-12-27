/**
 * Selection Basket formatting
 *
 * Pure display helpers for basket entries: the local date-and-time line
 * under each saved combination, and the plain-text list sent through the
 * native share sheet. No React, no storage — everything here can be
 * verified with a plain function call.
 */

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Parse a basket timestamp without throwing or inventing a date.
 *
 * Every date consumer shares this guard so legacy entries and corrupt values
 * are treated the same way across the list, detail sheet and share text.
 *
 * @param {string|number|null|undefined} value
 * @returns {Date|null} local `Date`, or null when unusable
 */
export function parseAddedAt(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Format an `addedAt` timestamp for display, in the device's local time.
 *
 * "Nov 23, 2026 · 8:35 PM". Entries saved before timestamps existed (and
 * anything unparseable) return '' so callers can hide the line entirely
 * rather than show a lie.
 *
 * @param {string|number|null|undefined} value - ISO string or epoch from `Date.now()`
 * @returns {string} the formatted line, or '' when there is no usable timestamp
 */
export function formatAddedAt(value) {
  const date = parseAddedAt(value);
  if (!date) return '';

  const hours = date.getHours();
  const period = hours < 12 ? 'AM' : 'PM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${hour12}:${minutes} ${period}`;
}

/**
 * Time-only version of `formatAddedAt` for compact grouped rows: "8:35 PM".
 *
 * @param {string|number|null|undefined} value
 * @returns {string} local time, or '' when there is no usable timestamp
 */
export function formatAddedTime(value) {
  const date = parseAddedAt(value);
  if (!date) return '';

  const hours = date.getHours();
  const period = hours < 12 ? 'AM' : 'PM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${hour12}:${minutes} ${period}`;
}

/**
 * Local calendar date for the share header, e.g. "Dec 5, 2026".
 *
 * @param {Date} [date] - defaults to now
 * @returns {string}
 */
export function formatShareDate(date = new Date()) {
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/**
 * The plain-text list sent through the share sheet: a fixed header, then one
 * combination per line in the supplied Collection display order.
 *
 * Combinations stay strings so leading zeros survive, and nothing else is
 * added — no numbering, counts, coordinates, timestamps, favorite status or
 * decorative text.
 *
 * @param {Array<{ digits: string }>} entries - basket entries in display order
 * @returns {string}
 */
export function buildBasketShareText(entries) {
  return [
    '3D Picker collections',
    ...entries.map((entry) => entry.digits),
  ].join('\n');
}

/**
 * Plain-text share format for the Collection's temporary selection.
 *
 * The caller supplies only entries whose stable IDs are selected, in Collection
 * display order. The format is identical to `buildBasketShareText`.
 *
 * @param {Array<{ digits: string }>} entries
 * @returns {string}
 */
export function buildSelectedBasketShareText(entries) {
  return buildBasketShareText(entries);
}

/**
 * Plain-text clipboard format for selected Collection entries with assigned
 * tags, per-combination totals and a grand total for bulk copies.
 *
 * The caller supplies only selected entries, in Collection display order.
 * Tag assignments are keyed by entry ID, so tags never bleed between picks.
 * Digits stay strings so leading zeros survive.
 *
 * @param {Array<{ digits: string }>} entries
 * @param {Object<string, Array<{ id?: string, name: string, amount?: number | null }>>} [tagsByEntryId]
 * @returns {string}
 */
export function buildBasketCopyText(entries, tagsByEntryId = {}) {
  if (entries.length === 0) return '';

  const copiedEntries = entries.map((entry) => {
    const tags = typeof entry.id === 'string' ? tagsByEntryId[entry.id] : null;
    const seenNames = new Set();
    const seenIds = new Set();
    const tagLabels = [];
    let total = 0;

    for (const tag of Array.isArray(tags) ? tags : []) {
      if (typeof tag?.name !== 'string' || !tag.name.trim()) continue;
      const name = tag.name.trim();
      const normalizedName = name.toLowerCase();
      if (
        seenNames.has(normalizedName) ||
        (typeof tag.id === 'string' && seenIds.has(tag.id))
      ) continue;
      seenNames.add(normalizedName);
      if (typeof tag.id === 'string') seenIds.add(tag.id);

      const amount = tag.amount;
      if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) {
        total = Number((total + amount).toPrecision(15));
        tagLabels.push(`${name}: ${String(amount)}`);
      } else {
        tagLabels.push(name);
      }
    }

    return {
      line: `${entry.digits}${tagLabels.length ? ` (${tagLabels.join(', ')})` : ''} = ${String(total)}`,
      total,
    };
  });
  const lines = copiedEntries.map((entry) => entry.line);
  if (copiedEntries.length === 1) return lines[0];

  const grandTotal = copiedEntries.reduce(
    (total, entry) => Number((total + entry.total).toPrecision(15)),
    0
  );
  return `${lines.join('\n')}\n\nGrand Total: ${String(grandTotal)}`;
}
