/**
 * Helpers for the compact 3D Lotto history table.
 *
 * The API can identify a draw session through `slot`, `gameCode`, the existing
 * `drawNumber` field, or the draw time. Session mapping must never depend on
 * array order, and unknown values must not create a fabricated result.
 *
 * Result availability comes only from valid winning digits. `winnersStatus`
 * describes winner information, not publication of the winning combination.
 */

export const DRAW_SESSIONS = [
  { key: '2pm', label: '2PM' },
  { key: '5pm', label: '5PM' },
  { key: '9pm', label: '9PM' },
];

export const DRAW_DISPLAY_STATES = Object.freeze({
  AVAILABLE: 'available',
  PENDING: 'pending',
  UPCOMING: 'upcoming',
  UNKNOWN: 'unknown',
});

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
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

const DRAW_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const GAME_CODE_SESSION_PATTERN = /3d_lotto[_-](2|5|9)pm/i;
const LABEL_SESSION_PATTERN = /\b(2|5|9)\s*pm\b/i;
const HOUR_PATTERN = /^(\d{1,2}):/;
const DIGIT_PATTERN = /^[0-9]$/;

/** Asia/Manila is UTC+08:00 all year, so no DST rules are needed. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

const SESSION_BY_HOUR = {
  2: '2pm',
  14: '2pm',
  5: '5pm',
  17: '5pm',
  9: '9pm',
  21: '9pm',
};

const SESSION_SCHEDULE_HOUR = {
  '2pm': 14,
  '5pm': 17,
  '9pm': 21,
};

function nonEmptyString(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  return value;
}

function sessionFromGameCode(value) {
  const match = GAME_CODE_SESSION_PATTERN.exec(value);
  return match ? `${match[1]}pm` : null;
}

function sessionFromLabel(value) {
  const match = LABEL_SESSION_PATTERN.exec(value);
  return match ? `${match[1]}pm` : null;
}

function sessionFromDrawTime(value) {
  const match = HOUR_PATTERN.exec(value);
  if (!match) return null;
  return SESSION_BY_HOUR[Number(match[1])] ?? null;
}

/** Resolve one of the three supported sessions without guessing from order. */
export function getDrawSession(record) {
  if (!record || typeof record !== 'object') return null;

  if (typeof record.gameCode === 'string') {
    const fromGameCode = sessionFromGameCode(record.gameCode);
    if (fromGameCode) return fromGameCode;
  }

  for (const value of [record.slot, record.drawNumber]) {
    if (typeof value !== 'string') continue;
    const fromLabel = sessionFromLabel(value);
    if (fromLabel) return fromLabel;
  }

  if (typeof record.drawTime === 'string') {
    return sessionFromDrawTime(record.drawTime);
  }

  return null;
}

/** Format an API draw date without shifting it through local time or UTC. */
export function formatDrawDate(value, { compact = false } = {}) {
  if (typeof value !== 'string') return '';
  const match = DRAW_DATE_PATTERN.exec(value);
  if (!match) return value;

  const monthIndex = Number(match[2]) - 1;
  if (!MONTHS[monthIndex]) return value;

  const month = compact ? SHORT_MONTHS[monthIndex] : MONTHS[monthIndex];
  const day = String(Number(match[3]));
  return `${month} ${day}, ${match[1]}`;
}

/** Short filter-chip label: `Nov. 28`. */
export function formatDateFilterLabel(value) {
  if (typeof value !== 'string') return '';
  const match = DRAW_DATE_PATTERN.exec(value);
  if (!match) return value;

  const month = SHORT_MONTHS[Number(match[2]) - 1];
  if (!month) return value;
  return `${month}. ${Number(match[3])}`;
}

/** Returns the `YYYY-MM` key for a valid API draw date. */
export function getMonthKey(date) {
  if (typeof date !== 'string') return null;
  const match = DRAW_DATE_PATTERN.exec(date);
  return match ? `${match[1]}-${match[2]}` : null;
}

/** Normalizes selected calendar days into unique, sorted numbers from 1 to 31. */
export function normalizeSelectedDays(days) {
  if (!Array.isArray(days)) return [];
  const values = days
    .map((day) => (typeof day === 'number' ? day : Number(day)))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 31);
  return [...new Set(values)].sort((a, b) => a - b);
}

/** Returns inclusive start and exclusive end bounds for a valid month key. */
export function getMonthBounds(month) {
  if (typeof month !== 'string') return null;
  const match = MONTH_KEY_PATTERN.exec(month);
  if (!match) return null;

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;

  return {
    start: `${match[1]}-${match[2]}-01`,
    end: `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`,
  };
}

/** Formats a cached month key without shifting it through local time. */
export function formatMonthLabel(month) {
  if (!getMonthBounds(month)) return '';
  const [year, monthNumber] = month.split('-');
  return `${MONTHS[Number(monthNumber) - 1]} ${year}`;
}

/** Lists cached month keys newest first, derived from draw dates. */
export function getMonthOptions(dates) {
  const months = new Set();
  for (const date of Array.isArray(dates) ? dates : []) {
    const key = getMonthKey(date);
    if (key) months.add(key);
  }
  return [...months].sort().reverse();
}

/**
 * Returns one bounded page of newest-first draw dates.
 * `page` 0 is newest; pressing Older advances it, Newer moves back.
 */
export function getDateWindow(dates, page = 0, size = 7) {
  const allDates = Array.isArray(dates) ? dates : [];
  const pageSize = Number.isFinite(size) && size > 0 ? Math.floor(size) : 7;
  const totalPages = Math.max(1, Math.ceil(allDates.length / pageSize));
  const requestedPage = Number.isFinite(page) ? Math.floor(page) : 0;
  const currentPage = Math.min(Math.max(0, requestedPage), totalPages - 1);
  const start = currentPage * pageSize;
  const windowDates = allDates.slice(start, start + pageSize);

  return {
    dates: windowDates,
    page: currentPage,
    totalPages,
    canGoNewer: currentPage > 0,
    canGoOlder: currentPage < totalPages - 1,
  };
}

/** Winning numbers are available only when three valid single digits exist. */
export function hasPublishedNumbers(result) {
  if (!Array.isArray(result) || result.length !== 3) return false;

  return result.every((value) => {
    const digit = String(value ?? '');
    return DIGIT_PATTERN.test(digit);
  });
}

function parseDrawDate(value) {
  const source = nonEmptyString(value);
  if (!source) return null;

  const match = DRAW_DATE_PATTERN.exec(source);
  if (!match) return null;

  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function scheduledDrawTimeMs(drawDate, sessionKey) {
  const parts = parseDrawDate(drawDate);
  if (
    !parts ||
    !Object.prototype.hasOwnProperty.call(SESSION_SCHEDULE_HOUR, sessionKey)
  ) {
    return null;
  }

  const hour = SESSION_SCHEDULE_HOUR[sessionKey];
  const scheduled = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, hour, 0, 0)
  );
  scheduled.setUTCFullYear(parts.year);

  const isValidDate =
    scheduled.getUTCFullYear() === parts.year &&
    scheduled.getUTCMonth() === parts.month - 1 &&
    scheduled.getUTCDate() === parts.day;

  return isValidDate ? scheduled.getTime() : null;
}

function nowInManilaMs(now) {
  let millis;

  if (now instanceof Date) millis = now.getTime();
  else if (typeof now === 'number') millis = now;
  else if (typeof now === 'string') millis = Date.parse(now);
  else millis = Date.now();

  if (!Number.isFinite(millis)) return null;
  return millis + MANILA_OFFSET_MS;
}

/** Return yesterday's YYYY-MM-DD date in Asia/Manila. */
export function getYesterdayInManila(now = Date.now()) {
  const shifted = nowInManilaMs(now);
  if (shifted === null) return null;
  return new Date(shifted - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Return today's YYYY-MM-DD date in Asia/Manila. */
export function getTodayInManila(now = Date.now()) {
  const shifted = nowInManilaMs(now);
  if (shifted === null) return null;
  return new Date(shifted).toISOString().slice(0, 10);
}

/**
 * Resolve what one session cell can display.
 *
 * Available depends only on valid digits. Pending and upcoming are derived
 * from the session schedule and current Asia/Manila time.
 */
export function getDrawDisplayState({
  record = null,
  sessionKey = null,
  date = null,
  now = Date.now(),
} = {}) {
  if (hasPublishedNumbers(record?.result)) {
    return DRAW_DISPLAY_STATES.AVAILABLE;
  }

  const drawDate = nonEmptyString(record?.drawDate) ?? nonEmptyString(date);
  const session = getDrawSession(record) ?? sessionKey;

  if (!drawDate || !session) return DRAW_DISPLAY_STATES.UNKNOWN;

  const scheduled = scheduledDrawTimeMs(drawDate, session);
  const current = nowInManilaMs(now);

  if (scheduled === null || current === null) {
    return DRAW_DISPLAY_STATES.UNKNOWN;
  }

  return current < scheduled
    ? DRAW_DISPLAY_STATES.UPCOMING
    : DRAW_DISPLAY_STATES.PENDING;
}

function emptySessions() {
  return { '2pm': null, '5pm': null, '9pm': null };
}

/**
 * Group records into one row per date, newest date first.
 * The first record seen for a session wins; later duplicates never replace it.
 */
function sameDisplayedRecord(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.id === b.id
    && a.isManuallyCorrected === b.isManuallyCorrected
    && a.result?.join('') === b.result?.join('');
}

/**
 * Returns `next` groups, substituting the previous group object whenever its
 * displayed records are unchanged, so memoized rows skip re-rendering.
 */
export function reuseUnchangedGroups(next, previous) {
  if (!previous?.length) return next;
  const previousByDate = new Map(previous.map((group) => [group.date, group]));

  return next.map((group) => {
    const old = previousByDate.get(group.date);
    if (!old) return group;
    const same = Object.keys(group.sessions).every((key) =>
      sameDisplayedRecord(group.sessions[key], old.sessions[key])
    );
    return same ? old : group;
  });
}

let lastGroups = [];

/** Groups records, keeping unchanged group objects from the previous call. */
export function groupRecordsStable(records) {
  lastGroups = reuseUnchangedGroups(groupRecordsByDrawDate(records), lastGroups);
  return lastGroups;
}

export function groupRecordsByDrawDate(records) {
  const byDate = new Map();

  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record.drawDate !== 'string') continue;

    let group = byDate.get(record.drawDate);
    if (!group) {
      group = { date: record.drawDate, sessions: emptySessions() };
      byDate.set(record.drawDate, group);
    }

    const session = getDrawSession(record);
    if (!session || group.sessions[session]) continue;
    group.sessions[session] = record;
  }

  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Calculate the daily total by summing all available digit sums for a date group.
 *
 * @param {Object} group - Date group with sessions object
 * @param {Function} digitSumFn - Function to calculate digit sum (e.g., getDigitSum)
 * @returns {number|null} Sum of all available draws, or null if none are available
 */
export function calculateDailyTotal(group, digitSumFn) {
  if (!group || !group.sessions || typeof digitSumFn !== 'function') {
    return null;
  }

  let total = 0;
  let hasAnyAvailable = false;

  // Sum digit sums for all three sessions
  for (const session of DRAW_SESSIONS) {
    const record = group.sessions[session.key];
    
    // Only include records with valid published numbers
    if (record && hasPublishedNumbers(record.result)) {
      const sum = digitSumFn(record.result);
      if (typeof sum === 'number') {
        total += sum;
        hasAnyAvailable = true;
      }
    }
  }

  // Return null if no draws are available
  return hasAnyAvailable ? total : null;
}
