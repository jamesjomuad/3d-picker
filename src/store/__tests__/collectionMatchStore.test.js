import {
  COLLECTION_MATCH_TOAST_MESSAGE,
  dismissMatchToast,
  flushMatchNotification,
  queueMatchNotification,
  resetCollectionMatchStoreForTests,
  useCollectionMatchStore,
} from '@/store/collectionMatchStore';

beforeEach(() => {
  resetCollectionMatchStoreForTests();
});

describe('collectionMatchStore', () => {
  it('queues nothing until a match is detected', () => {
    expect(useCollectionMatchStore.getState().pendingCount).toBe(0);
    expect(flushMatchNotification()).toBeNull();
    expect(useCollectionMatchStore.getState().toast).toBeNull();
  });

  it('flushes one toast per queued batch and clears the queue', () => {
    queueMatchNotification(3);

    const first = flushMatchNotification();
    expect(first).toMatchObject({ id: 1, message: COLLECTION_MATCH_TOAST_MESSAGE });
    expect(useCollectionMatchStore.getState().pendingCount).toBe(0);
    expect(useCollectionMatchStore.getState().toast).toBe(first);

    expect(flushMatchNotification()).toBeNull();
    expect(useCollectionMatchStore.getState().toast).toBe(first);
  });

  it('accumulates counts across sync phases then flushes once', () => {
    queueMatchNotification(2);
    queueMatchNotification(1);
    expect(useCollectionMatchStore.getState().pendingCount).toBe(3);

    const toast = flushMatchNotification();
    expect(toast.id).toBe(1);
    expect(useCollectionMatchStore.getState().pendingCount).toBe(0);
  });

  it('increments the toast id on later batches', () => {
    queueMatchNotification();
    const first = flushMatchNotification();
    dismissMatchToast();

    queueMatchNotification();
    const second = flushMatchNotification();

    expect(first.id).toBe(1);
    expect(second.id).toBe(2);
  });

  it('dismiss clears the toast', () => {
    queueMatchNotification();
    flushMatchNotification();
    dismissMatchToast();
    expect(useCollectionMatchStore.getState().toast).toBeNull();
  });

  it('treats non-positive queue counts as one', () => {
    queueMatchNotification(0);
    queueMatchNotification(-2);
    expect(useCollectionMatchStore.getState().pendingCount).toBe(2);
  });
});
