import { create } from 'zustand';

/**
 * Temporary queue for search requests from Results or Collection to Picker.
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
