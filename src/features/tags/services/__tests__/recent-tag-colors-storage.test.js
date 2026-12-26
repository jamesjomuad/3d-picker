import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  loadRecentTagColors,
  MAX_RECENT_TAG_COLORS,
  rememberRecentTagColor,
} from '@/features/tags/services/recent-tag-colors-storage';

const STORAGE_KEY = 'tag-recent-colors-v1';

describe('recent tag color storage', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
  });

  it('stores newest colors first and moves case-insensitive duplicates to the front', async () => {
    await rememberRecentTagColor('#abcdef');
    await rememberRecentTagColor('#123456');
    await rememberRecentTagColor('#ABCDEF'.toLowerCase());

    await expect(loadRecentTagColors()).resolves.toEqual(['#ABCDEF', '#123456']);
  });

  it('keeps only the ten most recently confirmed colors', async () => {
    const colors = Array.from({ length: MAX_RECENT_TAG_COLORS + 2 }, (_, index) =>
      `#${(index + 1).toString(16).padStart(6, '0')}`
    );
    for (const color of colors) await rememberRecentTagColor(color);

    await expect(loadRecentTagColors()).resolves.toEqual(
      colors.slice(2).reverse().map((color) => color.toUpperCase())
    );
  });

  it('persists colors so a fresh read restores them', async () => {
    await rememberRecentTagColor('#ff5733');

    await expect(loadRecentTagColors()).resolves.toEqual(['#FF5733']);
  });

  it('rejects invalid colors without changing saved history', async () => {
    await rememberRecentTagColor('#123456');

    await expect(rememberRecentTagColor('red')).rejects.toThrow(/hex color/i);
    await expect(loadRecentTagColors()).resolves.toEqual(['#123456']);
  });
});
