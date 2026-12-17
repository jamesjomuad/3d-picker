/** Generate unique arrangements in input-digit order. */
export function getDigitPermutations(digits) {
  if (typeof digits !== 'string' || !/^\d{3}$/.test(digits)) {
    throw new Error('Expected exactly three digits.');
  }

  const permutations = new Set();
  for (let first = 0; first < 3; first += 1) {
    for (let second = 0; second < 3; second += 1) {
      if (first === second) continue;
      const third = 3 - first - second;
      permutations.add(digits[first] + digits[second] + digits[third]);
    }
  }
  return [...permutations].sort();
}
