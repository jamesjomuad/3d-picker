import { create } from 'zustand';

import {
  clearCollection,
  getAllCollectionEntries,
  getCollectionEntryByDigits,
  getCollectionSnapshot,
  removeCollectionEntries,
  removeCollectionEntry,
  replaceCollectionEntries,
  saveCollectionEntries,
  saveCollectionEntry,
  setCollectionFavorite,
  updateCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { filterBasketEntries } from '@/utils/basket-search';

/**
 * Selection Basket store.
 *
 * SQLite is the persistent source of truth. This store keeps only the active
 * view: the loaded page, the All/Favorites filter, the search query and
 * counts. Entries have stable local IDs; digit sequences still define
 * duplicates. Generation, selection mode and removal dialogs stay ephemeral.
 */
export const useBasketStore = create((set, get) => {
  async function reload() {
    const { filter, query } = get();
    try {
      const snapshot = await getCollectionSnapshot({ favoritesOnly: filter === 'favorites', query });
      set({
        entries: snapshot.entries,
        totalCount: snapshot.totalCount,
        favoriteCount: snapshot.favoriteCount,
        isLoaded: true,
      });
    } catch (error) {
      console.error('Failed to load selection basket:', error);
      set({ isLoaded: true });
    }
  }

  return {
    /** @type {Array<{ id: string, digits: string, path: Array, addedAt?: string, isFavorite: boolean }>} */
    entries: [],

    /** @type {boolean} Whether the active SQLite view has loaded */
    isLoaded: false,

    /** @type {'all' | 'favorites'} Temporary Collection filter */
    filter: 'all',

    /** @type {string} Temporary Collection search query */
    query: '',

    totalCount: 0,
    favoriteCount: 0,

    /** Loads the active view once. Fun Pick and Collection both call it. */
    load: async () => {
      if (get().isLoaded) return;
      await reload();
    },

    /** Force a reload after a backup restore or external SQLite change. */
    reload,

    /** Read the full saved set for sharing without changing the active view. */
    getAllEntries: async () => {
      try {
        return await getAllCollectionEntries();
      } catch (error) {
        console.error('Failed to read selection basket for sharing:', error);
        return [];
      }
    },

    setFilter: async (filter) => {
      const nextFilter = filter === 'favorites' ? 'favorites' : 'all';
      if (get().filter === nextFilter) return;
      set({ filter: nextFilter });
      await reload();
    },

    setQuery: async (query) => {
      const nextQuery = typeof query === 'string' ? query : '';
      if (get().query === nextQuery) return;
      set({ query: nextQuery });
      await reload();
    },

    /** Add one generated or manual combination. Existing digits keep their original row. */
    add: async (combination) => {
      if (!combination || typeof combination.digits !== 'string') {
        return { status: 'invalid' };
      }
      try {
        const existing = await getCollectionEntryByDigits(combination.digits);
        if (existing) return { status: 'duplicate', entry: existing };

        const addedAt = combination.addedAt ?? new Date().toISOString();
        const saved = await saveCollectionEntry({ ...combination, addedAt });
        await reload();
        if (saved && typeof saved.addedAt === 'string' && saved.addedAt !== addedAt) {
          return { status: 'duplicate', entry: saved };
        }
        return { status: 'added', entry: saved };
      } catch (error) {
        console.error('Failed to add selection basket entry:', error);
        return { status: 'error', error };
      }
    },

    /** Add a batch of generated combinations in one SQLite transaction. */
    addMany: async (combinations) => {
      if (!Array.isArray(combinations) || combinations.length === 0) return;
      try {
        await saveCollectionEntries(combinations);
        await reload();
      } catch (error) {
        console.error('Failed to add selection basket entries:', error);
      }
    },

    /** Edit one entry in place without changing its stable ID or metadata. */
    edit: async (id, candidate) => {
      if (typeof id !== 'string' || id.length === 0) return { status: 'invalid' };
      try {
        const result = await updateCollectionEntry(id, candidate);
        if (result?.status !== 'updated' || !result.entry) return result ?? { status: 'error' };

        const state = get();
        if (!state.entries.some((entry) => entry.id === id)) return result;

        const matchesFilter = state.filter !== 'favorites' || result.entry.isFavorite;
        const matchesQuery = filterBasketEntries([result.entry], state.query).length > 0;
        const staysVisible = matchesFilter && matchesQuery;
        set({
          entries: state.entries
            .filter((entry) => entry.id !== id || staysVisible)
            .map((entry) => (entry.id === id ? result.entry : entry)),
        });
        return result;
      } catch (error) {
        console.error('Failed to edit selection basket entry:', error);
        return { status: 'error', error };
      }
    },

    /** Remove one entry by stable ID. */
    remove: async (id) => {
      if (typeof id !== 'string') return;
      try {
        await removeCollectionEntry(id);
        await reload();
      } catch (error) {
        console.error('Failed to remove selection basket entry:', error);
      }
    },

    /** Remove several entries by stable ID in one SQLite transaction. */
    removeMany: async (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return;
      try {
        await removeCollectionEntries(ids);
        await reload();
      } catch (error) {
        console.error('Failed to remove selection basket entries:', error);
      }
    },

    /** Toggle one entry's favorite flag without reloading the whole view. */
    toggleFavorite: async (id, isFavorite) => {
      const state = get();
      const current = state.entries.find((entry) => entry.id === id);
      if (!current || current.isFavorite === isFavorite) return;

      set({
        entries: state.entries
          .filter((entry) => !(state.filter === 'favorites' && !isFavorite && entry.id === id))
          .map((entry) => (entry.id === id ? { ...entry, isFavorite } : entry)),
      });

      try {
        const changed = await setCollectionFavorite(id, isFavorite);
        if (changed > 0) {
          set({ favoriteCount: Math.max(0, get().favoriteCount + (isFavorite ? 1 : -1)) });
        } else {
          await reload();
        }
      } catch (error) {
        console.error('Failed to update favorite status:', error);
        await reload();
      }
    },

    /**
     * Resets the visible Collection view after the shared database was wiped.
     * Does not touch SQLite; Clear Data clears every table in one transaction.
     */
    reset: () => {
      set({
        entries: [],
        filter: 'all',
        query: '',
        totalCount: 0,
        favoriteCount: 0,
        isLoaded: true,
      });
    },

    /** Empty Collection. Migration flag stays set so legacy data never returns. */
    clear: async () => {
      try {
        await clearCollection();
        set({ entries: [], totalCount: 0, favoriteCount: 0, isLoaded: true });
      } catch (error) {
        console.error('Failed to clear selection basket:', error);
      }
    },

    /** Replace Collection rows after a verified backup restore. */
    replaceAll: async (entries) => {
      try {
        await replaceCollectionEntries(entries);
        await reload();
      } catch (error) {
        console.error('Failed to restore selection basket:', error);
        throw error;
      }
    },
  };
});
