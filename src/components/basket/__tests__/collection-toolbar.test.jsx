import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { StyleSheet } from 'react-native';

import { CollectionToolbar } from '@/components/basket/collection-toolbar';
import { CollectionSearchField } from '@/components/basket/collection-search-field';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { BorderRadius } from '@/constants/theme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#fff', backgroundElement: '#eee', border: '#ccc',
    text: '#000', textSecondary: '#666', primary: '#f80', primaryText: '#fff', destructive: '#f00',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function props(overrides = {}) {
  return {
    contentPadding: { paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
    contentWidth: 320,
    collectionTab: 'all', query: '', selectionMode: false, selectedCount: 0,
    totalCount: 2, favoriteCount: 1, trashCount: 1, visibleCount: 2,
    isTrash: false, allVisibleSelected: false,
    onCancelSelection: jest.fn(), onSelectAll: jest.fn(), onOpenManual: jest.fn(),
    onOpenImport: jest.fn(), onStartSelection: jest.fn(), onShare: jest.fn(),
    onClearAll: jest.fn(), onCollectionTabChange: jest.fn(), onClearAllFilters: jest.fn(),
    onQueryChange: jest.fn(),
    onClearQuery: jest.fn(),
    matchedOnly: false, onMatchedOnlyChange: jest.fn(),
    unreadMatchCount: 0, onMarkAllAsRead: jest.fn(),
    onManageTags: jest.fn(), onToggleTag: jest.fn(), onClearTagFilters: jest.fn(),
    selectedSums: [], onToggleSum: jest.fn(), onClearSumFilters: jest.fn(),
    ...overrides,
  };
}

describe('CollectionToolbar action hierarchy', () => {
  it('renders top header actions as bordered squares', () => {
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...props()} />); });

    for (const label of [
      'Search Collection',
      'Select combinations',
      'Add combination',
      'More Collection actions',
    ]) {
      const button = tree.root.findAllByProps({ accessibilityLabel: label })
        .find((node) => node.props.style != null);
      const style = typeof button.props.style === 'function'
        ? StyleSheet.flatten(button.props.style({ pressed: false }))
        : StyleSheet.flatten(button.props.style);
      expect(style.borderRadius).toBe(BorderRadius.md);
      expect(style.borderColor).toBe('#ccc');
    }

    act(() => tree.unmount());
  });

  it('opens search and the filter sheet and delegates More actions', () => {
    const handlers = props();
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });
    expect(tree.root.findAllByType(CollectionSearchField)).toHaveLength(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Search Collection' }).props.onPress());
    expect(tree.root.findByType(CollectionSearchField)).toBeTruthy();
    act(() => tree.root.findByProps({ accessibilityLabel: 'Close search and clear query' }).props.onPress());
    expect(handlers.onClearQuery).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ accessibilityLabel: 'Filters' })).toBeTruthy();
    const tabMenuRow = tree.root.findByProps({ testID: 'collection-tab-menu-row' });
    expect(tabMenuRow.findByProps({ testID: 'collection-tab-all' })).toBeTruthy();
    expect(tabMenuRow.findByProps({ accessibilityLabel: 'Filters' })).toBeTruthy();
    expect(tabMenuRow.findAllByProps({ accessibilityLabel: 'Open Collection Activities' })).toHaveLength(0);

    const allTab = tree.root.findByProps({ testID: 'collection-tab-all' });
    const favoritesTab = tree.root.findByProps({ testID: 'collection-tab-favorites' });
    const trashTab = tree.root.findByProps({ testID: 'collection-tab-trash' });
    expect(allTab.props.accessibilityState.selected).toBe(true);
    expect(favoritesTab.props.accessibilityState.selected).toBe(false);
    expect(trashTab.props.accessibilityState.selected).toBe(false);
    act(() => favoritesTab.props.onPress());
    expect(handlers.onCollectionTabChange).toHaveBeenCalledWith('favorites');
    act(() => tree.update(<CollectionToolbar {...handlers} collectionTab="favorites" />));
    expect(tree.root.findByProps({ testID: 'collection-tab-favorites' }).props.accessibilityState.selected)
      .toBe(true);
    act(() => tree.root.findByProps({ testID: 'collection-tab-trash' }).props.onPress());
    expect(handlers.onCollectionTabChange).toHaveBeenLastCalledWith('trash');
    act(() => tree.update(<CollectionToolbar {...handlers} collectionTab="trash" />));
    expect(tree.root.findByProps({ testID: 'collection-tab-trash' }).props.accessibilityState.selected)
      .toBe(true);
    act(() => tree.update(<CollectionToolbar {...handlers} collectionTab="all" />));

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters' }).props.onPress());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show all saved picks, 2' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show favorite picks only, 1' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show deleted picks in Trash, 1' })).toHaveLength(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Import combinations' }).props.onPress());
    expect(handlers.onOpenImport).toHaveBeenCalledTimes(1);
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Share Collection' }).props.onPress());
    expect(handlers.onShare).toHaveBeenCalledTimes(1);
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Add combination' }).props.onPress());
    expect(handlers.onOpenManual).toHaveBeenCalledTimes(1);
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Clear All' }).props.onPress());
    expect(handlers.onClearAll).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('replaces normal actions with selection controls and respects empty and Trash state', () => {
    const handlers = props({ selectionMode: true, selectedCount: 1 });
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });
    expect(tree.root.findAllByType(IconButton)).toHaveLength(0);
    const buttons = tree.root.findAllByType(Button);
    act(() => buttons.find((node) => node.props.children === 'Select All').props.onPress());
    act(() => buttons.find((node) => node.props.children === 'Cancel').props.onPress());
    expect(handlers.onSelectAll).toHaveBeenCalledTimes(1);
    expect(handlers.onCancelSelection).toHaveBeenCalledTimes(1);
    act(() => tree.update(<CollectionToolbar {...handlers} allVisibleSelected />));
    expect(tree.root.findAllByType(Button).find((node) => node.props.children === 'Deselect All')).toBeTruthy();
    act(() => tree.update(<CollectionToolbar {...props({ totalCount: 0, visibleCount: 0, isTrash: true, collectionTab: 'trash' })} />));
    expect(tree.root.findByProps({ accessibilityLabel: 'Select combinations' }).props.disabled).toBe(true);
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Share Collection' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Clear All' })).toHaveLength(0);
    expect(tree.root.findByProps({ accessibilityLabel: 'Import combinations' })).toBeTruthy();
    act(() => tree.unmount());
  });

  it('opens tag management and applies clearable tag filters', () => {
    const handlers = props({
      tags: [{ id: 'tag-1', name: 'Doubles', color: '#D9A441' }],
      selectedTagIds: ['tag-1'],
    });
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters, 1 active' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Deselect Doubles tag' }).props.onPress());
    expect(handlers.onToggleTag).toHaveBeenCalledWith('tag-1');
    act(() => tree.root.findByProps({ accessibilityLabel: 'Clear tag filters' }).props.onPress());
    expect(handlers.onClearTagFilters).toHaveBeenCalledTimes(1);

    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Manage Tags' }).props.onPress());
    expect(handlers.onManageTags).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('shows one global Mark All as Read action only when unread matches exist', () => {
    const handlers = props({ unreadMatchCount: 2 });
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    const markAllAction = tree.root.findByProps({ accessibilityLabel: 'Mark All as Read' });
    act(() => markAllAction.props.onPress());
    expect(handlers.onMarkAllAsRead).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Mark All as Read' })).toHaveLength(0);

    act(() => tree.update(<CollectionToolbar {...handlers} unreadMatchCount={0} />));
    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Mark All as Read' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('toggles Matched Only and does not show collection sorting', () => {
    const handlers = props();
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters' }).props.onPress());
    const toggle = tree.root.findByProps({ accessibilityLabel: 'Show matched combinations only' });
    act(() => toggle.props.onPress());
    expect(handlers.onMatchedOnlyChange).toHaveBeenCalledWith(true);
    expect(tree.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Sort')
    )).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('preserves selected filters on close and counts tags in the active indicator', () => {
    const handlers = props({
      collectionTab: 'favorites',
      matchedOnly: true,
      tags: [
        { id: 'tag-1', name: 'Doubles', color: '#D9A441' },
        { id: 'tag-2', name: 'Triples', color: '#445566' },
      ],
      selectedTagIds: ['tag-1'],
      selectedSums: [13, 15],
    });
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    expect(tree.root.findByProps({ accessibilityLabel: 'Filters, 4 active' })).toBeTruthy();
    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters, 4 active' }).props.onPress());
    expect(tree.root.findByProps({ accessibilityLabel: 'Show matched combinations only' }).props.accessibilityState.checked)
      .toBe(true);
    expect(tree.root.findByProps({ accessibilityLabel: 'Deselect Doubles tag' })).toBeTruthy();
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 13' }).props.accessibilityState.checked).toBe(true);
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 15' }).props.accessibilityState.checked).toBe(true);

    const closeSheet = tree.root.findByProps({ testID: 'collection-filter-interface' }).props.onRequestClose;
    act(() => closeSheet());
    expect(tree.root.findByProps({ accessibilityLabel: 'Filters, 4 active' })).toBeTruthy();

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters, 4 active' }).props.onPress());
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 13' }).props.accessibilityState.checked).toBe(true);
    act(() => tree.root.findByProps({ children: 'Clear all' }).props.onPress());
    expect(handlers.onClearAllFilters).toHaveBeenCalledTimes(1);
    expect(handlers.onCollectionTabChange).not.toHaveBeenCalled();

    act(() => tree.unmount());
  });

  it('renders every sum option and exposes individual and clear actions', () => {
    const handlers = props();
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters' }).props.onPress());
    const sumGrid = tree.root.findByProps({ testID: 'collection-sum-filter-grid' });
    expect(sumGrid.props.horizontal).toBe(true);
    expect(sumGrid.props.contentContainerStyle).toMatchObject({ flexDirection: 'row' });
    expect(sumGrid.props.contentContainerStyle.flexWrap).toBeUndefined();
    const sumOptions = tree.root.findAll((node) =>
      typeof node.props.testID === 'string'
      && /^collection-sum-filter-\d+$/.test(node.props.testID));
    expect(new Set(sumOptions.map((node) => node.props.testID)).size).toBe(28);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sum 0' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sum 27' }).props.onPress());
    expect(handlers.onToggleSum).toHaveBeenNthCalledWith(1, 0);
    expect(handlers.onToggleSum).toHaveBeenNthCalledWith(2, 27);

    act(() => tree.update(<CollectionToolbar {...handlers} selectedSums={[0, 27]} />));
    act(() => tree.root.findByProps({ accessibilityLabel: 'Clear sum filters' }).props.onPress());
    expect(handlers.onClearSumFilters).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('allows selecting multiple Tags from the consolidated filter sheet', () => {
    const handlers = props({
      tags: [
        { id: 'tag-1', name: 'Doubles', color: '#D9A441' },
        { id: 'tag-2', name: 'Triples', color: '#445566' },
      ],
    });
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    act(() => tree.root.findByProps({ accessibilityLabel: 'Filters' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Select Doubles tag' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Select Triples tag' }).props.onPress());

    expect(handlers.onToggleTag).toHaveBeenNthCalledWith(1, 'tag-1');
    expect(handlers.onToggleTag).toHaveBeenNthCalledWith(2, 'tag-2');

    act(() => tree.unmount());
  });
});
