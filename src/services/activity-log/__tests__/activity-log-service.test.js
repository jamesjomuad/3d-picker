import {
  deleteCollectionEntryPermanently,
  importCollectionCombinations,
  removeCollectionEntry,
  saveCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { resetResultsDatabaseForTests, getResultsDatabase } from '@/features/results/database/results-database';
import { activityLog } from '@/services/activity-log/activity-log-service';
import {
  COLLECTION_LOG_NAME,
  COLLECTION_SUBJECT_TYPE,
} from '@/services/activity-log/collection-activity-log';
import { ACTIVITY_EVENTS, ACTIVITY_SOURCES } from '@/services/activity-log/activity-log-utils';
import { __dbState, __resetSqliteMock } from '../../../../test/expo-sqlite-mock';

const entry = (digits, id) => ({
  id,
  digits,
  path: [{ row: 1, column: 2 }],
  addedAt: '2026-06-01T10:00:00.000Z',
});

async function activitiesFor(subjectId) {
  const result = await activityLog.getForSubject({
    subjectType: COLLECTION_SUBJECT_TYPE,
    subjectId,
  });
  return result.items;
}

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
});

describe('activity log vocabulary', () => {
  it('defines the ten events and six sources from the spec', () => {
    expect([...ACTIVITY_EVENTS]).toEqual([
      'created',
      'updated',
      'deleted',
      'restored',
      'force_deleted',
      'favorited',
      'unfavorited',
      'tagged',
      'untagged',
      'imported',
    ]);
    expect([...ACTIVITY_SOURCES]).toEqual([
      'results',
      'angle_board',
      'fun_pick',
      'manual',
      'import',
      'unknown',
    ]);
  });
});

describe('activity log service', () => {
  it('rejects invalid inputs so a caller transaction rolls back', async () => {
    await expect(
      activityLog.log({ logName: 'collection', event: 'nope', description: 'x', subjectType: 't', subjectId: '1' })
    ).rejects.toThrow('unknown event');
    await expect(
      activityLog.log({ logName: 'collection', event: 'created', subjectType: 't', subjectId: '1' })
    ).rejects.toThrow('description');
  });

  it('paginates newest-first with totals', async () => {
    const base = { logName: 'collection', subjectType: 'collection_item' };
    for (let index = 0; index < 3; index += 1) {
      await activityLog.log({
        ...base,
        event: 'created',
        description: `Combination ${index}`,
        subjectId: `subject-${index}`,
        properties: { source: 'manual' },
      });
    }

    const firstPage = await activityLog.getPaginated({ logName: 'collection', limit: 2, offset: 0 });
    expect(firstPage.total).toBe(3);
    expect(firstPage.hasMore).toBe(true);
    expect(firstPage.items).toHaveLength(2);

    const secondPage = await activityLog.getPaginated({ logName: 'collection', limit: 2, offset: 2 });
    expect(secondPage.hasMore).toBe(false);
    expect(secondPage.items).toHaveLength(1);
    const ids = [...firstPage.items, ...secondPage.items].map((item) => item.subjectId);
    expect(new Set(ids).size).toBe(3);
  });

  it('rolls back activity writes when the surrounding transaction fails', async () => {
    const db = await getResultsDatabase();

    await expect(
      db.withExclusiveTransactionAsync(async (txn) => {
        await activityLog.log(
          {
            logName: 'collection',
            event: 'created',
            description: 'Combination added',
            subjectType: COLLECTION_SUBJECT_TYPE,
            subjectId: 'doomed',
            properties: { source: 'manual' },
          },
          { database: txn }
        );
        throw new Error('consumer write failed');
      })
    ).rejects.toThrow('consumer write failed');

    expect(__dbState.activityRows.size).toBe(0);
  });

  it('paginates one subject history when log and subject filters combine', async () => {
    const base = { logName: 'collection', subjectType: COLLECTION_SUBJECT_TYPE };
    await activityLog.log({ ...base, subjectId: 'a', event: 'created', description: 'A1' });
    await activityLog.log({ ...base, subjectId: 'a', event: 'favorited', description: 'A2' });
    await activityLog.log({ ...base, subjectId: 'b', event: 'created', description: 'B1' });

    const page = await activityLog.getPaginated({
      logName: 'collection',
      subjectType: COLLECTION_SUBJECT_TYPE,
      subjectId: 'a',
      limit: 50,
      offset: 0,
    });

    expect(page.total).toBe(2);
    expect(page.hasMore).toBe(false);
    expect(page.items.map((item) => item.description)).toEqual(['A2', 'A1']);
  });

  it('deletes only the requested subjects and subject types', async () => {
    await activityLog.log({
      logName: 'collection',
      event: 'created',
      description: 'A',
      subjectType: COLLECTION_SUBJECT_TYPE,
      subjectId: 'one',
    });
    await activityLog.log({
      logName: 'collection',
      event: 'created',
      description: 'B',
      subjectType: COLLECTION_SUBJECT_TYPE,
      subjectId: 'two',
    });
    await activityLog.log({
      logName: 'other',
      event: 'created',
      description: 'C',
      subjectType: 'other_type',
      subjectId: 'one',
    });

    await activityLog.deleteForSubject({ subjectType: COLLECTION_SUBJECT_TYPE, subjectId: 'one' });
    expect(__dbState.activityRows.size).toBe(2);

    await activityLog.deleteForSubjectType(COLLECTION_SUBJECT_TYPE);
    expect(__dbState.activityRows.size).toBe(1);
    expect([...__dbState.activityRows.values()][0].log_name).toBe('other');
  });
});

describe('collection source tracking', () => {
  it('records manual adds with source manual and event created', async () => {
    const saved = await saveCollectionEntry(entry('123', 'entry-1'), {
      activitySource: 'manual',
    });
    const activities = await activitiesFor(saved.id);

    expect(activities).toHaveLength(1);
    expect(activities[0].event).toBe('created');
    expect(activities[0].logName).toBe(COLLECTION_LOG_NAME);
    expect(activities[0].properties.source).toBe('manual');
    expect(activities[0].properties.attributes.combination).toBe('123');
    expect(activities[0].properties.attributes.coordinates).toEqual(['C2']);
  });

  it('records Fun Pick adds with source angle_board', async () => {
    const saved = await saveCollectionEntry(entry('456', 'entry-2'), {
      activitySource: 'angle_board',
    });
    const activities = await activitiesFor(saved.id);

    expect(activities[0].properties.source).toBe('angle_board');
  });

  it('logs nothing when a duplicate combination is saved again', async () => {
    await saveCollectionEntry(entry('789', 'entry-3'), { activitySource: 'manual' });
    await saveCollectionEntry(entry('789', 'entry-3-other'), { activitySource: 'manual' });

    expect(__dbState.activityRows.size).toBe(1);
  });

  it('defaults imports to source import and event imported', async () => {
    const saved = await importCollectionCombinations(['111', '222']);
    expect(saved).toHaveLength(2);

    const activities = await activityLog.getByLogName({ logName: 'collection' });
    expect(activities.items).toHaveLength(2);
    for (const activity of activities.items) {
      expect(activity.event).toBe('imported');
      expect(activity.properties.source).toBe('import');
    }
  });

  it('records Results detail-sheet adds as results with event created', async () => {
    await importCollectionCombinations(['333'], {
      activitySource: 'results',
      activityEvent: 'created',
    });

    const [activity] = (await activityLog.getByLogName({ logName: 'collection' })).items;
    expect(activity.event).toBe('created');
    expect(activity.properties.source).toBe('results');
  });

  it('records search-suggestion adds as manual with event created', async () => {
    await importCollectionCombinations(['444'], {
      activitySource: 'manual',
      activityEvent: 'created',
    });

    const [activity] = (await activityLog.getByLogName({ logName: 'collection' })).items;
    expect(activity.event).toBe('created');
    expect(activity.properties.source).toBe('manual');
  });

  it('degrades unknown sources to unknown', async () => {
    await saveCollectionEntry(entry('555', 'entry-5'), { activitySource: 'mystery' });

    const activities = await activitiesFor('entry-5');
    expect(activities[0].properties.source).toBe('unknown');
  });
});

describe('collection lifecycle logging', () => {
  it('keeps history through Trash and removes it on force delete', async () => {
    const saved = await saveCollectionEntry(entry('654', 'entry-6'), {
      activitySource: 'manual',
    });
    await removeCollectionEntry(saved.id);

    let activities = await activitiesFor(saved.id);
    expect(activities.map((item) => item.event)).toEqual(['deleted', 'created']);

    const deleted = await deleteCollectionEntryPermanently(saved.id);
    expect(deleted).toBe(1);
    activities = await activitiesFor(saved.id);
    expect(activities).toHaveLength(0);
    expect(__dbState.collectionRows.has(saved.id)).toBe(false);
  });

  it('force delete removes activities, taggables and the row in one transaction', async () => {
    const saved = await saveCollectionEntry(entry('987', 'entry-7'), {
      activitySource: 'manual',
    });
    await removeCollectionEntry(saved.id);
    __dbState.taggables.set('link-1', {
      tag_id: 'tag-1',
      taggable_type: COLLECTION_SUBJECT_TYPE,
      taggable_id: saved.id,
      created_at: '2026-06-01T10:00:00.000Z',
    });

    await deleteCollectionEntryPermanently(saved.id);

    expect(__dbState.activityRows.size).toBe(0);
    expect(__dbState.taggables.size).toBe(0);
    expect(__dbState.collectionRows.has(saved.id)).toBe(false);
  });

  it('leaves activities untouched when the item is not in Trash', async () => {
    const saved = await saveCollectionEntry(entry('321', 'entry-8'), {
      activitySource: 'manual',
    });

    const deleted = await deleteCollectionEntryPermanently(saved.id);

    expect(deleted).toBe(0);
    expect(__dbState.activityRows.size).toBe(1);
    expect(__dbState.collectionRows.has(saved.id)).toBe(true);
  });
});
