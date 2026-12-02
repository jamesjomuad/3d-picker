import { create } from 'zustand';

import {
  DEFAULT_SETTINGS,
  THEME_MODES,
  loadSettings,
  saveSettings,
} from '@/services/settings-storage';

/**
 * App Settings store
 *
 * Holds the user's persisted preferences. Like the basket, the data
 * lives here and through
 * `@/services/settings-storage`; everything else reads it. Only settings
 * with real effects are stored — an unknown value is refused rather than
 * written, so a bad caller can never persist a state the UI cannot render.
 */
export const useSettingsStore = create((set, get) => ({
  /** 'system' | 'light' | 'dark' */
  themeMode: DEFAULT_SETTINGS.themeMode,

  /** @type {boolean} Whether results sync automatically on reconnect */
  backgroundSync: DEFAULT_SETTINGS.backgroundSync,

  /** @type {boolean} Whether the saved settings have been loaded */
  isLoaded: false,

  /**
   * Loads the saved settings once. Idempotent: the root layout calls it on
   * mount and a second call never clobbers newer in-memory values.
   * @returns {Promise<void>}
   */
  load: async () => {
    if (get().isLoaded) return;
    try {
      const settings = await loadSettings();
      set({ ...settings, isLoaded: true });
    } catch (error) {
      console.error('Failed to load settings:', error);
      set({ isLoaded: true });
    }
  },

  /**
   * Sets the theme mode; anything outside THEME_MODES is ignored.
   * @param {'system' | 'light' | 'dark'} mode
   */
  setThemeMode: (mode) => {
    if (!THEME_MODES.includes(mode)) return;
    set({ themeMode: mode });
    get()._persist();
  },

  /**
   * Turns automatic background sync on or off.
   * @param {boolean} enabled
   */
  setBackgroundSync: (enabled) => {
    if (typeof enabled !== 'boolean') return;
    set({ backgroundSync: enabled });
    get()._persist();
  },

  /**
   * Returns preferences to defaults after app data was wiped. Deliberately
   * does not persist — storage was just cleared and defaults are what an
   * empty store would load anyway.
   */
  reset: () => {
    set({ ...DEFAULT_SETTINGS, isLoaded: true });
  },

  /**
   * Persists the current preferences; failures are logged, not surfaced —
   * the in-memory settings stay applied for the session either way.
   * @returns {Promise<void>}
   */
  _persist: async () => {
    try {
      const { themeMode, backgroundSync } = get();
      await saveSettings({ themeMode, backgroundSync });
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  },
}));
