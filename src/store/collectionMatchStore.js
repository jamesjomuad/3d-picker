import { create } from 'zustand';

/**
 * Match-notification queue shared between the Results sync path and the
 * Results screen toast.
 *
 * Detection runs inside database writes and only ever `queue`s after the
 * write committed. The store accumulates across one sync batch (refresh +
 * corrections) and releases a single toast when the store flushes it.
 */

export const COLLECTION_MATCH_TOAST_MESSAGE =
  'Collection Match! — A Collection combination matches the latest results.';

const initialState = {
  pendingCount: 0,
  toast: null,
  toastSequence: 0,
};

export const useCollectionMatchStore = create(() => ({ ...initialState }));

/** Record a successful match detection. Safe to call once per sync batch. */
export function queueMatchNotification(count = 1) {
  const added = Number.isFinite(count) && count > 0 ? count : 1;
  useCollectionMatchStore.setState((state) => ({
    pendingCount: state.pendingCount + added,
  }));
}

/**
 * Release one toast if matches are pending since the last flush.
 * Returns the toast payload, or null when nothing is pending.
 */
export function flushMatchNotification() {
  const { pendingCount, toastSequence } = useCollectionMatchStore.getState();
  if (pendingCount <= 0) return null;

  const toast = {
    id: toastSequence + 1,
    message: COLLECTION_MATCH_TOAST_MESSAGE,
  };
  useCollectionMatchStore.setState({
    pendingCount: 0,
    toast,
    toastSequence: toast.id,
  });
  return toast;
}

export function dismissMatchToast() {
  useCollectionMatchStore.setState({ toast: null });
}

/** Reset the shared match queue and toast after an application-wide data wipe. */
export function resetCollectionMatchStore() {
  useCollectionMatchStore.setState({ ...initialState });
}

/** Test helper: back to the initial state. */
export function resetCollectionMatchStoreForTests() {
  resetCollectionMatchStore();
}
