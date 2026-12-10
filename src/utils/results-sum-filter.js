export const SUM_TARGETS = Object.freeze({ DRAW: 'draw', DAILY: 'daily' });

export function parseSumFilter(input, target = SUM_TARGETS.DRAW) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text) return { valid: true, values: [], label: '' };
  const max = target === SUM_TARGETS.DAILY ? 81 : 27;
  const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(text);
  let values;
  if (range) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    if (start > end || end > max) return { valid: false };
    values = Array.from({ length: end - start + 1 }, (_, index) => start + index);
    return { valid: true, values, label: `${start}–${end}` };
  }
  if (!/^\d+(?:\s*,\s*\d+)*$/.test(text)) return { valid: false };
  values = [...new Set(text.split(',').map((value) => Number(value.trim())))].sort((a, b) => a - b);
  if (values.some((value) => !Number.isSafeInteger(value) || value > max)) {
    return { valid: false };
  }
  return { valid: true, values, label: values.join(',') };
}

export function matchesSum(value, filter) {
  return typeof value === 'number' && filter.values.includes(value);
}
