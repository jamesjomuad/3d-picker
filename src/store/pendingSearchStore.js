import { create } from 'zustand';

/**
 * Temporary store for a pending search request from Results to Picker tab.
 * Since both tabs are mounted simultaneously, we can't rely on route params
 * alone. This store allows Results to request a search and Picker to consume it.
 */
export const usePendingSearchStore = create((set) => ({
  pendingSearch: null,
  id: 0, // Increment to trigger re-renders even with same value

  setPendingSearch: (combination) => set((state) => ({ 
    pendingSearch: combination,
    id: state.id + 1, // Force re-render by changing id
  })),

  consumePendingSearch: () => {
    let result = null;
    set((state) => {
      result = state.pendingSearch;
      return { pendingSearch: null };
    });
    return result;
  },
}));
