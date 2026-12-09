import { create } from 'zustand';

import { Tag, Taggable } from '@/features/tags';

export const EMPTY_TAGS = Object.freeze([]);

export const useTagStore = create((set, get) => ({
  tags: [],
  assignments: {},
  selectedFilterIds: [],
  isLoaded: false,
  loadError: null,

  load: async (entityIds = []) => {
    if (get().isLoaded) {
      const succeeded = await get().refreshAssignments(entityIds);
      if (succeeded) {
        const validIds = new Set(entityIds);
        set((state) => ({
          assignments: Object.fromEntries(
            Object.entries(state.assignments).filter(([id]) => validIds.has(id))
          ),
        }));
      }
      return succeeded;
    }
    try {
      const [tags, assignments] = await Promise.all([
        Tag.getWithUsageCounts(),
        Taggable.getTagsForEntities('collection_item', entityIds),
      ]);
      set({ tags, assignments, isLoaded: true, loadError: null });
      return true;
    } catch (error) {
      console.error('Failed to load tags:', error);
      set({ loadError: error });
      return false;
    }
  },

  reloadTags: async () => {
    try {
      const tags = await Tag.getWithUsageCounts();
      set({ tags, loadError: null });
      return true;
    } catch (error) {
      console.error('Failed to refresh tags:', error);
      set({ loadError: error });
      return false;
    }
  },

  refreshAssignments: async (entityIds) => {
    try {
      const assignments = await Taggable.getTagsForEntities('collection_item', entityIds);
      set((state) => ({
        assignments: { ...state.assignments, ...assignments },
        loadError: null,
      }));
      return true;
    } catch (error) {
      console.error('Failed to refresh tag assignments:', error);
      set({ loadError: error });
      return false;
    }
  },

  setEntityTags: (entityId, tags) => {
    if (typeof entityId !== 'string' || !Array.isArray(tags)) return;
    set((state) => ({
      assignments: {
        ...state.assignments,
        [entityId]: tags,
      },
    }));
  },

  removeTagFromState: (tagId) => {
    set((state) => {
      const assignments = {};
      for (const [entityId, tags] of Object.entries(state.assignments)) {
        const remaining = tags.filter((tag) => tag.id !== tagId);
        assignments[entityId] = remaining.length === tags.length ? tags : remaining;
      }
      return {
        tags: state.tags.filter((tag) => tag.id !== tagId),
        assignments,
        selectedFilterIds: state.selectedFilterIds.filter((id) => id !== tagId),
      };
    });
  },

  toggleFilterTag: (tagId) => {
    set((state) => ({
      selectedFilterIds: state.selectedFilterIds.includes(tagId)
        ? state.selectedFilterIds.filter((id) => id !== tagId)
        : [...state.selectedFilterIds, tagId],
    }));
  },

  clearFilterTags: () => {
    if (get().selectedFilterIds.length > 0) set({ selectedFilterIds: [] });
  },

  reset: () => set({
    tags: [],
    assignments: {},
    selectedFilterIds: [],
    isLoaded: false,
    loadError: null,
  }),
}));
