import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  loadCollectionOrderPreferences,
  saveCollectionOrderPreferences,
} from '@/services/collection-order-storage';

const KEY = 'collection-order-v1';

describe('Collection order storage', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(KEY);
  });

  it('persists sort selection and per-date manual order across reloads', async () => {
    const preferences = {
      sortBy: 'manual',
      orderByGroup: { 'date:2026-12-24': ['item-2', 'item-1'] },
    };
    await saveCollectionOrderPreferences(preferences);

    await expect(loadCollectionOrderPreferences()).resolves.toEqual(preferences);
  });

  it('uses safe defaults for unknown or malformed saved preferences', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({
      version: 1,
      sortBy: 'unsupported',
      orderByGroup: { 'date:invalid': ['valid-id', 7, 'valid-id'] },
    }));

    await expect(loadCollectionOrderPreferences()).resolves.toEqual({
      sortBy: 'default',
      orderByGroup: {},
    });
  });

  it('rejects unsupported sort values rather than persisting them', async () => {
    await expect(saveCollectionOrderPreferences({
      sortBy: 'unsupported',
      orderByGroup: {},
    })).rejects.toThrow('Invalid Collection sort preference.');
  });
});
