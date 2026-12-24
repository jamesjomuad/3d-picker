import AsyncStorage from '@react-native-async-storage/async-storage';

import { COLLECTION_SORT_OPTIONS } from '@/utils/basket-ordering';

const STORAGE_KEY = 'collection-order-v1';

export function createDefaultCollectionOrderPreferences() {
  return { sortBy: 'default', orderByGroup: {} };
}

function normalizeOrderByGroup(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, ids]) => (
        typeof key === 'string'
        && Array.isArray(ids)
        && ids.every((id) => typeof id === 'string' && id.length > 0)
      ))
      .map(([key, ids]) => [key, [...new Set(ids)]])
  );
}

export async function loadCollectionOrderPreferences() {
  const stored = await AsyncStorage.getItem(STORAGE_KEY);
  if (stored === null) return createDefaultCollectionOrderPreferences();

  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch (error) {
    console.error('Failed to parse Collection order preferences:', error);
    return createDefaultCollectionOrderPreferences();
  }

  if (!parsed || parsed.version !== 1) {
    return createDefaultCollectionOrderPreferences();
  }

  return {
    sortBy: COLLECTION_SORT_OPTIONS.includes(parsed.sortBy) ? parsed.sortBy : 'default',
    orderByGroup: normalizeOrderByGroup(parsed.orderByGroup),
  };
}

export async function saveCollectionOrderPreferences(preferences) {
  if (!preferences || !COLLECTION_SORT_OPTIONS.includes(preferences.sortBy)) {
    throw new Error('Invalid Collection sort preference.');
  }
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
    version: 1,
    sortBy: preferences.sortBy,
    orderByGroup: normalizeOrderByGroup(preferences.orderByGroup),
  }));
}
