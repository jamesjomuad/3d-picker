import { create } from 'zustand';

import {
  clearCollection,
  deleteCollectionEntriesPermanently,
  deleteCollectionEntryPermanently,
  emptyCollectionTrash,
  getAllCollectionEntries,
  getCollectionEntryByDigits,
  getCollectionSnapshot,
  removeCollectionEntries,
  removeCollectionEntry,
  replaceCollectionEntries,
  restoreCollectionEntries,
  restoreCollectionEntry,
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
 * view: the loaded page, the All/Favorites/Trash filter, the search query and
 * counts. Entries have stable local IDs; digit sequences still define
 * duplicates. Generation, selection mode and removal dialogs stay ephemeral.
 */
export const useBasketStore = create((set, get) => {
  async function reload() {
    const { filter, query } = get();
    try {
      const snapshot = await getCollectionSnapshot({
        favoritesOnly: filter === 'favorites',
        trashedOnly: filter === 'trash',
        query,
      });
      set({
        entries: snapshot.entries,
        totalCount: snapshot.totalCount,
        favoriteCount: snapshot.favoriteCount,
        trashCount: snapshot.trashCount,
        isLoaded: true,
      });
      return true;
    } catch (error) {
      console.error('Failed to load selection basket:', error);
      set({ isLoaded: true });
      return false;
    }
  }

  return {
    /** @type {Array<{ id: string, digits: string, path: Array, addedAt?: string, isFavorite: boolean }>} */
    entries: [],

    /** @type {boolean} Whether the active SQLite view has loaded */
    isLoaded: false,

    /** @type {'all' | 'favorites' | 'trash'} Temporary Collection filter */
    filter: 'all',

    /** @type {string} Temporary Collection search query */
    query: '',

    totalCount: 0,
    favoriteCount: 0,
    trashCount: 0,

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
      const nextFilter =
        filter === 'favorites' || filter === 'trash' ? filter : 'all';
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

        const matchesFilter =
          state.filter === 'all' ||
          (state.filter === 'favorites' && result.entry.isFavorite);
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

    /** Move one entry to Trash by stable ID. */
    remove: async (id) => {
      if (typeof id !== 'string') return 0;
      try {
        const removed = await removeCollectionEntry(id);
        await reload();
        return removed;
      } catch (error) {
        console.error('Failed to remove selection basket entry:', error);
        return null;
      }
    },

    /** Move several entries to Trash in one SQLite transaction. */
    removeMany: async (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      try {
        const removed = await removeCollectionEntries(ids);
        await reload();
        return removed;
      } catch (error) {
        console.error('Failed to remove selection basket entries:', error);
        return null;
      }
    },

    /** Restore one Trash entry by stable ID. */
    restore: async (id) => {
      if (typeof id !== 'string') return 0;
      try {
        const restored = await restoreCollectionEntry(id);
        await reload();
        return restored;
      } catch (error) {
        console.error('Failed to restore selection basket entry:', error);
        return null;
      }
    },

    /** Restore several Trash entries in one SQLite transaction. */
    restoreMany: async (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      try {
        const restored = await restoreCollectionEntries(ids);
        await reload();
        return restored;
      } catch (error) {
        console.error('Failed to restore selection basket entries:', error);
        return null;
      }
    },

    /** Permanently delete one Trash entry by stable ID. */
    deletePermanently: async (id) => {
      if (typeof id !== 'string') return 0;
      try {
        const deleted = await deleteCollectionEntryPermanently(id);
        await reload();
        return deleted;
      } catch (error) {
        console.error('Failed to delete selection basket entry permanently:', error);
        return null;
      }
    },

    /** Permanently delete several Trash entries in one SQLite transaction. */
    deleteManyPermanently: async (ids) => {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      try {
        const deleted = await deleteCollectionEntriesPermanently(ids);
        await reload();
        return deleted;
      } catch (error) {
        console.error('Failed to delete selection basket entries permanently:', error);
        return null;
      }
    },

    /** Permanently delete every Trash entry. Active entries stay untouched. */
    emptyTrash: async () => {
      try {
        const deleted = await emptyCollectionTrash();
        await reload();
        return deleted;
      } catch (error) {
        console.error('Failed to empty the selection basket trash:', error);
        return null;
      }
    },

    /** Toggle one entry's favorite flag without reloading the whole view. */
    toggleFavorite: async (id, isFavorite) => {
      const state = get();
      if (state.filter === 'trash') return;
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
        trashCount: 0,
        isLoaded: true,
      });
    },

    /** Move all active picks to Trash. Legacy data never returns. */
    clear: async () => {
      try {
        const removed = await clearCollection();
        await reload();
        return removed;
      } catch (error) {
        console.error('Failed to clear selection basket:', error);
        return null;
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
