/**
 * Pure formatting helpers for the Activity Log screen.
 * No SQLite access; dates are rendered from ISO 8601 UTC strings.
 */

/** Human labels for every event the platform records. */
export const EVENT_LABELS = Object.freeze({
  created: 'Added',
  updated: 'Updated',
  deleted: 'Moved to Trash',
  restored: 'Restored',
  force_deleted: 'Permanently deleted',
  favorited: 'Favorited',
  unfavorited: 'Unfavorited',
  tagged: 'Tagged',
  untagged: 'Untagged',
  imported: 'Imported',
});

/** Human labels for activity sources stored in properties. */
export const SOURCE_LABELS = Object.freeze({
  results: 'Results',
  angle_board: 'Angle Board',
  fun_pick: 'Fun Pick',
  manual: 'Manual',
  import: 'Import',
  unknown: 'Unknown',
});

/** Event label with a safe fallback for unknown events. */
export function eventLabel(event) {
  return EVENT_LABELS[event] ?? event;
}

/** Source label, or null when the activity carries no source. */
export function sourceLabel(source) {
  if (!source) return null;
  return SOURCE_LABELS[source] ?? source;
}

function parseDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `2026-12-22` bucket key for grouping. */
export function dayKey(iso) {
  const date = parseDate(iso);
  if (!date) return 'unknown';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Day section header: Today, Yesterday, or a long date. */
export function dayLabel(iso) {
  const date = parseDate(iso);
  if (!date) return 'Unknown date';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const differenceDays = Math.round((startOfToday - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);

  if (differenceDays === 0) return 'Today';
  if (differenceDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/** Short clock time, e.g. `3:04 PM`. */
export function timeLabel(iso) {
  const date = parseDate(iso);
  if (!date) return '';
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Full timestamp for the detail modal. */
export function fullTimestampLabel(iso) {
  const date = parseDate(iso);
  if (!date) return '';
  return `${date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })} · ${timeLabel(iso)}`;
}

/**
 * Flatten activities into FlatList rows with day headers inserted whenever
 * the day changes. The list stays newest-first, so headers appear in order.
 * @param {Array<Object>} activities Newest-first activity records.
 * @returns {Array<{type: 'header'|'activity', key: string, label?: string,
 *   activity?: Object}>}
 */
export function buildTimelineItems(activities) {
  const items = [];
  let currentDay = null;
  for (const activity of activities ?? []) {
    const day = dayKey(activity.createdAt);
    if (day !== currentDay) {
      currentDay = day;
      items.push({ type: 'header', key: `day-${day}`, label: dayLabel(activity.createdAt) });
    }
    items.push({ type: 'activity', key: activity.id, activity });
  }
  return items;
}
