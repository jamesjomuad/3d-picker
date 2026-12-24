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

  it('persists sort selection across reloads', async () => {
    const preferences = { sortBy: 'recentlyAdded' };
    await saveCollectionOrderPreferences(preferences);

    await expect(loadCollectionOrderPreferences()).resolves.toEqual(preferences);
  });

  it('uses safe defaults for unknown or malformed saved preferences', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({
      version: 1,
      sortBy: 'unsupported',
    }));

    await expect(loadCollectionOrderPreferences()).resolves.toEqual({
      sortBy: 'default',
    });
  });

  it('rejects unsupported sort values rather than persisting them', async () => {
    await expect(saveCollectionOrderPreferences({
      sortBy: 'unsupported',
    })).rejects.toThrow('Invalid Collection sort preference.');
  });
});
