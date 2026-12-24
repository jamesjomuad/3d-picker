import { create } from 'zustand';

import {
  clearCollection,
  deleteCollectionEntriesPermanently,
  deleteCollectionEntryPermanently,
  emptyCollectionTrash,
  getCollectionEntryByDigits,
  getCollectionSnapshot,
  importCollectionCombinations,
  moveCollectionEntriesToToday,
  removeCollectionEntries,
  removeCollectionEntry,
  replaceCollectionDigits,
  replaceCollectionEntries,
  restoreCollectionEntries,
  restoreCollectionEntry,
  saveCollectionEntries,
  saveCollectionEntry,
  setCollectionFavorite,
  subscribeToCollectionEntryUpdates,
  updateCollectionEntry,
} from '@/features/collection/database/collection-repository';
import {
  filterBasketEntries,
  normalizeCollectionSearchQuery,
} from '@/utils/basket-search';
import {
  loadCollectionOrderPreferences,
  saveCollectionOrderPreferences,
} from '@/services/collection-order-storage';
import { reorderVisibleBasketEntries } from '@/utils/basket-ordering';

const entryViewCache = new WeakMap();

function getVisibleEntries(activeEntries, favoriteEntries, trashedEntries, collectionTab, query) {
  const source = collectionTab === 'trash'
    ? trashedEntries
    : collectionTab === 'favorites'
      ? favoriteEntries
      : activeEntries;
  const cached = entryViewCache.get(source);
  if (cached?.query === query) return cached.entries;

  const entries = filterBasketEntries(source, query);
  entryViewCache.set(source, { query, entries });
  return entries;
}

function compareEntriesByAddedAt(a, b) {
  const aTime = Date.parse(a?.addedAt ?? '');
  const bTime = Date.parse(b?.addedAt ?? '');
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);

  if (aValid !== bValid) return aValid ? -1 : 1;
  if (aValid && aTime !== bTime) return bTime - aTime;
  return String(b?.id ?? '').localeCompare(String(a?.id ?? ''));
}

function insertEntryByAddedAt(entries, entry) {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (compareEntriesByAddedAt(entries[middle], entry) <= 0) low = middle + 1;
    else high = middle;
  }
  entries.splice(low, 0, entry);
}

function updateEntryList(current, updates, removedIds, includeEntry) {
  const next = [];
  const reposition = [];
  const seen = new Set();
  let changed = false;

  for (const entry of current) {
    if (removedIds.has(entry.id)) {
      changed = true;
      continue;
    }

    const replacement = updates.get(entry.id);
    if (!replacement) {
      next.push(entry);
      continue;
    }

    seen.add(entry.id);
    if (includeEntry(replacement)) {
      if (replacement.addedAt !== entry.addedAt) reposition.push(replacement);
      else next.push(replacement);
      changed ||= replacement !== entry;
    } else {
      changed = true;
    }
  }

  for (const entry of reposition) insertEntryByAddedAt(next, entry);

  for (const entry of updates.values()) {
    if (seen.has(entry.id) || removedIds.has(entry.id) || !includeEntry(entry)) continue;
    insertEntryByAddedAt(next, entry);
    changed = true;
  }

  return changed ? next : current;
}

function snapshotState(snapshot, collectionTab, query) {
  const entries = Array.isArray(snapshot?.entries) ? snapshot.entries : [];
  const activeEntries = entries.filter((entry) => !entry.deletedAt);
  const favoriteEntries = activeEntries.filter((entry) => entry.isFavorite);
  const trashedEntries = entries.filter((entry) => Boolean(entry.deletedAt));

  return {
    activeEntries,
    favoriteEntries,
    trashedEntries,
    entries: getVisibleEntries(
      activeEntries,
      favoriteEntries,
      trashedEntries,
      collectionTab,
      query
    ),
    totalCount: activeEntries.length,
    favoriteCount: favoriteEntries.length,
    trashCount: trashedEntries.length,
  };
}

/**
 * Selection Basket store.
 *
 * SQLite is the persistent source of truth. Zustand keeps the complete loaded
 * active and trashed datasets, while `entries` is the current in-memory view.
 * Filter and search changes never query SQLite.
 */
export const useBasketStore = create((set, get) => {
  let reloadPromise = null;
  let changedWhileLoading = false;
  let importing = false;
  let movingToToday = false;
  let replacingDigits = false;

  function noteDatabaseMutation() {
    if (!get().isLoaded || reloadPromise) changedWhileLoading = true;
  }

  function applyEntryUpdates(changedEntries = [], removedIds = []) {
    const state = get();
    noteDatabaseMutation();
    if (!state.isLoaded) {
      return;
    }

    const updates = new Map(
      changedEntries
        .filter((entry) => typeof entry?.id === 'string' && entry.id.length > 0)
        .map((entry) => [entry.id, entry])
    );
    const removed = new Set(
      removedIds.filter((id) => typeof id === 'string' && id.length > 0)
    );

    const activeEntries = updateEntryList(
      state.activeEntries,
      updates,
      removed,
      (entry) => !entry.deletedAt
    );
    const favoriteEntries = updateEntryList(
      state.favoriteEntries,
      updates,
      removed,
      (entry) => !entry.deletedAt && entry.isFavorite
    );
    const trashedEntries = updateEntryList(
      state.trashedEntries,
      updates,
      removed,
      (entry) => Boolean(entry.deletedAt)
    );

    if (
      activeEntries === state.activeEntries &&
      favoriteEntries === state.favoriteEntries &&
      trashedEntries === state.trashedEntries
    ) {
      return;
    }

    set({
      activeEntries,
      favoriteEntries,
      trashedEntries,
      entries: getVisibleEntries(
        activeEntries,
        favoriteEntries,
        trashedEntries,
        state.collectionTab,
        state.query
      ),
      totalCount: activeEntries.length,
      favoriteCount: favoriteEntries.length,
      trashCount: trashedEntries.length,
    });
  }

  async function reload() {
    if (reloadPromise) return reloadPromise;

    const promise = (async () => {
      try {
        let snapshot;
        let orderPreferences;
        do {
          changedWhileLoading = false;
          [snapshot, orderPreferences] = await Promise.all([
            getCollectionSnapshot({ includeTrashed: true }),
            loadCollectionOrderPreferences(),
          ]);
        } while (changedWhileLoading);

        const state = get();
        set({
          ...snapshotState(snapshot, state.collectionTab, state.query),
          ...orderPreferences,
          snapshotVersion: state.snapshotVersion + 1,
          isLoaded: true,
          isLoading: false,
          loadError: null,
        });
        return true;
      } catch (error) {
        console.error('Failed to load selection basket:', error);
        set({ isLoading: false, loadError: error });
        return false;
      }
    })();

    reloadPromise = promise;
    set({ isLoading: true, loadError: null });
    try {
      return await promise;
    } finally {
      if (reloadPromise === promise) reloadPromise = null;
    }
  }

  return {
    /** @type {Array<Object>} Current tab/search view */
    entries: [],

    snapshotVersion: 0,

    /** @type {Array<Object>} Complete active Collection dataset */
    activeEntries: [],

    /** @type {Array<Object>} Active favorite entries */
    favoriteEntries: [],

    /** @type {Array<Object>} Complete Trash dataset */
    trashedEntries: [],

    /** @type {boolean} Whether the full SQLite dataset has loaded */
    isLoaded: false,

    /** @type {boolean} Whether the initial load or a reload is in progress */
    isLoading: false,

    /** @type {Error|null} Most recent load error, if any */
    loadError: null,

    /** @type {'all' | 'favorites' | 'trash'} Current Collection tab */
    collectionTab: 'all',

    sortBy: 'default',
    orderByGroup: {},

    /** @type {string} In-memory Collection search query */
    query: '',

    totalCount: 0,
    favoriteCount: 0,
    trashCount: 0,

    /** Loads the complete active and trashed datasets once. */
    load: async () => {
      if (get().isLoaded) return true;
      return reload();
    },

    /** Force a refresh after backup restore or external database changes. */
    reload,

    /** Read active entries for sharing without using the current tab/search view. */
    getAllEntries: async () => {
      if (!get().isLoaded) await get().load();
      return get().activeEntries;
    },

    setCollectionTab: (collectionTab) => {
      const nextTab =
        collectionTab === 'favorites' || collectionTab === 'trash' ? collectionTab : 'all';
      const state = get();
      if (state.collectionTab === nextTab) return;

      set({
        collectionTab: nextTab,
        entries: getVisibleEntries(
          state.activeEntries,
          state.favoriteEntries,
          state.trashedEntries,
          nextTab,
          state.query
        ),
      });
    },

    setQuery: (query) => {
      const nextQuery = normalizeCollectionSearchQuery(query);
      const state = get();
      if (state.query === nextQuery) return;

      set({
        query: nextQuery,
        entries: getVisibleEntries(
          state.activeEntries,
          state.favoriteEntries,
          state.trashedEntries,
          state.collectionTab,
          nextQuery
        ),
      });
    },

    setSortBy: async (sortBy) => {
      const state = get();
      if (state.sortBy === sortBy) return { status: 'success' };

      try {
        const preferences = { sortBy, orderByGroup: state.orderByGroup };
        await saveCollectionOrderPreferences(preferences);
        set(preferences);
        return { status: 'success' };
      } catch (error) {
        console.error('Failed to save Collection sort preference:', error);
        return { status: 'error', error };
      }
    },

    reorderVisibleEntries: async (currentVisibleIds, reorderedVisibleIds) => {
      const state = get();
      const orderByGroup = reorderVisibleBasketEntries({
        allEntries: state.activeEntries,
        currentVisibleIds,
        reorderedVisibleIds,
        orderByGroup: state.orderByGroup,
      });
      if (!orderByGroup) return { status: 'invalid' };

      try {
        const preferences = { sortBy: state.sortBy, orderByGroup };
        await saveCollectionOrderPreferences(preferences);
        set(preferences);
        return { status: 'success' };
      } catch (error) {
        console.error('Failed to save Collection item order:', error);
        return { status: 'error', error };
      }
    },

    /**
     * Add one generated or manual combination. Existing digits keep their
     * original row. `options` carries Activity Log context
     * (`activitySource`, `activityEvent`) to the repository.
     */
    add: async (combination, options) => {
      if (!combination || typeof combination.digits !== 'string') {
        return { status: 'invalid' };
      }
      try {
        const existing = await getCollectionEntryByDigits(combination.digits);
        if (existing) {
          applyEntryUpdates([existing]);
          return { status: 'duplicate', entry: existing };
        }

        const addedAt = combination.addedAt ?? new Date().toISOString();
        const saved = await saveCollectionEntry({ ...combination, addedAt }, options);
        if (saved) applyEntryUpdates([saved]);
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
    addMany: async (combinations, options) => {
      if (!Array.isArray(combinations) || combinations.length === 0) return;
      try {
        const saved = await saveCollectionEntries(combinations, options);
        if (Array.isArray(saved)) applyEntryUpdates(saved);
      } catch (error) {
        console.error('Failed to add selection basket entries:', error);
      }
    },

    /** Import only newly inserted combinations and update the loaded views. */
    importCombinations: async (combinations, options) => {
      if (importing) return { status: 'busy' };
      importing = true;
      try {
        const saved = await importCollectionCombinations(combinations, options);
        if (saved.length > 0) applyEntryUpdates(saved);
        return { status: 'success', count: saved.length };
      } catch (error) {
        console.error('Failed to import selection basket entries:', error);
        return { status: 'error', error };
      } finally {
        importing = false;
      }
    },

    /** Edit one entry in place without changing its stable ID or metadata. */
    edit: async (id, candidate) => {
      if (typeof id !== 'string' || id.length === 0) return { status: 'invalid' };
      try {
        const result = await updateCollectionEntry(id, candidate);
        if (result?.status !== 'updated' || !result.entry) return result ?? { status: 'error' };

        noteDatabaseMutation();
        const currentEntry = get().activeEntries.find((entry) => entry.id === id);
        if (currentEntry) {
          applyEntryUpdates([{
            ...result.entry,
            isFavorite: currentEntry.isFavorite,
          }]);
        } else if (get().isLoaded) {
          await reload();
        }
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
        const entry = get().activeEntries.find((candidate) => candidate.id === id);
        const deletedAt = new Date().toISOString();
        const removed = await removeCollectionEntry(id, deletedAt);
        if (removed > 0) noteDatabaseMutation();
        if (removed > 0 && entry) applyEntryUpdates([{ ...entry, deletedAt }]);
        else if (get().isLoaded && (removed > 0 || !entry)) await reload();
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
        const state = get();
        const selected = new Set(ids);
        const entries = state.activeEntries.filter((entry) => selected.has(entry.id));
        const deletedAt = new Date().toISOString();
        const removed = await removeCollectionEntries(ids, deletedAt);
        if (removed > 0) noteDatabaseMutation();
        if (removed === entries.length) {
          applyEntryUpdates(entries.map((entry) => ({ ...entry, deletedAt })));
        } else if (state.isLoaded) {
          await reload();
        }
        return removed;
      } catch (error) {
        console.error('Failed to remove selection basket entries:', error);
        return null;
      }
    },

    /** Move active entries to today's group without replacing their metadata. */
    moveToToday: async (ids) => {
      if (movingToToday) return { status: 'busy' };
      movingToToday = true;
      try {
        const timestamp = new Date().toISOString();
        let updatedIds;
        try {
          updatedIds = await moveCollectionEntriesToToday(ids, timestamp);
        } catch (error) {
          console.error('Failed to move selection basket entries to today:', error);
          return { status: 'error', error };
        }

        try {
          let needsReload = false;
          if (updatedIds.length > 0) {
            noteDatabaseMutation();
            const updated = new Set(updatedIds);
            const currentEntries = get().activeEntries.filter((entry) => updated.has(entry.id));
            applyEntryUpdates(currentEntries.map((entry) => ({ ...entry, addedAt: timestamp })));
            needsReload = currentEntries.length !== updatedIds.length;
          }
          if (get().isLoaded && (needsReload || updatedIds.length !== new Set(ids).size)) {
            await reload();
          }
        } catch (error) {
          console.error('Failed to refresh selection basket after moving entries:', error);
        }
        return { status: 'success', count: updatedIds.length };
      } finally {
        movingToToday = false;
      }
    },

    /** Apply selected digit replacements without reloading Collection views. */
    replaceDigits: async (selected, findDigit, replaceDigit) => {
      if (replacingDigits) return { status: 'busy' };
      replacingDigits = true;
      try {
        let result;
        try {
          result = await replaceCollectionDigits(selected, findDigit, replaceDigit);
        } catch (error) {
          console.error('Failed to replace selection basket digits:', error);
          return { status: 'error', error };
        }
        try {
          if (result.entries.length > 0) applyEntryUpdates(result.entries);
        } catch (error) {
          console.error('Failed to refresh selection basket after replacing digits:', error);
          await reload();
        }
        return {
          status: 'success',
          count: result.entries.length,
          conflictCount: result.conflictCount,
          unavailableCount: result.unavailableCount,
        };
      } finally {
        replacingDigits = false;
      }
    },

    /** Restore one Trash entry by stable ID. */
    restore: async (id) => {
      if (typeof id !== 'string') return 0;
      try {
        const entry = get().trashedEntries.find((candidate) => candidate.id === id);
        const restored = await restoreCollectionEntry(id);
        if (restored > 0) noteDatabaseMutation();
        if (restored > 0 && entry) {
          const restoredEntry = { ...entry };
          delete restoredEntry.deletedAt;
          applyEntryUpdates([restoredEntry]);
        } else if (get().isLoaded && (restored > 0 || !entry)) {
          await reload();
        }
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
        const state = get();
        const selected = new Set(ids);
        const entries = state.trashedEntries.filter((entry) => selected.has(entry.id));
        const restored = await restoreCollectionEntries(ids);
        if (restored > 0) noteDatabaseMutation();
        if (restored === entries.length) {
          applyEntryUpdates(entries.map((entry) => {
            const restoredEntry = { ...entry };
            delete restoredEntry.deletedAt;
            return restoredEntry;
          }));
        } else if (state.isLoaded) {
          await reload();
        }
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
        if (deleted > 0) noteDatabaseMutation();
        if (deleted > 0) applyEntryUpdates([], [id]);
        else if (get().isLoaded) await reload();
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
        const state = get();
        const selected = new Set(ids);
        const entries = state.trashedEntries.filter((entry) => selected.has(entry.id));
        const deleted = await deleteCollectionEntriesPermanently(ids);
        if (deleted > 0) noteDatabaseMutation();
        if (deleted === entries.length) {
          applyEntryUpdates([], entries.map((entry) => entry.id));
        } else if (state.isLoaded) {
          await reload();
        }
        return deleted;
      } catch (error) {
        console.error('Failed to delete selection basket entries permanently:', error);
        return null;
      }
    },

    /** Permanently delete every Trash entry. Active entries stay untouched. */
    emptyTrash: async () => {
      try {
        const state = get();
        const trashedIds = state.trashedEntries.map((entry) => entry.id);
        const deleted = await emptyCollectionTrash();
        if (deleted > 0) noteDatabaseMutation();
        if (deleted === trashedIds.length) {
          applyEntryUpdates([], trashedIds);
        } else if (state.isLoaded) {
          await reload();
        }
        return deleted;
      } catch (error) {
        console.error('Failed to empty the selection basket trash:', error);
        return null;
      }
    },

    /** Toggle one entry's favorite flag and update the matching in-memory views. */
    toggleFavorite: async (id, isFavorite) => {
      const current = get().activeEntries.find((entry) => entry.id === id);
      if (!current || current.isFavorite === isFavorite) return;

      try {
        const changed = await setCollectionFavorite(id, isFavorite);
        if (changed > 0) {
          noteDatabaseMutation();
          const latest = get().activeEntries.find((entry) => entry.id === id);
          if (latest) applyEntryUpdates([{ ...latest, isFavorite }]);
          else await reload();
        } else {
          await reload();
        }
      } catch (error) {
        console.error('Failed to update favorite status:', error);
        await reload();
      }
    },

    /** Apply an entry patch published after an external Collection database write. */
    applyEntryUpdates,

    /**
     * Resets the visible Collection view after the shared database was wiped.
     * Does not touch SQLite; Clear Data clears every table in one transaction.
     */
    reset: () => {
      set((state) => ({
        entries: [],
        activeEntries: [],
        favoriteEntries: [],
        trashedEntries: [],
        snapshotVersion: state.snapshotVersion + 1,
        collectionTab: 'all',
        query: '',
        sortBy: 'default',
        orderByGroup: {},
        totalCount: 0,
        favoriteCount: 0,
        trashCount: 0,
        isLoaded: true,
        isLoading: false,
        loadError: null,
      }));
    },

    /** Move all active picks to Trash. Legacy data never returns. */
    clear: async () => {
      try {
        const state = get();
        const deletedAt = new Date().toISOString();
        const removed = await clearCollection(deletedAt);
        if (removed > 0) noteDatabaseMutation();
        if (removed === state.activeEntries.length) {
          applyEntryUpdates(state.activeEntries.map((entry) => ({ ...entry, deletedAt })));
        } else if (state.isLoaded) {
          await reload();
        }
        return removed;
      } catch (error) {
        console.error('Failed to clear selection basket:', error);
        return null;
      }
    },

    /** Replace Collection rows after a verified backup restore. */
    replaceAll: async (entries) => {
      try {
        if (!get().isLoaded || reloadPromise) changedWhileLoading = true;
        const snapshot = await replaceCollectionEntries(entries);
        const state = get();
        set({
          ...snapshotState(snapshot, state.collectionTab, state.query),
          snapshotVersion: state.snapshotVersion + 1,
          isLoaded: true,
          isLoading: false,
          loadError: null,
        });
      } catch (error) {
        console.error('Failed to restore selection basket:', error);
        throw error;
      }
    },
  };
});

subscribeToCollectionEntryUpdates((entries) => {
  useBasketStore.getState().applyEntryUpdates(entries);
});
