import { __database, __dbState, __resetSqliteMock } from '../../../../test/expo-sqlite-mock';
import {
  deleteCollectionEntryPermanently,
  getCollectionEntryByDigits,
  removeCollectionEntry,
  restoreCollectionEntry,
  saveCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { resetResultsDatabaseForTests } from '@/features/results/database/results-database';
import { Tag, Taggable } from '@/features/tags';

const path = [{ row: 0, column: 0 }];

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
});

async function save(id, digits) {
  return saveCollectionEntry({ id, digits, path });
}

describe('reusable Tag and Taggable API', () => {
  it('creates, renames, recolors, and deletes tags with normalized validation', async () => {
    const tag = await Tag.create({ name: '  Doubles  ', color: '#d9a441' });
    expect(tag).toMatchObject({
      name: 'Doubles',
      slug: 'doubles',
      color: '#D9A441',
    });

    await expect(Tag.create({ name: 'doubles' })).rejects.toThrow(/already exists/i);
    await expect(Tag.create({ name: '  ' })).rejects.toThrow(/required/i);
    await expect(Tag.create({ name: 'valid', color: 'red' })).rejects.toThrow(/hex color/i);
    await Tag.create({ name: 'A Tag' });
    await expect(Tag.create({ name: 'a-tag' })).rejects.toThrow(/already exists/i);

    const updated = await Tag.update(tag.id, {
      name: 'Repeated Digits',
      color: '#79A88A',
    });
    expect(updated).toMatchObject({
      id: tag.id,
      name: 'Repeated Digits',
      slug: 'repeated-digits',
      color: '#79A88A',
    });
    expect(await Tag.updateColor(tag.id, null)).toMatchObject({ color: null });
    expect(await Tag.delete(tag.id)).toBe(true);
    expect(await Tag.delete(tag.id)).toBe(false);
  });

  it('persists custom colors and reloads the saved value', async () => {
    const tag = await Tag.create({ name: 'Custom', color: '#ff5733' });
    expect(tag.color).toBe('#FF5733');

    await Tag.update(tag.id, { name: tag.name, color: '#123456' });
    resetResultsDatabaseForTests();

    expect(await Tag.getAll()).toEqual([
      expect.objectContaining({ id: tag.id, color: '#123456' }),
    ]);
  });

  it('stores Amount as a number, preserves it on metadata edits, and reloads it', async () => {
    const tag = await Tag.create({
      name: 'Morning',
      amount: '100',
    });
    expect(tag.amount).toBe(100);

    const updated = await Tag.update(tag.id, {
      name: 'Morning',
      color: null,
      amount: '50.50',
    });
    expect(updated.amount).toBe(50.5);

    await Tag.update(tag.id, { name: 'Updated Morning', color: null });
    const withoutAmount = await Tag.create({ name: 'No Amount' });
    resetResultsDatabaseForTests();

    expect(await Tag.getAll()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: tag.id,
        name: 'Updated Morning',
        amount: 50.5,
      }),
      expect.objectContaining({ id: withoutAmount.id, amount: null }),
    ]));
    const clearedAmount = await Tag.update(tag.id, {
      name: 'Updated Morning',
      color: null,
      amount: null,
    });
    expect(clearedAmount.amount).toBeNull();
    await expect(Tag.create({
      name: 'Invalid Amount',
      amount: '-1',
    })).rejects.toThrow(/valid amount/i);
    await expect(Tag.create({
      name: 'Non-numeric Amount',
      amount: 'not a number',
    })).rejects.toThrow(/valid amount/i);
    const zeroAmount = await Tag.create({ name: 'Zero Amount', amount: '0' });
    expect(zeroAmount.amount).toBe(0);
  });

  it('attaches, detaches, and syncs by either tag ID or normalized slug', async () => {
    await save('one', '001');
    const first = await Tag.create({ name: 'Normal', amount: 100 });
    const second = await Tag.create({ name: 'Lucky' });

    await Taggable.attach('collection_item', 'one', ['normal', first.id, 'lucky']);
    expect(__dbState.taggables.size).toBe(2);
    expect(await Taggable.getTags('collection_item', 'one')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id, amount: 100 }),
        expect.objectContaining({ id: second.id }),
      ])
    );

    await expect(
      Taggable.attach('collection_item', 'one', ['missing'])
    ).rejects.toThrow(/unknown tag/i);
    await Taggable.detach('collection_item', 'one', [first.id]);
    expect((await Taggable.getTags('collection_item', 'one')).map((tag) => tag.id)).toEqual([second.id]);

    await Taggable.sync('collection_item', 'one', [first.id]);
    expect((await Taggable.getTags('collection_item', 'one')).map((tag) => tag.id)).toEqual([first.id]);
    await Taggable.sync('collection_item', 'one', []);
    expect(await Taggable.getTags('collection_item', 'one')).toEqual([]);
  });

  it('uses one transaction for bulk operations, preserves other tags, and excludes Trash', async () => {
    await save('one', '001');
    await save('two', '002');
    await save('trashed', '003');
    await removeCollectionEntry('trashed');
    const existing = await Tag.create({ name: 'Existing' });
    const selected = await Tag.create({ name: 'Selected' });

    await Taggable.attach('collection_item', 'one', [existing.id]);
    __database.withExclusiveTransactionAsync.mockClear();
    await Taggable.attachToMany('collection_item', ['one', 'two'], [selected.id]);
    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect((await Taggable.getTags('collection_item', 'one')).map((tag) => tag.id).sort())
      .toEqual([existing.id, selected.id].sort());
    expect((await Taggable.getTags('collection_item', 'two')).map((tag) => tag.id))
      .toEqual([selected.id]);

    await Taggable.detachFromMany('collection_item', ['one', 'two'], [selected.id]);
    expect((await Taggable.getTags('collection_item', 'one')).map((tag) => tag.id))
      .toEqual([existing.id]);
    await expect(
      Taggable.attachToMany('collection_item', ['one', 'trashed'], [selected.id])
    ).rejects.toThrow(/unknown or inactive/i);
    expect((await Taggable.getTags('collection_item', 'one')).map((tag) => tag.id))
      .toEqual([existing.id]);
  });

  it('batches bulk writes across SQLite parameter boundaries', async () => {
    const ids = Array.from({ length: 405 }, (_, index) => `bulk-${index}`);
    for (let index = 0; index < ids.length; index += 1) {
      await save(ids[index], `bulk-${index}`);
    }
    const tag = await Tag.create({ name: 'Batch' });
    __database.runAsync.mockClear();
    expect(await Taggable.attachToMany('collection_item', ids, [tag.id])).toBe(405);
    expect(__database.runAsync.mock.calls.filter(([sql]) => /INSERT OR IGNORE INTO taggables/i.test(sql)))
      .toHaveLength(5);
    expect(await Taggable.attachToMany('collection_item', ids, [tag.id])).toBe(0);
    const assignments = await Taggable.getTagsForEntities('collection_item', ids);
    expect(Object.values(assignments)).toHaveLength(405);
    expect(assignments[ids[404]]).toEqual([expect.objectContaining({ id: tag.id })]);
    __database.runAsync.mockClear();
    expect(await Taggable.detachFromMany('collection_item', ids, [tag.id])).toBe(405);
    expect(__database.runAsync.mock.calls.filter(([sql]) => /DELETE FROM taggables/i.test(sql)))
      .toHaveLength(2);
    expect(__dbState.taggables.size).toBe(0);
  });

  it('filters with OR and AND semantics and omits trashed Collection entries', async () => {
    await save('normal', '010');
    await save('double', '011');
    await save('both', '012');
    await save('trash', '013');
    const normal = await Tag.create({ name: 'Normal' });
    const doubles = await Tag.create({ name: 'Doubles' });
    await Taggable.attach('collection_item', 'normal', [normal.id]);
    await Taggable.attach('collection_item', 'double', [doubles.id]);
    await Taggable.attach('collection_item', 'both', [normal.id, doubles.id]);
    await Taggable.attach('collection_item', 'trash', [normal.id]);
    await removeCollectionEntry('trash');

    expect(new Set(await Taggable.withAnyTags('collection_item', [normal.id, doubles.id])))
      .toEqual(new Set(['normal', 'double', 'both']));
    expect(await Taggable.withAllTags('collection_item', [normal.id, doubles.id]))
      .toEqual(['both']);
    expect(new Set(await Taggable.withAnyTags('collection_item', [])))
      .toEqual(new Set(['normal', 'double', 'both']));
    await expect(Taggable.withAnyTags('unknown_type', [])).rejects.toThrow(/unsupported/i);
  });

  it('keeps assignments through Trash and removes them only on permanent deletion', async () => {
    const entry = await save('one', '001');
    const tag = await Tag.create({ name: 'Keep' });
    await Taggable.attach('collection_item', entry.id, [tag.id]);

    await removeCollectionEntry(entry.id);
    expect(await Taggable.getTags('collection_item', entry.id)).toHaveLength(1);
    await restoreCollectionEntry(entry.id);
    expect(await Taggable.getTags('collection_item', entry.id)).toHaveLength(1);

    await removeCollectionEntry(entry.id);
    expect(await deleteCollectionEntryPermanently(entry.id)).toBe(1);
    expect(await Taggable.getTags('collection_item', entry.id)).toEqual([]);
    expect(await getCollectionEntryByDigits('001')).toBeNull();
    expect(__dbState.taggables.size).toBe(0);
  });

  it('leaves persisted match metadata unchanged when tags are edited or assigned', async () => {
    const entry = await save('matched', '247');
    Object.assign(__dbState.collectionRows.get(entry.id), {
      matched_result_id: 'historical-result',
      matched_draw_date: '2025-11-12',
      matched_game_code: '3D',
      matched_at: '2025-11-13T00:00:00.000Z',
      matched_result_numbers: '247',
    });
    const before = { ...__dbState.collectionRows.get(entry.id) };
    const tag = await Tag.create({ name: 'Historical' });

    await Taggable.attach('collection_item', entry.id, [tag.id]);
    await Tag.update(tag.id, { name: 'Renamed historical tag' });

    expect(__dbState.collectionRows.get(entry.id)).toMatchObject({
      matched_result_id: before.matched_result_id,
      matched_draw_date: before.matched_draw_date,
      matched_game_code: before.matched_game_code,
      matched_at: before.matched_at,
      matched_result_numbers: before.matched_result_numbers,
    });
  });

  it('deleting a tag never deletes its Collection item', async () => {
    const entry = await save('one', '001');
    const tag = await Tag.create({ name: 'Temporary' });
    await Taggable.attach('collection_item', entry.id, [tag.id]);

    await Tag.delete(tag.id);
    expect(await getCollectionEntryByDigits('001')).toMatchObject({ id: entry.id });
    expect(__dbState.taggables.size).toBe(0);
  });
});
