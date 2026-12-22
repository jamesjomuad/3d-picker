import { act, create } from 'react-test-renderer';
import { Modal, ScrollView, Text } from 'react-native';

import { ResultsDetailSheet } from '@/components/results/results-detail-sheet';
import { Spacing } from '@/constants/theme';

const mockImport = jest.fn();

jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector({ importCombinations: mockImport }),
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

jest.mock('react-native-gesture-handler', () => {
  function MockGestureDetector({ children }) {
    return children;
  }

  return {
    GestureDetector: MockGestureDetector,
    usePanGesture: jest.fn(() => ({})),
  };
});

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
  mockImport.mockReset();
  mockImport.mockResolvedValue({ status: 'success', count: 3 });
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

  it('selects all by default, supports toggles, and imports only selected digits', async () => {
    const tree = renderSheet();
    act(() => findAction(tree).props.onPress());
    expect(textContent(tree)).toContain('3 selected');
    expect(findAction(tree, '007').props.accessibilityState.checked).toBe(true);
    act(() => findAction(tree, '070').props.onPress());
    expect(textContent(tree)).toContain('2 selected');
    expect(findAction(tree, '070').props.accessibilityState.checked).toBe(false);
    act(() => findAction(tree, '070').props.onPress());
    act(() => findAction(tree, 'Deselect All').props.onPress());
    expect(textContent(tree)).toContain('0 selected');
    expect(findAction(tree, 'Add Selected to Collection').props.accessibilityState.disabled).toBe(true);
    await act(async () => {
      findAction(tree, 'Add Selected to Collection').props.onPress();
    });
    expect(mockImport).not.toHaveBeenCalled();
    act(() => findAction(tree, 'Select All').props.onPress());
    act(() => findAction(tree, '070').props.onPress());
    mockImport.mockResolvedValueOnce({ status: 'success', count: 1 });
    await act(async () => {
      findAction(tree, 'Add Selected to Collection').props.onPress();
    });

    expect(mockImport).toHaveBeenCalledWith(['007', '700'], {
      source: {
        type: 'results',
        drawDate: '2026-11-28',
        drawTime: '21:00',
        slot: '9PM',
        gameCode: '3d_lotto_9pm',
        gameName: '3D Lotto',
      },
      activitySource: 'results',
      activityEvent: 'created',
    });
    expect(textContent(tree)).toContain('1 added to Collection. 1 already in Collection.');
    expect(findAction(tree)).toBeDefined();
  });

  it('cancels without saving and resets selection when reopened', () => {
    const tree = renderSheet();
    act(() => findAction(tree).props.onPress());
    act(() => findAction(tree, '007').props.onPress());
    act(() => tree.root.findByType(Modal).props.onRequestClose());
    expect(mockImport).not.toHaveBeenCalled();
    act(() => findAction(tree).props.onPress());
    expect(textContent(tree)).toContain('3 selected');
    act(() => findAction(tree, 'Cancel').props.onPress());
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('reports when all selected combinations already exist', async () => {
    mockImport.mockResolvedValue({ status: 'success', count: 0 });
    const tree = renderSheet();
    act(() => findAction(tree).props.onPress());
    await act(async () => {
      findAction(tree, 'Add Selected to Collection').props.onPress();
    });
    expect(textContent(tree)).toContain('No new combinations added. 3 already in Collection.');
  });

  it('allows retry after a SQLite failure', async () => {
    mockImport
      .mockResolvedValueOnce({ status: 'error', error: new Error('sqlite unavailable') })
      .mockResolvedValueOnce({ status: 'success', count: 3 });

    const tree = renderSheet();
    act(() => findAction(tree).props.onPress());
    await act(async () => {
      findAction(tree, 'Add Selected to Collection').props.onPress();
    });
    expect(textContent(tree)).toContain('Could not add to Collection: sqlite unavailable');
    expect(findAction(tree, 'Add Selected to Collection').props.accessibilityState.disabled).toBe(false);

    await act(async () => {
      findAction(tree, 'Add Selected to Collection').props.onPress();
    });
    expect(mockImport).toHaveBeenCalledTimes(2);
    expect(textContent(tree)).toContain('3 added to Collection.');
  });

  it('blocks rapid repeated taps while a save is pending', async () => {
    let resolveAdd;
    mockImport.mockImplementation(() => new Promise((resolve) => { resolveAdd = resolve; }));

    const tree = renderSheet();
    act(() => findAction(tree).props.onPress());
    act(() => {
      const button = findAction(tree, 'Add Selected to Collection');
      button.props.onPress();
      button.props.onPress();
    });
    expect(mockImport).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveAdd({ status: 'success', count: 3 });
    });
    expect(mockImport).toHaveBeenCalledTimes(1);
  });

  it('generates and saves permutations from the corrected displayed result', async () => {
    const tree = renderSheet(true, {
      record: { ...record, result: ['7', '0', '7'], originalResult: ['1', '2', '3'], isManuallyCorrected: true },
    });
    act(() => findAction(tree).props.onPress());
    expect(findAction(tree, '707')).toBeDefined();
    expect(findAction(tree, '077')).toBeDefined();
    expect(findAction(tree, '770')).toBeDefined();
    await act(async () => findAction(tree, 'Add Selected to Collection').props.onPress());
    expect(mockImport.mock.calls[0][0]).toEqual(['707', '770', '077']);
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
