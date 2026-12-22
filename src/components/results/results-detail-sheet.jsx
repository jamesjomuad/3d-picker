import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';

import { AngleBoard } from '@/components/angle-board';
import { LotteryCombination } from '@/components/results/lottery-combination';
import { ResultsPermutationDialog } from '@/components/results/results-permutation-dialog';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { AppIcon } from '@/components/ui/app-icon';
import { useBasketStore } from '@/store/basketStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePendingSearchStore } from '@/store/pendingSearchStore';
import {
  formatCombination,
  getRecordStatus,
} from '@/services/lottery-normalize';
import { buildResultsCollectionEntry } from '@/utils/results-collection';
import { searchCombinations, MAX_RESULTS } from '@/utils/combination-search';
import { assignResultColors, buildSearchHighlights } from '@/utils/search-highlight-utils';
import { HEADER_WIDTH, calculateCellSize, getBoardSize } from '@/utils/board-layout';
import {
  DRAW_DISPLAY_STATES,
  getDrawDisplayState,
} from '@/utils/results-history';

const SHEET_SPRING = { damping: 24, stiffness: 240, mass: 0.9 };
const DRAG_ACTIVATION = 10;
const DRAG_SLOP = 16;
const DRAG_DISMISS_THRESHOLD = 64;
const DRAG_LIMIT = 128;

function hasValue(value) {
  return value !== null && value !== undefined && value !== '';
}

function hasAnyValue(values) {
  return values.some(hasValue);
}

function DetailRow({ label, value, theme }) {
  if (!hasValue(value)) return null;
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text selectable style={[styles.detailValue, { color: theme.text }]}>
        {value}
      </Text>
    </View>
  );
}

function DetailSection({ title, theme, children }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

/**
 * Bottom sheet with the full detail of one draw.
 *
 * @param {Object} props
 * @param {boolean} props.visible
 * @param {Object|null} props.record - normalized draw record
 * @param {() => void} props.onClose
 * @param {(record: Object) => void} [props.onEdit] - Opens the correction dialog
 * @param {(message: string) => void} [props.onCopied] - Reports a successful copy
 */
export function ResultsDetailSheet({
  visible,
  record,
  onClose,
  onEdit,
  onDeleteManual,
  onCopied,
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const [selecting, setSelecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const savingRef = useRef(false);

  const candidate = useMemo(() => buildResultsCollectionEntry(record), [record]);
  const digits = candidate?.digits ?? '';

  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const { width } = useWindowDimensions();
  const boards = useLibraryStore((state) => state.boards);
  const activeBoardId = useLibraryStore((state) => state.activeBoardId);
  const isLibraryLoaded = useLibraryStore((state) => state.isLoaded);
  const loadLibrary = useLibraryStore((state) => state.loadLibrary);
  const activeBoard =
    boards.find((board) => board.id === activeBoardId) || boards[0] || null;

  // The Results tab can be reached before any screen has read the library.
  useEffect(() => {
    if (!isLibraryLoaded) loadLibrary();
  }, [isLibraryLoaded, loadLibrary]);

  // Same read-only preview as the Collection detail sheet: the active board
  // with every matching path coloured, so Plot has something to point at.
  const preview = useMemo(() => {
    const grid = activeBoard?.grid;
    if (!record || !grid) return null;
    if (getDrawDisplayState({ record }) !== DRAW_DISPLAY_STATES.AVAILABLE) return null;
    const resultDigits = candidate?.digits ?? '';
    if (!resultDigits) return null;
    const results = searchCombinations(grid, resultDigits);
    const [color] = assignResultColors(1, mode);
    return {
      grid,
      highlights: buildSearchHighlights(results, 0, mode, results.map(() => color)),
      matchCount: results.length,
    };
  }, [activeBoard, candidate, record, mode]);

  const matchLabel = preview
    ? preview.matchCount >= MAX_RESULTS
      ? `${MAX_RESULTS}+`
      : String(preview.matchCount)
    : '0';
  const availableBoardWidth = width - Spacing.three * 2;
  const totalCols = preview?.grid[0]?.length ?? 0;
  const fittedCellSize = calculateCellSize(availableBoardWidth - HEADER_WIDTH, totalCols);
  const boardWidth = preview
    ? Math.min(getBoardSize(preview.grid.length, totalCols, fittedCellSize).width, availableBoardWidth)
    : 0;

  useEffect(() => {
    setSelecting(false);
    setFeedback(null);
    setSaveError(null);
  }, [visible, digits]);

  // Handle-only drag: sheet follows the finger down, snaps back under the
  // dismiss threshold, closes past it. Mirrors contextual-action-sheet.
  const translateY = useSharedValue(0);
  const dragStartY = useSharedValue(0);

  useEffect(() => {
    translateY.set(0);
  }, [translateY, visible]);

  const panGesture = usePanGesture({
    activeOffsetY: [-DRAG_ACTIVATION, DRAG_ACTIVATION],
    failOffsetX: [-DRAG_SLOP, DRAG_SLOP],
    shouldCancelWhenOutside: false,
    onActivate: () => {
      'worklet';
      dragStartY.set(translateY.get());
    },
    onUpdate: (event) => {
      'worklet';
      const nextY = dragStartY.get() + event.translationY;
      translateY.set(Math.min(DRAG_LIMIT, Math.max(0, nextY)));
    },
    onDeactivate: (event) => {
      'worklet';
      if (event.canceled || event.translationY <= DRAG_DISMISS_THRESHOLD) {
        translateY.set(withSpring(0, SHEET_SPRING));
        return;
      }
      runOnJS(onClose)();
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const handleCancelSelection = useCallback(() => {
    if (!savingRef.current) setSelecting(false);
  }, []);

  const handleAddToCollection = useCallback(async (selected) => {
    if (savingRef.current || !candidate || selected.length === 0) return;
    savingRef.current = true;
    setIsSaving(true);
    setSaveError(null);
    try {
      const result = await importCombinations(selected, {
        source: candidate.source,
        activitySource: 'results',
        activityEvent: 'created',
      });
      if (result.status === 'success') {
        const skipped = selected.length - result.count;
        setFeedback({
          message: result.count === 0
            ? `No new combinations added. ${skipped} already in Collection.`
            : `${result.count} added to Collection. ${skipped} already in Collection.`,
        });
        setSelecting(false);
        return;
      }
      setSaveError(result.status === 'busy'
        ? 'Another Collection import is in progress. Try again.'
        : `Could not add to Collection: ${result.error?.message ?? String(result.error)}`);
    } catch (error) {
      setSaveError(`Could not add to Collection: ${error?.message ?? String(error)}`);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [importCombinations, candidate]);

  const handleCopy = useCallback(async () => {
    if (!candidate) return;
    try {
      await Clipboard.setStringAsync(candidate.digits);
      onClose();
      onCopied?.('Combination copied');
    } catch {
      setFeedback({ message: 'Could not copy combination' });
    }
  }, [candidate, onClose, onCopied]);

  const handlePlot = useCallback(() => {
    if (!candidate) return;
    // New request id per tap, so repeating the same digits still applies
    usePendingSearchStore.getState().setPendingSearch(candidate.digits);
    // Navigate to Picker tab
    router.push('/');
    // Close the detail sheet
    onClose();
  }, [candidate, onClose]);

  if (!record) return null;

  const isActionDisabled = !candidate || isSaving;
  const actionLabel = 'Add to Collection';
  const status = getRecordStatus(record);
  const isCombinationAvailable =
    getDrawDisplayState({ record }) === DRAW_DISPLAY_STATES.AVAILABLE;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={selecting ? handleCancelSelection : onClose}>
      {selecting && candidate ? (
        <ResultsPermutationDialog
          digits={digits}
          submitting={isSaving}
          error={saveError}
          onCancel={handleCancelSelection}
          onConfirm={handleAddToCollection}
        />
      ) : (
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close details">
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.backgroundElement,
              paddingBottom: insets.bottom + Spacing.two,
            },
            sheetStyle,
          ]}
          onStartShouldSetResponder={() => true}>
          <GestureDetector gesture={panGesture}>
            <View style={styles.handleArea} importantForAccessibility="no">
              <View style={[styles.dragHandle, { backgroundColor: theme.border }]} />
            </View>
          </GestureDetector>
          <ScrollView
            style={styles.detailsScroll}
            contentContainerStyle={styles.sheetContent}>
            <View style={styles.heroHeader}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.eyebrow}>
                {record.lottery === '3DL' ? '3D Lotto' : record.lottery}
              </ThemedText>
              {hasValue(status) ? (
                <View
                  style={[
                    styles.statusPill,
                    { borderColor: theme.border, backgroundColor: theme.background },
                  ]}>
                  <Text style={[styles.statusText, { color: theme.textSecondary }]}>{status}</Text>
                </View>
              ) : null}
            </View>

            <LotteryCombination
              result={record.result}
              size={30}
              gap={Spacing.two}
            />
            <View style={styles.combinationCaptionRow}>
              <Text style={[styles.combinationCaption, { color: theme.text }]}>
                Winning combination {formatCombination(record.result)}
              </Text>
              <Text style={[styles.combinationDate, { color: theme.textSecondary }]}>
                {record.drawDate}
              </Text>
            </View>
            {record.isManuallyCorrected ? (
              <Text style={[styles.editedNote, { color: theme.textSecondary }]}>
                Edited manually · Original {formatCombination(record.originalResult)}
              </Text>
            ) : null}

            {preview ? (
              <>
                <Pressable
                  onPress={handlePlot}
                  accessibilityRole="button"
                  accessibilityLabel={`Plot ${digits} on active board`}
                  style={({ pressed }) => [styles.boardFrame, pressed && styles.pressed]}>
                  <View pointerEvents="none">
                    <AngleBoard
                      grid={preview.grid}
                      highlights={preview.highlights}
                      style={{ width: boardWidth }}
                    />
                  </View>
                </Pressable>
                <ThemedText themeColor="textSecondary" style={styles.previewHint}>
                  {preview.matchCount === 0
                    ? 'No matching paths on this board · Tap the board to plot'
                    : `${matchLabel} matching path${preview.matchCount === 1 ? '' : 's'} · Tap the board to plot`}
                </ThemedText>
              </>
            ) : null}

            {hasAnyValue([
              record.drawNumber,
              record.drawTime,
              record.slot,
            ]) ? (
              <DetailSection title="Draw" theme={theme}>
                <DetailRow label="Draw number" value={record.drawNumber} theme={theme} />
                <DetailRow label="Draw time" value={record.drawTime} theme={theme} />
                <DetailRow label="Draw session" value={record.slot} theme={theme} />
              </DetailSection>
            ) : null}

          </ScrollView>

          <View style={styles.actionGroup}>
            {onEdit && isCombinationAvailable ? (
              <Pressable
                onPress={() => onEdit(record)}
                accessibilityRole="button"
                accessibilityLabel={record.isManuallyEntered ? 'Edit manual result' : 'Edit winning combination'}
                style={({ pressed }) => [
                  styles.editButton,
                  { borderColor: theme.buttonBorder ?? theme.border },
                  pressed && styles.pressed,
                ]}>
                <AppIcon name="square.and.pencil" size="small" tone="text" />
                <Text style={[styles.editButtonText, { color: theme.text }]}>
                  {record.isManuallyEntered ? 'Edit Manual Result' : 'Edit Combination'}
                </Text>
              </Pressable>
            ) : null}
            {record.isManuallyEntered && onDeleteManual ? (
              <Pressable
                onPress={() => onDeleteManual(record)}
                accessibilityRole="button"
                accessibilityLabel="Delete manual result"
                style={({ pressed }) => [
                  styles.editButton,
                  { borderColor: theme.destructive },
                  pressed && styles.pressed,
                ]}>
                <AppIcon name="trash" size="small" tone="destructive" />
                <Text style={[styles.editButtonText, { color: theme.destructive }]}>
                  Delete Manual Result
                </Text>
              </Pressable>
            ) : null}
            {isCombinationAvailable ? (
              <Pressable
                onPress={handlePlot}
                disabled={isActionDisabled}
                accessibilityRole="button"
                accessibilityLabel="Plot combination on board"
                accessibilityState={{ disabled: isActionDisabled }}
                style={({ pressed }) => [
                  styles.plotButton,
                  { borderColor: theme.buttonBorder ?? theme.border },
                  pressed && !isActionDisabled && styles.pressed,
                  isActionDisabled && styles.disabled,
                ]}>
                <AppIcon name="square.grid.2x2" size="small" tone="text" />
                <Text style={[styles.plotButtonText, { color: theme.text }]}>
                  Plot
                </Text>
              </Pressable>
            ) : null}
            {isCombinationAvailable ? (
              <Pressable
                onPress={handleCopy}
                disabled={isActionDisabled}
                accessibilityRole="button"
                accessibilityLabel="Copy combination"
                accessibilityState={{ disabled: isActionDisabled }}
                style={({ pressed }) => [
                  styles.plotButton,
                  { borderColor: theme.buttonBorder ?? theme.border },
                  pressed && !isActionDisabled && styles.pressed,
                  isActionDisabled && styles.disabled,
                ]}>
                <AppIcon name="doc.on.doc" size="small" tone="text" />
                <Text style={[styles.plotButtonText, { color: theme.text }]}>
                  Copy
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                setFeedback(null);
                setSaveError(null);
                setSelecting(true);
              }}
              disabled={isActionDisabled}
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              accessibilityState={{ disabled: isActionDisabled }}
              style={({ pressed }) => [
                styles.collectionButton,
                {
                  borderColor: theme.primary,
                  backgroundColor: theme.primary,
                },
                pressed && !isActionDisabled && styles.pressed,
                isActionDisabled && styles.disabled,
              ]}>
              <AppIcon
                name="collection"
                size="small"
                tone="primaryText"
              />
              <Text
                style={[
                  styles.collectionButtonText,
                  { color: theme.primaryText },
                ]}>
                {actionLabel}
              </Text>
            </Pressable>
            {feedback && (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.feedbackText,
                  { color: theme.textSecondary },
                ]}>
                {feedback.message}
              </Text>
            )}
          </View>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.closeButton,
              { borderColor: theme.buttonBorder ?? theme.border },
              pressed && styles.pressed,
            ]}>
            <View style={styles.closeContent}>
              <AppIcon name="xmark" size="small" tone="text" />
              <Text style={[styles.closeText, { color: theme.text }]}>Close</Text>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    maxHeight: '90%',
    flexShrink: 1,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  detailsScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  handleArea: {
    alignItems: 'center',
    minHeight: 32,
    paddingTop: Spacing.half,
    paddingBottom: Spacing.two,
  },
  dragHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: BorderRadius.sm,
  },
  sheetContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.three,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  eyebrow: {
    flexShrink: 1,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statusPill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.half,
  },
  statusText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  combinationCaptionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  combinationCaption: {
    flexShrink: 1,
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    fontWeight: Typography.weight.semibold,
  },
  combinationDate: {
    flexShrink: 1,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  editedNote: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.medium,
  },
  boardFrame: {
    alignItems: 'center',
  },
  previewHint: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  section: {
    gap: Spacing.half,
  },
  sectionTitle: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontWeight: Typography.weight.semibold,
  },
  sectionBody: {
    gap: Spacing.one,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  detailLabel: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
  detailValue: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  actionGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
    marginTop: Spacing.one,
  },
  editButton: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 48,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  editButtonText: {
    fontSize: Typography.size.bodyLarge,
    fontWeight: Typography.weight.semibold,
  },
  plotButton: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 48,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  plotButtonText: {
    fontSize: Typography.size.bodyLarge,
    fontWeight: Typography.weight.semibold,
  },
  collectionButton: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 48,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  collectionButtonText: {
    fontSize: Typography.size.bodyLarge,
    fontWeight: Typography.weight.semibold,
  },
  feedbackText: {
    width: '100%',
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
  closeButton: {
    minHeight: 48,
    marginTop: Spacing.two,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  closeText: {
    fontSize: Typography.size.bodyLarge,
    fontWeight: Typography.weight.semibold,
  },
  pressed: {
    opacity: 0.7,
  },
});
