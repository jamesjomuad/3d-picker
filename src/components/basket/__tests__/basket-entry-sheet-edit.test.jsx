/**
 * Focused check for the detail sheet Edit action.
 *
 * RN primitives are kept real except Modal and window sizing, so the test
 * targets the same action wiring the Collection screen renders.
 */

import { act, create } from 'react-test-renderer';

import { BasketEntrySheet } from '@/components/basket/basket-entry-sheet';
import { Spacing } from '@/constants/theme';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('react-native', () => {
  const React = require('react');
  const component = (name) => {
    const Component = React.forwardRef((props, ref) =>
      React.createElement(name, { ...props, ref }, props.children)
    );
    Component.displayName = name;
    return Component;
  };

  return {
    Modal: ({ visible, children }) => (visible ? children : null),
    Platform: { OS: 'android', select: (values) => values.android ?? values.default },
    Pressable: component('Pressable'),
    ScrollView: component('ScrollView'),
    StyleSheet: { create: (styles) => styles },
    Text: component('Text'),
    View: component('View'),
    useWindowDimensions: () => ({ width: 360, height: 800 }),
  };
});

jest.mock('@/components/angle-board', () => ({
  AngleBoard: () => null,
}));

jest.mock('@/components/themed-text', () => ({
  ThemedText: ({ children }) => children,
}));

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    backgroundElement: '#f0f0f3',
    border: '#d8d8db',
    destructive: '#ff453a',
    primaryText: '#ffffff',
    text: '#000000',
    textSecondary: '#60646c',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

describe('BasketEntrySheet edit action', () => {
  it('opens the shared editor with the selected stable ID', () => {
    const onEdit = jest.fn();
    const onClose = jest.fn();
    const onPlot = jest.fn();
    const onRemove = jest.fn();
    const entry = {
      id: 'entry-1',
      digits: '007',
      path: [
        { row: 0, column: 0 },
        { row: 1, column: 1 },
        { row: 2, column: 2 },
      ],
      addedAt: '2026-11-23T12:00:00.000Z',
    };
    let tree;

    act(() => {
      tree = create(
        <BasketEntrySheet
          visible
          entry={entry}
          preview={null}
          onClose={onClose}
          onPlot={onPlot}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      );
    });

    const labels = tree.root
      .findAll((node) => typeof node.props.accessibilityLabel === 'string')
      .map((node) => node.props.accessibilityLabel);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Close pick details',
        'Plot on Active Board',
        'Edit',
        'Move to Today',
        'Close',
        'Remove from Collection',
      ])
    );
    expect(
      labels
        .filter((label, index) => label !== labels[index - 1])
        .filter((label) =>
          [
            'Plot on Active Board',
            'Edit',
            'Move to Today',
            'Close',
            'Remove from Collection',
          ].includes(label)
        )
    ).toEqual(['Plot on Active Board', 'Edit', 'Move to Today', 'Remove from Collection', 'Close']);

    const scrollView = tree.root.findByType('ScrollView');
    expect(scrollView.findByProps({ accessibilityLabel: 'Add Tag' })).toBeTruthy();

    const sheet = tree.root.find(
      (node) => node.type === 'View' && typeof node.props.onStartShouldSetResponder === 'function'
    );
    expect(sheet.props.style[0].maxHeight).toBe('90%');
    expect(sheet.props.style[1].paddingBottom).toBe(Spacing.two);

    act(() => tree.root.findByProps({ accessibilityLabel: 'Edit' }).props.onPress());

    expect(onEdit).toHaveBeenCalledWith('entry-1');

    act(() => tree.unmount());
  });

  it('plots through both the action and the board preview', () => {
    const onPlot = jest.fn();
    let tree;
    act(() => {
      tree = create(
        <BasketEntrySheet
          visible
          entry={{ id: 'entry-1', digits: '007', path: [] }}
          preview={{ grid: [[0, 0, 7]], highlights: null, matchCount: 0 }}
          onClose={jest.fn()}
          onPlot={onPlot}
          onRemove={jest.fn()}
        />
      );
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Plot on Active Board' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Plot 007 on active board' }).props.onPress());
    expect(onPlot).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
  });

  it('exposes favorite actions for active entries, not Trash', () => {
    const onToggleFavorite = jest.fn();
    const onRestore = jest.fn();
    const onRequestPermanentDelete = jest.fn();
    const entry = { id: 'entry-1', digits: '007', path: [], isFavorite: false };
    const props = { visible: true, entry, onClose: jest.fn(), onToggleFavorite, onRestore, onRequestPermanentDelete };
    let tree;
    act(() => {
      tree = create(<BasketEntrySheet {...props} />);
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Favorite' }).props.onPress());
    expect(onToggleFavorite).toHaveBeenCalledWith('entry-1', true);

    act(() => tree.update(<BasketEntrySheet {...props} entry={{ ...entry, isFavorite: true }} />));
    act(() => tree.root.findByProps({ accessibilityLabel: 'Unfavorite' }).props.onPress());
    expect(onToggleFavorite).toHaveBeenLastCalledWith('entry-1', false);

    act(() => tree.update(<BasketEntrySheet {...props} trashed />));
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Favorite' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Unfavorite' })).toHaveLength(0);
    expect(tree.root.findByProps({ accessibilityLabel: 'Restore' })).toBeTruthy();
    expect(tree.root.findByProps({ accessibilityLabel: 'Delete Permanently' })).toBeTruthy();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Edit' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Move to Today' })).toHaveLength(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Restore' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Delete Permanently' }).props.onPress());
    expect(onRestore).toHaveBeenCalledWith('entry-1');
    expect(onRequestPermanentDelete).toHaveBeenCalledWith('entry-1');
    act(() => tree.unmount());
  });

  it('requests moving the previewed active entry by stable ID', () => {
    const onMoveToToday = jest.fn();
    let tree;
    act(() => {
      tree = create(
        <BasketEntrySheet
          visible
          entry={{ id: 'entry-1', digits: '007', path: [] }}
          onClose={jest.fn()}
          onMoveToToday={onMoveToToday}
        />
      );
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Move to Today' }).props.onPress());
    expect(onMoveToToday).toHaveBeenCalledWith('entry-1');
    act(() => tree.unmount());
  });

  it('shows assigned tags and opens the tag selector for active entries', () => {
    const onOpenTagSelector = jest.fn();
    const onRemoveTag = jest.fn();
    const tag = { id: 'tag-1', name: 'Doubles', color: '#D9A441' };
    let tree;
    act(() => {
      tree = create(
        <BasketEntrySheet
          visible
          entry={{ id: 'entry-1', digits: '007', path: [] }}
          tags={[tag]}
          onClose={jest.fn()}
          onOpenTagSelector={onOpenTagSelector}
          onRemoveTag={onRemoveTag}
        />
      );
    });

    expect(tree.root.findAllByType('Text').some((node) => node.props.children === 'Doubles')).toBe(true);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Remove Doubles tag' }).props.onPress());
    expect(onRemoveTag).toHaveBeenCalledWith('tag-1');
    act(() => tree.root.findByProps({ accessibilityLabel: 'Add Tag' }).props.onPress());
    expect(onOpenTagSelector).toHaveBeenCalledTimes(1);
    act(() => tree.update(
      <BasketEntrySheet
        visible
        entry={{ id: 'entry-1', digits: '007', path: [] }}
        tags={[tag]}
        trashed
        onClose={jest.fn()}
        onOpenTagSelector={onOpenTagSelector}
        onRemoveTag={onRemoveTag}
      />
    ));
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Remove Doubles tag' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Add Tag' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('keeps Add Tag available when no tags are assigned', () => {
    const onOpenTagSelector = jest.fn();
    let tree;
    act(() => {
      tree = create(
        <BasketEntrySheet
          visible
          entry={{ id: 'entry-1', digits: '007', path: [] }}
          onClose={jest.fn()}
          onOpenTagSelector={onOpenTagSelector}
        />
      );
    });

    act(() => tree.root.findByProps({ accessibilityLabel: 'Add Tag' }).props.onPress());
    expect(onOpenTagSelector).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
