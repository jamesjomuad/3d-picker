import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LotteryCombination } from '@/components/results/lottery-combination';
import {
  Interaction,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  DRAW_DISPLAY_STATES,
  DRAW_SESSIONS,
  formatDrawDate,
  getDrawDisplayState,
  calculateDailyTotal,
} from '@/utils/results-history';
import { getDigitSum } from '@/utils/digit-sum';
import { matchesCombinationTypes } from '@/utils/results-combination-type';

const DRAW_STATE_LABELS = {
  [DRAW_DISPLAY_STATES.PENDING]: 'PENDING',
  [DRAW_DISPLAY_STATES.UPCOMING]: 'UPCOMING',
  [DRAW_DISPLAY_STATES.UNKNOWN]: '—',
};

function combinationLabel(result) {
  return Array.isArray(result) ? result.join('') : 'result unavailable';
}

export const ResultsHistoryHeader = memo(function ResultsHistoryHeader({ width }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.row,
        styles.header,
        { width, borderBottomColor: theme.border },
      ]}>
      <View style={styles.dateColumn}>
        <Text style={[styles.headerText, { color: theme.textSecondary }]}>
          DATE
        </Text>
      </View>
      {DRAW_SESSIONS.map((session) => (
        <View key={session.key} style={styles.sessionColumn}>
          <Text style={[styles.headerText, { color: theme.textSecondary }]}>
            {session.label}
          </Text>
        </View>
      ))}
      <View style={styles.totalColumn}>
        <Text style={[styles.headerText, { color: theme.textSecondary }]}>
          SUM
        </Text>
      </View>
    </View>
  );
});

/** One date row with three session cells. Unavailable sessions show their state. */
function getRecordHighlightType({
  record,
  matchingRecordIds,
  searchMatchTypes,
  isSearching,
  isDrawSumFilter,
  combinationTypes,
}) {
  if (!record) return null;
  if (isSearching && !searchMatchTypes?.has(record.id)) return 'muted';
  if (isDrawSumFilter && !matchingRecordIds?.has(record.id)) return 'muted';
  if (!matchesCombinationTypes(record.result, combinationTypes)) return 'muted';
  if (isSearching) return searchMatchTypes?.get(record.id) ?? 'muted';
  if (combinationTypes?.length > 0) return 'combination';
  return null;
}

function getRowHighlightTypes(group, props) {
  return DRAW_SESSIONS.map(({ key }) => {
    const record = group.sessions[key];
    return getRecordHighlightType({ ...props, record });
  });
}

// Rows only re-render for their own group, layout, or match state.
function areRowPropsEqual(prev, next) {
  if (
    prev.group !== next.group
    || prev.width !== next.width
    || prev.onSelectRecord !== next.onSelectRecord
    || prev.hideDerivedStatus !== next.hideDerivedStatus
    || prev.isSearching !== next.isSearching
    || prev.isDrawSumFilter !== next.isDrawSumFilter
    || JSON.stringify(prev.combinationTypes) !== JSON.stringify(next.combinationTypes)
  ) {
    return false;
  }
  if (!next.isSearching && !next.isDrawSumFilter && !(next.combinationTypes?.length)) return true;
  const a = getRowHighlightTypes(prev.group, prev);
  const b = getRowHighlightTypes(next.group, next);
  return a.every((value, index) => value === b[index]);
}

export const ResultsHistoryRow = memo(function ResultsHistoryRow({
  group,
  width,
  onSelectRecord,
  hideDerivedStatus = false,
  matchingRecordIds = null,
  searchMatchTypes = null,
  isSearching = false,
  isDrawSumFilter = false,
  combinationTypes = [],
}) {
  const theme = useTheme();
  const fullDate = formatDrawDate(group.date);
  const dailyTotal = useMemo(() => calculateDailyTotal(group, getDigitSum), [group]);

  return (
    <View
      style={[
        styles.row,
        { width, borderBottomColor: theme.border },
      ]}>
      <View style={styles.dateColumn}>
        <Text
          accessible
          accessibilityLabel={fullDate}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
          style={[styles.dateText, { color: theme.text }]}>
          {formatDrawDate(group.date, { compact: true })}
        </Text>
      </View>

      {DRAW_SESSIONS.map((session) => {
        const record = group.sessions[session.key];
        const state = !record && hideDerivedStatus
          ? DRAW_DISPLAY_STATES.UNKNOWN
          : getDrawDisplayState({
            record,
            sessionKey: session.key,
            date: group.date,
          });
        const isAvailable = state === DRAW_DISPLAY_STATES.AVAILABLE;
        const highlightType = isAvailable
          ? getRecordHighlightType({
            record,
            matchingRecordIds,
            searchMatchTypes,
            isSearching,
            isDrawSumFilter,
            combinationTypes,
          })
          : null;
        const isMuted = highlightType === 'muted';
        const stateLabel =
          DRAW_STATE_LABELS[state] ??
          DRAW_STATE_LABELS[DRAW_DISPLAY_STATES.UNKNOWN];
        const detail = isAvailable
          ? `winning combination ${combinationLabel(record.result)}${isMuted ? ', no match' : highlightType ? `, ${highlightType} match` : ''}${record.isManuallyCorrected ? ', manually corrected' : ''}${record.isManuallyEntered ? ', manually entered' : ''}`
          : stateLabel;
        const cellLabel = `${fullDate}, ${session.label} draw, ${detail}`;
        const statusColor =
          state === DRAW_DISPLAY_STATES.PENDING
            ? theme.primary
            : theme.textSecondary;

        const digitSum = isAvailable ? getDigitSum(record.result) : null;

        return (
          <Pressable
            key={session.key}
            disabled={!record}
            onPress={record ? () => onSelectRecord?.(record) : undefined}
            accessibilityRole={record ? 'button' : 'text'}
            accessibilityLabel={cellLabel}
            style={({ pressed }) => [
              styles.sessionColumn,
              styles.sessionCell,
              pressed && record && styles.pressed,
            ]}>
            {isAvailable ? (
              <View style={styles.combinationBlock}>
                <LotteryCombination
                  result={record.result}
                  size={22}
                  gap={0}
                  muted={isMuted}
                  highlightType={highlightType}
                  accessibilityLabel={`${session.label}: ${combinationLabel(
                    record.result
                  )}`}
                />
                {digitSum !== null && (
                  <Text
                    maxFontSizeMultiplier={1.2}
                    style={[
                      styles.digitSum,
                      { color: theme.textSecondary },
                    ]}>
                    Σ {digitSum}
                  </Text>
                )}
              </View>
            ) : (
              <Text
                maxFontSizeMultiplier={1.2}
                style={[styles.statusText, { color: statusColor }]}>
                {stateLabel}
              </Text>
            )}
          </Pressable>
        );
      })}

      <View style={[styles.totalColumn, styles.totalCell]}>
        {dailyTotal !== null ? (
          <Text
            maxFontSizeMultiplier={1.2}
            style={[
              styles.totalText,
              { color: theme.text },
            ]}>
            {dailyTotal}
          </Text>
        ) : (
          <Text
            maxFontSizeMultiplier={1.2}
            style={[
              styles.statusText,
              { color: theme.textSecondary },
            ]}>
            —
          </Text>
        )}
      </View>
    </View>
  );
}, areRowPropsEqual);

const ROW_MIN_HEIGHT = 32;
const DATE_COLUMN_FLEX = 1.35;
const SESSION_COLUMN_FLEX = 1;

const styles = StyleSheet.create({
  row: {
    minHeight: ROW_MIN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.half,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: {
    minHeight: ROW_MIN_HEIGHT - Spacing.one,
  },
  dateColumn: {
    flex: DATE_COLUMN_FLEX,
    minWidth: 0,
    paddingRight: Spacing.half,
    justifyContent: 'center',
  },
  sessionColumn: {
    flex: SESSION_COLUMN_FLEX,
    minWidth: 0,
    paddingHorizontal: Spacing.half,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionCell: {
    minHeight: ROW_MIN_HEIGHT - Spacing.one,
  },
  combinationBlock: {
    alignItems: 'center',
    flexShrink: 0,
  },
  digitSum: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    marginTop: Spacing.half,
  },
  headerText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 0.4,
  },
  dateText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  statusText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  totalColumn: {
    flex: SESSION_COLUMN_FLEX,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalCell: {
    minHeight: ROW_MIN_HEIGHT - Spacing.one,
  },
  totalText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
  },
  pressed: {
    opacity: Interaction.pressedOpacity,
  },
});
