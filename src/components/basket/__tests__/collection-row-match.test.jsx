/**
 * Collection match highlight checks.
 *
 * A matched entry gains a text `MATCHED` badge (not color-only) and a
 * screen-reader suffix; an unmatched entry must render exactly as before.
 */

import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionRow } from '@/components/basket/collection-row';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';

jest.mock('@/components/themed-text', () => ({
  ThemedText: ({ children }) => children,
}));

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('@/components/ui/swipe-action-row', () => ({
  SwipeActionRow: ({ children }) => children,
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
  },
};

function renderRow(entry) {
  let tree;
  act(() => {
    tree = TestRenderer.create(
      <CollectionRow entry={entry} width={320} onSelect={jest.fn()} />
    );
  });
  return tree;
}

function renderedText(tree) {
  return JSON.stringify(tree.toJSON());
}

beforeEach(() => {
  useCollectionSelectionStore.setState({ selectionMode: false, selectedIds: new Set() });
});

describe('Collection match highlight', () => {
  it('shows a MATCHED badge and announces the draw date', () => {
    const tree = renderRow(matchedEntry);

    expect(renderedText(tree)).toContain('MATCHED');
    expect(renderedText(tree)).toContain('matched 2026-11-27');

    act(() => tree.unmount());
  });

  it('renders no badge or match suffix without match data', () => {
    const tree = renderRow(baseEntry);

    expect(renderedText(tree)).not.toContain('MATCHED');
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
});
