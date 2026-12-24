import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { Alert, FlatList } from 'react-native';
import { router } from 'expo-router';

import CollectionScreen from '@/app/(tabs)/collection';
import { BasketEntrySheet } from '@/components/basket/basket-entry-sheet';
import { CollectionGroupCard } from '@/components/basket/collection-group-card';
import { CollectionFindReplaceDialog } from '@/components/basket/collection-find-replace-dialog';
import { CollectionSearchSuggestion } from '@/components/basket/collection-search-suggestion';
import { CollectionToolbar } from '@/components/basket/collection-toolbar';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { useTagStore } from '@/features/tags/store/tagStore';
import { useBasketStore } from '@/store/basketStore';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { useContextualSheetStore } from '@/store/contextualSheetStore';
import { usePendingSearchStore } from '@/store/pendingSearchStore';
import { useResultsStore } from '@/store/resultsStore';

const mockWithAnyTags = jest.fn(async () => []);
let mockBoard = null;
jest.mock('@/features/tags', () => ({
  Tag: { getWithUsageCounts: jest.fn(async () => []) },
  Taggable: {
    getTagsForEntities: jest.fn(async (_type, ids) =>
      Object.fromEntries(ids.map((id) => [id, []]))),
    withAnyTags: (...args) => mockWithAnyTags(...args),
  },
  deleteTaggableAssignmentsForEntity: jest.fn(),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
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
  useLibraryStore: (selector) => selector({
    boards: mockBoard ? [mockBoard] : [],
    activeBoardId: mockBoard?.id ?? null,
    loadLibrary: () => {},
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const active = [
  { id: 'one', digits: '007', path: [], addedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'two', digits: '123', path: [], addedAt: '2026-01-02T00:00:00.000Z' },
];
const sumEntries = ['247', '158', '009', '555'].map((digits, index) => ({
  id: `sum-${digits}`,
  digits,
  path: [],
  addedAt: `2026-02-0${index + 1}T00:00:00.000Z`,
}));
let tree;
let move;

function visibleEntryIds() {
  return tree.root.findByType(FlatList).props.data
    .flatMap((section) => section.data.map((entry) => entry.id));
}

function dialog() {
  return tree.root.findAllByType(ConfirmDialog).find((node) => node.props.title === 'Move to Today');
}

function openMove() {
  const action = useContextualSheetStore.getState().actions.find((item) => item.id === 'move-to-today');
  expect(action.label).toBe('Move to Today');
  act(() => action.onPress());
}

function mockAnimationFrames() {
  let nextId = 0;
  const pending = new Map();
  const request = jest.spyOn(global, 'requestAnimationFrame').mockImplementation((callback) => {
    const id = ++nextId;
    pending.set(id, callback);
    return id;
  });
  const cancel = jest.spyOn(global, 'cancelAnimationFrame').mockImplementation((id) => {
    pending.delete(id);
  });
  return {
    flush: () => {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach((callback) => callback(0));
    },
    restore: () => {
      request.mockRestore();
      cancel.mockRestore();
    },
  };
}

beforeEach(async () => {
  mockBoard = null;
  router.push.mockClear();
  usePendingSearchStore.setState({ pendingSearches: [] });
  useTagStore.getState().reset();
  mockWithAnyTags.mockReset();
  mockWithAnyTags.mockResolvedValue([]);
  move = jest.fn();
  useBasketStore.setState({
    entries: active, activeEntries: active, favoriteEntries: [], trashedEntries: [],
    collectionTab: 'all', query: '', isLoaded: true, isLoading: false, loadError: null,
    totalCount: 2, favoriteCount: 0, trashCount: 0, moveToToday: move,
  });
  useResultsStore.setState({ records: [] });
  useCollectionSelectionStore.setState({ selectionMode: true, selectedIds: new Set(['one', 'two']) });
  useContextualSheetStore.getState().hideContextualSheet();
  await act(async () => { tree = TestRenderer.create(<CollectionScreen />); });
  await act(async () => {});
});

afterEach(async () => {
  await act(async () => tree.unmount());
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
    useBasketStore.setState({ collectionTab: 'trash', entries: active, trashedEntries: active });
  });

  expect(useContextualSheetStore.getState().actions.find((item) => item.id === 'move-to-today')).toBeUndefined();
  expect(useContextualSheetStore.getState().actions.find((item) => item.id === 'find-replace')).toBeUndefined();
});

it('preserves the typed search input without treating comma-separated digits as a standalone combination', () => {
  act(() => tree.root.findByType(CollectionToolbar).props.onQueryChange('1,23'));
  expect(tree.root.findByType(CollectionToolbar).props.query).toBe('1,23');
  expect(useBasketStore.getState().query).toBe('123');
  expect(tree.root.findByType(FlatList).props.ListHeaderComponent).not.toBeNull();
  expect(tree.root.findAllByType(CollectionSearchSuggestion)).toHaveLength(0);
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

it('combines multiple Tags with the Favorites tab, Matched Only, and search', async () => {
  const favorites = active.map((entry, index) => ({
    ...entry,
    isFavorite: true,
    ...(index === 0 ? {
      match: { resultId: 'draw-1', numbers: '700', drawDate: '2026-12-22' },
    } : {}),
  }));
  mockWithAnyTags.mockResolvedValue(['one', 'two']);
  await act(async () => {
    useBasketStore.setState({
      entries: favorites,
      activeEntries: favorites,
      favoriteEntries: favorites,
      favoriteCount: favorites.length,
    });
    useResultsStore.setState({
      records: [{ id: 'draw-1', drawDate: '2026-12-22', result: '700' }],
    });
    useTagStore.getState().toggleFilterTag('tag');
    useTagStore.getState().toggleFilterTag('tag-two');
    const toolbar = tree.root.findByType(CollectionToolbar);
    toolbar.props.onCollectionTabChange('favorites');
    toolbar.props.onMatchedOnlyChange(true);
    toolbar.props.onQueryChange('007');
  });

  expect(mockWithAnyTags).toHaveBeenLastCalledWith('collection_item', ['tag', 'tag-two']);
  const visibleIds = tree.root.findByType(FlatList).props.data
    .flatMap((section) => section.data.map((entry) => entry.id));
  expect(visibleIds).toEqual(['one']);
});

it('filters by one or multiple sums and supports deselecting sums with leading zeros', async () => {
  await act(async () => {
    useBasketStore.setState({
      entries: sumEntries,
      activeEntries: sumEntries,
      totalCount: sumEntries.length,
    });
  });
  const toolbar = tree.root.findByType(CollectionToolbar);

  act(() => toolbar.props.onToggleSum(13));
  expect(visibleEntryIds()).toEqual(['sum-247']);
  act(() => toolbar.props.onToggleSum(15));
  expect(new Set(visibleEntryIds())).toEqual(new Set(['sum-247', 'sum-555']));
  act(() => toolbar.props.onToggleSum(13));
  expect(visibleEntryIds()).toEqual(['sum-555']);
  act(() => toolbar.props.onToggleSum(15));
  act(() => toolbar.props.onToggleSum(9));
  expect(visibleEntryIds()).toEqual(['sum-009']);
});

it('combines selected sums with Tag filtering and search', async () => {
  mockWithAnyTags.mockResolvedValue(['sum-247', 'sum-555']);
  await act(async () => {
    useBasketStore.setState({
      entries: sumEntries,
      activeEntries: sumEntries,
      totalCount: sumEntries.length,
    });
    useTagStore.getState().toggleFilterTag('favorites');
    const toolbar = tree.root.findByType(CollectionToolbar);
    toolbar.props.onToggleSum(13);
    toolbar.props.onToggleSum(15);
  });

  expect(new Set(visibleEntryIds())).toEqual(new Set(['sum-247', 'sum-555']));
  act(() => tree.root.findByType(CollectionToolbar).props.onQueryChange('555'));
  expect(visibleEntryIds()).toEqual(['sum-555']);
});

it('clears active filters without leaving the selected Collection tab', async () => {
  await act(async () => {
    useTagStore.getState().toggleFilterTag('tag');
    tree.root.findByType(CollectionToolbar).props.onCollectionTabChange('favorites');
    tree.root.findByType(CollectionToolbar).props.onMatchedOnlyChange(true);
    tree.root.findByType(CollectionToolbar).props.onToggleSum(13);
  });

  expect(useBasketStore.getState().collectionTab).toBe('favorites');
  expect(useTagStore.getState().selectedFilterIds).toEqual(['tag']);
  expect(tree.root.findByType(CollectionToolbar).props.matchedOnly).toBe(true);
  expect(tree.root.findByType(CollectionToolbar).props.selectedSums).toEqual([13]);

  await act(async () => tree.root.findByType(CollectionToolbar).props.onClearAllFilters());

  expect(useBasketStore.getState().collectionTab).toBe('favorites');
  expect(useTagStore.getState().selectedFilterIds).toEqual([]);
  expect(tree.root.findByType(CollectionToolbar).props.matchedOnly).toBe(false);
  expect(tree.root.findByType(CollectionToolbar).props.selectedSums).toEqual([]);
});

it('keeps restored tag-filter results in bounded virtualized blocks', async () => {
  await act(async () => {});
  const entries = Array.from({ length: 200 }, (_, index) => ({
    id: `item-${index}`, digits: String(index), path: [], addedAt: '2026-01-01T12:00:00.000Z',
  }));
  mockWithAnyTags.mockResolvedValue(['item-0']);
  await act(async () => {
    useBasketStore.setState({ entries, activeEntries: entries, totalCount: entries.length });
    useTagStore.getState().toggleFilterTag('tag');
  });
  expect(tree.root.findByType(FlatList).props.data.flatMap((block) => block.data)).toHaveLength(1);
  act(() => useTagStore.getState().clearFilterTags());
  const list = tree.root.findByType(FlatList).props;
  expect(list.data.flatMap((block) => block.data)).toHaveLength(200);
  expect(list.data.every((block) => block.data.length <= 8)).toBe(true);
  expect(list.data[0].groupEntries).toHaveLength(200);
  expect(list.initialNumToRender).toBe(4);
});

it('shows a loader before clearing the tag filter and hides it after the list updates', async () => {
  await act(async () => {});
  mockWithAnyTags.mockResolvedValue(['one']);
  await act(async () => useTagStore.getState().toggleFilterTag('tag'));
  const frames = mockAnimationFrames();
  try {
    act(() => tree.root.findByType(CollectionToolbar).props.onClearTagFilters());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Updating Collection' }).length).toBeGreaterThan(0);
    expect(useTagStore.getState().selectedFilterIds).toEqual(['tag']);
    act(() => frames.flush());
    expect(useTagStore.getState().selectedFilterIds).toEqual(['tag']);
    act(() => frames.flush());
    expect(useTagStore.getState().selectedFilterIds).toEqual([]);
    expect(tree.root.findByType(FlatList).props.data.flatMap((block) => block.data)).toHaveLength(2);
    act(() => frames.flush());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Updating Collection' })).toHaveLength(0);
  } finally {
    frames.restore();
  }
});

it('cancels a pending clear when another tab is selected', async () => {
  await act(async () => {});
  await act(async () => useTagStore.getState().toggleFilterTag('tag'));
  const frames = mockAnimationFrames();
  try {
    act(() => tree.root.findByType(CollectionToolbar).props.onClearTagFilters());
    act(() => tree.root.findByType(CollectionToolbar).props.onCollectionTabChange('favorites'));
    act(() => frames.flush());
    expect(useTagStore.getState().selectedFilterIds).toEqual(['tag']);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Updating Collection' })).toHaveLength(0);
  } finally {
    frames.restore();
  }
});

it('shows the same loader when deselecting the last tag chip', async () => {
  await act(async () => useTagStore.getState().toggleFilterTag('tag'));
  const frames = mockAnimationFrames();
  try {
    act(() => tree.root.findByType(CollectionToolbar).props.onToggleTag('tag'));
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Updating Collection' }).length).toBeGreaterThan(0);
    act(() => frames.flush());
    act(() => frames.flush());
    expect(useTagStore.getState().selectedFilterIds).toEqual([]);
    act(() => frames.flush());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Updating Collection' })).toHaveLength(0);
  } finally {
    frames.restore();
  }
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

it('queues saved digits for Picker search even without saved cells or a loaded board', () => {
  act(() => {
    useCollectionSelectionStore.getState().cancelSelection();
    tree.root.findAllByType(CollectionGroupCard)[0].props.onSelect('one');
  });
  const sheet = () => tree.root.findByType(BasketEntrySheet);
  expect(sheet().props.preview).toBeNull();
  act(() => sheet().props.onPlot());
  expect(usePendingSearchStore.getState().pendingSearches).toEqual(['007']);
  expect(router.push).toHaveBeenCalledWith('/');
  expect(sheet().props.visible).toBe(false);

  act(() => tree.root.findAllByType(CollectionGroupCard)[0].props.onSelect('one'));
  act(() => sheet().props.onPlot());
  expect(usePendingSearchStore.getState().pendingSearches).toEqual(['007', '007']);
});

it('previews matching paths without relying on saved coordinates', () => {
  mockBoard = { id: 'board', grid: [[0, 0, 7]] };
  act(() => {
    useCollectionSelectionStore.getState().cancelSelection();
    tree.root.findAllByType(CollectionGroupCard)[0].props.onSelect('one');
  });
  const sheet = tree.root.findByType(BasketEntrySheet);
  expect(sheet.props.preview.matchCount).toBe(1);
  expect([...sheet.props.preview.highlights.cells.keys()]).toEqual(['0,0', '0,1', '0,2']);
  expect(sheet.props.preview.cells).toBeUndefined();
  act(() => sheet.props.onPlot());
  expect(usePendingSearchStore.getState().pendingSearches).toEqual(['007']);
});
