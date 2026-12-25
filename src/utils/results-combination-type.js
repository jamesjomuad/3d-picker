export const COMBINATION_TYPES = Object.freeze({
  ZEROS: 'zeros',
  DOUBLES: 'doubles',
  TRIPLES: 'triples',
  Eskalera: 'eskalera',
});

export const COMBINATION_TYPE_OPTIONS = Object.freeze([
  { value: COMBINATION_TYPES.ZEROS, label: 'Zeros' },
  { value: COMBINATION_TYPES.DOUBLES, label: 'Doubles' },
  { value: COMBINATION_TYPES.TRIPLES, label: 'Triples' },
  { value: COMBINATION_TYPES.Eskalera, label: 'Eskalera' },
]);

export function normalizeCombinationTypes(value) {
  if (!Array.isArray(value)) return [];
  const allowed = new Set(Object.values(COMBINATION_TYPES));
  return [...new Set(value)].filter((type) => allowed.has(type));
}

export function hasZeros(combination) {
  const digits = Array.isArray(combination)
    ? combination.map((digit) => String(digit)).join('')
    : typeof combination === 'string' ? combination : '';
  return /^\d{3}$/.test(digits) && digits.includes('0');
}

export function hasDoubles(combination) {
  const digits = Array.isArray(combination)
    ? combination.map((digit) => String(digit)).join('')
    : typeof combination === 'string' ? combination : '';
  if (!/^\d{3}$/.test(digits)) return false;
  return new Set(digits).size < digits.length;
}

export function hasTriples(combination) {
  const digits = Array.isArray(combination)
    ? combination.map((digit) => String(digit)).join('')
    : typeof combination === 'string' ? combination : '';
  return /^\d{3}$/.test(digits) && new Set(digits).size === 1;
}

export function isEskalera(combination) {
  const digits = Array.isArray(combination)
    ? combination.map((digit) => String(digit)).join('')
    : typeof combination === 'string' ? combination : '';
  if (!/^\d{3}$/.test(digits)) return false;
  const values = [...digits].map(Number);
  if (new Set(values).size !== 3) return false;
  return values.some((start) => {
    const expected = new Set([start, (start + 1) % 10, (start + 2) % 10]);
    return expected.size === 3 && values.every((digit) => expected.has(digit));
  });
}

export function matchesCombinationTypes(combination, types) {
  const normalized = normalizeCombinationTypes(types);
  if (normalized.length === 0) return true;
  return normalized.some((type) => {
    if (type === COMBINATION_TYPES.ZEROS) return hasZeros(combination);
    if (type === COMBINATION_TYPES.DOUBLES) return hasDoubles(combination);
    if (type === COMBINATION_TYPES.TRIPLES) return hasTriples(combination);
    if (type === COMBINATION_TYPES.Eskalera) return isEskalera(combination);
    return false;
  });
}
