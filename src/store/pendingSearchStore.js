import { create } from 'zustand';

/**
 * Temporary store for a pending search request from Results to Picker tab.
 * Since both tabs are mounted simultaneously, we can't rely on route params
 * alone. This store allows Results to request a search and Picker to consume it.
 */
export const usePendingSearchStore = create((set, get) => ({
  // Queue, so several Plot taps before Picker handles them are all appended in order.
  pendingSearches: [],

  setPendingSearch: (combination) =>
    set((state) => ({ pendingSearches: [...state.pendingSearches, combination] })),

  // Returns every queued combination and empties the queue.
  consumePendingSearches: () => {
    const queued = get().pendingSearches;
    if (queued.length > 0) set({ pendingSearches: [] });
    return queued;
  },
}));
