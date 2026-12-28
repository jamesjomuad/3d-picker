/**
 * Collection match highlight checks.
 *
 * A matched entry gains an Exact/Rambol text badge (not color-only) and a
 * screen-reader suffix; an unmatched entry must render exactly as before.
 */

import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionRow } from '@/components/basket/collection-row';
import { ThemedText } from '@/components/themed-text';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { useTagStore } from '@/features/tags/store/tagStore';
import { formatAddedTime } from '@/utils/basket-format';

jest.mock('@/components/themed-text', () => ({
  ThemedText: ({ children }) => children,
}));

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('@/components/ui/swipe-action-row', () => ({
  SwipeActionRow: ({ children, contentStyle }) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, { testID: 'swipe-row', style: contentStyle }, children);
  },
  closeAllSwipeActions: jest.fn(),
}));

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    backgroundElement: '#f0f0f3',
    backgroundSelected: '#e0e1e6',
    border: '#d8d8db',
    destructive: '#ff453a',
    primary: '#f48c06',
    primaryText: '#ffffff',
    success: '#1E8E3E',
    successSurface: '#E8F5E9',
    lotteryBallMuted: '#E6E7EA',
    lotteryBallMutedBorder: '#A8ACB3',
    lotteryBallMutedText: '#3F434A',
    text: '#000000',
    textSecondary: '#60646c',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const baseEntry = {
  id: 'item-first',
  digits: '074',
  path: [
    { row: 1, column: 1 },
    { row: 2, column: 3 },
    { row: 3, column: 4 },
  ],
  addedAt: new Date(2026, 10, 23, 20, 35).toISOString(),
};

const matchedEntry = {
  ...baseEntry,
  match: {
    resultId: 'v2-source-1001',
    drawDate: '2026-11-27',
    gameCode: '3d_lotto_2pm',
    at: '2026-11-27T14:05:00.000Z',
    numbers: '074',
  },
};

function renderRow(entry, matchSummary = null) {
  let tree;
  act(() => {
    tree = TestRenderer.create(
      <CollectionRow
        entry={entry}
        matchSummary={matchSummary}
        width={320}
        onSelect={jest.fn()}
      />
    );
  });
  return tree;
}

function renderedText(tree) {
  return JSON.stringify(tree.toJSON());
}

beforeEach(() => {
  useCollectionSelectionStore.setState({ selectionMode: false, selectedIds: new Set() });
  useTagStore.setState({ assignments: {} });
});

describe('Collection match highlight', () => {
  it('ignores persisted match metadata without a live Results summary', () => {
    const tree = renderRow({
      ...matchedEntry,
      match: { ...matchedEntry.match, numbers: '111' },
    });

    expect(renderedText(tree)).not.toContain('Exact');
    expect(renderedText(tree)).not.toContain('Rambol');
    expect(renderedText(tree)).not.toContain('matched ');

    act(() => tree.unmount());
  });

  it('shows an Exact badge and announces the latest loaded draw', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionRow
          entry={matchedEntry}
          matchSummary={{
            isMatched: true,
            primaryType: 'exact',
            exactCount: 1,
            rambolCount: 0,
            matchCount: 1,
            latestMatch: { record: { drawDate: '2026-11-27' } },
          }}
          width={320}
          onSelect={jest.fn()}
        />
      );
    });

    expect(renderedText(tree)).toContain('Exact · 1 match');
    expect(renderedText(tree)).toContain('Last matched: Nov 27, 2026');

    act(() => tree.unmount());
  });

  it('highlights unread matches but retains their match details after reading', () => {
    const matchSummary = {
      isMatched: true,
      primaryType: 'exact',
      exactCount: 1,
      rambolCount: 0,
      matchCount: 1,
      latestMatch: { record: { drawDate: '2026-11-27' } },
    };
    const unreadTree = renderRow({ ...matchedEntry, isMatchUnread: true }, matchSummary);
    expect(unreadTree.root.findByProps({ testID: 'swipe-row' }).props.style[0].backgroundColor)
      .toBe('#E8F5E9');
    expect(renderedText(unreadTree)).toContain('Exact · 1 match');
    expect(renderedText(unreadTree)).toContain('Last matched: Nov 27, 2026');
    expect(unreadTree.root.findAll((node) =>
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.includes('Mark as Read')
    )).toHaveLength(0);
    act(() => unreadTree.unmount());

    const readTree = renderRow({ ...matchedEntry, isMatchUnread: false }, matchSummary);
    expect(readTree.root.findByProps({ testID: 'swipe-row' }).props.style[0].backgroundColor)
      .toBe('#f0f0f3');
    expect(renderedText(readTree)).toContain('Exact · 1 match');
    expect(renderedText(readTree)).toContain('Last matched: Nov 27, 2026');
    act(() => readTree.unmount());
  });

  it('shows Rambol when the winning digits are in a different order', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionRow
          entry={matchedEntry}
          matchSummary={{
            isMatched: true,
            primaryType: 'rambol',
            exactCount: 0,
            rambolCount: 1,
            matchCount: 1,
            latestMatch: { record: { drawDate: '2026-11-27' } },
          }}
          width={320}
          onSelect={jest.fn()}
        />
      );
    });

    expect(renderedText(tree)).toContain('Rambol · 1 match');
    expect(renderedText(tree)).toContain('Last matched: Nov 27, 2026');

    act(() => tree.unmount());
  });

  it('renders no badge or match suffix without match data', () => {
    const tree = renderRow(baseEntry);

    expect(renderedText(tree)).not.toContain('Exact');
    expect(renderedText(tree)).not.toContain('Rambol');
    expect(renderedText(tree)).not.toContain('matched ');

    act(() => tree.unmount());
  });

  it('keeps digits and favorite control on a matched row', () => {
    const onToggleFavorite = jest.fn();
    let tree;
    act(() => {
      tree = TestRenderer.create(
        <CollectionRow
          entry={matchedEntry}
          width={320}
          onSelect={jest.fn()}
          onToggleFavorite={onToggleFavorite}
        />
      );
    });

    expect(renderedText(tree)).toContain('074');

    const star = tree.root.findByProps({ accessibilityLabel: 'Add 074 to favorites' });
    act(() => {
      star.props.onPress({ stopPropagation: jest.fn() });
    });
    expect(onToggleFavorite).toHaveBeenCalledWith('item-first', true);

    act(() => tree.unmount());
  });

  it('opens loaded match details and shows both match counts', () => {
    const onShowMatches = jest.fn();
    let matchedTree;
    act(() => {
      matchedTree = TestRenderer.create(
        <CollectionRow
          entry={baseEntry}
          matchSummary={{
            isMatched: true,
            primaryType: 'exact',
            exactCount: 2,
            rambolCount: 1,
            matchCount: 3,
            latestMatch: { record: { drawDate: '2026-11-27' } },
          }}
          width={320}
          onSelect={jest.fn()}
          onShowMatches={onShowMatches}
        />
      );
    });

    const indicator = matchedTree.root.findByProps({
      accessibilityLabel: 'View matches for 074: Exact · 2 matches · Rambol · 1 match, last matched Nov 27, 2026',
    });
    act(() => indicator.props.onPress({ stopPropagation: jest.fn() }));
    expect(onShowMatches).toHaveBeenCalledWith('074');
    expect(renderedText(matchedTree)).toContain('Last matched: Nov 27, 2026');

    act(() => matchedTree.unmount());
  });

  it('renders compact tags immediately before the time', () => {
    useTagStore.setState({
      assignments: {
        [baseEntry.id]: [{ id: 'tag-1', name: 'Doubles', color: '#D9A441' }],
      },
    });
    const tree = renderRow(baseEntry);
    const tagContainer = tree.root.findByProps({ accessibilityLabel: '1 assigned tags' });

    const siblings = tagContainer.parent.children;
    const time = siblings.find((node) =>
      node.type === ThemedText && node.props.children === formatAddedTime(baseEntry.addedAt)
    );
    expect(siblings.indexOf(time)).toBe(siblings.indexOf(tagContainer) + 1);
    expect(tagContainer.parent.props.style.flexDirection).toBe('row');
    expect(renderedText(tree)).toContain('Doubles');

    act(() => tree.unmount());
  });
});
