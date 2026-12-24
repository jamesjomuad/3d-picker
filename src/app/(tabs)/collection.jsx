import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Share, StyleSheet, View } from 'react-native';
import DraggableFlatList from 'react-native-draggable-flatlist';

import { BasketEntrySheet } from '@/components/basket/basket-entry-sheet';
import { CollectionEmptyState } from '@/components/basket/collection-empty-state';
import { CollectionFindReplaceDialog } from '@/components/basket/collection-find-replace-dialog';
import { CollectionGroupCard } from '@/components/basket/collection-group-card';
import { CollectionImportModal } from '@/components/basket/collection-import-modal';
import { CollectionMatchDetailsSheet } from '@/components/basket/collection-match-details-sheet';
import { CollectionSearchSuggestion } from '@/components/basket/collection-search-suggestion';
import { CollectionToolbar } from '@/components/basket/collection-toolbar';
import { ThemedText } from '@/components/themed-text';
import {
  CombinationFormDialog,
  ManualCombinationDialog,
} from '@/components/basket/manual-combination-dialog';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { closeAllSwipeActions } from '@/components/ui/swipe-action-row';
import { Spacing } from '@/constants/theme';
import { TagSelectionModal } from '@/features/tags/components/tag-selection-modal';
import { Taggable } from '@/features/tags';
import { EMPTY_TAGS, useTagStore } from '@/features/tags/store/tagStore';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useScreenInsets } from '@/hooks/use-screen-insets';
import { useTheme } from '@/hooks/use-theme';
import { logCollectionTagChanges } from '@/services/activity-log/collection-activity-log';
import { useBasketStore } from '@/store/basketStore';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { useContextualSheetStore } from '@/store/contextualSheetStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePendingSearchStore } from '@/store/pendingSearchStore';
import { buildBasketCopyText, buildBasketShareText, buildSelectedBasketShareText } from '@/utils/basket-format';
import { groupBasketEntries } from '@/utils/basket-grouping';
import {
  flattenBasketSections,
  orderBasketEntries,
} from '@/utils/basket-ordering';
import { normalizeCollectionSearchQuery } from '@/utils/basket-search';
import { areAllVisibleSelected } from '@/utils/basket-selection';
import { searchCombinations } from '@/utils/combination-search';
import { buildCollectionResultsIndex, sortCollectionEntries } from '@/utils/collection-results';
import { getDigitSum } from '@/utils/digit-sum';
import { parseCombinationDigits } from '@/utils/manual-combination';
import { assignResultColors, buildSearchHighlights } from '@/utils/search-highlight-utils';

const COPY_FEEDBACK_MS = 1600;
const groupingCache = new WeakMap();

function getCachedSections(entries, now) {
  const dayKey = now.toDateString();
  const cached = groupingCache.get(entries);
  if (cached?.dayKey === dayKey) return cached.sections;

  const sections = groupBasketEntries(entries, now);
  groupingCache.set(entries, { dayKey, sections });
  return sections;
}

/**
 * Collection tab — the Selection Basket
 *
 * The dedicated collection view for picks saved from Fun Pick or entered by
 * hand. Picks sit in permanently expanded groups by the local date they were
 * added, newest date first and newest pick first inside a day. A fixed search
 * field searches the loaded Zustand dataset by exact digit multiset, while
 * the All/Favorites/Trash tabs choose which saved entries are displayed.
 *
 * Removing a pick moves it to Trash instead of deleting it. Trash keeps the
 * original saved date, coordinates, favorite state and match metadata until
 * the user restores the pick or deletes it permanently. Active tabs never
 * include trashed rows, and only Trash can permanently delete.
 *
 * Collection actions read and write the basket store; match summaries and
 * indicators reflect persisted matches from the Results workflow.
 * Sharing, searching, clearing and switching tabs never touch Fun Pick's
 * generation, search or tab state.
 *
 * The list virtualises rows while keeping date groups expanded. Drag ordering
 * is stored separately from Collection records and never changes saved data.
 *
 * Tapping a row opens its detail sheet; the sheet's Plot action and embedded
 * board preview add the pick's digits to the Picker search, just like Results.
 * The preview shows matching paths on the active board.
 *
 * Browse mode also offers a deliberate left swipe on a row to reveal Edit and
 * Remove, or Restore and Delete in Trash. Select mode replaces that gesture
 * with a checkbox and keeps its temporary entry IDs outside the persisted
 * basket. The first checked pick opens a contextual action sheet whose count
 * stays live. Select All / Deselect All limits itself to the currently
 * displayed results; hidden picks are never changed.
 */
export default function CollectionScreen() {
  const theme = useTheme();
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { contentPadding, contentWidth } = useScreenInsets();

  const collectionEntries = useBasketStore((state) => state.entries);
  const activeEntries = useBasketStore((state) => state.activeEntries);
  const trashedEntries = useBasketStore((state) => state.trashedEntries);
  const selectableEntries = useBasketStore((state) =>
    state.collectionTab === 'trash'
      ? state.trashedEntries
      : state.collectionTab === 'favorites'
        ? state.favoriteEntries
        : state.activeEntries
  );
  const isLoaded = useBasketStore((state) => state.isLoaded);
  const snapshotVersion = useBasketStore((state) => state.snapshotVersion);
  const isLoading = useBasketStore((state) => state.isLoading);
  const loadError = useBasketStore((state) => state.loadError);
  const collectionTab = useBasketStore((state) => state.collectionTab);
  const query = useBasketStore((state) => state.query);
  const totalCount = useBasketStore((state) => state.totalCount);
  const favoriteCount = useBasketStore((state) => state.favoriteCount);
  const trashCount = useBasketStore((state) => state.trashCount);
  const sortBy = useBasketStore((state) => state.sortBy);
  const orderByGroup = useBasketStore((state) => state.orderByGroup);
  const load = useBasketStore((state) => state.load);
  const reload = useBasketStore((state) => state.reload);
  const getAllEntries = useBasketStore((state) => state.getAllEntries);
  const setCollectionTab = useBasketStore((state) => state.setCollectionTab);
  const setQuery = useBasketStore((state) => state.setQuery);
  const setSortBy = useBasketStore((state) => state.setSortBy);
  const reorderVisibleEntries = useBasketStore((state) => state.reorderVisibleEntries);
  const remove = useBasketStore((state) => state.remove);
  const removeMany = useBasketStore((state) => state.removeMany);
  const moveToToday = useBasketStore((state) => state.moveToToday);
  const toggleFavorite = useBasketStore((state) => state.toggleFavorite);
  const clear = useBasketStore((state) => state.clear);
  const add = useBasketStore((state) => state.add);
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const edit = useBasketStore((state) => state.edit);
  const restore = useBasketStore((state) => state.restore);
  const restoreMany = useBasketStore((state) => state.restoreMany);
  const deletePermanently = useBasketStore((state) => state.deletePermanently);
  const deleteManyPermanently = useBasketStore((state) => state.deleteManyPermanently);
  const emptyTrash = useBasketStore((state) => state.emptyTrash);
  const tags = useTagStore((state) => state.tags);
  const selectedTagIds = useTagStore((state) => state.selectedFilterIds);
  const loadTags = useTagStore((state) => state.load);
  const reloadTags = useTagStore((state) => state.reloadTags);
  const setEntityTags = useTagStore((state) => state.setEntityTags);
  const setEntitiesTags = useTagStore((state) => state.setEntitiesTags);
  const assignmentVersion = useTagStore((state) => state.assignmentVersion);
  const toggleFilterTag = useTagStore((state) => state.toggleFilterTag);
  const clearFilterTags = useTagStore((state) => state.clearFilterTags);

  const boards = useLibraryStore((state) => state.boards);
  const activeBoardId = useLibraryStore((state) => state.activeBoardId);
  const loadLibrary = useLibraryStore((state) => state.loadLibrary);
  const activeBoard =
    boards.find((board) => board.id === activeBoardId) || boards[0] || null;

  const [showClearDialog, setShowClearDialog] = useState(false);
  const [showEmptyTrashDialog, setShowEmptyTrashDialog] = useState(false);
  const [pendingRemoveId, setPendingRemoveId] = useState(null);
  const [pendingPermanentDeleteId, setPendingPermanentDeleteId] = useState(null);
  // Stable entry IDs keep the sheet attached to its row when the Collection
  // tab or search changes while the sheet is open.
  const [selectedId, setSelectedId] = useState(null);
  const [matchedOnly, setMatchedOnly] = useState(false);
  const [selectedSums, setSelectedSums] = useState([]);
  const [matchDetailsDigits, setMatchDetailsDigits] = useState(null);
  const [showBulkRemoveDialog, setShowBulkRemoveDialog] = useState(false);
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [pendingMoveIds, setPendingMoveIds] = useState(null);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showTagSelector, setShowTagSelector] = useState(false);
  const [tagSelectionMode, setTagSelectionMode] = useState('single');
  const [bulkTagEntityIds, setBulkTagEntityIds] = useState([]);
  const [tagFilterEntityIds, setTagFilterEntityIds] = useState(null);
  const [isClearingTagFilter, setIsClearingTagFilter] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [manualError, setManualError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState(null);
  const [rawSearchQuery, setRawSearchQuery] = useState(query);
  const searchInput = normalizeCollectionSearchQuery(rawSearchQuery) === query
    ? rawSearchQuery
    : query;
  const [toast, setToast] = useState(null);
  const [copyStatus, setCopyStatus] = useState('idle');
  const submittingManualRef = useRef(false);
  const submittingEditRef = useRef(false);
  const sharingSelectedRef = useRef(false);
  const copyingSelectedRef = useRef(false);
  const movingRef = useRef(false);
  const copyFeedbackTimerRef = useRef(null);
  const listRef = useRef(null);
  const activeCollectionTabRef = useRef(collectionTab);
  const scrollOffsetRef = useRef(0);
  const scrollOffsetsByCollectionTabRef = useRef({ all: 0, favorites: 0, trash: 0 });
  const pendingScrollRestoreRef = useRef(null);
  const clearTagFrameRef = useRef(null);

  const tagFilterKey = selectedTagIds.join('\u0000');
  const { matchesByDigits, summary: collectionSummary } = useMemo(
    () => buildCollectionResultsIndex(activeEntries),
    [activeEntries]
  );
  const allCollectionEntries = useMemo(
    () => [...activeEntries, ...trashedEntries],
    [activeEntries, trashedEntries]
  );
  const digitSumsByEntryId = useMemo(
    () => new Map(allCollectionEntries.map((entry) => [entry.id, getDigitSum(entry.digits)])),
    [allCollectionEntries]
  );
  const effectiveSort = collectionTab === 'trash' ? 'default' : sortBy;
  const sortedCollectionEntries = useMemo(() => {
    if (effectiveSort === 'manual') {
      return orderBasketEntries(collectionEntries, orderByGroup);
    }
    return sortCollectionEntries(collectionEntries, matchesByDigits, effectiveSort);
  }, [collectionEntries, effectiveSort, matchesByDigits, orderByGroup]);
  const entries = useMemo(() => {
    if (collectionTab === 'trash' || selectedTagIds.length === 0) return sortedCollectionEntries;
    if (tagFilterEntityIds?.key !== tagFilterKey) return [];
    return sortedCollectionEntries.filter((entry) => tagFilterEntityIds.ids.has(entry.id));
  }, [collectionTab, selectedTagIds.length, sortedCollectionEntries, tagFilterEntityIds, tagFilterKey]);
  const sumFilteredEntries = useMemo(
    () => selectedSums.length === 0
      ? entries
      : entries.filter((entry) => selectedSums.includes(digitSumsByEntryId.get(entry.id))),
    [digitSumsByEntryId, entries, selectedSums]
  );
  const visibleEntries = useMemo(
    () => (matchedOnly && collectionTab !== 'trash'
      ? sumFilteredEntries.filter((entry) => matchesByDigits.get(entry.digits)?.isMatched)
      : sumFilteredEntries),
    [collectionTab, matchedOnly, matchesByDigits, sumFilteredEntries]
  );
  const collectionEntityIds = useMemo(
    () => [...activeEntries, ...trashedEntries].map((entry) => entry.id),
    [activeEntries, trashedEntries]
  );
  const groupedSections = getCachedSections(visibleEntries, new Date());
  const sections = useMemo(
    () => flattenBasketSections(groupedSections),
    [groupedSections]
  );
  const visibleIds = useMemo(() => visibleEntries.map((entry) => entry.id), [visibleEntries]);
  const selectableIds = useMemo(
    () => selectableEntries.map((entry) => entry.id),
    [selectableEntries]
  );
  // Subscribe to primitives only. A checkbox toggle changes row subscriptions,
  // not the grouped list data or every row's props.
  const selectionMode = useCollectionSelectionStore((state) => state.selectionMode);
  const selectedCount = useCollectionSelectionStore((state) => state.selectedIds.size);
  const allVisibleSelected = useCollectionSelectionStore((state) =>
    areAllVisibleSelected(state.selectedIds, visibleIds)
  );
  const showContextualSheet = useContextualSheetStore((state) => state.showContextualSheet);
  const hideContextualSheet = useContextualSheetStore((state) => state.hideContextualSheet);
  const requestDismissContextualSheet = useContextualSheetStore(
    (state) => state.requestDismiss
  );

  const selectedEntry = useMemo(
    () => visibleEntries.find((entry) => entry.id === selectedId) ?? null,
    [selectedId, visibleEntries]
  );
  const matchDetails = matchDetailsDigits ? matchesByDigits.get(matchDetailsDigits) : null;
  useEffect(() => {
    if (collectionTab === 'trash' || !matchDetails?.isMatched) setMatchDetailsDigits(null);
  }, [collectionTab, matchDetails]);
  const selectedEntryTags = useTagStore(
    (state) => (selectedId ? state.assignments[selectedId] ?? EMPTY_TAGS : EMPTY_TAGS)
  );
  const editingEntry = useMemo(
    () => entries.find((entry) => entry.id === editingId) ?? null,
    [entries, editingId]
  );
  const pendingRemoveEntry = useMemo(
    () => entries.find((entry) => entry.id === pendingRemoveId) ?? null,
    [entries, pendingRemoveId]
  );
  const pendingPermanentDeleteEntry = useMemo(
    () => entries.find((entry) => entry.id === pendingPermanentDeleteId) ?? null,
    [entries, pendingPermanentDeleteId]
  );
  const isTrash = collectionTab === 'trash';
  const activeGrid = activeBoard?.grid;
  const plotPreview = useMemo(() => {
    if (isTrash || !selectedEntry || !activeGrid) return null;
    const results = searchCombinations(activeGrid, selectedEntry.digits);
    const [color] = assignResultColors(1, mode);
    return {
      grid: activeGrid,
      highlights: buildSearchHighlights(results, 0, mode, results.map(() => color)),
      matchCount: results.length,
    };
  }, [activeGrid, isTrash, mode, selectedEntry]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    loadTags(collectionEntityIds, { snapshotVersion }).then((success) => {
      if (!active || success) return;
      const error = useTagStore.getState().loadError;
      Alert.alert(
        'Could not load tags',
        error?.message || 'Please try again.'
      );
    });
    return () => {
      active = false;
    };
  }, [collectionEntityIds, isLoaded, loadTags, snapshotVersion]);

  useEffect(() => {
    let active = true;
    if (collectionTab === 'trash' || selectedTagIds.length === 0) {
      setTagFilterEntityIds(null);
      return () => {
        active = false;
      };
    }

    Taggable.withAnyTags('collection_item', selectedTagIds)
      .then((ids) => {
        if (active) setTagFilterEntityIds({ key: tagFilterKey, ids: new Set(ids) });
      })
      .catch((error) => {
        console.error('Failed to filter Collection by tags:', error);
        if (active) {
          Alert.alert(
            'Could not filter by tags',
            error?.message || 'Please try again.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [activeEntries, assignmentVersion, collectionTab, selectedTagIds, tagFilterKey]);

  useEffect(() => {
    if (!isClearingTagFilter || selectedTagIds.length > 0) return;
    const frame = requestAnimationFrame(() => setIsClearingTagFilter(false));
    return () => cancelAnimationFrame(frame);
  }, [isClearingTagFilter, selectedTagIds.length]);

  useEffect(() => () => {
    if (clearTagFrameRef.current !== null) cancelAnimationFrame(clearTagFrameRef.current);
  }, []);

  useEffect(() => {
    if (pendingScrollRestoreRef.current !== collectionTab) return;
    const offset = scrollOffsetsByCollectionTabRef.current[collectionTab] ?? 0;
    listRef.current?.scrollToOffset({ offset, animated: false });
    scrollOffsetRef.current = offset;
    pendingScrollRestoreRef.current = null;
  }, [collectionTab]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(
    () => () => {
      if (copyFeedbackTimerRef.current) clearTimeout(copyFeedbackTimerRef.current);
    },
    []
  );

  useEffect(() => {
    useCollectionSelectionStore
      .getState()
      .pruneAvailable(selectableIds);
  }, [selectableIds]);

  const closeOpenSwipes = useCallback(() => closeAllSwipeActions(), []);

  const handleListScrollOffset = useCallback((offset) => {
    if (pendingScrollRestoreRef.current !== null || !Number.isFinite(offset)) return;
    scrollOffsetRef.current = offset;
    scrollOffsetsByCollectionTabRef.current[activeCollectionTabRef.current] = offset;
  }, []);

  const showToast = useCallback((message) => setToast({ id: Date.now(), message }), []);
  const hideToast = useCallback(() => setToast(null), []);
  const showMutationError = useCallback(
    (message) => Alert.alert('Collection update failed', message),
    []
  );
  const handleSortChange = useCallback(async (nextSort) => {
    const result = await setSortBy(nextSort);
    if (result?.status !== 'success') {
      showMutationError('The Collection sort preference could not be saved.');
    }
  }, [setSortBy, showMutationError]);

  const handleDragEnd = useCallback(async ({ data, from, to }) => {
    if (from === to || sections[from]?.groupKey !== sections[to]?.groupKey) return;

    const result = await reorderVisibleEntries(
      visibleIds,
      data.map((item) => item.entry.id)
    );
    if (result?.status !== 'success') {
      showMutationError('The Collection order could not be saved. Please try again.');
    }
  }, [reorderVisibleEntries, sections, showMutationError, visibleIds]);

  const handleOpenManual = useCallback(() => {
    closeOpenSwipes();
    setManualError(null);
    setShowAddDialog(true);
  }, [closeOpenSwipes]);

  const handleOpenImport = useCallback(() => {
    closeOpenSwipes();
    setShowImport(true);
  }, [closeOpenSwipes]);

  const handleImported = useCallback((count) => {
    setShowImport(false);
    showToast(`Imported ${count} ${count === 1 ? 'combination' : 'combinations'}`);
  }, [showToast]);

  const handleCancelManual = useCallback(() => {
    if (submittingManualRef.current) return;
    setShowAddDialog(false);
    setManualError(null);
  }, []);

  const handleClearManualError = useCallback(() => setManualError(null), []);

  const handleSubmitManual = useCallback(
    async (candidate) => {
      if (submittingManualRef.current) return;
      submittingManualRef.current = true;
      setIsSavingManual(true);
      setManualError(null);
      try {
        const result = await add(candidate, { activitySource: 'manual' });
        if (result?.status === 'duplicate') {
          const message = `${candidate.digits} is already saved. The existing pick was left unchanged.`;
          setManualError(message);
          Alert.alert('Combination already saved', message);
          return;
        }
        if (result?.status === 'error' || result?.status === 'invalid') {
          setManualError('Could not save the pick. Your entries are still here.');
          return;
        }
        setShowAddDialog(false);
        showToast(`Added ${candidate.digits}`);
      } finally {
        submittingManualRef.current = false;
        setIsSavingManual(false);
      }
    },
    [add, showToast]
  );

  const handleSubmitManualMany = useCallback(
    async (combinations) => {
      if (submittingManualRef.current) return { status: 'busy' };
      submittingManualRef.current = true;
      setIsSavingManual(true);
      setManualError(null);
      try {
        const result = await importCombinations(combinations, {
          activitySource: 'manual',
          activityEvent: 'created',
        });
        if (result?.status !== 'success') {
          const message = result?.status === 'busy'
            ? 'Another Collection update is in progress. Try again.'
            : `Could not add combinations: ${result?.error?.message ?? String(result?.error ?? 'unknown error')}`;
          setManualError(message);
          return result ?? { status: 'error' };
        }

        return result;
      } catch (error) {
        console.error('Failed to add selected Collection combinations:', error);
        setManualError(`Could not add combinations: ${error?.message ?? String(error)}`);
        return { status: 'error', error };
      } finally {
        submittingManualRef.current = false;
        setIsSavingManual(false);
      }
    },
    [importCombinations]
  );

  const handleRequestEdit = useCallback(
    (id) => {
      closeOpenSwipes();
      // The shared editor replaces the detail sheet; two modals never stack.
      setSelectedId(null);
      setEditError(null);
      setEditingId(id);
    },
    [closeOpenSwipes]
  );

  const handleCancelEdit = useCallback(() => {
    if (submittingEditRef.current) return;
    setEditingId(null);
    setEditError(null);
  }, []);

  const handleClearEditError = useCallback(() => setEditError(null), []);

  const handleSubmitEdit = useCallback(
    async (candidate) => {
      if (submittingEditRef.current || editingId === null) return;
      submittingEditRef.current = true;
      setIsSavingEdit(true);
      setEditError(null);
      try {
        const result = await edit(editingId, candidate);
        if (result?.status === 'duplicate') {
          setEditError(`${candidate.digits} is already saved. The existing pick was left unchanged.`);
          return;
        }
        if (
          result?.status === 'error' ||
          result?.status === 'invalid' ||
          result?.status === 'missing'
        ) {
          setEditError('Could not update the pick. Your changes are still here.');
          return;
        }
        setEditingId(null);
        showToast(`Updated ${candidate.digits}`);
      } finally {
        submittingEditRef.current = false;
        setIsSavingEdit(false);
      }
    },
    [edit, editingId, showToast]
  );

  const handleShare = async () => {
    if (totalCount === 0) return;
    closeOpenSwipes();
    try {
      const allEntries = await getAllEntries();
      if (!allEntries || allEntries.length === 0) return;
      await Share.share({
        title: '3D Picker – Selection Basket',
        message: buildBasketShareText(allEntries),
      });
    } catch (error) {
      // The Android sheet can reject when dismissed; the collection is
      // intact either way, and sharing never clears or modifies it.
      console.warn('Share dismissed or failed:', error);
    }
  };

  // Zustand actions are stable, so these handlers stay referentially stable
  // and memoised rows only re-render when their own entry changes.
  const handleSelect = useCallback(
    (id) => {
      closeOpenSwipes();
      setSelectedId(id);
    },
    [closeOpenSwipes]
  );

  const handleShowMatches = useCallback((digits) => {
    setMatchDetailsDigits(digits);
  }, []);

  const handleToggleFavorite = useCallback(
    (id, isFavorite) => {
      toggleFavorite(id, isFavorite);
    },
    [toggleFavorite]
  );

  const cancelTagFilterClear = useCallback(() => {
    if (clearTagFrameRef.current !== null) {
      cancelAnimationFrame(clearTagFrameRef.current);
      clearTagFrameRef.current = null;
    }
    setIsClearingTagFilter(false);
  }, []);

  const handleClearTagFilters = useCallback(() => {
    if (clearTagFrameRef.current !== null || useTagStore.getState().selectedFilterIds.length === 0) return;
    setIsClearingTagFilter(true);
    // Let the indicator reach the screen before restoring the larger list.
    clearTagFrameRef.current = requestAnimationFrame(() => {
      clearTagFrameRef.current = requestAnimationFrame(() => {
        clearTagFrameRef.current = null;
        clearFilterTags();
      });
    });
  }, [clearFilterTags]);

  const handleToggleFilterTag = useCallback((tagId) => {
    cancelTagFilterClear();
    const selected = useTagStore.getState().selectedFilterIds;
    if (selected.length === 1 && selected[0] === tagId) {
      handleClearTagFilters();
    } else {
      toggleFilterTag(tagId);
    }
  }, [cancelTagFilterClear, handleClearTagFilters, toggleFilterTag]);

  const handleCollectionTabChange = useCallback(
    (nextTab) => {
      cancelTagFilterClear();
      closeOpenSwipes();
      const currentTab = activeCollectionTabRef.current;
      if (currentTab !== nextTab) {
        scrollOffsetsByCollectionTabRef.current[currentTab] = scrollOffsetRef.current;
        activeCollectionTabRef.current = nextTab;
        pendingScrollRestoreRef.current = nextTab;
      }
      // Selection and open confirmations belong to the tab they were started
      // on. The search query is intentionally kept across tabs.
      useCollectionSelectionStore.getState().cancelSelection();
      setSelectedId(null);
      setPendingRemoveId(null);
      setPendingPermanentDeleteId(null);
      setShowBulkRemoveDialog(false);
      setShowBulkDeleteDialog(false);
      setPendingMoveIds(null);
      setShowFindReplace(false);
      if (nextTab === 'trash') clearFilterTags();
      setCollectionTab(nextTab);
    },
    [cancelTagFilterClear, clearFilterTags, closeOpenSwipes, setCollectionTab]
  );

  const handleClearAllFilters = useCallback(() => {
    cancelTagFilterClear();
    clearFilterTags();
    setMatchedOnly(false);
    setSelectedSums([]);
  }, [cancelTagFilterClear, clearFilterTags]);

  const handleToggleSum = useCallback((sum) => {
    setSelectedSums((current) => (
      current.includes(sum)
        ? current.filter((selectedSum) => selectedSum !== sum)
        : [...current, sum].sort((a, b) => a - b)
    ));
  }, []);

  const handleClearSumFilters = useCallback(() => {
    setSelectedSums([]);
  }, []);

  const handleQueryChange = useCallback(
    (nextQuery) => {
      closeOpenSwipes();
      setRawSearchQuery(nextQuery);
      setQuery(nextQuery);
    },
    [closeOpenSwipes, setQuery]
  );

  const handleClearQuery = useCallback(() => {
    closeOpenSwipes();
    setRawSearchQuery('');
    setQuery('');
  }, [closeOpenSwipes, setQuery]);

  const handleSearchSuggestionAdded = useCallback((message, addedCount) => {
    showToast(message);
    if (addedCount > 0) handleClearQuery();
  }, [handleClearQuery, showToast]);

  const handleRequestRemove = useCallback(
    (id) => {
      closeOpenSwipes();
      setPendingRemoveId(id);
    },
    [closeOpenSwipes]
  );
  const handleCancelRemove = useCallback(() => setPendingRemoveId(null), []);
  const handleConfirmRemove = useCallback(async () => {
    if (pendingRemoveId === null) return;
    const entry = entries.find((candidate) => candidate.id === pendingRemoveId);
    const removed = await remove(pendingRemoveId);
    if (!removed) {
      showMutationError('The pick could not be moved to Trash. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().removeSelected([pendingRemoveId]);
    setSelectedId(null);
    setPendingRemoveId(null);
    if (entry) showToast(`Moved ${entry.digits} to Trash`);
  }, [entries, pendingRemoveId, remove, showMutationError, showToast]);

  const handleRestore = useCallback(
    async (id) => {
      if (typeof id !== 'string' || id.length === 0) return;
      const entry = entries.find((candidate) => candidate.id === id);
      closeOpenSwipes();
      const restored = await restore(id);
      if (!restored) {
        showMutationError('The pick could not be restored. Please try again.');
        return;
      }
      useCollectionSelectionStore.getState().removeSelected([id]);
      setSelectedId(null);
      showToast(entry ? `Restored ${entry.digits}` : 'Pick restored');
    },
    [closeOpenSwipes, entries, restore, showMutationError, showToast]
  );

  const handleRequestPermanentDelete = useCallback(
    (id) => {
      closeOpenSwipes();
      setPendingPermanentDeleteId(id);
    },
    [closeOpenSwipes]
  );

  const handleCancelPermanentDelete = useCallback(
    () => setPendingPermanentDeleteId(null),
    []
  );

  const handleConfirmPermanentDelete = useCallback(async () => {
    if (pendingPermanentDeleteId === null) return;
    const entry = entries.find((candidate) => candidate.id === pendingPermanentDeleteId);
    const deleted = await deletePermanently(pendingPermanentDeleteId);
    if (!deleted) {
      showMutationError('The pick could not be permanently deleted. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().removeSelected([pendingPermanentDeleteId]);
    setSelectedId(null);
    setPendingPermanentDeleteId(null);
    if (entry) showToast(`Deleted ${entry.digits} permanently`);
  }, [deletePermanently, entries, pendingPermanentDeleteId, showMutationError, showToast]);

  const handleStartSelection = useCallback(() => {
    closeOpenSwipes();
    setSelectedId(null);
    useCollectionSelectionStore.getState().startSelection();
  }, [closeOpenSwipes]);

  const handleCancelSelection = useCallback(() => {
    closeOpenSwipes();
    useCollectionSelectionStore.getState().cancelSelection();
  }, [closeOpenSwipes]);

  const handleSelectAll = useCallback(() => {
    if (visibleIds.length === 0) return;
    const store = useCollectionSelectionStore.getState();
    if (allVisibleSelected) {
      store.removeSelected(visibleIds);
      return;
    }
    store.selectVisible(visibleIds);
  }, [allVisibleSelected, visibleIds]);

  // Each date-group header passes only its visible entries, so a group toggle
  // never selects entries hidden by the active search or tab.
  const handleToggleGroup = useCallback((ids) => {
    useCollectionSelectionStore.getState().toggleGroup(ids);
  }, []);

  const handleShareSelected = useCallback(() => {
    if (sharingSelectedRef.current) return;
    const { selectedIds } = useCollectionSelectionStore.getState();
    if (selectedIds.size === 0) return;

    closeOpenSwipes();
    sharingSelectedRef.current = true;
    void (async () => {
      try {
        // Read the full saved set so selected entries hidden by the active
        // search or tab are still shared, in Collection display order.
        const allEntries = await getAllEntries();
        const selectedEntries = allEntries.filter((entry) => selectedIds.has(entry.id));
        if (selectedEntries.length === 0) return;
        await Share.share({
          title: '3D Picker – Selected Combinations',
          message: buildSelectedBasketShareText(selectedEntries),
        });
      } catch (error) {
        // Android sharing can reject when cancelled or unavailable. Selection
        // and persisted Collection records remain unchanged in every case.
        console.warn('Selected combinations share dismissed or failed:', error);
      } finally {
        sharingSelectedRef.current = false;
      }
    })();
  }, [closeOpenSwipes, getAllEntries]);

  const handleCopySelected = useCallback(() => {
    if (copyingSelectedRef.current) return;
    const { selectedIds } = useCollectionSelectionStore.getState();
    if (selectedIds.size === 0) return;

    closeOpenSwipes();
    copyingSelectedRef.current = true;
    void (async () => {
      try {
        // Full saved set keeps selection order stable even when a search or
        // tab hides some selected entries.
        const allEntries = await getAllEntries();
        const selectedEntries = allEntries.filter((entry) => selectedIds.has(entry.id));
        if (selectedEntries.length === 0) return;
        await Clipboard.setStringAsync(buildBasketCopyText(selectedEntries));
        setCopyStatus('idle');
        showToast(
          `Copied ${selectedEntries.length} ${
            selectedEntries.length === 1 ? 'combination' : 'combinations'
          }`
        );
        // Close the sheet with its dismiss animation, then leave selection
        // mode. The copied text is already on the clipboard.
        requestDismissContextualSheet(() =>
          useCollectionSelectionStore.getState().cancelSelection()
        );
      } catch (error) {
        // Clipboard access can fail or be unavailable. Selection and persisted
        // Collection records stay untouched.
        console.warn('Copy selected combinations failed:', error);
        setCopyStatus('error');
      } finally {
        copyingSelectedRef.current = false;
        if (copyFeedbackTimerRef.current) clearTimeout(copyFeedbackTimerRef.current);
        copyFeedbackTimerRef.current = setTimeout(
          () => setCopyStatus('idle'),
          COPY_FEEDBACK_MS
        );
      }
    })();
  }, [
    closeOpenSwipes,
    getAllEntries,
    requestDismissContextualSheet,
    showToast,
  ]);

  const handleOpenBulkRemove = useCallback(() => {
    if (selectedCount === 0) return;
    closeOpenSwipes();
    requestDismissContextualSheet(() => setShowBulkRemoveDialog(true));
  }, [closeOpenSwipes, requestDismissContextualSheet, selectedCount]);

  const handleOpenMoveToToday = useCallback(() => {
    const ids = [...useCollectionSelectionStore.getState().selectedIds];
    if (ids.length === 0 || isTrash) return;
    closeOpenSwipes();
    requestDismissContextualSheet(() => setPendingMoveIds(ids));
  }, [closeOpenSwipes, isTrash, requestDismissContextualSheet]);

  const handleOpenFindReplace = useCallback(() => {
    if (useCollectionSelectionStore.getState().selectedIds.size === 0 || isTrash) return;
    closeOpenSwipes();
    requestDismissContextualSheet(() => setShowFindReplace(true));
  }, [closeOpenSwipes, isTrash, requestDismissContextualSheet]);

  const handleOpenEntryTagSelector = useCallback(() => {
    if (!selectedEntry || isTrash) return;
    setTagSelectionMode('single');
    setBulkTagEntityIds([selectedEntry.id]);
    setShowTagSelector(true);
  }, [isTrash, selectedEntry]);

  const handleOpenBulkTagSelector = useCallback(() => {
    const ids = [...useCollectionSelectionStore.getState().selectedIds];
    if (ids.length === 0 || isTrash) return;
    closeOpenSwipes();
    requestDismissContextualSheet(() => {
      setTagSelectionMode('bulk');
      setBulkTagEntityIds(ids);
      setShowTagSelector(true);
    });
  }, [closeOpenSwipes, isTrash, requestDismissContextualSheet]);

  const handleSaveTagSelection = useCallback(async (tagIds) => {
    if (tagSelectionMode === 'bulk') {
      try {
        const beforeTags = await Taggable.getTagsForEntities(
          'collection_item',
          bulkTagEntityIds
        );
        await Taggable.attachToMany('collection_item', bulkTagEntityIds, tagIds);
        const refreshed = await Taggable.getTagsForEntities(
          'collection_item',
          bulkTagEntityIds
        );
        setEntitiesTags(refreshed);
        try {
          await logCollectionTagChanges(bulkTagEntityIds.map((entityId) => ({
            entityId,
            before: beforeTags?.[entityId] ?? [],
            after: refreshed?.[entityId] ?? [],
          })));
        } catch (logError) {
          console.error('Failed to record tag activity:', logError);
        }
        const tagsRefreshed = await reloadTags();
        if (!tagsRefreshed) {
          Alert.alert('Tags assigned', 'Assignments were saved, but tag counts could not be refreshed.');
        }
        setShowTagSelector(false);
        useCollectionSelectionStore.getState().cancelSelection();
        showToast(`Assigned tags to ${bulkTagEntityIds.length} ${
          bulkTagEntityIds.length === 1 ? 'pick' : 'picks'
        }`);
      } catch (error) {
        console.error('Failed to assign tags to selected Collection items:', error);
        showMutationError(error?.message || 'The selected tags could not be assigned.');
      }
      return;
    }

    const entityId = bulkTagEntityIds[0];
    if (!entityId) return;
    try {
      const beforeTags = await Taggable.getTags('collection_item', entityId);
      const updatedTags = await Taggable.sync('collection_item', entityId, tagIds);
      setEntityTags(entityId, updatedTags);
      try {
        await logCollectionTagChanges([{
          entityId,
          before: beforeTags ?? [],
          after: updatedTags ?? [],
        }]);
      } catch (logError) {
        console.error('Failed to record tag activity:', logError);
      }
      const tagsRefreshed = await reloadTags();
      if (!tagsRefreshed) {
        Alert.alert('Tags saved', 'Assignments were saved, but tag counts could not be refreshed.');
      }
      setShowTagSelector(false);
    } catch (error) {
      console.error('Failed to update Collection item tags:', error);
      showMutationError(error?.message || 'Tags could not be saved.');
    }
  }, [
    bulkTagEntityIds,
    reloadTags,
    setEntityTags,
    setEntitiesTags,
    showMutationError,
    showToast,
    tagSelectionMode,
  ]);

  const handleRemoveBulkTags = useCallback(async (tagIds) => {
    if (bulkTagEntityIds.length === 0 || tagSelectionMode !== 'bulk') return;
    try {
      const beforeTags = await Taggable.getTagsForEntities(
        'collection_item',
        bulkTagEntityIds
      );
      await Taggable.detachFromMany('collection_item', bulkTagEntityIds, tagIds);
      const refreshed = await Taggable.getTagsForEntities(
        'collection_item',
        bulkTagEntityIds
      );
      setEntitiesTags(refreshed);
      try {
        await logCollectionTagChanges(bulkTagEntityIds.map((entityId) => ({
          entityId,
          before: beforeTags?.[entityId] ?? [],
          after: refreshed?.[entityId] ?? [],
        })));
      } catch (logError) {
        console.error('Failed to record tag activity:', logError);
      }
      const tagsRefreshed = await reloadTags();
      if (!tagsRefreshed) {
        Alert.alert('Tags removed', 'Assignments were updated, but tag counts could not be refreshed.');
      }
      setShowTagSelector(false);
      useCollectionSelectionStore.getState().cancelSelection();
      showToast(`Removed selected tags from ${bulkTagEntityIds.length} ${
        bulkTagEntityIds.length === 1 ? 'pick' : 'picks'
      }`);
    } catch (error) {
      console.error('Failed to remove tags from selected Collection items:', error);
      showMutationError(error?.message || 'The selected tags could not be removed.');
    }
  }, [
    bulkTagEntityIds,
    reloadTags,
    setEntitiesTags,
    showMutationError,
    showToast,
    tagSelectionMode,
  ]);

  const handleRemoveEntryTag = useCallback(async (tagId) => {
    if (!selectedEntry || isTrash) return;
    try {
      const beforeTags = await Taggable.getTags('collection_item', selectedEntry.id);
      const updatedTags = await Taggable.detach(
        'collection_item',
        selectedEntry.id,
        [tagId]
      );
      setEntityTags(selectedEntry.id, updatedTags);
      try {
        await logCollectionTagChanges([{
          entityId: selectedEntry.id,
          before: beforeTags ?? [],
          after: updatedTags ?? [],
        }]);
      } catch (logError) {
        console.error('Failed to record tag activity:', logError);
      }
      const tagsRefreshed = await reloadTags();
      if (!tagsRefreshed) {
        Alert.alert('Tag removed', 'The assignment was removed, but tag counts could not be refreshed.');
      }
    } catch (error) {
      console.error('Failed to remove tag from Collection item:', error);
      showMutationError(error?.message || 'The tag could not be removed.');
    }
  }, [isTrash, reloadTags, selectedEntry, setEntityTags, showMutationError]);

  const handleManageTags = useCallback(() => {
    router.push('/tags');
  }, []);

  const handleViewEntryActivity = useCallback((entry) => {
    if (!entry) return;
    setSelectedId(null);
    router.push({
      pathname: '/activity-log',
      params: { subjectId: entry.id ?? entry.digits, digits: entry.digits },
    });
  }, []);

  const handleFindReplaceComplete = useCallback(({ count, conflictCount, unavailableCount }) => {
    useCollectionSelectionStore.getState().cancelSelection();
    setShowFindReplace(false);
    const skipped = [
      conflictCount ? `${conflictCount} conflict${conflictCount === 1 ? '' : 's'} skipped` : null,
      unavailableCount ? `${unavailableCount} unavailable` : null,
    ].filter(Boolean);
    showToast(`Updated ${count} ${count === 1 ? 'pick' : 'picks'}${skipped.length ? ` · ${skipped.join(' · ')}` : ''}`);
  }, [showToast]);

  const handleRequestMoveToToday = useCallback((id) => {
    if (typeof id !== 'string' || !id || isTrash) return;
    closeOpenSwipes();
    setPendingMoveIds([id]);
  }, [closeOpenSwipes, isTrash]);

  const handleCancelMoveToToday = useCallback(() => {
    if (!movingRef.current) setPendingMoveIds(null);
  }, []);

  const handleConfirmMoveToToday = useCallback(async () => {
    if (movingRef.current || !pendingMoveIds?.length) return;
    movingRef.current = true;
    setIsMoving(true);
    try {
      const result = await moveToToday(pendingMoveIds);
      if (result.status === 'busy') return;
      if (result.status === 'error') {
        showMutationError(result.error?.message || 'The selected picks could not be moved. Please try again.');
        return;
      }
      useCollectionSelectionStore.getState().cancelSelection();
      setPendingMoveIds(null);
      setSelectedId(null);
      showToast(`Moved ${result.count} ${result.count === 1 ? 'pick' : 'picks'} to Today`);
    } finally {
      movingRef.current = false;
      setIsMoving(false);
    }
  }, [moveToToday, pendingMoveIds, showMutationError, showToast]);

  const handleCancelBulkRemove = useCallback(() => {
    setShowBulkRemoveDialog(false);
  }, []);

  const handleConfirmBulkRemove = useCallback(async () => {
    const { selectedIds } = useCollectionSelectionStore.getState();
    if (selectedIds.size === 0) return;
    closeOpenSwipes();
    const removed = await removeMany([...selectedIds]);
    if (!removed) {
      showMutationError('The selected picks could not be moved to Trash. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().cancelSelection();
    setShowBulkRemoveDialog(false);
    showToast(`Moved ${removed} ${removed === 1 ? 'pick' : 'picks'} to Trash`);
  }, [closeOpenSwipes, removeMany, showMutationError, showToast]);

  const handleRestoreSelected = useCallback(async () => {
    const { selectedIds } = useCollectionSelectionStore.getState();
    if (selectedIds.size === 0) return;
    closeOpenSwipes();
    const restored = await restoreMany([...selectedIds]);
    if (!restored) {
      showMutationError('The selected picks could not be restored. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().cancelSelection();
    showToast(`Restored ${restored} ${restored === 1 ? 'pick' : 'picks'}`);
  }, [closeOpenSwipes, restoreMany, showMutationError, showToast]);

  const handleOpenBulkDelete = useCallback(() => {
    if (selectedCount === 0) return;
    closeOpenSwipes();
    requestDismissContextualSheet(() => setShowBulkDeleteDialog(true));
  }, [closeOpenSwipes, requestDismissContextualSheet, selectedCount]);

  const handleCancelBulkDelete = useCallback(() => {
    setShowBulkDeleteDialog(false);
  }, []);

  const handleConfirmBulkDelete = useCallback(async () => {
    const { selectedIds } = useCollectionSelectionStore.getState();
    if (selectedIds.size === 0) return;
    closeOpenSwipes();
    const deleted = await deleteManyPermanently([...selectedIds]);
    if (!deleted) {
      showMutationError('The selected picks could not be permanently deleted. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().cancelSelection();
    setShowBulkDeleteDialog(false);
    showToast(`Deleted ${deleted} ${deleted === 1 ? 'pick' : 'picks'} permanently`);
  }, [closeOpenSwipes, deleteManyPermanently, showMutationError, showToast]);

  const handleConfirmEmptyTrash = useCallback(async () => {
    if (trashCount === 0) return;
    closeOpenSwipes();
    const deleted = await emptyTrash();
    if (deleted === null) {
      showMutationError('Trash could not be emptied. Please try again.');
      return;
    }
    useCollectionSelectionStore.getState().cancelSelection();
    setSelectedId(null);
    setShowEmptyTrashDialog(false);
    showToast(deleted > 0 ? 'Trash emptied' : 'Trash is already empty');
  }, [closeOpenSwipes, emptyTrash, showMutationError, showToast, trashCount]);

  const selectionActions = useMemo(() => {
    if (isTrash) {
      return [
        {
          id: 'restore-selected',
          label: 'Restore Selected',
          icon: 'arrow.clockwise',
          onPress: handleRestoreSelected,
          disabled: selectedCount === 0,
        },
        {
          id: 'delete-selected',
          label: 'Delete Selected Permanently',
          icon: 'trash',
          onPress: handleOpenBulkDelete,
          destructive: true,
          disabled: selectedCount === 0,
        },
      ];
    }

    return [
      {
        id: 'assign-tags',
        label: 'Assign Tags',
        icon: 'tag',
        onPress: handleOpenBulkTagSelector,
        disabled: selectedCount === 0,
      },
      {
        id: 'copy-selected',
        label: copyStatus === 'error' ? 'Copy Failed' : 'Copy Selected',
        icon: 'doc.on.doc',
        onPress: handleCopySelected,
        disabled: selectedCount === 0,
      },
      {
        id: 'share-selected',
        label: 'Share Selected',
        icon: 'square.and.arrow.up',
        onPress: handleShareSelected,
        disabled: selectedCount === 0,
      },
      {
        id: 'find-replace',
        label: 'Find & Replace',
        icon: 'swap',
        onPress: handleOpenFindReplace,
        disabled: selectedCount === 0,
      },
      {
        id: 'move-to-today',
        label: 'Move to Today',
        icon: 'calendar.clock',
        onPress: handleOpenMoveToToday,
        disabled: selectedCount === 0,
      },
      {
        id: 'remove-selected',
        label: 'Remove Selected',
        icon: 'trash',
        onPress: handleOpenBulkRemove,
        destructive: true,
        disabled: selectedCount === 0,
      },
    ];
  }, [
    copyStatus,
    handleCopySelected,
    handleOpenBulkTagSelector,
    handleOpenBulkDelete,
    handleOpenBulkRemove,
    handleOpenMoveToToday,
    handleOpenFindReplace,
    handleRestoreSelected,
    handleShareSelected,
    isTrash,
    selectedCount,
  ]);

  // The sheet follows temporary selection state. The bulk-remove dialog
  // replaces it without losing selected IDs.
  useEffect(() => {
    if (
      showBulkRemoveDialog ||
      showBulkDeleteDialog ||
      pendingMoveIds ||
      showFindReplace ||
      showTagSelector
    ) return;
    if (!selectionMode || selectedCount === 0) {
      hideContextualSheet();
      return;
    }
    showContextualSheet({
      actions: selectionActions,
      onCancel: handleCancelSelection,
    });
  }, [
    copyStatus,
    handleCancelSelection,
    hideContextualSheet,
    selectionActions,
    selectionMode,
    selectedCount,
    pendingMoveIds,
    showBulkDeleteDialog,
    showBulkRemoveDialog,
    showFindReplace,
    showTagSelector,
    showContextualSheet,
  ]);

  const handleConfirmClear = useCallback(async () => {
    closeOpenSwipes();
    const removed = await clear();
    if (removed === null) {
      showMutationError('The picks could not be moved to Trash. Please try again.');
      return;
    }
    setSelectedId(null);
    useCollectionSelectionStore.getState().cancelSelection();
    setShowClearDialog(false);
    showToast(`Moved ${removed} ${removed === 1 ? 'pick' : 'picks'} to Trash`);
  }, [clear, closeOpenSwipes, showMutationError, showToast]);

  const handlePlot = useCallback(() => {
    if (!selectedEntry) return;
    usePendingSearchStore.getState().setPendingSearch(selectedEntry.digits);
    router.push('/');
    setSelectedId(null);
  }, [selectedEntry]);

  const renderItem = useCallback(
    ({ item, drag, isActive }) => (
      <CollectionGroupCard
        section={item.section}
        width={contentWidth}
        matchIndex={matchesByDigits}
      isFirst={item.section.index === 0 && item.section.blockIndex === 0}
        selectedId={selectedId}
        onSelect={handleSelect}
        onShowMatches={handleShowMatches}
        onToggleGroup={handleToggleGroup}
        onRequestEdit={handleRequestEdit}
        onRequestRemove={handleRequestRemove}
        onToggleFavorite={handleToggleFavorite}
        trashed={isTrash}
        onRestore={handleRestore}
        onRequestPermanentDelete={handleRequestPermanentDelete}
        drag={!isTrash && !selectionMode && effectiveSort === 'manual' ? drag : undefined}
        isDragging={isActive}
      />
    ),
    [
      contentWidth,
      matchesByDigits,
      selectedId,
      handleSelect,
      handleShowMatches,
      handleToggleGroup,
      handleRequestEdit,
      handleRequestRemove,
      handleToggleFavorite,
      isTrash,
      selectionMode,
      effectiveSort,
      handleRestore,
      handleRequestPermanentDelete,
    ]
  );

  const listPadding = {
    paddingTop: Spacing.half,
    paddingBottom: contentPadding.paddingBottom,
  };

  const hasQuery = query.trim().length > 0;
  const hasFavoritesTab = collectionTab === 'favorites';
  const searchedDigits = parseCombinationDigits(searchInput);
  const searchSuggestion = isLoaded
    && !selectionMode
    && !(selectedTagIds.length > 0 && !isTrash)
    && searchedDigits
    ? (
      <CollectionSearchSuggestion
        key={searchInput}
        query={searchInput}
        width={contentWidth}
        compact={sections.length === 0}
        onAdded={handleSearchSuggestionAdded}
      />
    )
    : null;
  const emptyState = (
    <CollectionEmptyState
      isLoaded={isLoaded}
      isLoading={isLoading}
      loadError={loadError}
      width={contentWidth}
      hasQuery={hasQuery}
      isTrash={isTrash}
      hasFavoritesTab={hasFavoritesTab}
      hasTagFilter={selectedTagIds.length > 0 && !isTrash}
      hasSumFilter={selectedSums.length > 0}
      hasCollectionItems={totalCount > 0}
      isMatchedOnly={matchedOnly && !isTrash}
      searchSuggestion={sections.length === 0 ? searchSuggestion : null}
      onRetry={reload}
      onClearQuery={handleClearQuery}
      onClearMatchedOnly={() => setMatchedOnly(false)}
      onClearTagFilters={handleClearTagFilters}
      onClearSumFilters={handleClearSumFilters}
      onClearAllFilters={handleClearAllFilters}
      onShowAll={() => handleCollectionTabChange('all')}
      onGoToPicker={() => router.navigate('/')}
    />
  );

  const footer = !selectionMode && isTrash ? (
    trashCount > 0 ? (
      <View style={[styles.column, styles.actions, { width: contentWidth }]}>
        <Button
          size="sm"
          variant="destructive"
          style={styles.touchTarget}
          onPress={() => setShowEmptyTrashDialog(true)}
          icon="trash">
          Empty Trash
        </Button>
      </View>
    ) : null
  ) : null;

  return (
    <View
      style={[styles.screen, { backgroundColor: theme.background }]}
      onTouchStart={closeOpenSwipes}>
      <CollectionToolbar
        contentPadding={contentPadding}
        contentWidth={contentWidth}
        collectionTab={collectionTab}
        query={searchInput}
        selectionMode={selectionMode}
        selectedCount={selectedCount}
        totalCount={totalCount}
        favoriteCount={favoriteCount}
        trashCount={trashCount}
        visibleCount={visibleIds.length}
        isTrash={isTrash}
        allVisibleSelected={allVisibleSelected}
        onCancelSelection={handleCancelSelection}
        onSelectAll={handleSelectAll}
        onOpenManual={handleOpenManual}
        onOpenImport={handleOpenImport}
        onStartSelection={handleStartSelection}
        onShare={handleShare}
        onClearAll={() => setShowClearDialog(true)}
        onCollectionTabChange={handleCollectionTabChange}
        onClearAllFilters={handleClearAllFilters}
        onQueryChange={handleQueryChange}
        onClearQuery={handleClearQuery}
        tags={tags}
        selectedTagIds={selectedTagIds}
        onToggleTag={handleToggleFilterTag}
        onClearTagFilters={handleClearTagFilters}
        selectedSums={selectedSums}
        onToggleSum={handleToggleSum}
        onClearSumFilters={handleClearSumFilters}
        onManageTags={handleManageTags}
        summary={isLoaded ? collectionSummary : null}
        matchedOnly={matchedOnly}
        onMatchedOnlyChange={setMatchedOnly}
        sortBy={isTrash ? 'default' : sortBy}
        onSortChange={handleSortChange}
      />
      <View style={styles.list}>
        <DraggableFlatList
          ref={listRef}
          style={styles.list}
          containerStyle={styles.list}
          contentContainerStyle={[styles.contentContainer, listPadding]}
          data={sections}
          initialNumToRender={4}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          onDragEnd={handleDragEnd}
          autoscrollThreshold={72}
          autoscrollSpeed={70}
          activationDistance={8}
          ListHeaderComponent={(
            <View style={{ width: contentWidth }}>
              {sections.length > 0 ? searchSuggestion : null}
            </View>
          )}
          ListEmptyComponent={emptyState}
          ListFooterComponent={footer}
          keyboardShouldPersistTaps="handled"
          onScrollOffsetChange={handleListScrollOffset}
          scrollEventThrottle={16}
          onScrollBeginDrag={closeOpenSwipes}
        />
        {isClearingTagFilter ? (
          <View
            style={[styles.filterLoading, { backgroundColor: theme.background }]}
            accessibilityRole="progressbar"
            accessibilityLabel="Updating Collection"
            accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.primary} />
            <ThemedText themeColor="textSecondary">Updating Collection...</ThemedText>
          </View>
        ) : null}
      </View>

      <BasketEntrySheet
        visible={selectedEntry !== null}
        entry={selectedEntry}
        trashed={isTrash}
        preview={plotPreview}
        onClose={() => setSelectedId(null)}
        onPlot={handlePlot}
        onEdit={handleRequestEdit}
        onToggleFavorite={handleToggleFavorite}
        onMoveToToday={handleRequestMoveToToday}
        onRemove={handleRequestRemove}
        onRestore={handleRestore}
        onRequestPermanentDelete={handleRequestPermanentDelete}
        tags={selectedEntryTags}
        onOpenTagSelector={handleOpenEntryTagSelector}
        onRemoveTag={handleRemoveEntryTag}
        onViewActivity={handleViewEntryActivity}
      />

      <CollectionMatchDetailsSheet
        visible={matchDetails?.isMatched === true}
        digits={matchDetailsDigits}
        matchInfo={matchDetails}
        onClose={() => setMatchDetailsDigits(null)}
      />

      <ConfirmDialog
        visible={pendingRemoveEntry !== null}
        title="Move to Trash"
        message={`Move ${pendingRemoveEntry?.digits ?? ''} to Trash? You can restore it later.`}
        confirmLabel="Move to Trash"
        confirmVariant="destructive"
        icon="trash"
        onCancel={handleCancelRemove}
        onConfirm={handleConfirmRemove}
      />

      <ConfirmDialog
        visible={pendingMoveIds !== null}
        title="Move to Today"
        message={
          selectedEntry && pendingMoveIds?.length === 1 && pendingMoveIds[0] === selectedEntry.id
            ? `Move ${selectedEntry.digits} to Today?`
            : `Move ${pendingMoveIds?.length ?? 0} selected ${pendingMoveIds?.length === 1 ? 'pick' : 'picks'} to Today?`
        }
        confirmLabel="Move to Today"
        icon="calendar.clock"
        confirmDisabled={isMoving}
        onCancel={handleCancelMoveToToday}
        onConfirm={handleConfirmMoveToToday}
      />

      <ConfirmDialog
        visible={showBulkRemoveDialog}
        title="Move to Trash"
        message={`Move ${selectedCount} selected ${selectedCount === 1 ? 'pick' : 'picks'} to Trash? You can restore them later.`}
        confirmLabel="Move to Trash"
        confirmVariant="destructive"
        icon="trash"
        onCancel={handleCancelBulkRemove}
        onConfirm={handleConfirmBulkRemove}
      />

      <ConfirmDialog
        visible={showClearDialog}
        title="Move All to Trash"
        message={`Move all ${totalCount} picks to Trash? You can restore them later.`}
        confirmLabel="Move All to Trash"
        confirmVariant="destructive"
        icon="trash"
        onCancel={() => setShowClearDialog(false)}
        onConfirm={handleConfirmClear}
      />

      <ConfirmDialog
        visible={pendingPermanentDeleteEntry !== null}
        title="Delete Permanently"
        message={`Permanently delete ${pendingPermanentDeleteEntry?.digits ?? ''}? This cannot be undone.`}
        confirmLabel="Delete Permanently"
        confirmVariant="destructive"
        icon="trash"
        onCancel={handleCancelPermanentDelete}
        onConfirm={handleConfirmPermanentDelete}
      />

      <ConfirmDialog
        visible={showBulkDeleteDialog}
        title="Delete Selected Permanently"
        message={`Permanently delete ${selectedCount} selected ${selectedCount === 1 ? 'pick' : 'picks'}? This cannot be undone.`}
        confirmLabel="Delete Permanently"
        confirmVariant="destructive"
        icon="trash"
        onCancel={handleCancelBulkDelete}
        onConfirm={handleConfirmBulkDelete}
      />

      <ConfirmDialog
        visible={showEmptyTrashDialog}
        title="Empty Trash"
        message={`Permanently delete all ${trashCount} ${trashCount === 1 ? 'pick' : 'picks'} in Trash? This cannot be undone.`}
        confirmLabel="Empty Trash"
        confirmVariant="destructive"
        icon="trash"
        onCancel={() => setShowEmptyTrashDialog(false)}
        onConfirm={handleConfirmEmptyTrash}
      />

      <ManualCombinationDialog
        visible={showAddDialog}
        existingEntries={allCollectionEntries}
        submitting={isSavingManual}
        error={manualError}
        onCancel={handleCancelManual}
        onClearError={handleClearManualError}
        onSubmit={handleSubmitManual}
        onSubmitMany={handleSubmitManualMany}
      />

      {showImport && (
        <CollectionImportModal
          onClose={() => setShowImport(false)}
          onImported={handleImported}
        />
      )}

      {showFindReplace && (
        <CollectionFindReplaceDialog
          onCancel={() => setShowFindReplace(false)}
          onComplete={handleFindReplaceComplete}
        />
      )}

      <CombinationFormDialog
        visible={editingEntry !== null}
        initialEntry={editingEntry}
        title="Edit Combination"
        description="Update the combination or choose one of its possible arrangements."
        selectionMode="single"
        existingEntries={allCollectionEntries}
        submitting={isSavingEdit}
        error={editError}
        onCancel={handleCancelEdit}
        onClearError={handleClearEditError}
        onSubmit={handleSubmitEdit}
      />

      <TagSelectionModal
        visible={showTagSelector}
        title={tagSelectionMode === 'bulk' ? 'Assign Tags' : 'Edit Tags'}
        tags={tags}
        initialSelectedIds={
          tagSelectionMode === 'single'
            ? selectedEntryTags.map((tag) => tag.id)
            : EMPTY_TAGS
        }
        selectionCount={tagSelectionMode === 'bulk' ? bulkTagEntityIds.length : undefined}
        bulk={tagSelectionMode === 'bulk'}
        onCancel={() => setShowTagSelector(false)}
        onApply={handleSaveTagSelection}
        onRemove={handleRemoveBulkTags}
      />

      {toast && <Toast key={toast.id} message={toast.message} onHide={hideToast} />}
    </View>
  );
}

/**
 * Local date keys identify groups, so each card keeps its identity when a
 * search narrows or widens the visible list.
 */
function keyExtractor(section) {
  return section.key;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  filterLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  contentContainer: {
    alignItems: 'center',
    flexGrow: 1,
  },
  column: {
    flexShrink: 1,
  },
  touchTarget: {
    minWidth: 44,
    paddingVertical: Spacing.two,
  },
  actions: {
    marginTop: Spacing.three,
  },
});
