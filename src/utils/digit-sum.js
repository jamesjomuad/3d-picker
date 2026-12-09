/**
 * Calculate the sum of digits in a three-digit combination.
 *
 * @param {string|number[]|Array} combination - Three-digit combination
 * @returns {number|null} Sum of digits, or null if invalid
 */
export function getDigitSum(combination) {
  if (!combination) return null;

  // Handle array format (e.g., [1, 2, 3] or ['1', '2', '3'])
  const digits = Array.isArray(combination)
    ? combination.map((d) => String(d))
    : String(combination).split('');

  // Validate: must be exactly 3 digits
  if (digits.length !== 3) return null;

  // Validate: each digit must be 0-9
  if (!digits.every((d) => /^[0-9]$/.test(d))) return null;

  // Calculate sum
  return digits.reduce((sum, digit) => sum + parseInt(digit, 10), 0);
}
