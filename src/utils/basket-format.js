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
 * The plain-text list sent through the share sheet: a fixed header, the local
 * share date, then one combination per line in the supplied Collection display
 * order.
 *
 * Combinations stay strings so leading zeros survive, and nothing else is
 * added — no numbering, counts, coordinates, timestamps, favorite status or
 * decorative text.
 *
 * @param {Array<{ digits: string }>} entries - basket entries in display order
 * @param {Date} [date] - share date, defaults to today
 * @returns {string}
 */
export function buildBasketShareText(entries, date = new Date()) {
  return [
    '3D Picker collections',
    formatShareDate(date),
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
 * @param {Date} [date] - share date, defaults to today
 * @returns {string}
 */
export function buildSelectedBasketShareText(entries, date = new Date()) {
  return buildBasketShareText(entries, date);
}

/**
 * Plain-text clipboard format for selected Collection entries: one combination
 * per line, nothing else.
 *
 * The caller supplies only selected entries, in Collection display order.
 * Digits stay strings so leading zeros survive.
 *
 * @param {Array<{ digits: string }>} entries
 * @returns {string}
 */
export function buildBasketCopyText(entries) {
  return entries.map((entry) => entry.digits).join('\n');
}
