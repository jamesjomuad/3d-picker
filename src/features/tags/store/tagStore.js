import { create } from 'zustand';

import { Tag, Taggable } from '@/features/tags';

export const EMPTY_TAGS = Object.freeze([]);

let loadGeneration = 0;

function sameTags(left, right) {
  return left.length === right.length && left.every((tag, index) => {
    const other = right[index];
    return tag.id === other.id && tag.name === other.name && tag.slug === other.slug &&
      tag.color === other.color && tag.createdAt === other.createdAt &&
      tag.updatedAt === other.updatedAt &&
      tag.amount === other.amount;
  });
}

export const useTagStore = create((set, get) => ({
  tags: [],
  assignments: {},
  assignmentVersion: 0,
  collectionSnapshotVersion: null,
  selectedFilterIds: [],
  isLoaded: false,
  loadError: null,

  load: async (entityIds = [], { force = false, snapshotVersion = null } = {}) => {
    const generation = ++loadGeneration;
    const before = get();
    force ||= snapshotVersion !== null && before.collectionSnapshotVersion !== null &&
      snapshotVersion !== before.collectionSnapshotVersion;
    const validIds = new Set(entityIds);
    const missingIds = force
      ? entityIds
      : entityIds.filter((id) => !Object.hasOwn(before.assignments, id));
    try {
      const [tags, assignments] = await Promise.all([
        !before.isLoaded || force ? Tag.getWithUsageCounts() : Promise.resolve(null),
        missingIds.length
          ? Taggable.getTagsForEntities('collection_item', missingIds)
          : Promise.resolve({}),
      ]);
      if (generation !== loadGeneration) return true;
      set((state) => {
        let next = state.assignments;
        for (const id of Object.keys(next)) {
          if (!validIds.has(id)) {
            if (next === state.assignments) next = { ...next };
            delete next[id];
          }
        }
        for (const [id, value] of Object.entries(assignments)) {
          // A mutation completed while this read was in flight.
          if (state.assignments[id] !== before.assignments[id]) continue;
          const current = state.assignments[id];
          if (!current || !sameTags(current, value)) {
            if (next === state.assignments) next = { ...next };
            next[id] = value.length ? value : EMPTY_TAGS;
          }
        }
        if (
          !tags && next === state.assignments && state.isLoaded && !state.loadError &&
          (snapshotVersion === null || snapshotVersion === state.collectionSnapshotVersion)
        ) return state;
        return {
          ...(tags ? { tags } : {}),
          ...(next !== state.assignments
            ? { assignments: next, assignmentVersion: state.assignmentVersion + 1 }
            : {}),
          ...(snapshotVersion !== null ? { collectionSnapshotVersion: snapshotVersion } : {}),
          isLoaded: true,
          loadError: null,
        };
      });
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
      set((state) => {
        const definitions = new Map(tags.map((tag) => [tag.id, tag]));
        let assignments = state.assignments;
        for (const [id, current] of Object.entries(state.assignments)) {
          const updated = current
            .filter((tag) => definitions.has(tag.id))
            .map((tag) => definitions.get(tag.id))
            .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id));
          if (!sameTags(current, updated)) {
            if (assignments === state.assignments) assignments = { ...assignments };
            assignments[id] = updated.length ? updated : EMPTY_TAGS;
          }
        }
        return {
          tags,
          assignments,
          assignmentVersion: state.assignmentVersion + (assignments !== state.assignments ? 1 : 0),
          loadError: null,
        };
      });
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
      get().setEntitiesTags(assignments);
      set({ loadError: null });
      return true;
    } catch (error) {
      console.error('Failed to refresh tag assignments:', error);
      set({ loadError: error });
      return false;
    }
  },

  setEntityTags: (entityId, tags) => {
    if (typeof entityId !== 'string' || !Array.isArray(tags)) return;
    get().setEntitiesTags({ [entityId]: tags });
  },

  setEntitiesTags: (updates) => {
    set((state) => {
      let assignments = state.assignments;
      for (const [id, tags] of Object.entries(updates)) {
        if (!Array.isArray(tags)) continue;
        const current = assignments[id];
        if (current && sameTags(current, tags)) continue;
        if (assignments === state.assignments) assignments = { ...assignments };
        assignments[id] = tags.length ? tags : EMPTY_TAGS;
      }
      if (assignments === state.assignments) return state;
      return { assignments, assignmentVersion: state.assignmentVersion + 1 };
    });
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
        assignmentVersion: state.assignmentVersion + 1,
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

  reset: () => {
    loadGeneration += 1;
    set({
      tags: [],
      assignments: {},
      assignmentVersion: 0,
      collectionSnapshotVersion: null,
      selectedFilterIds: [],
      isLoaded: false,
      loadError: null,
    });
  },
}));
