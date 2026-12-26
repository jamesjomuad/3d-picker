import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';

import { ResultsDetailSheet } from '@/components/results/results-detail-sheet';
import { ResultsEditDialog } from '@/components/results/results-edit-dialog';
import { ResultsFilterSheet } from '@/components/results/results-filter-sheet';
import { ResultsManualEntrySheet } from '@/components/results/results-manual-entry-sheet';
import {
  ResultsHistoryHeader,
  ResultsHistoryRow,
} from '@/components/results/results-history-row';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { ThemedText } from '@/components/themed-text';
import {
  BorderRadius,
  BottomTabInset,
  Interaction,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useScreenInsets } from '@/hooks/use-screen-insets';
import { useTheme } from '@/hooks/use-theme';
import { cancelResultsRequests, useResultsStore } from '@/store/resultsStore';
import {
  dismissMatchToast,
  useCollectionMatchStore,
} from '@/store/collectionMatchStore';
import {
  getDateWindow,
  groupRecordsStable,
} from '@/utils/results-history';
import {
  classifyLoadedResults,
  parseResultsHighlightSearch,
} from '@/utils/results-highlight-search';
import { SUM_TARGETS } from '@/utils/results-sum-filter';
import {
  matchesCombinationTypes,
} from '@/utils/results-combination-type';

const FILTER_ALL = 'all';

/**
 * Results tab: Philippine 3D Lotto draw results from the Results webhook.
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
  const sumFilter = useResultsStore((state) => state.sumFilter);
  const combinationTypes = useResultsStore((state) => state.combinationTypes);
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
  const applyFilters = useResultsStore((state) => state.applyFilters);
  const clearFilters = useResultsStore((state) => state.clearFilters);
  const refresh = useResultsStore((state) => state.refresh);
  const loadOlder = useResultsStore((state) => state.loadOlder);
  const showMoreLocal = useResultsStore((state) => state.showMoreLocal);
  const applyCorrection = useResultsStore((state) => state.applyCorrection);
  const restoreOriginal = useResultsStore((state) => state.restoreOriginal);
  const addManualResult = useResultsStore((state) => state.addManualResult);
  const updateManualResult = useResultsStore((state) => state.updateManualResult);
  const deleteManualResult = useResultsStore((state) => state.deleteManualResult);

  const dates = drawDates;
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [filterDraftVersion, setFilterDraftVersion] = useState(0);
  const [searchDraft, setSearchDraft] = useState('');
  const [showMatchingDatesOnly, setShowMatchingDatesOnly] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [correctionError, setCorrectionError] = useState(null);
  const [correctionToast, setCorrectionToast] = useState(null);
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);
  const [manualEntryVisible, setManualEntryVisible] = useState(false);
  const [manualEditingRecord, setManualEditingRecord] = useState(null);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [manualToast, setManualToast] = useState(null);
  const [manualDeleteTarget, setManualDeleteTarget] = useState(null);
  const [isDeletingManual, setIsDeletingManual] = useState(false);
  const listRef = useRef(null);
  const hasAutoRefreshed = useRef(false);
  const savingCorrectionRef = useRef(false);
  const savingManualRef = useRef(false);
  const deletingManualRef = useRef(false);
  const suppressAutomaticPaging = useRef(false);

  const hasActiveFilter = Boolean(
    dateFilter !== FILTER_ALL
    || monthFilter !== FILTER_ALL
    || selectedDays.length > 0
    || sumFilter
    || combinationTypes.length > 0
  );
  const isUnfilteredHistory = !hasActiveFilter;
  const hideDerivedStatus = dateFilter !== FILTER_ALL
    || monthFilter !== FILTER_ALL
    || selectedDays.length > 0;
  const dateWindow = getDateWindow(dates);
  const activeFilterCount = Number(dateFilter !== FILTER_ALL)
    + Number(monthFilter !== FILTER_ALL)
    + Number(selectedDays.length > 0)
    + Number(Boolean(sumFilter))
    + combinationTypes.length;

  useEffect(() => {
    load();
  }, [load]);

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
  const parsedSearch = useMemo(
    () => parseResultsHighlightSearch(searchDraft),
    [searchDraft]
  );
  const hasSearchTerms = parsedSearch.validTerms.length > 0;
  const hasCombinationFilter = combinationTypes.length > 0;
  const isMatchingDatesOnly = (hasSearchTerms || hasCombinationFilter) && showMatchingDatesOnly;
  const searchValidationMessage = parsedSearch.invalidTerms.length
    ? 'Use 1 or 2 digits, three digits, or a three-character pattern using - (for example: 27, 123, 6--).'
    : null;
  const searchMatchTypes = useMemo(
    () => classifyLoadedResults(records, parsedSearch),
    [records, parsedSearch]
  );
  const groupedRows = useMemo(() => groupRecordsStable(records), [records]);
  const visibleRows = useMemo(() => {
    if (!isMatchingDatesOnly) return groupedRows;

    return groupedRows.filter((group) =>
      Object.values(group.sessions).some((record) => {
        if (!record) return false;
        if (hasSearchTerms && !searchMatchTypes.has(record.id)) return false;
        if (sumFilter?.target === SUM_TARGETS.DRAW
          && !matchingRecordIds.has(record.id)) return false;
        if (hasCombinationFilter
          && !matchesCombinationTypes(record.result, combinationTypes)) return false;
        return true;
      })
    );
  }, [
    groupedRows,
    isMatchingDatesOnly,
    hasSearchTerms,
    searchMatchTypes,
    sumFilter,
    matchingRecordIds,
    hasCombinationFilter,
    combinationTypes,
  ]);
  const hasLocalMore = sumFilter ? sumHasMore : records.length < totalCount;

  const handleRefresh = useCallback(() => {
    refresh({ force: true });
  }, [refresh]);

  const handleLoadOlderPress = useCallback(() => {
    if (isLoadingMore || isRefreshing) return;
    if (sumFilter) {
      if (sumHasMore) showMoreLocal();
      return;
    }
    if (monthFilter !== FILTER_ALL) {
      if (hasLocalMore) showMoreLocal();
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
    monthFilter,
    showMoreLocal,
    sumFilter,
    sumHasMore,
  ]);

  const handleSearchChange = useCallback((value) => {
    setSearchDraft(value);
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchDraft('');
    if (combinationTypes.length === 0) setShowMatchingDatesOnly(false);
  }, [combinationTypes.length]);

  useEffect(() => {
    if (!hasSearchTerms && combinationTypes.length === 0) {
      setShowMatchingDatesOnly(false);
    }
  }, [hasSearchTerms, combinationTypes.length]);

  const handleToggleMatchingDates = useCallback(() => {
    if (!hasSearchTerms && combinationTypes.length === 0) return;
    suppressAutomaticPaging.current = true;
    setShowMatchingDatesOnly((current) => !current);
  }, [hasSearchTerms, combinationTypes.length]);

  const handleApplyFilters = useCallback((filters) => {
    const unchanged = filters.dateFilter === dateFilter
      && JSON.stringify(filters.monthFilter) === JSON.stringify(monthFilter)
      && JSON.stringify(filters.selectedDays) === JSON.stringify(selectedDays)
      && JSON.stringify(filters.sumFilter) === JSON.stringify(sumFilter)
      && JSON.stringify(filters.combinationTypes) === JSON.stringify(combinationTypes);
    if (unchanged) return;
    suppressAutomaticPaging.current = true;
    applyFilters(filters);
  }, [applyFilters, dateFilter, monthFilter, selectedDays, sumFilter, combinationTypes]);

  const handleClearFilters = useCallback(() => {
    suppressAutomaticPaging.current = true;
    setSearchDraft('');
    setShowMatchingDatesOnly(false);
    setFilterDraftVersion((version) => version + 1);
    clearFilters();
  }, [clearFilters]);

  const handleScroll = useCallback((event) => {
    const offset = event?.nativeEvent?.contentOffset?.y ?? 0;
    setShowBackToTop(offset > 240);
  }, []);

  const handleBackToTop = useCallback(() => {
    listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
    setShowBackToTop(false);
  }, []);

  const handleEndReached = useCallback(() => {
    if (emptyOlderPage || olderError || suppressAutomaticPaging.current) return;
    handleLoadOlderPress();
  }, [emptyOlderPage, olderError, handleLoadOlderPress]);

  const handleOpenEdit = useCallback((record) => {
    setCorrectionError(null);
    setCorrectionToast(null);
    setEditingRecord(record);
  }, []);

  const handleOpenManualEntry = useCallback(() => {
    setManualEditingRecord(null);
    setManualToast(null);
    setManualEntryVisible(true);
  }, []);

  const handleOpenManualEdit = useCallback((record) => {
    setManualEditingRecord(record);
    setManualToast(null);
    setManualEntryVisible(true);
  }, []);

  const handleOpenRecordEdit = useCallback((record) => {
    if (record?.isManuallyEntered) {
      handleOpenManualEdit(record);
      return;
    }
    handleOpenEdit(record);
  }, [handleOpenEdit, handleOpenManualEdit]);

  const handleCloseManualEntry = useCallback(() => {
    if (savingManualRef.current) return;
    setManualEntryVisible(false);
    setManualEditingRecord(null);
  }, []);

  const handleSaveManual = useCallback(async (input) => {
    if (savingManualRef.current) return { success: false };
    savingManualRef.current = true;
    setIsSavingManual(true);
    try {
      const outcome = manualEditingRecord
        ? await updateManualResult({ id: manualEditingRecord.id, ...input })
        : await addManualResult(input);
      if (!outcome.success) return outcome;

      setManualEntryVisible(false);
      setManualEditingRecord(null);
      if (manualEditingRecord) setSelectedRecord(outcome.record);
      setManualToast({
        id: Date.now() + Math.random(),
        message: manualEditingRecord
          ? 'Manual result updated.'
          : 'Result added successfully.',
      });
      return outcome;
    } finally {
      savingManualRef.current = false;
      setIsSavingManual(false);
    }
  }, [addManualResult, manualEditingRecord, updateManualResult]);

  const handleOpenExistingResult = useCallback((record) => {
    if (record?.isManuallyEntered) {
      handleOpenManualEdit(record);
      return;
    }
    setManualEntryVisible(false);
    setManualEditingRecord(null);
    handleOpenEdit(record);
  }, [handleOpenEdit, handleOpenManualEdit]);

  const handleRequestDeleteManual = useCallback((record) => {
    setManualDeleteTarget(record);
  }, []);

  const handleConfirmDeleteManual = useCallback(async () => {
    if (!manualDeleteTarget || deletingManualRef.current) return;
    deletingManualRef.current = true;
    setIsDeletingManual(true);
    try {
      const outcome = await deleteManualResult(manualDeleteTarget.id);
      if (!outcome.success) {
        setManualToast({ id: Date.now() + Math.random(), message: outcome.error });
        setManualDeleteTarget(null);
        return;
      }
      setManualDeleteTarget(null);
      setSelectedRecord(null);
      setManualToast({
        id: Date.now() + Math.random(),
        message: 'Manual result deleted.',
      });
    } finally {
      deletingManualRef.current = false;
      setIsDeletingManual(false);
    }
  }, [deleteManualResult, manualDeleteTarget]);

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
        searchMatchTypes={searchMatchTypes}
        isSearching={hasSearchTerms}
        isDrawSumFilter={sumFilter?.target === SUM_TARGETS.DRAW}
        combinationTypes={combinationTypes}
      />
    ),
    [
      contentWidth,
      handleSelectRecord,
      hideDerivedStatus,
      hasSearchTerms,
      matchingRecordIds,
      searchMatchTypes,
      sumFilter,
      combinationTypes,
    ]
  );

  const keyExtractor = useCallback((item) => item.date, []);

  const header = (
    <View style={[styles.header, { width: contentWidth, backgroundColor: theme.background }]}>
      <View style={styles.titleRow}>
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

      {visibleRows.length > 0 && <ResultsHistoryHeader width={contentWidth} />}
    </View>
  );

  const footer = (
    <View style={[styles.footer, { width: contentWidth }]}>
      {isLoadingMore && <ActivityIndicator color={theme.primary} />}

      {!isLoadingMore && olderError && (hasMore || hasLocalMore)
        && (isUnfilteredHistory || sumFilter || monthFilter !== FILTER_ALL) && (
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
      {!isLoadingMore && !olderError && !sumFilter && monthFilter !== FILTER_ALL && hasLocalMore && (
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
      <Button variant="outline" size="sm" onPress={() => setFilterSheetVisible(true)}>
        Edit filters
      </Button>
    </View>
  ) : visibleRows.length === 0 && isMatchingDatesOnly ? (
    <View style={[styles.emptyState, { width: contentWidth }]}>
      <ThemedText themeColor="textSecondary">No dates contain matching results.</ThemedText>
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
      <Button variant="outline" size="sm" onPress={() => setFilterSheetVisible(true)}>
        Edit filters
      </Button>
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.toolbarContainer, { paddingTop: contentPadding.paddingTop, paddingLeft: contentPadding.paddingLeft, paddingRight: contentPadding.paddingRight }]}>
        <View style={[styles.searchRow, { width: contentWidth }]}>
          <View style={[styles.searchField, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
            <AppIcon name="magnifyingglass" size="small" tone="textSecondary" />
            <TextInput
              accessibilityLabel="Search results"
              placeholder="Search combinations..."
              placeholderTextColor={theme.textSecondary}
              value={searchDraft}
              onChangeText={handleSearchChange}
              keyboardType="numeric"
              maxLength={60}
              accessibilityHint={searchValidationMessage ?? 'Enter 1 or 2 digits for Contains, three digits for Exact and Rambol, or a three-character pattern using -.'}
              style={[styles.searchInput, { color: theme.text }]}
            />
            {Boolean(searchDraft) && (
              <Pressable onPress={handleClearSearch} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.searchClear}>
                <AppIcon name="xmark.circle" size="small" tone="textSecondary" />
              </Pressable>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isMatchingDatesOnly
              ? 'Show all dates'
              : 'Show dates with matches only'}
            accessibilityHint="When enabled, dates without a match are removed. Other draws on matching dates remain visible."
            accessibilityState={{
              checked: isMatchingDatesOnly,
              disabled: !hasSearchTerms && !hasCombinationFilter,
            }}
            disabled={!hasSearchTerms && !hasCombinationFilter}
            onPress={handleToggleMatchingDates}
            style={({ pressed }) => [
              styles.searchToggle,
              {
                backgroundColor: isMatchingDatesOnly
                  ? theme.backgroundSelected
                  : theme.backgroundElement,
                borderColor: isMatchingDatesOnly ? theme.primary : theme.border,
                opacity: !hasSearchTerms && !hasCombinationFilter ? Interaction.disabledOpacity : 1,
              },
              pressed && (hasSearchTerms || hasCombinationFilter) && styles.pressed,
            ]}>
            <AppIcon
              name={isMatchingDatesOnly ? 'eye.slash' : 'eye'}
              size="small"
              tone={isMatchingDatesOnly ? 'primary' : 'textSecondary'}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open filters"
            accessibilityValue={{ text: `${activeFilterCount} active filters` }}
            onPress={() => setFilterSheetVisible(true)}
            style={({ pressed }) => [styles.filterButton, {
              backgroundColor: activeFilterCount ? theme.backgroundSelected : theme.backgroundElement,
              borderColor: theme.buttonBorder ?? (activeFilterCount ? theme.primary : theme.border),
            }, pressed && styles.pressed]}>
            <AppIcon name="slider.horizontal.3" size="small" tone={activeFilterCount ? 'primary' : 'text'} />
            <Text style={[styles.filterButtonText, { color: theme.text }]}>Filter</Text>
            {activeFilterCount > 0 && <Text style={[styles.badge, { color: theme.text, borderColor: theme.primary }]}>{activeFilterCount}</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add Result"
            onPress={handleOpenManualEntry}
            style={({ pressed }) => [
              styles.addResultButton,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.buttonBorder ?? theme.border,
              },
              pressed && styles.pressed,
            ]}>
            <AppIcon name="plus" size="small" tone="primary" />
          </Pressable>
          {activeFilterCount > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear filters"
              onPress={handleClearFilters}
              style={({ pressed }) => [styles.filterButton, {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.buttonBorder ?? theme.border,
              }, pressed && styles.pressed]}>
              <Text style={[styles.filterButtonText, { color: theme.text }]}>Clear</Text>
            </Pressable>
          )}
        </View>
        {searchValidationMessage && (
          <Text
            accessibilityRole="alert"
            style={[styles.searchValidation, { color: theme.destructive }]}>
            {searchValidationMessage}
          </Text>
        )}
      </View>
      <FlatList
        ref={listRef}
        data={visibleRows}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        ListHeaderComponent={header}
        stickyHeaderIndices={[0]}
        ListFooterComponent={records.length > 0 ? footer : null}
        ListEmptyComponent={empty}
        contentContainerStyle={[styles.contentContainer, contentPadding, { paddingTop: Spacing.two }]}
        onScroll={handleScroll}
        onScrollBeginDrag={() => { suppressAutomaticPaging.current = false; }}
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
        onEdit={handleOpenRecordEdit}
        onDeleteManual={handleRequestDeleteManual}
        onCopied={showCorrectionToast}
      />

      <ResultsManualEntrySheet
        visible={manualEntryVisible}
        record={manualEditingRecord}
        submitting={isSavingManual}
        onClose={handleCloseManualEntry}
        onSave={handleSaveManual}
        onOpenExisting={handleOpenExistingResult}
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

      <ResultsFilterSheet
        key={filterDraftVersion}
        visible={filterSheetVisible}
        onClose={() => setFilterSheetVisible(false)}
        onApply={handleApplyFilters}
        monthFilter={monthFilter}
        selectedDays={selectedDays}
        dateFilter={dateFilter}
        sumFilter={sumFilter}
        combinationTypes={combinationTypes}
        months={drawMonths}
        dates={dateWindow.dates}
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

      <ConfirmDialog
        visible={!!manualDeleteTarget}
        title="Delete manual result?"
        message={
          manualDeleteTarget
            ? `Remove the ${manualDeleteTarget.slot} result for ${manualDeleteTarget.drawDate}?`
            : ''
        }
        confirmLabel={isDeletingManual ? 'Deleting…' : 'Delete'}
        confirmVariant="destructive"
        confirmDisabled={isDeletingManual}
        onConfirm={handleConfirmDeleteManual}
        onCancel={() => {
          if (!deletingManualRef.current) setManualDeleteTarget(null);
        }}
      />

      {manualToast ? (
        <Toast
          key={manualToast.id}
          message={manualToast.message}
          onHide={() => setManualToast(null)}
        />
      ) : correctionToast ? (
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
    paddingBottom: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: Spacing.two,
  },
  subtitle: {
    marginLeft: 'auto',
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
  toolbarContainer: {
    alignItems: 'center',
    paddingBottom: Spacing.two,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  searchField: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.md,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: Spacing.one,
    fontSize: Typography.size.body,
  },
  searchValidation: {
    width: '100%',
    paddingTop: Spacing.one,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  searchClear: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchToggle: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  filterButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  filterButtonText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  addResultButton: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  badge: {
    minWidth: 20,
    textAlign: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.bold,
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
