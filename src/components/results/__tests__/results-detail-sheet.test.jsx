import { act, create } from 'react-test-renderer';
import { ScrollView, Text } from 'react-native';

import { ResultsDetailSheet } from '@/components/results/results-detail-sheet';
import { Spacing } from '@/constants/theme';

const mockAdd = jest.fn();
const mockGetCollectionEntryByDigits = jest.fn(async () => null);

jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector({ add: mockAdd }),
}));

jest.mock('@/features/collection/database/collection-repository', () => ({
  getCollectionEntryByDigits: (...args) => mockGetCollectionEntryByDigits(...args),
}));

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    backgroundElement: '#f5f5f5',
    border: '#cccccc',
    destructive: '#ff0000',
    primary: '#0057ff',
    text: '#111111',
    textSecondary: '#666666',
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('@/components/ui/app-icon', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    AppIcon: ({ name }) => React.createElement(Text, { testID: `icon-${name}` }, name),
  };
});

jest.mock('@/components/themed-text', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    ThemedText: ({ children }) => React.createElement(Text, null, children),
  };
});

jest.mock('@/components/results/lottery-combination', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    LotteryCombination: () => React.createElement(Text, null, 'COMBINATION'),
  };
});

jest.mock('@/services/lottery-normalize', () => ({
  formatCombination: (result) => (Array.isArray(result) ? result.join('') : ''),
  getRecordStatus: () => 'Final',
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const record = {
  id: 'draw-007',
  lottery: '3DL',
  drawDate: '2026-11-28',
  result: ['0', '0', '7'],
  drawNumber: '1234',
  drawTime: '21:00',
  slot: '9PM',
  gameCode: '3d_lotto_9pm',
  gameName: '3D Lotto',
  sources: ['latest'],
  conflict: false,
  conflictSnapshots: [],
};

function renderSheet(visible = true, props = {}) {
  let tree;
  act(() => {
    tree = create(
      <ResultsDetailSheet
        visible={visible}
        record={props.record ?? record}
        onClose={jest.fn()}
        onEdit={props.onEdit}
      />
    );
  });
  return tree;
}

function findAction(tree, label = 'Add to Collection') {
  return tree.root.findAllByProps({ accessibilityLabel: label })[0];
}

function textContent(tree) {
  return tree.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join('|');
}

beforeEach(() => {
  mockAdd.mockReset();
  mockGetCollectionEntryByDigits.mockReset();
  mockGetCollectionEntryByDigits.mockResolvedValue(null);
  mockAdd.mockResolvedValue({ status: 'added', entry: { id: 'saved-007', digits: '007' } });
});

describe('ResultsDetailSheet add to Collection', () => {
  it('keeps detail content scrollable and actions visible above the safe area', () => {
    const tree = renderSheet();
    const scrollView = tree.root.findByType(ScrollView);

    expect(scrollView.findAllByProps({ accessibilityLabel: 'Add to Collection' })).toHaveLength(0);

    const sheet = tree.root.find(
      (node) =>
        Array.isArray(node.props.style) &&
        node.props.style.some((style) => style?.maxHeight === '90%')
    );
    expect(sheet.props.style[0].maxHeight).toBe('90%');
    expect(sheet.props.style[1].paddingBottom).toBe(24 + Spacing.two);
  });

  it('adds the exact winning digits and Results source metadata', async () => {
    const tree = renderSheet();
    const button = findAction(tree);

    await act(async () => {
      button.props.onPress();
    });

    expect(mockAdd).toHaveBeenCalledWith({
      digits: '007',
      path: [],
      source: {
        type: 'results',
        drawDate: '2026-11-28',
        drawTime: '21:00',
        slot: '9PM',
        gameCode: '3d_lotto_9pm',
        gameName: '3D Lotto',
      },
    });
    expect(findAction(tree, 'In Collection').props.accessibilityState.disabled).toBe(true);
    expect(textContent(tree)).toContain('Added to Collection');
  });

  it('shows the already-saved state when the sheet opens for saved digits', async () => {
    mockGetCollectionEntryByDigits.mockResolvedValue({ id: 'saved-007', digits: '007' });

    let tree;
    act(() => {
      tree = create(<ResultsDetailSheet visible={false} record={record} onClose={jest.fn()} />);
    });
    await act(async () => {
      tree.update(<ResultsDetailSheet visible record={record} onClose={jest.fn()} />);
    });

    expect(mockGetCollectionEntryByDigits).toHaveBeenCalledWith('007');
    const button = findAction(tree, 'In Collection');
    expect(button.props.accessibilityState.disabled).toBe(true);
    await act(async () => {
      button.props.onPress();
    });
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('reports an existing Collection entry without overwriting it', async () => {
    const existing = { id: 'saved-007', digits: '007' };
    mockAdd.mockResolvedValue({ status: 'duplicate', entry: existing });

    const tree = renderSheet();
    await act(async () => {
      findAction(tree).props.onPress();
    });

    expect(textContent(tree)).toContain('Already in Collection');
    expect(findAction(tree, 'In Collection').props.accessibilityState.disabled).toBe(true);
  });

  it('allows retry after a SQLite failure', async () => {
    mockAdd
      .mockResolvedValueOnce({ status: 'error', error: new Error('sqlite unavailable') })
      .mockResolvedValueOnce({ status: 'added', entry: { id: 'saved-007', digits: '007' } });

    const tree = renderSheet();
    await act(async () => {
      findAction(tree).props.onPress();
    });
    expect(textContent(tree)).toContain('Could not add to Collection. Try again.');
    expect(findAction(tree).props.accessibilityState.disabled).toBe(false);

    await act(async () => {
      findAction(tree).props.onPress();
    });
    expect(mockAdd).toHaveBeenCalledTimes(2);
    expect(textContent(tree)).toContain('Added to Collection');
  });

  it('blocks rapid repeated taps while a save is pending', async () => {
    let resolveAdd;
    mockAdd.mockImplementation(() => new Promise((resolve) => { resolveAdd = resolve; }));

    const tree = renderSheet();
    act(() => {
      const button = findAction(tree);
      button.props.onPress();
      button.props.onPress();
    });
    expect(mockAdd).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveAdd({ status: 'added', entry: { id: 'saved-007', digits: '007' } });
    });
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });
});

describe('ResultsDetailSheet manual correction', () => {
  it('opens the edit dialog for an available combination', () => {
    const onEdit = jest.fn();
    const tree = renderSheet(true, { onEdit });
    const editAction = findAction(tree, 'Edit winning combination');

    act(() => {
      editAction.props.onPress();
    });

    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'draw-007',
        result: ['0', '0', '7'],
      })
    );
  });

  it('hides the edit action when no handler is provided', () => {
    const tree = renderSheet();

    expect(findAction(tree, 'Edit winning combination')).toBeUndefined();
  });

  it('shows the original API value for a corrected result', () => {
    const tree = renderSheet(true, {
      onEdit: jest.fn(),
      record: {
        ...record,
        result: ['0', '0', '7'],
        originalResult: ['0', '3', '7'],
        correctedResult: ['0', '0', '7'],
        isManuallyCorrected: true,
      },
    });

    expect(textContent(tree)).toContain('Edited manually · Original 037');
  });

  it('does not label an uncorrected result as edited', () => {
    const tree = renderSheet();

    expect(textContent(tree)).not.toContain('Edited manually');
  });

  it('hides the edit action when the combination is unavailable', () => {
    const tree = renderSheet(true, {
      onEdit: jest.fn(),
      record: { ...record, drawDate: '2000-01-01', result: [] },
    });

    expect(findAction(tree, 'Edit winning combination')).toBeUndefined();
  });

  it.each([
    ['upcoming', { drawDate: '2099-11-28', result: [] }],
    ['unknown', {
      drawDate: null,
      drawTime: null,
      slot: null,
      gameCode: null,
      result: [],
    }],
    ['malformed', { drawDate: '2000-01-01', result: ['x', '1', '2'] }],
  ])('hides the edit action for %s combinations', (_label, overrides) => {
    const tree = renderSheet(true, {
      onEdit: jest.fn(),
      record: { ...record, ...overrides },
    });

    expect(findAction(tree, 'Edit winning combination')).toBeUndefined();
  });
});
