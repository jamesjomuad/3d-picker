import AsyncStorage from '@react-native-async-storage/async-storage';

import { isValidTagColor, normalizeTagColor } from '@/features/tags/utils/tag-validation';

const STORAGE_KEY = 'tag-recent-colors-v1';
export const MAX_RECENT_TAG_COLORS = 10;

export async function loadRecentTagColors() {
  const stored = await AsyncStorage.getItem(STORAGE_KEY);
  if (stored === null) return [];

  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch (error) {
    console.error('Failed to parse recent tag colors:', error);
    return [];
  }

  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.colors)) return [];

  const colors = [];
  const seen = new Set();
  for (const color of parsed.colors) {
    if (!isValidTagColor(color)) continue;
    const normalizedColor = normalizeTagColor(color);
    if (seen.has(normalizedColor)) continue;
    seen.add(normalizedColor);
    colors.push(normalizedColor);
    if (colors.length === MAX_RECENT_TAG_COLORS) break;
  }
  return colors;
}

export async function rememberRecentTagColor(color) {
  const normalizedColor = normalizeTagColor(color);
  if (!normalizedColor) throw new Error('A tag color is required.');

  const currentColors = await loadRecentTagColors();
  const colors = [
    normalizedColor,
    ...currentColors.filter((recentColor) => recentColor !== normalizedColor),
  ].slice(0, MAX_RECENT_TAG_COLORS);

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, colors }));
  return colors;
}
