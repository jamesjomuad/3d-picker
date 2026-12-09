import { Tag, Taggable } from '@/features/tags';
import { useTagStore } from '@/features/tags/store/tagStore';

jest.mock('@/features/tags', () => ({
  Tag: { getWithUsageCounts: jest.fn() },
  Taggable: { getTagsForEntities: jest.fn() },
}));

const firstTag = { id: 'tag', name: 'First', slug: 'first', color: null, createdAt: '1', updatedAt: '1' };

beforeEach(() => {
  useTagStore.getState().reset();
  jest.clearAllMocks();
  Tag.getWithUsageCounts.mockResolvedValue([firstTag]);
  Taggable.getTagsForEntities.mockImplementation(async (_type, ids) =>
    Object.fromEntries(ids.map((id) => [id, id === 'one' ? [firstTag] : []]))
  );
});

it('loads only new entity IDs and retains unchanged assignments', async () => {
  await useTagStore.getState().load(['one', 'two'], { snapshotVersion: 1 });
  const first = useTagStore.getState().assignments.one;
  const empty = useTagStore.getState().assignments.two;
  Taggable.getTagsForEntities.mockClear();

  await useTagStore.getState().load(['two', 'one'], { snapshotVersion: 1 });
  expect(Taggable.getTagsForEntities).not.toHaveBeenCalled();
  expect(useTagStore.getState().assignments.one).toBe(first);
  expect(useTagStore.getState().assignments.two).toBe(empty);

  await useTagStore.getState().load(['one', 'three'], { snapshotVersion: 1 });
  expect(Taggable.getTagsForEntities).toHaveBeenCalledWith('collection_item', ['three']);
  expect(useTagStore.getState().assignments).not.toHaveProperty('two');
  expect(useTagStore.getState().assignments.one).toBe(first);
});

it('refreshes tags and assignments when a database snapshot is reloaded', async () => {
  await useTagStore.getState().load(['one'], { snapshotVersion: 1 });
  Taggable.getTagsForEntities.mockResolvedValueOnce({ one: [] });
  Tag.getWithUsageCounts.mockResolvedValueOnce([]);
  await useTagStore.getState().load(['one'], { snapshotVersion: 2 });
  expect(useTagStore.getState().assignments.one).toEqual([]);
  expect(useTagStore.getState().tags).toEqual([]);
});

it('batches updates, preserves unrelated references, and avoids no-op notifications', () => {
  useTagStore.getState().setEntitiesTags({ one: [firstTag], two: [firstTag] });
  const unchanged = useTagStore.getState().assignments.two;
  const subscriber = jest.fn();
  const unsubscribe = useTagStore.subscribe(subscriber);
  useTagStore.getState().setEntitiesTags({ one: [], two: [{ ...firstTag }] });
  expect(subscriber).toHaveBeenCalledTimes(1);
  expect(useTagStore.getState().assignments.two).toBe(unchanged);
  useTagStore.getState().setEntityTags('two', [{ ...firstTag }]);
  expect(subscriber).toHaveBeenCalledTimes(1);
  unsubscribe();
});

it('refreshes renamed tag chips without disturbing other assignments', async () => {
  useTagStore.getState().setEntitiesTags({ one: [firstTag], two: [] });
  const empty = useTagStore.getState().assignments.two;
  Tag.getWithUsageCounts.mockResolvedValue([{ ...firstTag, name: 'Renamed', updatedAt: '2' }]);
  await useTagStore.getState().reloadTags();
  expect(useTagStore.getState().assignments.one[0].name).toBe('Renamed');
  expect(useTagStore.getState().assignments.two).toBe(empty);
});

it('does not overwrite a newer assignment with an in-flight load', async () => {
  let resolve;
  Taggable.getTagsForEntities.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const loading = useTagStore.getState().load(['one'], { snapshotVersion: 1 });
  useTagStore.getState().setEntityTags('one', [firstTag]);
  resolve({ one: [] });
  await loading;
  expect(useTagStore.getState().assignments.one).toEqual([firstTag]);
});
