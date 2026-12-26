import React from 'react';
import { act, create } from 'react-test-renderer';
import { StyleSheet, Text, View } from 'react-native';

import { LotteryCombination } from '@/components/results/lottery-combination';
import { ResultsHistoryRow } from '@/components/results/results-history-row';
import { COMBINATION_TYPES } from '@/utils/results-combination-type';
import { groupRecordsByDrawDate } from '@/utils/results-history';

const theme = {
  background: '#ffffff',
  border: '#dddddd',
  primary: '#f48c06',
  match: '#FFB340',
  text: '#111111',
  textSecondary: '#666666',
  lotteryBall: '#FFD34D',
  lotteryBallBorder: '#E59400',
  lotteryBallText: '#4A2B00',
  lotteryBallMuted: '#E6E7EA',
  lotteryBallMutedBorder: '#A8ACB3',
  lotteryBallMutedText: '#3F434A',
};
let mockTheme = theme;

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => mockTheme,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  mockTheme = theme;
});

function render(element) {
  let root;
  act(() => {
    root = create(element);
  });
  return root;
}

function searchable(node) {
  return typeof node.findAllByType === 'function' ? node : node.root;
}

function ballStyles(node) {
  return searchable(node)
    .findAllByType(View)
    .map((candidate) => StyleSheet.flatten(candidate.props.style))
    .filter((style) => style?.width === style?.height && [20, 22].includes(style?.width));
}

function digitColors(node) {
  return searchable(node)
    .findAllByType(Text)
    .map((candidate) => ({
      value: String(Array.isArray(candidate.props.children)
        ? candidate.props.children.join('')
        : candidate.props.children ?? ''),
      style: StyleSheet.flatten(candidate.props.style),
    }))
    .filter(({ value }) => /^[0-9]$/.test(value))
    .map(({ style }) => style.color);
}

function makeRecord(id, gameCode, result, extra = {}) {
  return {
    id,
    sourceId: id,
    drawDate: '2026-11-27',
    gameCode,
    gameName: '3D Lotto',
    result,
    sources: ['history'],
    ...extra,
  };
}

function makeGroup() {
  return groupRecordsByDrawDate([
    makeRecord('match-1', '3d_lotto_2pm', ['1', '2', '3']),
    makeRecord('other-1', '3d_lotto_5pm', ['4', '5', '6']),
  ])[0];
}

function makeFullGroup() {
  return groupRecordsByDrawDate([
    makeRecord('match-1', '3d_lotto_2pm', ['1', '2', '3']),
    makeRecord('other-1', '3d_lotto_5pm', ['4', '5', '6']),
    makeRecord('other-2', '3d_lotto_9pm', ['7', '8', '9']),
  ])[0];
}

function sessionCell(root, label) {
  return searchable(root)
    .findAll((candidate) =>
      candidate.props?.accessibilityLabel?.includes(`${label} draw`))
    .find((candidate) => typeof candidate.props.accessibilityRole === 'string');
}

describe('Results search highlighting', () => {
  it('renders muted grey balls with readable digits', () => {
    const root = render(
      <LotteryCombination result={['1', '2', '3']} muted />
    );

    const balls = ballStyles(root);
    expect(balls).toHaveLength(3);
    for (const ball of balls) {
      expect(ball.backgroundColor).toBe(theme.lotteryBallMuted);
      expect(ball.borderColor).toBe(theme.lotteryBallMutedBorder);
    }
    expect(digitColors(root)).toEqual([
      theme.lotteryBallMutedText,
      theme.lotteryBallMutedText,
      theme.lotteryBallMutedText,
    ]);
  });

  it('renders normal yellow balls when not muted', () => {
    const root = render(<LotteryCombination result={['0', '3', '7']} />);

    const balls = ballStyles(root);
    expect(balls).toHaveLength(3);
    for (const ball of balls) {
      expect(ball.backgroundColor).toBe(theme.lotteryBall);
      expect(ball.borderColor).toBe(theme.lotteryBallBorder);
    }
    expect(digitColors(root)).toEqual([
      theme.lotteryBallText,
      theme.lotteryBallText,
      theme.lotteryBallText,
    ]);
  });

  it('renders Rambol balls with the theme match treatment', () => {
    const root = render(
      <LotteryCombination result={['3', '2', '1']} highlightType="rambol" />
    );

    expect(ballStyles(root).map((ball) => [ball.backgroundColor, ball.borderColor]))
      .toEqual(Array(3).fill([theme.match, theme.primary]));
  });

  it('renders Contains matches with the existing match treatment', () => {
    const root = render(
      <LotteryCombination result={['0', '5', '0']} highlightType="contains" />
    );

    expect(ballStyles(root).map((ball) => [ball.backgroundColor, ball.borderColor]))
      .toEqual(Array(3).fill([theme.match, theme.primary]));
  });

  it('uses the active theme tokens for Rambol balls in light and dark modes', () => {
    const root = render(
      <LotteryCombination result={['3', '2', '1']} highlightType="rambol" />
    );
    const darkTheme = {
      ...theme,
      match: '#E89A37',
      primary: '#F6A43A',
    };

    expect(ballStyles(root)[0].backgroundColor).toBe(theme.match);
    mockTheme = darkTheme;
    act(() => {
      root.update(
        <LotteryCombination key="dark" result={['3', '2', '1']} highlightType="rambol" />
      );
    });
    expect(ballStyles(root)[0].backgroundColor).toBe(darkTheme.match);
    expect(ballStyles(root)[0].borderColor).toBe(darkTheme.primary);
  });

  it('mutes only nonmatching available sessions during search', () => {
    const root = render(
      <ResultsHistoryRow
        group={makeGroup()}
        width={360}
        searchMatchTypes={new Map([['match-1', 'exact']])}
        isSearching
      />
    );

    const twoPm = sessionCell(root, '2PM');
    const fivePm = sessionCell(root, '5PM');
    const ninePm = sessionCell(root, '9PM');

    expect(ballStyles(twoPm)[0].backgroundColor).toBe(theme.lotteryBall);
    expect(ballStyles(fivePm)[0].backgroundColor).toBe(theme.lotteryBallMuted);
    expect(ballStyles(ninePm)).toEqual([]);
    expect(ninePm.props.accessibilityLabel).toContain('PENDING');
  });

  it('keeps the other two draws grey when one of three matches', () => {
    const root = render(
      <ResultsHistoryRow
        group={makeFullGroup()}
        width={360}
        searchMatchTypes={new Map([['match-1', 'rambol']])}
        isSearching
      />
    );

    expect(ballStyles(sessionCell(root, '2PM'))[0].backgroundColor)
      .toBe(theme.match);
    expect(sessionCell(root, '2PM').props.accessibilityLabel).toContain('rambol match');
    expect(ballStyles(sessionCell(root, '5PM'))[0].backgroundColor)
      .toBe(theme.lotteryBallMuted);
    expect(ballStyles(sessionCell(root, '9PM'))[0].backgroundColor)
      .toBe(theme.lotteryBallMuted);
  });

  it('requires both a search match and a triple for a highlighted result', () => {
    const group = groupRecordsByDrawDate([
      makeRecord('exact-triple', '3d_lotto_2pm', ['0', '0', '0']),
      makeRecord('exact-double', '3d_lotto_5pm', ['1', '1', '2']),
      makeRecord('unsearched-triple', '3d_lotto_9pm', ['7', '7', '7']),
    ])[0];
    const root = render(
      <ResultsHistoryRow
        group={group}
        width={360}
        searchMatchTypes={new Map([['exact-triple', 'exact'], ['exact-double', 'exact']])}
        isSearching
        combinationTypes={[COMBINATION_TYPES.TRIPLES]}
      />
    );

    expect(ballStyles(sessionCell(root, '2PM'))[0].backgroundColor)
      .toBe(theme.lotteryBall);
    expect(ballStyles(sessionCell(root, '5PM'))[0].backgroundColor)
      .toBe(theme.lotteryBallMuted);
    expect(ballStyles(sessionCell(root, '9PM'))[0].backgroundColor)
      .toBe(theme.lotteryBallMuted);
  });

  it('updates memoized rows when a match changes from Exact to Rambol', () => {
    const group = makeGroup();
    const root = render(
      <ResultsHistoryRow
        group={group}
        width={360}
        searchMatchTypes={new Map([['match-1', 'exact']])}
        isSearching
      />
    );

    expect(ballStyles(sessionCell(root, '2PM'))[0].backgroundColor)
      .toBe(theme.lotteryBall);
    act(() => {
      root.update(
        <ResultsHistoryRow
          group={group}
          width={360}
          searchMatchTypes={new Map([['match-1', 'rambol']])}
          isSearching
        />
      );
    });

    expect(ballStyles(sessionCell(root, '2PM'))[0].backgroundColor)
      .toBe(theme.match);
  });

  it('restores normal balls when no search is active', () => {
    const root = render(
      <ResultsHistoryRow
        group={makeGroup()}
        width={360}
        matchingRecordIds={new Set()}
        isSearching={false}
      />
    );

    expect(ballStyles(sessionCell(root, '2PM'))[0].backgroundColor)
      .toBe(theme.lotteryBall);
    expect(ballStyles(sessionCell(root, '5PM'))[0].backgroundColor)
      .toBe(theme.lotteryBall);
  });
});

describe('Results manual correction affordances', () => {
  it('hides the Edited label without changing the yellow balls', () => {
    const group = groupRecordsByDrawDate([
      makeRecord('corrected', '3d_lotto_2pm', ['0', '0', '7'], {
        isManuallyCorrected: true,
        originalResult: ['0', '3', '7'],
        correctedResult: ['0', '0', '7'],
      }),
    ])[0];

    const root = render(<ResultsHistoryRow group={group} width={360} />);
    const cell = sessionCell(root, '2PM');

    expect(ballStyles(cell)[0].backgroundColor).toBe(theme.lotteryBall);
    expect(textContent(cell)).not.toContain('Edited');
    expect(cell.props.accessibilityLabel).toContain('manually corrected');
  });

  it('keeps corrected results accessible while search greys the row', () => {
    const group = groupRecordsByDrawDate([
      makeRecord('corrected', '3d_lotto_2pm', ['0', '0', '7'], {
        isManuallyCorrected: true,
        originalResult: ['0', '3', '7'],
        correctedResult: ['0', '0', '7'],
      }),
    ])[0];

    const root = render(
      <ResultsHistoryRow
        group={group}
        width={360}
        searchMatchTypes={new Map()}
        isSearching
      />
    );
    const cell = sessionCell(root, '2PM');

    expect(ballStyles(cell)[0].backgroundColor).toBe(theme.lotteryBallMuted);
    expect(textContent(cell)).not.toContain('Edited');
    expect(cell.props.accessibilityLabel).toContain('manually corrected');
  });

  it('opens the result preview when a winning combination is tapped without an inline Edit action', () => {
    const onSelectRecord = jest.fn();
    const root = render(
      <ResultsHistoryRow
        group={makeGroup()}
        width={360}
        onSelectRecord={onSelectRecord}
      />
    );
    const editActions = searchable(root).findAll((node) =>
      node.props?.accessibilityLabel?.startsWith('Edit ')
    );

    expect(editActions).toHaveLength(0);
    act(() => {
      sessionCell(root, '2PM').props.onPress();
    });

    expect(onSelectRecord).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'match-1', result: ['1', '2', '3'] })
    );
  });

  it('keeps pending sessions unavailable in the history row', () => {
    const root = render(
      <ResultsHistoryRow
        group={makeGroup()}
        width={360}
      />
    );

    expect(sessionCell(root, '9PM').props.accessibilityLabel).toContain('PENDING');
  });
});

function textContent(node) {
  return searchable(node)
    .findAllByType(Text)
    .map((candidate) => {
      const value = candidate.props.children;
      return Array.isArray(value) ? value.join('') : String(value ?? '');
    })
    .join(' ');
}
