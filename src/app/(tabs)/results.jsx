import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';

import { ResultsDetailSheet } from '@/components/results/results-detail-sheet';
import { ResultsEditDialog } from '@/components/results/results-edit-dialog';
import { ResultsSumDialog } from '@/components/results/results-sum-dialog';
import {
  ResultsHistoryHeader,
  ResultsHistoryRow,
} from '@/components/results/results-history-row';
import { OptionSheet } from '@/components/settings/option-sheet';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { ThemedText } from '@/components/themed-text';
import {
  BorderRadius,
  BottomTabInset,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useScreenInsets } from '@/hooks/use-screen-insets';
import { useTheme } from '@/hooks/use-theme';
import { cancelResultsRequests, useResultsStore } from '@/store/resultsStore';
import {
  dismissMatchToast,
  useCollectionMatchStore,
} from '@/store/collectionMatchStore';
import {
  DRAW_SESSIONS,
  formatDateFilterLabel,
  formatMonthLabel,
  getDateWindow,
  groupRecordsStable,
} from '@/utils/results-history';
import { SUM_TARGETS } from '@/utils/results-sum-filter';

const FILTER_ALL = 'all';
const DAY_FILTER_OPTIONS = Array.from({ length: 31 }, (_, index) => index + 1);

/**
 * Results tab: Philippine 3D Lotto draw results from PCSO Lotto API v2.
 * Cached records render immediately; refresh updates them in the background
 * and a failed request keeps everything already on screen.
 */
export default function ResultsScreen() {
  const theme = useTheme();
  const { contentPadding, contentWidth } = useScreenInsets();

  const records = useResultsStore((state) => state.records);
  const drawDates = useResultsStore((state) => state.drawDates);
  const drawMonths = useResultsStore((state) => state.drawMonths);
  const dateFilter = useResultsStore((state) => state.dateFilter);
  const monthFilter = useResultsStore((state) => state.monthFilter);
  const selectedDays = useResultsStore((state) => state.selectedDays);
  const searchQuery = useResultsStore((state) => state.searchQuery);
  const sumFilter = useResultsStore((state) => state.sumFilter);
  const sumHasMore = useResultsStore((state) => state.sumHasMore);
  const matchingIds = useResultsStore((state) => state.matchingIds);
  const isLoaded = useResultsStore((state) => state.isLoaded);
  const isRefreshing = useResultsStore((state) => state.isRefreshing);
  const isLoadingMore = useResultsStore((state) => state.isLoadingMore);
  const hasMore = useResultsStore((state) => state.hasMore);
  const totalCount = useResultsStore((state) => state.totalCount);
  const lastSyncAt = useResultsStore((state) => state.lastSyncAt);
  const error = useResultsStore((state) => state.error);
  const olderError = useResultsStore((state) => state.olderError);
  const emptyOlderPage = useResultsStore((state) => state.emptyOlderPage);
  const matchToast = useCollectionMatchStore((state) => state.toast);
  const load = useResultsStore((state) => state.load);
  const setDateFilter = useResultsStore((state) => state.setDateFilter);
  const setMonthFilter = useResultsStore((state) => state.setMonthFilter);
  const setDayFilter = useResultsStore((state) => state.setDayFilter);
  const setSearchQuery = useResultsStore((state) => state.setSearchQuery);
  const setSumFilter = useResultsStore((state) => state.setSumFilter);
  const clearFilters = useResultsStore((state) => state.clearFilters);
  const refresh = useResultsStore((state) => state.refresh);
  const loadOlder = useResultsStore((state) => state.loadOlder);
  const showMoreLocal = useResultsStore((state) => state.showMoreLocal);
  const applyCorrection = useResultsStore((state) => state.applyCorrection);
  const restoreOriginal = useResultsStore((state) => state.restoreOriginal);

  const dates = drawDates;
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [monthSheetVisible, setMonthSheetVisible] = useState(false);
  const [sumDialogVisible, setSumDialogVisible] = useState(false);
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [correctionError, setCorrectionError] = useState(null);
  const [correctionToast, setCorrectionToast] = useState(null);
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const debouncedSearchQuery = useDebouncedValue(searchDraft, 250);
  const listRef = useRef(null);
  const hasAutoRefreshed = useRef(false);
  const lastAppliedSearchRef = useRef(searchQuery);
  const savingCorrectionRef = useRef(false);

  const hasActiveFilter = Boolean(
    dateFilter !== FILTER_ALL
    || monthFilter !== FILTER_ALL
    || selectedDays.length > 0
    || searchQuery
    || sumFilter
  );
  const isUnfilteredHistory = !hasActiveFilter;
  const isSearching = Boolean(searchQuery);
  const hideDerivedStatus = dateFilter !== FILTER_ALL
    || monthFilter !== FILTER_ALL
    || selectedDays.length > 0;
  const dateWindow = getDateWindow(dates);
  const monthOptions = useMemo(() => [
    { value: FILTER_ALL, label: 'All months' },
    ...drawMonths.map((month) => ({
      value: month,
      label: formatMonthLabel(month),
    })),
  ], [drawMonths]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (debouncedSearchQuery !== searchDraft) return;
    if (debouncedSearchQuery === searchQuery) return;
    lastAppliedSearchRef.current = debouncedSearchQuery;
    setSearchQuery(debouncedSearchQuery);
  }, [debouncedSearchQuery, searchDraft, searchQuery, setSearchQuery]);

  useEffect(() => {
    if (searchQuery === lastAppliedSearchRef.current) return;
    setSearchDraft(searchQuery);
    lastAppliedSearchRef.current = searchQuery;
  }, [searchQuery]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState !== 'active') cancelResultsRequests();
    });
    return () => subscription.remove();
  }, []);

  useFocusEffect(
    useCallback(() => () => {
      cancelResultsRequests();
    }, [])
  );

  // Cached results render first, then one background refresh per screen visit.
  useEffect(() => {
    if (!isLoaded || hasAutoRefreshed.current) return;
    hasAutoRefreshed.current = true;
    refresh();
  }, [isLoaded, refresh]);

  const matchingRecordIds = useMemo(() => new Set(matchingIds ?? []), [matchingIds]);

  // Search keeps every draw in a matching date row so nonmatches can render
  // grey. Date rows with no matching draw are hidden.
  const groupedRows = useMemo(() => groupRecordsStable(records), [records]);
  const visibleRows = useMemo(() => {
    const rows = groupedRows;
    if (!isSearching || sumFilter) return rows;

    return rows.filter((group) => DRAW_SESSIONS.some(
      ({ key }) => {
        const record = group.sessions[key];
        return record && matchingRecordIds.has(record.id);
      }
    ));
  }, [groupedRows, isSearching, matchingRecordIds, sumFilter]);
  const hasLocalMore = sumFilter ? sumHasMore : records.length < totalCount;

  const handleRefresh = useCallback(() => {
    if (isRefreshing) return;
    refresh();
  }, [isRefreshing, refresh]);

  const handleLoadOlderPress = useCallback(() => {
    if (isLoadingMore || isRefreshing) return;
    if (sumFilter) {
      if (sumHasMore) showMoreLocal();
      return;
    }
    if (!isUnfilteredHistory) return;
    if (hasMore) {
      loadOlder();
      return;
    }
    if (hasLocalMore) showMoreLocal();
  }, [
    hasLocalMore,
    hasMore,
    isLoadingMore,
    isRefreshing,
    isUnfilteredHistory,
    loadOlder,
    showMoreLocal,
    sumFilter,
    sumHasMore,
  ]);

  const handleSearchChange = useCallback((value) => {
    setSearchDraft(value);
  }, []);

  // One clear control resets search, month, day and date together from
  // SQLite. No API request runs here.
  const handleClearSearch = useCallback(() => {
    setSearchDraft('');
    lastAppliedSearchRef.current = '';
    clearFilters();
  }, [clearFilters]);

  const handleToggleDay = useCallback((day) => {
    const nextDays = selectedDays.includes(day)
      ? selectedDays.filter((value) => value !== day)
      : [...selectedDays, day].sort((a, b) => a - b);
    setDayFilter(nextDays);
  }, [selectedDays, setDayFilter]);

  const handleScroll = useCallback((event) => {
    const offset = event?.nativeEvent?.contentOffset?.y ?? 0;
    setShowBackToTop(offset > 240);
  }, []);

  const handleBackToTop = useCallback(() => {
    listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
    setShowBackToTop(false);
  }, []);

  const handleEndReached = useCallback(() => {
    if (emptyOlderPage) return;
    handleLoadOlderPress();
  }, [emptyOlderPage, handleLoadOlderPress]);

  const handleOpenEdit = useCallback((record) => {
    setCorrectionError(null);
    setCorrectionToast(null);
    setEditingRecord(record);
  }, []);

  const handleSelectRecord = useCallback((record) => {
    setCorrectionToast(null);
    setSelectedRecord(record);
  }, []);

  const handleCloseDetail = useCallback(() => {
    setCorrectionToast(null);
    setSelectedRecord(null);
  }, []);

  const showCorrectionToast = useCallback((message) => {
    setCorrectionToast({ id: Date.now() + Math.random(), message });
  }, []);

  const dismissCorrectionToast = useCallback(() => {
    setCorrectionToast(null);
  }, []);

  const handleCancelEdit = useCallback(() => {
    if (savingCorrectionRef.current) return;
    setCorrectionError(null);
    setEditingRecord(null);
  }, []);

  const handleSaveCorrection = useCallback(
    async (digits) => {
      if (!editingRecord || savingCorrectionRef.current) return;
      savingCorrectionRef.current = true;
      setIsSavingCorrection(true);
      setCorrectionError(null);
      try {
        const result = await applyCorrection({
          id: editingRecord.id,
          correctedDigits: digits,
        });
        if (!result.success) {
          setCorrectionError(result.error);
          return;
        }
        setEditingRecord(null);
        setSelectedRecord(null);
        showCorrectionToast('Winning combination updated.');
      } finally {
        savingCorrectionRef.current = false;
        setIsSavingCorrection(false);
      }
    },
    [applyCorrection, editingRecord, showCorrectionToast]
  );

  const handleRequestRestore = useCallback(() => {
    if (!editingRecord) return;
    setRestoreTarget(editingRecord);
  }, [editingRecord]);

  const handleConfirmRestore = useCallback(async () => {
    if (!restoreTarget || savingCorrectionRef.current) return;
    savingCorrectionRef.current = true;
    setIsSavingCorrection(true);
    try {
      const result = await restoreOriginal(restoreTarget.id);
      setRestoreTarget(null);
      if (!result.success) {
        setCorrectionError(result.error);
        return;
      }
      setEditingRecord(null);
      setCorrectionError(null);
      setSelectedRecord((current) =>
        current?.id === result.record.id ? result.record : current
      );
      showCorrectionToast('Original combination restored.');
    } finally {
      savingCorrectionRef.current = false;
      setIsSavingCorrection(false);
    }
  }, [restoreOriginal, restoreTarget, showCorrectionToast]);

  const renderItem = useCallback(
    ({ item }) => (
      <ResultsHistoryRow
        group={item}
        width={contentWidth}
        onSelectRecord={handleSelectRecord}
        hideDerivedStatus={hideDerivedStatus}
        matchingRecordIds={matchingRecordIds}
        isSearching={isSearching || sumFilter?.target === SUM_TARGETS.DRAW}
      />
    ),
    [
      contentWidth,
      handleSelectRecord,
      hideDerivedStatus,
      isSearching,
      matchingRecordIds,
      sumFilter,
    ]
  );

  const keyExtractor = useCallback((item) => item.date, []);

  const header = (
    <View style={[styles.header, { width: contentWidth }]}>
      <View>
        <ThemedText type="subtitle">Results</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.subtitle}>
          {lastSyncAt
            ? `Updated ${new Date(lastSyncAt).toLocaleString()}`
            : 'Not updated yet'}
        </ThemedText>
      </View>

      {error && (
        <View
          accessible
          accessibilityRole="alert"
          style={[styles.errorBox, { backgroundColor: theme.backgroundElement }]}>
          <Text style={[styles.errorText, { color: theme.textSecondary }]}>{error}</Text>
        </View>
      )}

      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search results"
          placeholder="e.g. 123,456"
          placeholderTextColor={theme.textSecondary}
          value={searchDraft}
          onChangeText={handleSearchChange}
          // iOS keeps the comma separator available for multi-term searches.
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
          maxLength={60}
          style={[
            styles.searchInput,
            {
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
        />
        {(Boolean(searchDraft) || hasActiveFilter) && (
          <Pressable
            onPress={handleClearSearch}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            style={({ pressed }) => [styles.clearFilter, pressed && styles.pressed]}>
            <AppIcon name="xmark.circle" size="small" tone="primary" />
            <Text style={[styles.clearFilterText, { color: theme.primary }]}>
              Clear search
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.dateFilterBlock}>
        {dates.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterScroll}>
            <Pressable
              key={FILTER_ALL}
              onPress={() => setDateFilter(FILTER_ALL)}
              accessibilityRole="button"
              accessibilityState={{ selected: dateFilter === FILTER_ALL }}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: dateFilter === FILTER_ALL ? theme.primary : theme.backgroundElement,
                  borderColor: theme.buttonBorder ?? (dateFilter === FILTER_ALL ? theme.primary : theme.border),
                },
                pressed && styles.pressed,
              ]}>
              <Text
                style={[
                  styles.filterChipText,
                  {
                    color: dateFilter === FILTER_ALL ? theme.primaryText : theme.text,
                  },
                ]}>
                All dates
              </Text>
            </Pressable>
            {drawMonths.length > 0 && (
              <Pressable
                key="month-filter"
                onPress={() => setMonthSheetVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Choose month"
                style={({ pressed }) => [
                  styles.filterChip,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.buttonBorder ?? theme.border,
                  },
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.filterChipText, { color: theme.text }]}>
                  {`Month: ${monthFilter === FILTER_ALL ? 'All months' : formatMonthLabel(monthFilter)}`}
                </Text>
              </Pressable>
            )}
            {dateWindow.dates.map((date) => {
              const isActive = dateFilter === date;
              return (
                <Pressable
                  key={date}
                  onPress={() => setDateFilter(date)}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter by ${date}`}
                  accessibilityState={{ selected: isActive }}
                  style={({ pressed }) => [
                    styles.filterChip,
                    {
                      backgroundColor: isActive ? theme.primary : theme.backgroundElement,
                      borderColor: theme.buttonBorder ?? (isActive ? theme.primary : theme.border),
                    },
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: isActive ? theme.primaryText : theme.text },
                    ]}>
                    {formatDateFilterLabel(date)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}>
          <Pressable
            onPress={() => setSumDialogVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Choose sum filter"
            accessibilityValue={{
              text: sumFilter
                ? `${sumFilter.target === SUM_TARGETS.DRAW ? 'Individual draw' : 'Daily total'}: ${sumFilter.label}`
                : 'No sum filter',
            }}
            style={({ pressed }) => [
              styles.filterChipCompact,
              {
                backgroundColor: sumFilter ? theme.primary : theme.backgroundElement,
                borderColor: theme.buttonBorder ?? (sumFilter ? theme.primary : theme.border),
              },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.filterChipTextCompact, { color: sumFilter ? theme.primaryText : theme.text }]}>
              {sumFilter ? `${sumFilter.target === SUM_TARGETS.DRAW ? 'Draw sum' : 'Daily total'}: ${sumFilter.label}` : 'Sum filter'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setDayFilter([])}
              accessibilityRole="button"
              accessibilityLabel="All days"
              accessibilityState={{ selected: selectedDays.length === 0 }}
              style={({ pressed }) => [
                styles.filterChipCompact,
                {
                  backgroundColor: selectedDays.length === 0
                    ? theme.primary
                    : theme.backgroundElement,
                  borderColor: theme.buttonBorder ?? (selectedDays.length === 0
                    ? theme.primary
                    : theme.border),
                },
                pressed && styles.pressed,
              ]}>
              <Text
                style={[
                  styles.filterChipTextCompact,
                  {
                    color: selectedDays.length === 0
                      ? theme.primaryText
                      : theme.text,
                  },
                ]}>
                All days
              </Text>
            </Pressable>
            {DAY_FILTER_OPTIONS.map((day) => {
              const isActive = selectedDays.includes(day);
              return (
                <Pressable
                  key={day}
                  onPress={() => handleToggleDay(day)}
                  accessibilityRole="button"
                  accessibilityLabel={`Day ${day}`}
                  accessibilityState={{ selected: isActive }}
                  style={({ pressed }) => [
                    styles.filterChipCompact,
                    {
                      backgroundColor: isActive ? theme.primary : theme.backgroundElement,
                      borderColor: theme.buttonBorder ?? (isActive ? theme.primary : theme.border),
                    },
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[
                      styles.filterChipTextCompact,
                      { color: isActive ? theme.primaryText : theme.text },
                    ]}>
                    {`Day ${day}`}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>
      </View>

      {visibleRows.length > 0 && <ResultsHistoryHeader width={contentWidth} />}
    </View>
  );

  const footer = (
    <View style={[styles.footer, { width: contentWidth }]}>
      {isLoadingMore && <ActivityIndicator color={theme.primary} />}

      {!isLoadingMore && olderError && (hasMore || hasLocalMore)
        && (isUnfilteredHistory || sumFilter) && (
        <>
          <Text style={[styles.endText, { color: theme.textSecondary }]}>{olderError}</Text>
          <Button
            variant="outline"
            size="sm"
            onPress={handleLoadOlderPress}
            icon="arrow.clockwise">
            Retry
          </Button>
        </>
      )}

      {!isLoadingMore && !olderError && emptyOlderPage && hasMore && isUnfilteredHistory && (
        <>
          <Text style={[styles.endText, { color: theme.textSecondary }]}>
            No new draws in this page. More history is available.
          </Text>
          <Button variant="outline" size="sm" onPress={handleLoadOlderPress}>
            Continue
          </Button>
        </>
      )}

      {!isLoadingMore && !olderError && !emptyOlderPage && !hasMore && hasLocalMore
        && isUnfilteredHistory && (
        <Button variant="outline" size="sm" onPress={handleLoadOlderPress}>
          Show more saved
        </Button>
      )}
      {!isLoadingMore && !olderError && sumFilter && sumHasMore && (
        <Button variant="outline" size="sm" onPress={handleLoadOlderPress}>
          Show more saved
        </Button>
      )}

      {!isLoadingMore && !olderError && !emptyOlderPage && !hasMore && !hasLocalMore
        && records.length > 0 && isUnfilteredHistory && (
        <Text style={[styles.endText, { color: theme.textSecondary }]}>
          End of available history
        </Text>
      )}
    </View>
  );

  const empty = !isLoaded ? (
    <View style={styles.loadingState}>
      <ActivityIndicator color={theme.primary} />
      <ThemedText themeColor="textSecondary">Loading results...</ThemedText>
    </View>
  ) : visibleRows.length === 0 && hasActiveFilter ? (
    <View style={[styles.emptyState, { width: contentWidth }]}>
      <ThemedText themeColor="textSecondary">No draws match this filter.</ThemedText>
      <Button variant="outline" size="sm" onPress={handleClearSearch}>
        Clear search
      </Button>
    </View>
  ) : records.length === 0 && drawDates.length === 0 ? (
    <View style={[styles.emptyState, { width: contentWidth }]}>
      <ThemedText type="smallBold">No results yet</ThemedText>
      <ThemedText themeColor="textSecondary" style={styles.emptyText}>
        {isRefreshing
          ? 'Fetching the latest draws…'
          : 'Draw results will appear here once they load.'}
      </ThemedText>
    </View>
  ) : records.length === 0 ? (
    <View style={[styles.emptyState, { width: contentWidth }]}>
      <ThemedText themeColor="textSecondary">No draws match this date.</ThemedText>
      <Button variant="outline" size="sm" onPress={handleClearSearch}>
        Clear search
      </Button>
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlatList
        ref={listRef}
        data={visibleRows}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={header}
        ListFooterComponent={visibleRows.length > 0 ? footer : null}
        ListEmptyComponent={empty}
        contentContainerStyle={[styles.contentContainer, contentPadding]}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onRefresh={handleRefresh}
        refreshing={isRefreshing}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        initialNumToRender={8}
        windowSize={7}
        removeClippedSubviews
      />

      {showBackToTop && (
        <Pressable
          testID="back-to-top"
          onPress={handleBackToTop}
          accessibilityRole="button"
          accessibilityLabel="Back to top"
          hitSlop={8}
          style={({ pressed }) => [
            styles.backToTop,
            { backgroundColor: theme.primary, borderColor: theme.primary },
            pressed && styles.pressed,
          ]}>
          <AppIcon name="chevron.up" size="small" tone="primaryText" />
          <Text style={[styles.backToTopText, { color: theme.primaryText }]}>Back to top</Text>
        </Pressable>
      )}

      <ResultsDetailSheet
        visible={!!selectedRecord}
        record={selectedRecord}
        onClose={handleCloseDetail}
        onEdit={handleOpenEdit}
        onCopied={showCorrectionToast}
      />

      <ResultsEditDialog
        visible={!!editingRecord}
        record={editingRecord}
        submitting={isSavingCorrection}
        error={correctionError}
        onCancel={handleCancelEdit}
        onSubmit={handleSaveCorrection}
        onRestore={handleRequestRestore}
        onClearError={() => setCorrectionError(null)}
      />

      <ResultsSumDialog
        visible={sumDialogVisible}
        filter={sumFilter}
        onApply={setSumFilter}
        onClose={() => setSumDialogVisible(false)}
      />

      <ConfirmDialog
        visible={!!restoreTarget}
        title="Restore original combination?"
        message={
          restoreTarget
            ? `The manual correction will be removed and the latest API combination ${restoreTarget.originalResult?.join('') ?? ''} will be shown.`
            : ''
        }
        confirmLabel="Restore"
        confirmDisabled={isSavingCorrection}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />

      <OptionSheet
        visible={monthSheetVisible}
        title="Month"
        options={monthOptions}
        value={monthFilter}
        onSelect={setMonthFilter}
        onClose={() => setMonthSheetVisible(false)}
      />

      {correctionToast ? (
        <Toast
          key={correctionToast.id}
          message={correctionToast.message}
          onHide={dismissCorrectionToast}
        />
      ) : matchToast ? (
        <Toast
          key={matchToast.id}
          message={matchToast.message}
          onHide={dismissMatchToast}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  contentContainer: {
    alignItems: 'center',
    flexGrow: 1,
    paddingBottom: Spacing.six,
  },
  header: {
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  subtitle: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
  errorBox: {
    borderRadius: BorderRadius.md,
    padding: Spacing.two,
  },
  errorText: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  searchInput: {
    flex: 1,
    minHeight: 36,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.two,
    fontSize: Typography.size.body,
  },
  filterScroll: {
    gap: Spacing.one,
    paddingRight: Spacing.one,
  },
  filterChip: {
    minHeight: 32,
    paddingHorizontal: Spacing.two,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  filterChipCompact: {
    minHeight: 28,
    paddingHorizontal: Spacing.one,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipTextCompact: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  clearFilter: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.half,
  },
  clearFilterText: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
  },
  dateFilterBlock: {
    gap: Spacing.one,
  },
  footer: {
    paddingVertical: Spacing.three,
    alignItems: 'center',
    gap: Spacing.two,
  },
  endText: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.six,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.six,
    paddingHorizontal: Spacing.three,
  },
  emptyText: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    textAlign: 'center',
  },
  backToTop: {
    position: 'absolute',
    right: Spacing.three,
    // 20px into the tab area.
    bottom: BottomTabInset - Spacing.three - Spacing.one,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.one,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
    elevation: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  backToTopText: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
  },
  pressed: {
    opacity: 0.7,
  },
});
