import React from 'react';
import { act, create } from 'react-test-renderer';
import { AppState, FlatList, Modal, Text, TextInput } from 'react-native';

import ResultsScreen from '@/app/(tabs)/results';

let mockUseResultsStore;
let mockState;
const mountedRoots = new Set();

jest.mock('expo-router', () => ({
  useFocusEffect: () => {},
}));

jest.mock('@/store/resultsStore', () => ({
  cancelResultsRequests: jest.fn(),
  useResultsStore: (selector) => mockUseResultsStore(selector),
}));

const { cancelResultsRequests: mockCancelResultsRequests } = jest.requireMock(
  '@/store/resultsStore'
);

jest.mock('@/components/results/results-history-row', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  const SESSION_KEYS = ['2pm', '5pm', '9pm'];

  return {
    ResultsHistoryHeader: () => React.createElement(Text, null, 'HEADER'),
    ResultsHistoryRow: ({
      group,
      onSelectRecord,
      matchingRecordIds,
      searchMatchTypes,
      isSearching,
      hideDerivedStatus,
    }) => {
      const firstRecord = SESSION_KEYS.map((key) => group.sessions[key]).find(Boolean);
      const matchingLabel = [...(matchingRecordIds ?? [])].join(',');
      const values = SESSION_KEYS.map((key) => {
        const record = group.sessions[key];
        return record ? record.result.join('') : '—';
      });
      const matchTypes = SESSION_KEYS.map((key) => {
        const record = group.sessions[key];
        if (!record) return null;
        const type = searchMatchTypes?.get(record.id) ?? (isSearching ? 'muted' : 'normal');
        return `${record.id}:${type}`;
      }).filter(Boolean).join(',');

      return React.createElement(
        Pressable,
        {
          testID: `row-${group.date}`,
          accessibilityLabel: `matching=${matchingLabel};searching=${Boolean(isSearching)};hideDerived=${Boolean(hideDerivedStatus)};classes=${matchTypes}`,
          onPress: () => onSelectRecord(firstRecord),
        },
        React.createElement(Text, null, `${group.date}: ${values.join('|')}`)
      );
    },
  };
});

jest.mock('@/components/results/results-detail-sheet', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');

  return {
    ResultsDetailSheet: ({ visible, record, onEdit }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement(
          Text,
          { testID: 'detail-sheet' },
          visible ? `DETAIL:${record?.id}` : 'NO_DETAIL'
        ),
        React.createElement(
          Text,
          { testID: 'detail-combination' },
          visible ? record?.result?.join('') : ''
        ),
        visible && React.createElement(
          Pressable,
          { testID: 'detail-edit', onPress: () => onEdit(record) },
          React.createElement(Text, null, 'Edit')
        ),
      ),
  };
});

jest.mock('@/components/results/results-edit-dialog', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');

  return {
    ResultsEditDialog: ({ visible, record, onSubmit }) =>
      visible
        ? React.createElement(
          Pressable,
          {
            testID: 'save-correction',
            onPress: () => onSubmit('089'),
          },
          React.createElement(Text, null, `Save ${record?.id}`)
        )
        : null,
  };
});

jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));

jest.mock('@/components/ui/toast', () => {
  const React = require('react');
  const { Text } = require('react-native');

  return {
    Toast: ({ message }) =>
      React.createElement(Text, { testID: 'correction-toast' }, message),
  };
});

jest.mock('@/components/ui/button', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');

  return {
    Button: ({ children, onPress, disabled }) =>
      React.createElement(
        Pressable,
        { onPress, disabled, accessibilityRole: 'button' },
        React.createElement(Text, null, children)
      ),
  };
});

jest.mock('@/components/themed-text', () => {
  const React = require('react');
  const { Text } = require('react-native');

  return {
    ThemedText: ({ children }) => React.createElement(Text, null, children),
  };
});

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    backgroundElement: '#f1f1f1',
    border: '#cccccc',
    primary: '#007aff',
    primaryText: '#ffffff',
    text: '#111111',
    textSecondary: '#666666',
  }),
}));

jest.mock('@/hooks/use-screen-insets', () => ({
  useScreenInsets: () => ({ contentPadding: {}, contentWidth: 360 }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));

function makeRecord(id, drawDate, gameCode, digits) {
  return {
    id,
    sourceId: id,
    drawDate,
    drawTime: null,
    gameCode,
    gameName: '3D Lotto',
    result: digits,
    sources: ['latest'],
  };
}

function makeState(overrides = {}) {
  return {
    records: [
      makeRecord('2pm-1', '2026-11-27', '3d_lotto_2pm', ['0', '3', '7']),
      makeRecord('5pm-1', '2026-11-27', '3d_lotto_5pm', ['0', '0', '5']),
      makeRecord('2pm-2', '2026-11-26', '3d_lotto_2pm', ['1', '2', '3']),
      makeRecord('5pm-2', '2026-11-26', '3d_lotto_5pm', ['4', '5', '6']),
      makeRecord('9pm-2', '2026-11-26', '3d_lotto_9pm', ['7', '8', '9']),
    ],
    drawDates: ['2026-11-27', '2026-11-26'],
    drawMonths: ['2026-11'],
    dateFilter: 'all',
    monthFilter: 'all',
    selectedDays: [],
    searchQuery: '',
    searchHasMore: false,
    sumFilter: null,
    sumHasMore: false,
    combinationTypes: [],
    matchingIds: [],
    isLoaded: true,
    isRefreshing: false,
    isLoadingMore: false,
    hasMore: true,
    nextCursor: null,
    gameCodes: ['3d_lotto_2pm'],
    historyCursors: {},
    displayLimit: 200,
    lastSyncAt: '2026-11-27T10:00:00.000Z',
    totalCount: 5,
    error: null,
    olderError: null,
    emptyOlderPage: false,
    load: jest.fn(),
    setDateFilter: jest.fn(),
    setMonthFilter: jest.fn(),
    setDayFilter: jest.fn(),
    setSearchQuery: jest.fn(),
    setSumFilter: jest.fn(),
    applyFilters: jest.fn(),
    clearFilters: jest.fn(),
    refresh: jest.fn(),
    loadOlder: jest.fn(),
    showMoreLocal: jest.fn(),
    applyCorrection: jest.fn(),
    restoreOriginal: jest.fn(),
    ...overrides,
  };
}

function textContent(node) {
  const searchRoot = node.root ?? node;
  return searchRoot
    .findAllByType(Text)
    .map((textNode) => {
      const children = textNode.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join('');
}

function findPressableByLabel(root, label) {
  return root.root.findAll(
    (candidate) =>
      candidate.props?.accessibilityRole === 'button' &&
      typeof candidate.props.onPress === 'function' &&
      (candidate.props.accessibilityLabel === label || textContent(candidate) === label)
  )[0];
}

function findRowByTestId(root, testID) {
  return root.root
    .findAllByProps({ testID })
    .find((candidate) => typeof candidate.props.onPress === 'function');
}

function renderScreen() {
  let root;
  act(() => {
    root = create(React.createElement(ResultsScreen));
  });
  mountedRoots.add(root);
  return root;
}

describe('Results screen SQLite integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({
      remove: jest.fn(),
    }));
    mockState = makeState();
    mockUseResultsStore = jest.fn((selector) => selector(mockState));
  });

  afterEach(() => {
    for (const root of mountedRoots) {
      act(() => root.unmount());
    }
    mountedRoots.clear();
    jest.restoreAllMocks();
  });

  it('keeps individual-sum nonmatching rows visible and paginates locally', () => {
    mockState = makeState({
      sumFilter: { target: 'draw', values: [15], label: '15' },
      sumHasMore: true,
      matchingIds: [],
    });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('123'));
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-26')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:exact,5pm-2:muted,9pm-2:muted');
    act(() => root.root.findByType(FlatList).props.onEndReached());
    expect(mockState.showMoreLocal).toHaveBeenCalledTimes(1);
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('keeps only dates containing triples when the matching-dates toggle is enabled', () => {
    mockState = makeState({
      records: [
        makeRecord('triple', '2026-11-27', '3d_lotto_2pm', ['0', '0', '0']),
        makeRecord('double', '2026-11-26', '3d_lotto_2pm', ['1', '1', '2']),
      ],
      drawDates: ['2026-11-27', '2026-11-26'],
      totalCount: 2,
      combinationTypes: ['triples'],
    });
    const root = renderScreen();

    expect(root.root.findByType(FlatList).props.data).toHaveLength(2);
    act(() => findPressableByLabel(root, 'Show dates with matches only').props.onPress());

    expect(root.root.findByType(FlatList).props.data.map(({ date }) => date))
      .toEqual(['2026-11-27']);
  });

  it('renders and opens the filter sheet with React Compiler enabled', () => {
    const babel = require('@babel/core');
    const fs = require('fs');
    const path = require('path');
    const filename = require.resolve('@/components/results/results-filter-sheet');
    const source = fs.readFileSync(filename, 'utf8');
    const { code } = babel.transformSync(source, {
      filename,
      configFile: false,
      babelrc: false,
      presets: ['babel-preset-expo'],
      plugins: [['babel-plugin-react-compiler', { target: '19' }]],
    });
    const compiled = { exports: {} };
    const loadModule = (name) => require(name.startsWith('@/') ? path.join(process.cwd(), 'src', name.slice(2)) : name);
    new Function('require', 'module', 'exports', code)(loadModule, compiled, compiled.exports);
    const onApply = jest.fn();
    const props = {
      visible: false, onClose: jest.fn(), onApply,
      monthFilter: 'all', selectedDays: [], dateFilter: 'all', sumFilter: null,
      months: ['2026-11', '2025-02'], dates: [],
    };
    let root;
    act(() => {
      root = create(React.createElement(compiled.exports.ResultsFilterSheet, props));
    });
    mountedRoots.add(root);
    act(() => root.update(React.createElement(compiled.exports.ResultsFilterSheet, {
      ...props, visible: true, selectedDays: [15],
    })));
    expect(findPressableByLabel(root, 'Day 15').props.accessibilityState.selected).toBe(true);
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'February 2025').props.onPress());
    act(() => findPressableByLabel(root, 'Triples').props.onPress());
    act(() => root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.onChangeText('15'));
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      monthFilter: ['2026-11', '2025-02'],
      selectedDays: [15], sumFilter: { target: 'draw', values: [15], label: '15' },
      combinationTypes: ['triples'],
    }));
  });

  it('counts Triples as an active filter and clears it through the Results reset action', () => {
    mockState = makeState({ combinationTypes: ['triples'] });
    const root = renderScreen();

    expect(findPressableByLabel(root, 'Open filters').props.accessibilityValue.text)
      .toBe('1 active filters');
    expect(findPressableByLabel(root, 'Clear filters')).toBeDefined();

    mockState.refresh.mockClear();
    act(() => findPressableByLabel(root, 'Clear filters').props.onPress());

    expect(mockState.clearFilters).toHaveBeenCalledTimes(1);
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('keeps the sum filter accessible when no dates match', () => {
    mockState = makeState({
      records: [], drawDates: [],
      sumFilter: { target: 'daily', values: [81], label: '81' },
    });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    expect(textContent(root)).toContain('Daily total');
    expect(root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.value).toBe('81');
  });

  it('renders cached records grouped into three sessions and refreshes after hydration', () => {
    const coldState = makeState({
      records: [],
      drawDates: [],
      isLoaded: false,
      totalCount: 0,
    });
    mockState = coldState;

    const root = renderScreen();

    expect(coldState.load).toHaveBeenCalledTimes(1);
    expect(coldState.refresh).not.toHaveBeenCalled();

    mockState = makeState({
      load: coldState.load,
      refresh: coldState.refresh,
    });
    act(() => {
      root.update(React.createElement(ResultsScreen));
    });

    expect(coldState.refresh).toHaveBeenCalledTimes(1);

    const firstRow = findRowByTestId(root, 'row-2026-11-27');
    const label = textContent(firstRow);
    expect(label).toContain('037');
    expect(label).toContain('005');
    expect(label).toContain('—');

    expect(findRowByTestId(root, 'row-2026-11-26')).toBeDefined();
  });

  it('uses native pull-to-refresh instead of a visible refresh button', () => {
    const root = renderScreen();
    const list = root.root.findByType(FlatList);
    mockState.refresh.mockClear();

    expect(list.props.refreshing).toBe(false);
    expect(findPressableByLabel(root, 'Refresh')).toBeUndefined();

    act(() => list.props.onRefresh());

    expect(mockState.refresh).toHaveBeenCalledTimes(1);
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('shows the native indicator and delegates refresh deduplication to the store', () => {
    mockState = makeState({ isRefreshing: true });
    const root = renderScreen();
    mockState.refresh.mockClear();

    expect(root.root.findByType(FlatList).props.refreshing).toBe(true);
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();

    act(() => root.root.findByType(FlatList).props.onRefresh());
    expect(mockState.refresh).toHaveBeenCalledTimes(1);
    expect(mockState.refresh).toHaveBeenCalledWith({ force: true });

    mockState = makeState();
    act(() => {
      root.update(React.createElement(ResultsScreen));
    });
    expect(root.root.findByType(FlatList).props.refreshing).toBe(false);
  });

  it('keeps the empty state text-only without a retry button', () => {
    mockState = makeState({ records: [], drawDates: [], totalCount: 0 });
    const root = renderScreen();

    expect(textContent(root)).toContain('No results yet');
    expect(textContent(root)).not.toContain('Try again');
    expect(findPressableByLabel(root, 'Refresh')).toBeUndefined();
  });

  it('opens details for a selected draw and applies date filters', () => {
    const root = renderScreen();

    const row = findRowByTestId(root, 'row-2026-11-27');
    act(() => row.props.onPress());
    expect(root.root.findByProps({ testID: 'detail-sheet' }).props.children).toBe('DETAIL:2pm-1');

    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    const dateChip = findPressableByLabel(root, 'Filter by 2026-11-27');
    act(() => dateChip.props.onPress());
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith(expect.objectContaining({ dateFilter: '2026-11-27' }));
  });

  it('closes the editor and preview and shows the updated list with save confirmation', async () => {
    mockState.applyCorrection = jest.fn(async ({ id, correctedDigits }) => {
      const updatedRecord = {
        ...mockState.records.find((record) => record.id === id),
        result: [...correctedDigits],
        isManuallyCorrected: true,
      };
      mockState.records = mockState.records.map((record) =>
        record.id === id ? updatedRecord : record
      );
      return { success: true, record: updatedRecord };
    });
    const root = renderScreen();

    act(() => findRowByTestId(root, 'row-2026-11-27').props.onPress());
    act(() => root.root.findByProps({ testID: 'detail-edit' }).props.onPress());
    await act(async () => {
      await root.root.findByProps({ testID: 'save-correction' }).props.onPress();
    });

    expect(mockState.applyCorrection).toHaveBeenCalledWith({
      id: '2pm-1',
      correctedDigits: '089',
    });
    expect(root.root.findByProps({ testID: 'detail-sheet' }).props.children)
      .toBe('NO_DETAIL');
    expect(root.root.findByProps({ testID: 'correction-toast' }).props.children)
      .toBe('Winning combination updated.');
    expect(root.root.findAllByProps({ testID: 'save-correction' })).toHaveLength(0);
    expect(textContent(findRowByTestId(root, 'row-2026-11-27'))).toContain('089');
    const updatedGroup = root.root
      .findByType(FlatList)
      .props.data.find((group) => group.date === '2026-11-27');
    expect(updatedGroup.sessions['2pm'].result).toEqual(['0', '8', '9']);
    expect(updatedGroup.sessions['2pm'].isManuallyCorrected).toBe(true);
  });

  it('loads older pages only for the unfiltered history view', () => {
    const root = renderScreen();

    const list = root.root.findByType(FlatList);
    act(() => list.props.onEndReached());
    expect(mockState.loadOlder).toHaveBeenCalledTimes(1);

    mockState = makeState({
      loadOlder: mockState.loadOlder,
      dateFilter: '2026-11-27',
    });
    act(() => {
      root.update(React.createElement(ResultsScreen));
    });
    act(() => list.props.onEndReached());
    expect(mockState.loadOlder).toHaveBeenCalledTimes(1);
  });

  it('reveals cached rows when network history is exhausted', () => {
    mockState = makeState({ hasMore: false, totalCount: 600 });
    const root = renderScreen();

    const list = root.root.findByType(FlatList);
    act(() => list.props.onEndReached());

    expect(mockState.showMoreLocal).toHaveBeenCalledTimes(1);
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('keeps search local and leaves history pagination independent', () => {
    mockState = makeState({
      searchQuery: '123', searchHasMore: true, matchingIds: ['2pm-2'],
      totalCount: 20,
    });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('123'));

    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(mockState.showMoreLocal).not.toHaveBeenCalled();
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-26')).toBeDefined();

    act(() => root.root.findByType(FlatList).props.onEndReached());
    expect(mockState.loadOlder).toHaveBeenCalledTimes(1);
    expect(mockState.showMoreLocal).not.toHaveBeenCalled();
  });

  it('offers a footer action to reveal cached rows after network history is exhausted', () => {
    mockState = makeState({ hasMore: false, totalCount: 600 });
    const root = renderScreen();

    const showMore = findPressableByLabel(root, 'Show more saved');
    expect(showMore).toBeDefined();
    act(() => showMore.props.onPress());

    expect(mockState.showMoreLocal).toHaveBeenCalledTimes(1);
  });

  it('does not auto-load another page after an empty page', () => {
    mockState = makeState({ emptyOlderPage: true });
    const root = renderScreen();

    const list = root.root.findByType(FlatList);
    act(() => list.props.onEndReached());
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('shows Retry for a failed older page', () => {
    mockState = makeState({
      olderError: 'Could not load older results. Saved results are unchanged.',
    });
    const root = renderScreen();

    expect(textContent(root)).toContain(mockState.olderError);
    const retry = findPressableByLabel(root, 'Retry');
    expect(retry).toBeDefined();
    act(() => retry.props.onPress());
    expect(mockState.loadOlder).toHaveBeenCalledTimes(1);
  });

  it('shows Continue for an empty page with more history', () => {
    mockState = makeState({ emptyOlderPage: true });
    const root = renderScreen();

    expect(textContent(root)).toContain('No new draws in this page');
    const continueButton = findPressableByLabel(root, 'Continue');
    expect(continueButton).toBeDefined();
    act(() => continueButton.props.onPress());
    expect(mockState.loadOlder).toHaveBeenCalledTimes(1);
  });

  it('shows the end state when no more history remains', () => {
    mockState = makeState({ hasMore: false });
    const root = renderScreen();

    expect(textContent(root)).toContain('End of available history');
  });

  it('cancels in-flight requests when the app goes to the background', () => {
    let listener;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, nextListener) => {
      listener = nextListener;
      return { remove: jest.fn() };
    });

    renderScreen();
    act(() => listener('background'));

    expect(mockCancelResultsRequests).toHaveBeenCalledTimes(1);
  });

  it('accepts comma-separated search terms and highlights loaded Exact and Rambol results', () => {
    mockState = makeState();
    const root = renderScreen();
    const input = root.root.findByType(TextInput);

    expect(input.props.placeholder).toBe('Search combinations...');
    expect(input.props.keyboardType).toBe('numeric');
    act(() => input.props.onChangeText('123, 037, 654'));

    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-27').props.accessibilityLabel)
      .toContain('classes=2pm-1:exact,5pm-1:muted');
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:exact,5pm-2:rambol,9pm-2:muted');
  });

  it('matches Contains and positional terms together and updates while typing', () => {
    mockState = makeState();
    const root = renderScreen();
    const input = root.root.findByType(TextInput);

    act(() => input.props.onChangeText('05, -2-'));
    expect(findRowByTestId(root, 'row-2026-11-27').props.accessibilityLabel)
      .toContain('classes=2pm-1:muted,5pm-1:contains');
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:contains,5pm-2:muted,9pm-2:muted');

    act(() => root.root.findByType(TextInput).props.onChangeText('6-'));
    expect(findRowByTestId(root, 'row-2026-11-27').props.accessibilityLabel)
      .toContain('searching=false');
    expect(textContent(root)).toContain('three-character pattern');
  });

  it('keeps only dates with a match while preserving and greying their other draws', () => {
    mockState = makeState();
    const root = renderScreen();
    const toggle = findPressableByLabel(root, 'Show dates with matches only');

    expect(toggle.props.disabled).toBe(true);
    expect(toggle.props.accessibilityState).toEqual({ checked: false, disabled: true });

    act(() => root.root.findByType(TextInput).props.onChangeText('123, 456'));
    expect(findPressableByLabel(root, 'Show dates with matches only').props.disabled)
      .toBe(false);
    expect(textContent(findRowByTestId(root, 'row-2026-11-26'))).toContain('123|456|789');

    const loadOlderCalls = mockState.loadOlder.mock.calls.length;
    const refreshCalls = mockState.refresh.mock.calls.length;
    const allRows = root.root.findByType(FlatList).props.data;
    act(() => findPressableByLabel(root, 'Show dates with matches only').props.onPress());

    act(() => root.root.findByType(FlatList).props.onEndReached());
    const filteredRows = root.root.findByType(FlatList).props.data;
    expect(filteredRows).not.toBe(allRows);
    expect(filteredRows.map((group) => group.date)).toEqual(['2026-11-26']);
    expect(filteredRows.find((group) => group.date === '2026-11-26').sessions['9pm'].id)
      .toBe('9pm-2');
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeUndefined();
    expect(textContent(findRowByTestId(root, 'row-2026-11-26'))).toContain('123|456|789');
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:exact,5pm-2:exact,9pm-2:muted');
    expect(mockState.loadOlder).toHaveBeenCalledTimes(loadOlderCalls);
    expect(mockState.refresh).toHaveBeenCalledTimes(refreshCalls);
    expect(mockState.showMoreLocal).not.toHaveBeenCalled();
    expect(mockState.applyFilters).not.toHaveBeenCalled();

    act(() => findPressableByLabel(root, 'Show all dates').props.onPress());
    expect(textContent(findRowByTestId(root, 'row-2026-11-26'))).toContain('123|456|789');
    expect(root.root.findByType(FlatList).props.data).toBe(allRows);
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();
  });

  it('removes all dates and shows an empty state when no loaded result matches', () => {
    mockState = makeState();
    const root = renderScreen();

    act(() => root.root.findByType(TextInput).props.onChangeText('999'));
    act(() => findPressableByLabel(root, 'Show dates with matches only').props.onPress());

    expect(root.root.findByType(FlatList).props.data).toEqual([]);
    expect(textContent(root)).toContain('No dates contain matching results.');
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeUndefined();
  });

  it('disables and resets date filtering for invalid-only search, then clears with Search', () => {
    mockState = makeState();
    const root = renderScreen();
    const input = root.root.findByType(TextInput);

    act(() => input.props.onChangeText('123'));
    act(() => findPressableByLabel(root, 'Show dates with matches only').props.onPress());
    expect(findPressableByLabel(root, 'Show all dates').props.accessibilityState.checked)
      .toBe(true);

    act(() => root.root.findByType(TextInput).props.onChangeText('6-, xyz'));
    const disabledToggle = findPressableByLabel(root, 'Show dates with matches only');
    expect(disabledToggle.props.disabled).toBe(true);
    expect(disabledToggle.props.accessibilityState.checked).toBe(false);

    act(() => root.root.findByType(TextInput).props.onChangeText('123'));
    expect(findPressableByLabel(root, 'Show dates with matches only').props.accessibilityState.checked)
      .toBe(false);
    act(() => findPressableByLabel(root, 'Show dates with matches only').props.onPress());
    act(() => findPressableByLabel(root, 'Clear search').props.onPress());

    const clearedToggle = findPressableByLabel(root, 'Show dates with matches only');
    expect(clearedToggle.props.disabled).toBe(true);
    expect(clearedToggle.props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('searching=false');
  });

  it('classifies newly paginated records without resetting the search or scroll list', () => {
    mockState = makeState({ hasMore: false, totalCount: 6 });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('123'));

    mockState = {
      ...mockState,
      records: [
        ...mockState.records,
        makeRecord('older-rambol', '2026-11-25', '3d_lotto_2pm', ['3', '2', '1']),
      ],
      drawDates: [...mockState.drawDates, '2026-11-25'],
    };
    act(() => root.update(React.createElement(ResultsScreen)));

    expect(root.root.findByType(TextInput).props.value).toBe('123');
    expect(findRowByTestId(root, 'row-2026-11-25').props.accessibilityLabel)
      .toContain('classes=older-rambol:rambol');
  });

  it('keeps every date visible and greys nonmatches when no result matches', () => {
    mockState = makeState();
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('999'));

    expect(findRowByTestId(root, 'row-2026-11-26')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeDefined();
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:muted,5pm-2:muted,9pm-2:muted');
    expect(textContent(root)).not.toContain('No draws match this filter.');
  });

  it('shows validation feedback for invalid and partially entered combinations', () => {
    mockState = makeState();
    const root = renderScreen();
    const input = root.root.findByType(TextInput);

    act(() => input.props.onChangeText('123, 6-, abc'));
    expect(textContent(root)).toContain('Use 1 or 2 digits, three digits, or a three-character pattern');
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('2pm-2:exact');

    act(() => root.root.findByType(TextInput).props.onChangeText('6-'));
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('classes=2pm-2:normal,5pm-2:normal,9pm-2:normal');
  });

  it('keeps search highlighting alongside month and day filters', () => {
    const state = makeState({
      monthFilter: '2026-11',
      selectedDays: [26],
    });
    mockState = {
      ...state,
      records: state.records.filter((record) => record.drawDate === '2026-11-26'),
      drawDates: ['2026-11-26'],
      totalCount: 3,
    };
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('2'));

    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('searching=true;hideDerived=true;classes=2pm-2:contains,5pm-2:muted,9pm-2:muted');
    expect(findRowByTestId(root, 'row-2026-11-27')).toBeUndefined();
  });

  it('shows the newest date filters without Newer or Older paging controls', () => {
    const dates = Array.from(
      { length: 9 },
      (_, index) => `2026-11-${String(30 - index).padStart(2, '0')}`
    );
    mockState = makeState({ drawDates: dates });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());

    const visibleDateFilters = new Set(root.root
      .findAll((candidate) => candidate.props?.accessibilityLabel?.startsWith('Filter by '))
      .map((candidate) => candidate.props.accessibilityLabel));

    expect([...visibleDateFilters]).toEqual(
      dates.slice(0, 7).map((date) => `Filter by ${date}`)
    );
    expect(textContent(root)).not.toMatch(/\b(Newer|Older)\b/);
  });

  it('restores normal result styling when the search clears', () => {
    mockState = makeState({ matchingIds: [] });
    const root = renderScreen();

    act(() => root.root.findByType(TextInput).props.onChangeText('123'));
    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('2pm-2:exact');
    act(() => findPressableByLabel(root, 'Clear search').props.onPress());

    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('searching=false;hideDerived=false;classes=2pm-2:normal,5pm-2:normal,9pm-2:normal');
  });

  it('offers compact day chips with selected state and toggles', () => {
    mockState = makeState({ selectedDays: [1, 15] });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());

    expect(findRowByTestId(root, 'row-2026-11-26').props.accessibilityLabel)
      .toContain('matching=;searching=false;hideDerived=true;');
    expect(findPressableByLabel(root, 'All days').props.accessibilityState.selected)
      .toBe(false);
    expect(findPressableByLabel(root, 'Day 1').props.accessibilityState.selected)
      .toBe(true);
    expect(findPressableByLabel(root, 'Day 15').props.accessibilityState.selected)
      .toBe(true);
    expect(findPressableByLabel(root, 'Day 30').props.accessibilityState.selected)
      .toBe(false);

    act(() => findPressableByLabel(root, 'Day 30').props.onPress());
    act(() => findPressableByLabel(root, 'Day 1').props.onPress());
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith(expect.objectContaining({ selectedDays: [15, 30] }));
  });

  it('shows each selected filter value as a chip and removes it when cleared', () => {
    mockState = makeState({ monthFilter: '2026-11', selectedDays: [1, 2, 3] });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month November 2026' }).length).toBeGreaterThan(0);
    for (const day of [1, 2, 3]) {
      expect(root.root.findAllByProps({ accessibilityLabel: `Selected day ${day}` }).length).toBeGreaterThan(0);
    }
    act(() => findPressableByLabel(root, 'Day 2').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected day 2' })).toHaveLength(0);
    act(() => root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.onChangeText('6,12,15'));
    for (const sum of [6, 12, 15]) {
      expect(root.root.findAllByProps({ accessibilityLabel: `Selected sum ${sum}` }).length).toBeGreaterThan(0);
    }
    act(() => findPressableByLabel(root, 'Clear all').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month November 2026' })).toHaveLength(0);
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected day 1' })).toHaveLength(0);
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected sum 6' })).toHaveLength(0);
  });

  it('toggles multiple months independently and clears them with All months', () => {
    mockState = makeState({ drawMonths: ['2026-11', '2025-02'] });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'February 2025').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month November 2026' })).not.toHaveLength(0);
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month February 2025' })).not.toHaveLength(0);
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month November 2026' })).toHaveLength(0);
    act(() => findPressableByLabel(root, 'All months').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month February 2025' })).toHaveLength(0);
    expect(findPressableByLabel(root, 'All months').props.accessibilityState.selected).toBe(true);
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    expect(findPressableByLabel(root, 'All months').props.accessibilityState.selected).toBe(true);
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'February 2025').props.onPress());
    act(() => findPressableByLabel(root, 'Clear all').props.onPress());
    expect(root.root.findAllByProps({ accessibilityLabel: 'Selected month November 2026' })).toHaveLength(0);
    expect(findPressableByLabel(root, 'Dismiss Filters')).toBeDefined();
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'February 2025').props.onPress());
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenLastCalledWith(expect.objectContaining({
      monthFilter: ['2026-11', '2025-02'],
    }));
  });

  it('pages filtered months locally even when API history is available', () => {
    mockState = makeState({ monthFilter: ['2026-11', '2025-02'], totalCount: 400 });
    const root = renderScreen();
    act(() => root.root.findByType(FlatList).props.onEndReached());
    expect(mockState.showMoreLocal).toHaveBeenCalledTimes(1);
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('clears only days through All days', () => {
    mockState = makeState({
      selectedDays: [15, 30],
      monthFilter: '2026-11',
    });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('037'));
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());

    mockState.refresh.mockClear();
    mockState.loadOlder.mockClear();
    mockState.setMonthFilter.mockClear();
    mockState.setSearchQuery.mockClear();

    act(() => findPressableByLabel(root, 'All days').props.onPress());
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());

    expect(mockState.applyFilters).toHaveBeenCalledWith(expect.objectContaining({ selectedDays: [], monthFilter: '2026-11' }));
    expect(mockState.setMonthFilter).not.toHaveBeenCalled();
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
    expect(root.root.findByType(TextInput).props.value).toBe('037');
  });

  it('keeps day chips available when no draw dates are loaded', () => {
    mockState = makeState({
      records: [],
      drawDates: [],
      drawMonths: [],
      totalCount: 0,
      selectedDays: [31],
    });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());

    expect(findPressableByLabel(root, 'All days').props.accessibilityState.selected)
      .toBe(false);
    expect(findPressableByLabel(root, 'Day 31').props.accessibilityState.selected)
      .toBe(true);
  });

  it('clears search without clearing the other filters', () => {
    mockState = makeState({
      selectedDays: [15],
      monthFilter: '2026-11',
    });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('037'));
    mockState.refresh.mockClear();
    mockState.loadOlder.mockClear();

    act(() => findPressableByLabel(root, 'Clear search').props.onPress());

    expect(root.root.findByType(TextInput).props.value).toBe('');
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(mockState.clearFilters).not.toHaveBeenCalled();
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    expect(findPressableByLabel(root, 'November 2026').props.accessibilityState.selected).toBe(true);
    expect(findPressableByLabel(root, 'Day 15').props.accessibilityState.selected).toBe(true);
  });

  it('shows the active filter count without offering to clear an empty search', () => {
    mockState = makeState({
      monthFilter: '2026-11',
      selectedDays: [15],
      searchQuery: '',
    });
    const root = renderScreen();
    mockState.refresh.mockClear();
    mockState.loadOlder.mockClear();

    expect(findPressableByLabel(root, 'Clear search')).toBeUndefined();
    expect(findPressableByLabel(root, 'Open filters').props.accessibilityValue.text).toBe('2 active filters');
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
  });

  it('clears active filters and search and discards a stale draft', () => {
    mockState = makeState({
      monthFilter: '2026-11', selectedDays: [15],
      sumFilter: { target: 'draw', values: [7], label: '7' },
    });
    mockState.clearFilters.mockImplementation(() => Object.assign(mockState, {
      dateFilter: 'all', monthFilter: 'all', selectedDays: [], sumFilter: null, searchQuery: '',
    }));
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('007'));
    mockState.refresh.mockClear();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => findPressableByLabel(root, 'Day 30').props.onPress());
    act(() => findPressableByLabel(root, 'Close Filters').props.onPress());
    act(() => findPressableByLabel(root, 'Clear filters').props.onPress());
    expect(mockState.clearFilters).toHaveBeenCalledTimes(1);
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(root.root.findByProps({ accessibilityLabel: 'Search results' }).props.value).toBe('');
    expect(findPressableByLabel(root, 'Clear filters')).toBeUndefined();
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    expect(findPressableByLabel(root, 'All days').props.accessibilityState.selected).toBe(true);
    expect(findPressableByLabel(root, 'Day 30').props.accessibilityState.selected).toBe(false);
  });

  it('does not show Clear filters for search alone', () => {
    mockState = makeState();
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('007'));
    expect(findPressableByLabel(root, 'Clear filters')).toBeUndefined();
  });

  it('clears the local search draft when active filters are cleared', () => {
    mockState = makeState({ monthFilter: '2026-11' });
    mockState.clearFilters.mockImplementation(() => { mockState.monthFilter = 'all'; });
    const root = renderScreen();
    act(() => root.root.findByProps({ accessibilityLabel: 'Search results' }).props.onChangeText('007'));
    act(() => findPressableByLabel(root, 'Clear filters').props.onPress());
    expect(root.root.findByProps({ accessibilityLabel: 'Search results' }).props.value).toBe('');
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
  });

  it('hides Clear search when the query and filters are all inactive', () => {
    const root = renderScreen();

    expect(findPressableByLabel(root, 'Clear search')).toBeUndefined();
    expect(findPressableByLabel(root, 'Clear all filters')).toBeUndefined();
  });

  it('empties the search input when Clear search is pressed', () => {
    const root = renderScreen();
    const input = root.root.findByType(TextInput);

    act(() => input.props.onChangeText('037'));
    expect(root.root.findByType(TextInput).props.value).toBe('037');

    act(() => findPressableByLabel(root, 'Clear search').props.onPress());
    expect(root.root.findByType(TextInput).props.value).toBe('');
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
  });

  it('preserves an unfinished draft across dismissals and applies valid combined filters', () => {
    mockState = makeState();
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('007'));
    mockState.refresh.mockClear();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => findPressableByLabel(root, 'November 2026').props.onPress());
    act(() => findPressableByLabel(root, 'Day 15').props.onPress());
    act(() => findPressableByLabel(root, 'Daily total').props.onPress());
    act(() => root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.onChangeText('44-46'));
    act(() => findPressableByLabel(root, 'Close Filters').props.onPress());
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    expect(root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.value).toBe('44-46');
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith({
      monthFilter: ['2026-11'], selectedDays: [15], dateFilter: 'all',
      sumFilter: { target: 'daily', values: [44, 45, 46], label: '44–46' },
      combinationTypes: [],
    });
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
    act(() => root.root.findByType(FlatList).props.onEndReached());
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('clears sheet filters without closing or touching search', () => {
    mockState = makeState({
      monthFilter: '2026-11', selectedDays: [15],
      sumFilter: { target: 'draw', values: [7], label: '7' },
    });
    const root = renderScreen();
    act(() => root.root.findByType(TextInput).props.onChangeText('007'));
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => findPressableByLabel(root, 'Clear all').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith({
      monthFilter: 'all', selectedDays: [], dateFilter: 'all', sumFilter: null,
      combinationTypes: [],
    });
    expect(mockState.setSearchQuery).not.toHaveBeenCalled();
    expect(findPressableByLabel(root, 'Dismiss Filters')).toBeDefined();
    expect(findPressableByLabel(root, 'All days').props.accessibilityState.selected).toBe(true);
    expect(root.root.findByProps({ accessibilityLabel: 'Search results' }).props.value).toBe('007');
  });

  it.each([
    ['6,12', [6, 12], '6,12'],
    ['6-12', [6, 7, 8, 9, 10, 11, 12], '6–12'],
  ])('accepts pasted sums %s with a numeric keypad', (text, values, label) => {
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    const input = () => root.root.findByProps({ accessibilityLabel: 'Sum filter values' });
    expect(input().props.keyboardType).toBe('number-pad');
    act(() => input().props.onChangeText(text));
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith(expect.objectContaining({
      sumFilter: { target: 'draw', values, label },
    }));
  });

  it('rejects invalid sums and allows clearing the sum independently', () => {
    mockState = makeState({
      monthFilter: '2026-11',
      sumFilter: { target: 'draw', values: [15], label: '15' },
    });
    const root = renderScreen();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => root.root.findByProps({ accessibilityLabel: 'Sum filter values' }).props.onChangeText('-1'));
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(textContent(root)).toContain('Enter valid sums from 0 to 27.');
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    act(() => findPressableByLabel(root, 'Clear Sums').props.onPress());
    act(() => findPressableByLabel(root, 'Apply filters').props.onPress());
    expect(mockState.applyFilters).toHaveBeenCalledWith(expect.objectContaining({
      monthFilter: '2026-11', sumFilter: null,
    }));
  });

  it('dismisses the sheet using backdrop and Android back without querying', () => {
    const root = renderScreen();
    mockState.refresh.mockClear();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    act(() => findPressableByLabel(root, 'Dismiss Filters').props.onPress());
    expect(findPressableByLabel(root, 'Dismiss Filters')).toBeUndefined();
    act(() => findPressableByLabel(root, 'Open filters').props.onPress());
    const modal = root.root.findAllByType(Modal).find((node) => node.props.visible);
    act(() => modal.props.onRequestClose());
    expect(findPressableByLabel(root, 'Dismiss Filters')).toBeUndefined();
    expect(mockState.applyFilters).not.toHaveBeenCalled();
    expect(mockState.refresh).not.toHaveBeenCalled();
    expect(mockState.loadOlder).not.toHaveBeenCalled();
  });

  it('shows Back to top after scrolling and returns to the start', () => {
    const root = renderScreen();
    const list = root.root.findByType(FlatList);

    expect(root.root.findAllByProps({ testID: 'back-to-top' })).toHaveLength(0);

    act(() => list.props.onScroll({ nativeEvent: { contentOffset: { y: 500 } } }));

    const button = root.root.findByProps({ testID: 'back-to-top' });
    const scrollToOffset = jest.fn();
    if (typeof list.props.ref === 'function') {
      list.props.ref({ scrollToOffset });
    } else if (list.props.ref) {
      list.props.ref.current = { scrollToOffset };
    }

    act(() => button.props.onPress());

    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
    expect(root.root.findAllByProps({ testID: 'back-to-top' })).toHaveLength(0);
  });
});
