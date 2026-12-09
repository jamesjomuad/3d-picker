import {
  createTag,
  deleteTag,
  getTags,
  getTagsWithUsageCounts,
  renameTag,
  updateTag,
  updateTagColor,
} from '../repositories/tags.repository';
import {
  attachTags,
  attachTagsToEntities,
  deleteTaggableAssignmentsForEntity,
  detachTags,
  detachTagsFromEntities,
  entitiesWithAllTags,
  entitiesWithAnyTags,
  getTagsForEntities,
  getTagsForEntity,
  registerTaggableType,
  syncTags,
} from '../repositories/taggable.repository';

export const Tag = Object.freeze({
  create: createTag,
  getAll: getTags,
  getWithUsageCounts: getTagsWithUsageCounts,
  rename: renameTag,
  update: updateTag,
  updateColor: updateTagColor,
  delete: deleteTag,
});

export const Taggable = Object.freeze({
  registerType: registerTaggableType,
  attach: attachTags,
  detach: detachTags,
  sync: syncTags,
  attachToMany: attachTagsToEntities,
  detachFromMany: detachTagsFromEntities,
  getTags: getTagsForEntity,
  getTagsForEntities,
  withAnyTags: entitiesWithAnyTags,
  withAllTags: entitiesWithAllTags,
});

export { deleteTaggableAssignmentsForEntity };
