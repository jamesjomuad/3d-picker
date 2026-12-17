const DRAW_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DRAW_SLOTS = new Set(['2PM', '5PM', '9PM']);

function isValidDrawDate(value) {
  if (typeof value !== 'string' || !DRAW_DATE_PATTERN.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

export function validateManualResultInput({ drawDate, slot, result } = {}) {
  if (!isValidDrawDate(drawDate)) {
    return { valid: false, error: 'Select a valid draw date.' };
  }
  if (!DRAW_SLOTS.has(slot)) {
    return { valid: false, error: 'Select a draw schedule.' };
  }

  const digits = typeof result === 'string' ? result.trim() : '';
  if (!/^\d{3}$/.test(digits)) {
    return { valid: false, error: 'Enter exactly three digits (000–999).' };
  }

  return { valid: true, error: null, digits };
}
