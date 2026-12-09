/**
 * Date-group checkbox checks for Collection group headers.
 *
 * The header subscribes to the selection store itself and derives its state
 * from the visible entries the card gives it.
 */

import { Profiler, act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionSectionHeader } from '@/components/basket/collection-section-header';
import { CollectionGroupCard } from '@/components/basket/collection-group-card';
import { CollectionRow } from '@/components/basket/collection-row';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { splitBasketSections } from '@/utils/basket-grouping';

jest.mock('@/components/basket/collection-row', () => ({ CollectionRow: () => null }));

jest.mock('@/components/themed-text', () => ({
  ThemedText: ({ children }) => children,
}));

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    border: '#d8d8db',
    primary: '#f48c06',
    primaryText: '#ffffff',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const entries = [{ id: '074' }, { id: '638' }, { id: '129' }];

function toggleGroup(ids) {
  useCollectionSelectionStore.getState().toggleGroup(ids);
}

beforeEach(() => {
  useCollectionSelectionStore.setState({ selectionMode: false, selectedIds: new Set() });
});

describe('CollectionSectionHeader group checkbox', () => {
  it('hides the checkbox outside selection mode', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionSectionHeader
          title="Today"
          count={entries.length}
          entries={entries}
          onToggleGroup={toggleGroup}
        />
      );
    });

    expect(tree.root.findAllByProps({ accessibilityRole: 'checkbox' })).toHaveLength(0);

    act(() => tree.unmount());
  });

  it('selects the whole date group across virtualized blocks and draws the boundary divider', () => {
    const data = Array.from({ length: 10 }, (_, index) => ({ id: String(index) }));
    const blocks = splitBasketSections([{ key: 'today', title: 'Today', count: 10, data }]);
    useCollectionSelectionStore.getState().startSelection();
    let tree;
    act(() => {
      tree = TestRenderer.create(
        <>
          {blocks.map((section) => (
            <CollectionGroupCard key={section.key} section={section} onToggleGroup={toggleGroup} />
          ))}
        </>
      );
    });
    expect(tree.root.findAllByType(CollectionSectionHeader)).toHaveLength(1);
    const rows = tree.root.findAllByType(CollectionRow);
    expect(rows[0].props.showDivider).toBe(false);
    expect(rows[8].props.showDivider).toBe(true);
    act(() => tree.root.findByProps({ accessibilityRole: 'checkbox' }).props.onPress());
    expect([...useCollectionSelectionStore.getState().selectedIds]).toEqual(data.map((item) => item.id));
    act(() => tree.unmount());
  });

  it('shows unchecked, indeterminate and checked states', () => {
    act(() => {
      useCollectionSelectionStore.getState().startSelection();
    });

    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionSectionHeader
          title="Today"
          count={entries.length}
          entries={entries}
          onToggleGroup={toggleGroup}
        />
      );
    });

    const checkbox = () => tree.root.findByProps({ accessibilityRole: 'checkbox' });
    const checkedState = () => checkbox().props.accessibilityState.checked;

    expect(checkedState()).toBe(false);

    act(() => useCollectionSelectionStore.getState().toggleSelected('074'));
    expect(checkedState()).toBe('mixed');

    act(() => useCollectionSelectionStore.getState().toggleSelected('638'));
    expect(checkedState()).toBe('mixed');

    act(() => useCollectionSelectionStore.getState().toggleSelected('129'));
    expect(checkedState()).toBe(true);

    act(() => useCollectionSelectionStore.getState().toggleSelected('129'));
    expect(checkedState()).toBe('mixed');

    act(() => tree.unmount());
  });

  it('selects and clears only the visible entries in the group', () => {
    act(() => {
      useCollectionSelectionStore.getState().startSelection();
      useCollectionSelectionStore.getState().toggleSelected('hidden');
    });

    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionSectionHeader
          title="Today"
          count={entries.length}
          entries={entries}
          onToggleGroup={toggleGroup}
        />
      );
    });

    const checkbox = () => tree.root.findByProps({ accessibilityRole: 'checkbox' });

    act(() => checkbox().props.onPress());
    expect([...useCollectionSelectionStore.getState().selectedIds]).toEqual([
      'hidden',
      '074',
      '638',
      '129',
    ]);

    act(() => checkbox().props.onPress());
    expect([...useCollectionSelectionStore.getState().selectedIds]).toEqual(['hidden']);

    act(() => tree.unmount());
  });

  it('re-renders only the group whose selection state changed', () => {
    const renders = { first: 0, second: 0 };
    const otherEntries = [{ id: '555' }];

    act(() => {
      useCollectionSelectionStore.getState().startSelection();
    });

    let tree;
    act(() => {
      tree = TestRenderer.create(
        <>
          <Profiler id="first" onRender={() => (renders.first += 1)}>
            <CollectionSectionHeader
              title="Today"
              count={entries.length}
              entries={entries}
              onToggleGroup={toggleGroup}
            />
          </Profiler>
          <Profiler id="second" onRender={() => (renders.second += 1)}>
            <CollectionSectionHeader
              title="Yesterday"
              count={otherEntries.length}
              entries={otherEntries}
              onToggleGroup={toggleGroup}
            />
          </Profiler>
        </>
      );
    });

    expect(renders).toEqual({ first: 1, second: 1 });

    act(() => useCollectionSelectionStore.getState().toggleSelected('074'));
    expect(renders).toEqual({ first: 2, second: 1 });

    act(() => tree.unmount());
  });
});
