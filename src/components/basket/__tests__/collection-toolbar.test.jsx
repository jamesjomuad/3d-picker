import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionToolbar } from '@/components/basket/collection-toolbar';
import { CollectionSearchField } from '@/components/basket/collection-search-field';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#fff', backgroundElement: '#eee', border: '#ccc',
    text: '#000', textSecondary: '#666', primary: '#f80', destructive: '#f00',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function props(overrides = {}) {
  return {
    contentPadding: { paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
    contentWidth: 320,
    filter: 'all', query: '', selectionMode: false, selectedCount: 0,
    totalCount: 2, favoriteCount: 1, trashCount: 1, visibleCount: 2,
    isTrash: false, allVisibleSelected: false,
    onCancelSelection: jest.fn(), onSelectAll: jest.fn(), onOpenManual: jest.fn(),
    onOpenImport: jest.fn(), onStartSelection: jest.fn(), onShare: jest.fn(),
    onClearAll: jest.fn(), onFilterChange: jest.fn(), onQueryChange: jest.fn(),
    onClearQuery: jest.fn(),
    matchedOnly: false, onMatchedOnlyChange: jest.fn(),
    sortBy: 'default', onSortChange: jest.fn(),
    onManageTags: jest.fn(), onToggleTag: jest.fn(), onClearTagFilters: jest.fn(),
    onOpenActivityLog: jest.fn(),
    ...overrides,
  };
}

describe('CollectionToolbar action hierarchy', () => {
  it('opens search and delegates More actions, keeping tabs available', () => {
    const handlers = props();
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });
    expect(tree.root.findAllByType(CollectionSearchField)).toHaveLength(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Search Collection' }).props.onPress());
    expect(tree.root.findByType(CollectionSearchField)).toBeTruthy();
    act(() => tree.root.findByProps({ accessibilityLabel: 'Close search and clear query' }).props.onPress());
    expect(handlers.onClearQuery).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show all saved picks, 2' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show favorite picks only, 1' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Open Collection Activities' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Show deleted picks in Trash, 1' }).length).toBeGreaterThan(0);
    act(() => tree.root.findAllByProps({ accessibilityLabel: 'Show favorite picks only, 1' })[0].props.onPress());
    expect(handlers.onFilterChange).toHaveBeenCalledWith('favorites');
    act(() => tree.root.findAllByProps({ accessibilityLabel: 'Open Collection Activities' })[0].props.onPress());
    expect(handlers.onOpenActivityLog).toHaveBeenCalledTimes(1);
    act(() => tree.root.findAllByProps({ accessibilityLabel: 'Show deleted picks in Trash, 1' })[0].props.onPress());
    expect(handlers.onFilterChange).toHaveBeenCalledWith('trash');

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
    act(() => tree.update(<CollectionToolbar {...props({ totalCount: 0, visibleCount: 0, isTrash: true, filter: 'trash' })} />));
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

    act(() => tree.root.findByProps({ accessibilityLabel: 'Deselect Doubles tag' }).props.onPress());
    expect(handlers.onToggleTag).toHaveBeenCalledWith('tag-1');
    act(() => tree.root.findByProps({ accessibilityLabel: 'Clear tag filters' }).props.onPress());
    expect(handlers.onClearTagFilters).toHaveBeenCalledTimes(1);

    act(() => tree.root.findByProps({ accessibilityLabel: 'More Collection actions' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Manage Tags' }).props.onPress());
    expect(handlers.onManageTags).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('toggles Matched Only and selects a sort order', () => {
    const handlers = props();
    let tree;
    act(() => { tree = TestRenderer.create(<CollectionToolbar {...handlers} />); });

    const toggle = tree.root.findByProps({ accessibilityLabel: 'Show matched combinations only' });
    act(() => toggle.props.onPress());
    expect(handlers.onMatchedOnlyChange).toHaveBeenCalledWith(true);

    act(() => tree.root.findByProps({ accessibilityLabel: 'Sort: Default' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sort by recently matched' }).props.onPress());
    expect(handlers.onSortChange).toHaveBeenCalledWith('recentlyMatched');

    act(() => tree.unmount());
  });
});
