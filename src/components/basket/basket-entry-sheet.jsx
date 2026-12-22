import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AngleBoard } from '@/components/angle-board';
import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatAddedAt } from '@/utils/basket-format';
import { getPathReference } from '@/utils/cell-reference';
import { HEADER_WIDTH, calculateCellSize, getBoardSize } from '@/utils/board-layout';
import { MAX_RESULTS } from '@/utils/combination-search';
import { AppIcon } from '@/components/ui/app-icon';
import { TagChip } from '@/features/tags/components/tag-chip';

/**
 * Detail sheet for one saved basket pick.
 *
 * Opens when a Collection row is tapped and carries the exact entry chosen by
 * the caller — the entry's stable ID keeps details and removal tied to the
 * chosen row even when the active filter changes. The active board is embedded
 * as a read-only preview of matching paths. Tapping that embedded board plots the pick, and the
 * explicit Plot action does the same. Edit and Remove are delegated upward so
 * the Collection screen owns the shared editor and its confirmation dialog.
 * It follows the existing Modal/backdrop pattern used by the board actions
 * sheet, with a bubble-phase guard so backdrop taps and Android back both
 * dismiss safely.
 *
 * @param {Object} props
 * @param {boolean} props.visible
 * @param {{ id?: string, digits: string, path: Array, addedAt?: string }|null} props.entry
 * @param {{ grid: number[][], highlights?: Object|null, matchCount?: number }|null} [props.preview] -
 *   active board grid and the search-style colour layer for matching paths
 * @param {() => void} props.onClose
 * @param {() => void} props.onPlot - called by the embedded board and Plot action
 * @param {(id: string) => void} [props.onEdit] - asks the screen to edit this pick
 * @param {(id: string, isFavorite: boolean) => void} [props.onToggleFavorite]
 * @param {(id: string) => void} [props.onMoveToToday] - asks the screen to confirm moving this pick
 * @param {(id: string) => void} props.onRemove - asks the screen to confirm removal
 * @param {boolean} [props.trashed=false] - show Trash detail and actions
 * @param {(id: string) => void} [props.onRestore] - restore this Trash entry
 * @param {(id: string) => void} [props.onRequestPermanentDelete] - confirm permanent deletion
 * @param {Array<Object>} [props.tags=[]] - Tags assigned to this active entry
 * @param {() => void} [props.onOpenTagSelector] - Open the entry tag selector
 * @param {(tagId: string) => void} [props.onRemoveTag] - Detach one tag
 * @param {(entry: Object) => void} [props.onViewActivity] - Open this entry's Activity Log history
 */
export function BasketEntrySheet({
  visible,
  entry,
  preview,
  onClose,
  onPlot,
  onEdit,
  onToggleFavorite,
  onMoveToToday,
  onRemove,
  trashed = false,
  onRestore,
  onRequestPermanentDelete,
  tags = [],
  onOpenTagSelector,
  onRemoveTag,
  onViewActivity,
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  if (!entry) return null;

  const addedAt = formatAddedAt(entry.addedAt);
  const deletedAt = trashed ? formatAddedAt(entry.deletedAt) : '';
  const coordinates = getPathReference(entry.path ?? []).split(' → ').join(' · ');
  const matchCount = preview?.matchCount ?? 0;
  const matchLabel = matchCount >= MAX_RESULTS ? `${MAX_RESULTS}+` : String(matchCount);
  const availableBoardWidth = width - Spacing.two * 2;
  const totalCols = preview?.grid[0]?.length ?? 0;
  const fittedCellSize = calculateCellSize(availableBoardWidth - HEADER_WIDTH, totalCols);
  const boardWidth = preview
    ? Math.min(getBoardSize(preview.grid.length, totalCols, fittedCellSize).width, availableBoardWidth)
    : 0;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close pick details">
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.backgroundElement,
              paddingBottom: insets.bottom + Spacing.two,
            },
          ]}
          // Bubble phase: the sheet content wins its own touches, while taps on
          // the sheet's padding stay here instead of hitting the backdrop.
          onStartShouldSetResponder={() => true}>
          <ScrollView
            style={styles.previewScroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}>
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <ThemedText style={styles.digits}>{entry.digits}</ThemedText>
                {addedAt ? (
                  <ThemedText themeColor="textSecondary" style={styles.addedAt}>
                    Added  {addedAt}
                  </ThemedText>
                ) : null}
              </View>
              {coordinates ? (
                <ThemedText themeColor="textSecondary" style={styles.coordinates}>
                  {coordinates}
                </ThemedText>
              ) : null}
              {entry.match?.drawDate ? (
                <ThemedText themeColor="textSecondary" style={styles.matchedText}>
                  {`Matched ${entry.match.drawDate}${
                    entry.match.gameCode ? ` · ${entry.match.gameCode}` : ''
                  }`}
                </ThemedText>
              ) : null}
              {trashed ? (
                <ThemedText themeColor="textSecondary" style={styles.matchedText}>
                  {deletedAt ? `In Trash · Moved ${deletedAt}` : 'In Trash'}
                </ThemedText>
              ) : null}
            </View>

            {preview ? (
              <>
                <Pressable
                  onPress={onPlot}
                  accessibilityRole="button"
                  accessibilityLabel={`Plot ${entry.digits} on active board`}
                  style={({ pressed }) => [styles.boardFrame, pressed && styles.pressed]}>
                  <View pointerEvents="none">
                    <AngleBoard
                      grid={preview.grid}
                      highlights={preview.highlights ?? null}
                      style={{ width: boardWidth }}
                    />
                  </View>
                </Pressable>
                <ThemedText themeColor="textSecondary" style={styles.previewHint}>
                  {matchCount === 0
                    ? 'No matching paths on this board · Tap the board to plot'
                    : `${matchLabel} matching path${matchCount === 1 ? '' : 's'} · Tap the board to plot`}
                </ThemedText>
              </>
            ) : null}

            {tags.length > 0 || !trashed ? (
              <View style={styles.tagsSection}>
                <ThemedText style={styles.tagsTitle}>Tags</ThemedText>
                <View style={styles.tagsRow}>
                  {tags.map((tag) => (
                    <TagChip
                      key={tag.id}
                      tag={tag}
                      onRemove={trashed ? undefined : () => onRemoveTag?.(tag.id)}
                    />
                  ))}
                  {tags.length === 0 ? (
                    <ThemedText themeColor="textSecondary" style={styles.noTags}>
                      No tags assigned
                    </ThemedText>
                  ) : null}
                </View>
                {!trashed ? (
                  <SheetAction
                    label={tags.length > 0 ? 'Edit Tags' : 'Assign Tags'}
                    icon="tag"
                    onPress={onOpenTagSelector}
                    theme={theme}
                  />
                ) : null}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.actionArea}>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            {trashed ? (
              <>
                <View style={styles.actionRow}>
                  <SheetAction
                    label="Restore"
                    icon="arrow.clockwise"
                    onPress={() => onRestore?.(entry.id ?? entry.digits)}
                    theme={theme}
                  />
                  <SheetAction
                    label="View Activity"
                    icon="calendar.clock"
                    onPress={() => onViewActivity?.(entry)}
                    theme={theme}
                  />
                </View>
                <View style={styles.actionRow}>
                  <SheetAction
                    label="Delete Permanently"
                    icon="trash"
                    destructive
                    onPress={() => onRequestPermanentDelete?.(entry.id ?? entry.digits)}
                    theme={theme}
                  />
                </View>
                <View style={styles.actionRow}>
                  <SheetAction label="Close" icon="xmark" onPress={onClose} theme={theme} />
                </View>
              </>
            ) : (
              <>
                <View style={styles.actionRow}>
                  <SheetAction label="Plot on Active Board" icon="swap" onPress={onPlot} theme={theme} />
                  <SheetAction
                    label="Edit"
                    icon="square.and.pencil"
                    onPress={() => onEdit?.(entry.id ?? entry.digits)}
                    theme={theme}
                  />
                </View>
                <View style={styles.actionRow}>
                  <SheetAction
                    label={entry.isFavorite ? 'Unfavorite' : 'Favorite'}
                    icon={entry.isFavorite ? 'star' : 'star.slash'}
                    onPress={() => onToggleFavorite?.(entry.id ?? entry.digits, !entry.isFavorite)}
                    theme={theme}
                  />
                  <SheetAction
                    label="Move to Today"
                    icon="calendar.clock"
                    onPress={() => onMoveToToday?.(entry.id)}
                    theme={theme}
                  />
                </View>
                <View style={styles.actionRow}>
                  <SheetAction
                    label="Remove from Collection"
                    icon="trash"
                    destructive
                    onPress={() => onRemove(entry.id ?? entry.digits)}
                    theme={theme}
                  />
                  <SheetAction
                    label="View Activity"
                    icon="calendar.clock"
                    onPress={() => onViewActivity?.(entry)}
                    theme={theme}
                  />
                </View>
                <View style={styles.actionRow}>
                  <SheetAction label="Close" icon="xmark" onPress={onClose} theme={theme} />
                </View>
              </>
            )}
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

/** One half-width sheet action, sized to the platform touch-target token. */
function SheetAction({ label, onPress, theme, icon, destructive = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.action,
        { borderColor: theme.buttonBorder ?? (destructive ? theme.destructive : theme.border) },
        pressed && styles.pressed,
      ]}>
      <View style={styles.actionContent}>
        {icon ? (
          <AppIcon name={icon} size="small" tone={destructive ? 'destructive' : 'text'} />
        ) : null}
        <Text
          style={[
            styles.actionText,
            { color: destructive ? theme.destructive : theme.text },
          ]}>
          {label}
        </Text>
      </View>
    </Pressable>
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
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.two,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
  },
  previewScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  content: {
    gap: Spacing.one,
  },
  actionArea: {
    flexShrink: 0,
    gap: Spacing.one,
  },
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    gap: Spacing.half,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  digits: {
    fontSize: Typography.size.section,
    fontWeight: Typography.weight.bold,
    fontVariant: ['tabular-nums'],
  },
  addedAt: {
    flexShrink: 1,
    textAlign: 'right',
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  matchedText: {
    marginTop: Spacing.half,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  coordinates: {
    marginTop: Spacing.half,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
  previewHint: {
    paddingHorizontal: Spacing.three,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  boardFrame: {
    alignItems: 'center',
  },
  tagsSection: {
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  tagsTitle: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.one,
  },
  noTags: {
    fontSize: Typography.size.caption,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  action: {
    flex: 1,
    minHeight: TouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.two,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
  },
  actionText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
});
