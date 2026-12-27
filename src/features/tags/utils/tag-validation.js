export const MAX_TAG_NAME_LENGTH = 40;
const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/i;
const DECIMAL_AMOUNT_PATTERN = /^(?:\d+\.?\d*|\.\d+)$/;

export function getTagAmountError(value) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    return '';
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0
      ? ''
      : 'Enter a valid amount of zero or more.';
  }
  if (typeof value !== 'string') return 'Enter a valid amount of zero or more.';

  const normalizedValue = value.trim();
  const amount = Number(normalizedValue);
  if (
    !DECIMAL_AMOUNT_PATTERN.test(normalizedValue) ||
    !Number.isFinite(amount) ||
    amount < 0
  ) {
    return 'Enter a valid amount of zero or more.';
  }
  return '';
}

export function normalizeTagAmount(value) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  const error = getTagAmountError(value);
  if (error) throw new Error(error);
  return Number(typeof value === 'string' ? value.trim() : value);
}

export function parseTagAmount(value) {
  return normalizeTagAmount(value);
}

export function isValidTagColor(color) {
  return typeof color === 'string' && HEX_COLOR_PATTERN.test(color.trim());
}

export function normalizeTagName(name) {
  if (typeof name !== 'string') {
    throw new Error('Tag name is required.');
  }
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Tag name is required.');
  if (trimmed.length > MAX_TAG_NAME_LENGTH) {
    throw new Error(`Tag names must be ${MAX_TAG_NAME_LENGTH} characters or fewer.`);
  }
  return trimmed;
}

export function createTagNameKey(name) {
  return normalizeTagName(name).normalize('NFKC').toLowerCase();
}

export function createTagSlug(name, fallback) {
  const slug = normalizeTagName(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || fallback;
}

export function normalizeTagColor(color) {
  if (color === null || color === undefined || color === '') return null;
  if (!isValidTagColor(color)) {
    throw new Error('Tag color must be a six-digit hex color.');
  }
  return color.trim().toUpperCase();
}

export function normalizeTagReference(reference) {
  if (typeof reference !== 'string' || !reference.trim()) {
    throw new Error('A tag ID or slug is required.');
  }
  return reference.trim().toLowerCase();
}
