import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { Alert, FlatList } from 'react-native';

import CollectionScreen from '@/app/(tabs)/collection';
import { BasketEntrySheet } from '@/components/basket/basket-entry-sheet';
import { CollectionGroupCard } from '@/components/basket/collection-group-card';
import { CollectionFindReplaceDialog } from '@/components/basket/collection-find-replace-dialog';
import { CollectionToolbar } from '@/components/basket/collection-toolbar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { useTagStore } from '@/features/tags/store/tagStore';
import { useBasketStore } from '@/store/basketStore';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { useContextualSheetStore } from '@/store/contextualSheetStore';

const mockWithAnyTags = jest.fn(async () => []);
jest.mock('@/features/tags', () => ({
  Tag: { getWithUsageCounts: jest.fn(async () => []) },
  Taggable: {
    getTagsForEntities: jest.fn(async (_type, ids) =>
      Object.fromEntries(ids.map((id) => [id, []]))),
    withAnyTags: (...args) => mockWithAnyTags(...args),
  },
  deleteTaggableAssignmentsForEntity: jest.fn(),
}));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('@/components/basket/basket-entry-sheet', () => ({ BasketEntrySheet: () => null }));
jest.mock('@/components/basket/collection-empty-state', () => ({ CollectionEmptyState: () => null }));
jest.mock('@/components/basket/collection-group-card', () => ({ CollectionGroupCard: () => null }));
jest.mock('@/components/basket/collection-find-replace-dialog', () => ({ CollectionFindReplaceDialog: () => null }));
jest.mock('@/components/basket/collection-import-modal', () => ({ CollectionImportModal: () => null }));
jest.mock('@/components/basket/collection-toolbar', () => ({ CollectionToolbar: () => null }));
jest.mock('@/components/basket/manual-combination-dialog', () => ({
  CombinationFormDialog: () => null,
  ManualCombinationDialog: () => null,
}));
jest.mock('@/components/ui/button', () => ({ Button: () => null }));
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/components/ui/toast', () => ({ Toast: () => null }));
jest.mock('@/components/ui/swipe-action-row', () => ({ closeAllSwipeActions: jest.fn() }));
jest.mock('@/features/tags/components/tag-selection-modal', () => ({ TagSelectionModal: () => null }));
jest.mock('@/hooks/use-theme', () => ({ useTheme: () => ({ background: '#fff' }) }));
jest.mock('@/hooks/use-color-scheme', () => ({ useColorScheme: () => 'light' }));
jest.mock('@/hooks/use-screen-insets', () => ({
  useScreenInsets: () => ({ contentPadding: {}, contentWidth: 320 }),
}));
jest.mock('@/store/libraryStore', () => ({
  useLibraryStore: (selector) => selector({ boards: [], activeBoardId: null, loadLibrary: () => {} }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const active = [
  { id: 'one', digits: '007', path: [], addedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'two', digits: '123', path: [], addedAt: '2026-01-02T00:00:00.000Z' },
];
let tree;
let move;

function dialog() {
  return tree.root.findAllByType(ConfirmDialog).find((node) => node.props.title === 'Move to Today');
}

function openMove() {
  const action = useContextualSheetStore.getState().actions.find((item) => item.id === 'move-to-today');
  expect(action.label).toBe('Move to Today');
  act(() => action.onPress());
}

beforeEach(() => {
  useTagStore.getState().reset();
  mockWithAnyTags.mockReset();
  mockWithAnyTags.mockResolvedValue([]);
  move = jest.fn();
  useBasketStore.setState({
    entries: active, activeEntries: active, favoriteEntries: [], trashedEntries: [],
    filter: 'all', query: '', isLoaded: true, isLoading: false, loadError: null,
    totalCount: 2, favoriteCount: 0, trashCount: 0, moveToToday: move,
  });
  useCollectionSelectionStore.setState({ selectionMode: true, selectedIds: new Set(['one', 'two']) });
  useContextualSheetStore.getState().hideContextualSheet();
  act(() => { tree = TestRenderer.create(<CollectionScreen />); });
});

afterEach(() => {
  act(() => tree.unmount());
  useCollectionSelectionStore.getState().cancelSelection();
  useContextualSheetStore.getState().hideContextualSheet();
});

it('cancels without changes and hides the action in Trash', () => {
  openMove();
  expect(dialog().props).toMatchObject({ visible: true, message: 'Move 2 selected picks to Today?' });
  act(() => dialog().props.onCancel());
  expect(move).not.toHaveBeenCalled();
  expect(useCollectionSelectionStore.getState().selectedIds.size).toBe(2);

  act(() => {
    useBasketStore.setState({ filter: 'trash', entries: active, trashedEntries: active });
  });

  expect(useContextualSheetStore.getState().actions.find((item) => item.id === 'move-to-today')).toBeUndefined();
  expect(useContextualSheetStore.getState().actions.find((item) => item.id === 'find-replace')).toBeUndefined();
});

it('retains the original search input for suggestion validation without changing search filtering', () => {
  act(() => tree.root.findByType(CollectionToolbar).props.onQueryChange('1,23'));
  expect(tree.root.findByType(CollectionToolbar).props.query).toBe('1,23');
  expect(useBasketStore.getState().query).toBe('123');
  expect(tree.root.findByType(FlatList).props.ListEmptyComponent.props.rawQuery).toBe('1,23');
  expect(useBasketStore.getState().entries.map((entry) => entry.digits)).toEqual(['123']);
  act(() => useBasketStore.getState().reset());
  expect(tree.root.findByType(CollectionToolbar).props.query).toBe('');
});

it('refreshes an active tag filter after assignment changes without blanking the list', async () => {
  await act(async () => {});
  mockWithAnyTags.mockResolvedValueOnce(['one']);
  await act(async () => {
    useTagStore.getState().toggleFilterTag('tag');
  });
  const visibleIds = () => tree.root.findByType(FlatList).props.data
    .flatMap((section) => section.data.map((entry) => entry.id));
  expect(visibleIds()).toEqual(['one']);

  let resolveFilter;
  mockWithAnyTags.mockReturnValueOnce(new Promise((resolve) => { resolveFilter = resolve; }));
  act(() => {
    useTagStore.getState().setEntityTags('two', [{ id: 'tag', name: 'Tag' }]);
  });
  expect(visibleIds()).toEqual(['one']);
  await act(async () => resolveFilter(['two']));
  expect(visibleIds()).toEqual(['two']);
  act(() => tree.root.findByType(CollectionToolbar).props.onQueryChange('007'));
  expect(visibleIds()).toEqual([]);
});

it('opens find and replace from selection, preserves cancellation, and reports success', () => {
  const open = () => {
    const action = useContextualSheetStore.getState().actions.find((item) => item.id === 'find-replace');
    expect(action.label).toBe('Find & Replace');
    act(() => action.onPress());
  };
  open();
  act(() => tree.root.findByType(CollectionFindReplaceDialog).props.onCancel());
  expect(useCollectionSelectionStore.getState().selectedIds.size).toBe(2);
  open();
  act(() => tree.root.findByType(CollectionFindReplaceDialog).props.onComplete({
    count: 1, conflictCount: 1, unavailableCount: 0,
  }));
  expect(useCollectionSelectionStore.getState().selectionMode).toBe(false);
  expect(tree.root.findByType(Toast).props.message).toBe('Updated 1 pick · 1 conflict skipped');
});

it('confirms once, clears selection, and reports the actual moved count', async () => {
  let resolveMove;
  move.mockImplementation(() => new Promise((resolve) => { resolveMove = resolve; }));
  openMove();
  let first;
  act(() => {
    first = dialog().props.onConfirm();
    dialog().props.onConfirm();
  });
  expect(move).toHaveBeenCalledTimes(1);
  expect(move).toHaveBeenCalledWith(['one', 'two']);
  expect(dialog().props.confirmDisabled).toBe(true);
  await act(async () => {
    resolveMove({ status: 'success', count: 1 });
    await first;
  });
  expect(useCollectionSelectionStore.getState().selectionMode).toBe(false);
  expect(dialog().props.visible).toBe(false);
  expect(tree.root.findByType(Toast).props.message).toBe('Moved 1 pick to Today');
});

it('keeps selection and shows an error when persistence fails', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    act(() => useCollectionSelectionStore.getState().removeSelected(['two']));
    openMove();
    expect(dialog().props.message).toBe('Move 1 selected pick to Today?');
    move.mockResolvedValueOnce({ status: 'error', error: new Error('disk full') });
    await act(async () => { await dialog().props.onConfirm(); });
    expect(alert).toHaveBeenCalledWith('Collection update failed', 'disk full');
    expect(useCollectionSelectionStore.getState().selectedIds.has('one')).toBe(true);
    expect(dialog().props.visible).toBe(true);
    expect(tree.root.findAllByType(Toast)).toHaveLength(0);
  } finally {
    alert.mockRestore();
  }
});

it('confirms a preview move by stable ID, allows cancellation, and closes after success', async () => {
  act(() => {
    useCollectionSelectionStore.getState().cancelSelection();
    tree.root.findAllByType(CollectionGroupCard)[0].props.onSelect('one');
  });
  const preview = () => tree.root.findByType(BasketEntrySheet);
  expect(preview().props.entry.digits).toBe('007');
  act(() => preview().props.onMoveToToday('one'));
  expect(dialog().props.message).toBe('Move 007 to Today?');
  act(() => dialog().props.onCancel());
  expect(move).not.toHaveBeenCalled();
  expect(preview().props.visible).toBe(true);

  act(() => preview().props.onMoveToToday('one'));
  move.mockResolvedValueOnce({ status: 'success', count: 1 });
  await act(async () => { await dialog().props.onConfirm(); });
  expect(move).toHaveBeenCalledWith(['one']);
  expect(preview().props.visible).toBe(false);
  expect(tree.root.findByType(Toast).props.message).toBe('Moved 1 pick to Today');
});
