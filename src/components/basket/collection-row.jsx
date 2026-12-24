import { memo, useCallback, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { SwipeActionRow } from '@/components/ui/swipe-action-row';
import {
  BorderRadius,
  Fonts,
  IconSize,
  Interaction,
  Spacing,
  TouchTarget,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { EMPTY_TAGS, useTagStore } from '@/features/tags/store/tagStore';
import {
  selectionModeProgress,
} from '@/store/collectionSelectionVisuals';
import { formatAddedTime } from '@/utils/basket-format';
import { getPathReference } from '@/utils/cell-reference';
import { getDigitSum } from '@/utils/digit-sum';
import { formatCollectionMatchDate } from '@/utils/collection-results';
import { TagChip } from '@/features/tags/components/tag-chip';

const CHECKBOX_SIZE = 22;
const FAVORITE_ICON_SIZE = IconSize.small;
const FAVORITE_HIT_SLOP = Math.max(0, (TouchTarget - FAVORITE_ICON_SIZE) / 2);
const DRAG_HANDLE_WIDTH = IconSize.small + Spacing.two;
const DRAG_HANDLE_HIT_SLOP = Math.max(0, (TouchTarget - DRAG_HANDLE_WIDTH) / 2);

/**
 * One saved pick inside a date group card.
 *
 * Digits lead with the digit sum beside them, and the
 * local time plus a quiet chevron sit on the right. The row has no card
 * surface of its own: the group card owns the surface, and only thin dividers
 * separate rows. Press and selected states change opacity/background without
 * moving any content.
 *
 * Selection is subscribed at row level: a toggle re-renders only the row whose
 * checked flag changed. Mode changes drive checkbox/chevron opacity and swipe
 * enablement through shared values, so entering selection mode never re-renders
 * every row. The row stays mounted throughout.
 *
 * @param {Object} props
 * @param {{id?: string, digits: string, path: Array, addedAt?: string|number, isFavorite?: boolean, match?: {resultId: string, drawDate?: string, gameCode?: string|null, at?: string|null}}} props.entry
 * @param {boolean} [props.selected=false] - detail sheet target
 * @param {boolean} [props.showDivider=false]
 * @param {number} [props.width]
 * @param {(id: string) => void} [props.onSelect]
 * @param {(id: string) => void} [props.onRequestEdit]
 * @param {(id: string) => void} [props.onRequestRemove]
 * @param {(id: string, isFavorite: boolean) => void} [props.onToggleFavorite]
 * @param {Object|null} [props.matchSummary] - details from the persisted match record
 * @param {(digits: string) => void} [props.onShowMatches]
 * @param {boolean} [props.trashed=false] - render Trash actions instead of active ones
 * @param {(id: string) => void} [props.onRestore]
 * @param {(id: string) => void} [props.onRequestPermanentDelete]
 * @param {() => void} [props.drag]
 * @param {boolean} [props.isDragging=false]
 */
export const CollectionRow = memo(function CollectionRow({
  entry,
  selected = false,
  showDivider = false,
  width,
  onSelect,
  onRequestEdit,
  onRequestRemove,
  onToggleFavorite,
  matchSummary,
  onShowMatches,
  trashed = false,
  onRestore,
  onRequestPermanentDelete,
  drag,
  isDragging = false,
}) {
  const theme = useTheme();
  const { digits } = entry;
  const entryId = entry.id ?? digits;
  const isFavorite = entry.isFavorite === true;
  const isMatched = matchSummary?.isMatched === true;
  const matchType = matchSummary?.primaryType ?? null;
  const rowRef = useRef(null);
  const checked = useCollectionSelectionStore((state) => state.selectedIds.has(entryId));
  const tags = useTagStore((state) => state.assignments[entryId] ?? EMPTY_TAGS);
  const time = useMemo(() => formatAddedTime(entry.addedAt), [entry.addedAt]);
  const deletedTime = useMemo(
    () => (trashed ? formatAddedTime(entry.deletedAt) : ''),
    [entry.deletedAt, trashed]
  );
  const coordinates = useMemo(
    () => getPathReference(entry.path).split(' → ').join(' · '),
    [entry.path]
  );
  const digitSum = useMemo(() => getDigitSum(digits), [digits]);

  // Read once for initial native props. Later mode changes are applied to the
  // mounted view, not through a React subscription.
  const modeAtRender = useCollectionSelectionStore.getState().selectionMode;

  const handleRowPress = useCallback(() => {
    if (useCollectionSelectionStore.getState().selectionMode) {
      useCollectionSelectionStore.getState().toggleSelected(entryId);
      return;
    }
    onSelect?.(entryId);
  }, [entryId, onSelect]);

  const handleFavoritePress = useCallback(
    (event) => {
      event?.stopPropagation?.();
      onToggleFavorite?.(entryId, !isFavorite);
    },
    [entryId, isFavorite, onToggleFavorite]
  );

  const handleShowMatches = useCallback(
    (event) => {
      if (useCollectionSelectionStore.getState().selectionMode) return;
      event?.stopPropagation?.();
      onShowMatches?.(digits);
    },
    [digits, onShowMatches]
  );

  const rowActions = useMemo(
    () =>
      trashed
        ? [
            {
              key: 'restore',
              label: 'Restore',
              icon: 'arrow.clockwise',
              tone: 'default',
              accessibilityLabel: `Restore ${digits} from Trash`,
              onPress: () => onRestore?.(entryId),
            },
            {
              key: 'delete',
              label: 'Delete',
              icon: 'trash',
              tone: 'destructive',
              accessibilityLabel: `Delete ${digits} permanently`,
              onPress: () => onRequestPermanentDelete?.(entryId),
            },
          ]
        : [
            {
              key: 'edit',
              label: 'Edit',
              icon: 'square.and.pencil',
              tone: 'default',
              accessibilityLabel: `Edit ${digits}`,
              onPress: () => onRequestEdit?.(entryId),
            },
            {
              key: 'remove',
              label: 'Remove',
              icon: 'trash',
              tone: 'destructive',
              accessibilityLabel: `Remove ${digits} from the basket`,
              onPress: () => onRequestRemove?.(entryId),
            },
          ],
    [
      digits,
      entryId,
      onRequestEdit,
      onRequestPermanentDelete,
      onRequestRemove,
      onRestore,
      trashed,
    ]
  );

  const highlighted = selected || checked || isDragging;
  const surfaceStyle = useMemo(
    () => [
      {
        backgroundColor: highlighted
          ? theme.backgroundSelected
          : isMatched
            ? theme.successSurface
            : theme.backgroundElement,
      },
    ],
    [
      highlighted,
      isMatched,
      theme.backgroundElement,
      theme.backgroundSelected,
      theme.successSurface,
    ]
  );

  const lastMatchedDate = matchSummary?.latestMatch?.record?.drawDate
    ? formatCollectionMatchDate(matchSummary.latestMatch.record.drawDate)
    : '';
  const hasBothMatchTypes = matchSummary?.exactCount > 0 && matchSummary?.rambolCount > 0;
  const matchCountsLabel = hasBothMatchTypes
    ? `Exact · ${matchSummary.exactCount} ${matchSummary.exactCount === 1 ? 'match' : 'matches'} · Rambol · ${matchSummary.rambolCount} ${matchSummary.rambolCount === 1 ? 'match' : 'matches'}`
    : matchType
      ? `${matchType === 'exact' ? 'Exact' : 'Rambol'} · ${matchSummary?.matchCount ?? 1} ${(matchSummary?.matchCount ?? 1) === 1 ? 'match' : 'matches'}`
      : `${matchSummary?.matchCount ?? 1} saved ${(matchSummary?.matchCount ?? 1) === 1 ? 'match' : 'matches'}`;
  const matchedSuffix = isMatched
    ? `, ${matchCountsLabel}${lastMatchedDate ? `, last matched ${lastMatchedDate}` : ''}`
    : '';
  const browseLabel = trashed
    ? `Open Trash details for ${digits}, at ${coordinates}, added ${time}${matchedSuffix}`
    : `Open details for ${digits}, at ${coordinates}, added ${time}${matchedSuffix}`;
  const selectLabel = trashed
    ? `Select ${digits} in Trash, added ${time}`
    : `Select ${digits}, at ${coordinates}, added ${time}`;

  // Browse mode collapses the checkbox entirely. Animating width and spacing
  // keeps the row's text aligned without re-rendering when mode changes.
  const checkboxStyle = useAnimatedStyle(() => {
    const progress = selectionModeProgress.get();
    return {
      opacity: progress,
      width: interpolate(progress, [0, 1], [0, CHECKBOX_SIZE]),
      marginRight: interpolate(progress, [0, 1], [0, Spacing.two]),
      marginTop: interpolate(progress, [0, 1], [0, Spacing.one]),
      borderWidth: interpolate(progress, [0, 1], [0, 1]),
    };
  });
  const chevronStyle = useAnimatedStyle(() => ({
    opacity: 1 - selectionModeProgress.get(),
  }));

  const syncAccessibility = useCallback(
    (active) => {
      rowRef.current?.setNativeProps?.({
        accessibilityRole: active ? 'checkbox' : 'button',
        accessibilityLabel: active ? selectLabel : browseLabel,
        accessibilityState: active ? { checked } : { selected },
      });
    },
    [browseLabel, checked, selectLabel, selected]
  );

  useAnimatedReaction(
    () => selectionModeProgress.get() === 1,
    (active) => {
      runOnJS(syncAccessibility)(active);
    }
  );

  const content = (
    <Pressable
      ref={rowRef}
      onPress={handleRowPress}
      accessibilityRole={modeAtRender ? 'checkbox' : 'button'}
      accessibilityLabel={modeAtRender ? selectLabel : browseLabel}
      accessibilityState={modeAtRender ? { checked } : { selected }}
      style={({ pressed }) => [
        styles.row,
        {
          width,
          borderTopColor: theme.border,
          paddingLeft: drag ? Spacing.one : Spacing.three + Spacing.half,
        },
        showDivider && styles.divider,
        highlighted && {
          borderRadius: BorderRadius.sm,
          backgroundColor: theme.backgroundSelected,
        },
        pressed && styles.pressed,
      ]}>
      <Animated.View
        style={[
          styles.checkbox,
          checkboxStyle,
          {
            borderColor: checked ? theme.primary : theme.border,
            backgroundColor: checked ? theme.primary : theme.background,
          },
        ]}>
        <AppIcon
          name="checkmark"
          size="inline"
          tone="primaryText"
          style={checked ? styles.checkVisible : styles.checkHidden}
        />
      </Animated.View>
      {drag ? (
        <Pressable
          onPress={(event) => event?.stopPropagation?.()}
          onPressIn={(event) => event?.stopPropagation?.()}
          onLongPress={(event) => {
            event?.stopPropagation?.();
            drag();
          }}
          delayLongPress={150}
          hitSlop={{
            left: DRAG_HANDLE_HIT_SLOP,
            right: DRAG_HANDLE_HIT_SLOP,
            top: Spacing.two,
            bottom: TouchTarget - Typography.lineHeight.subtitle - Spacing.two,
          }}
          accessibilityRole="button"
          accessibilityLabel={`Reorder ${digits}`}
          accessibilityHint="Press and hold, then drag to change the order"
          style={({ pressed }) => [
            styles.dragHandle,
            pressed && styles.favoritePressed,
          ]}>
          <AppIcon
            name="drag.handle"
            size="small"
            tone={isDragging ? 'primary' : 'textSecondary'}
          />
        </Pressable>
      ) : null}
      <View style={styles.primary}>
        <View style={styles.digitsLine}>
          <ThemedText numberOfLines={1} style={styles.digits}>
            {digits}
          </ThemedText>
          {digitSum !== null ? (
            <ThemedText
              numberOfLines={1}
              style={[styles.digitSum, { color: theme.textSecondary }]}>
              Σ {digitSum}
            </ThemedText>
          ) : null}
          {matchType ? (
            <View
              style={[
                styles.matchBadge,
                matchType === 'exact'
                  ? {
                      backgroundColor: theme.successSurface,
                      borderColor: theme.success,
                    }
                  : matchType === 'rambol'
                    ? {
                      backgroundColor: theme.lotteryBallMuted,
                      borderColor: theme.lotteryBallMutedBorder,
                    }
                    : {
                        backgroundColor: theme.backgroundElement,
                        borderColor: theme.border,
                      },
              ]}>
              <ThemedText
                numberOfLines={1}
                style={[
                  styles.matchBadgeText,
                  {
                    color:
                      matchType === 'exact'
                        ? theme.success
                        : matchType === 'rambol' ? theme.lotteryBallMutedText : theme.textSecondary,
                  },
                ]}>
                {matchType === 'exact' ? 'Exact' : matchType === 'rambol' ? 'Rambol' : 'Matched'}
              </ThemedText>
            </View>
          ) : null}
        </View>
        {matchSummary?.isMatched ? (
          <Pressable
            onPress={handleShowMatches}
            onPressIn={(event) => {
              if (!useCollectionSelectionStore.getState().selectionMode) {
                event?.stopPropagation?.();
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={`View matches for ${digits}: ${matchCountsLabel}${lastMatchedDate ? `, last matched ${lastMatchedDate}` : ''}`}
            style={({ pressed }) => [
              styles.matchDetails,
              pressed && styles.pressed,
            ]}>
            <ThemedText numberOfLines={1} style={styles.matchDetailsText}>
              {hasBothMatchTypes ? (
                <>
                  <ThemedText style={{ color: theme.success }}>
                    {`Exact · ${matchSummary.exactCount} ${matchSummary.exactCount === 1 ? 'match' : 'matches'}`}
                  </ThemedText>
                  <ThemedText themeColor="textSecondary"> · </ThemedText>
                  <ThemedText style={{ color: theme.lotteryBallMutedText }}>
                    {`Rambol · ${matchSummary.rambolCount} ${matchSummary.rambolCount === 1 ? 'match' : 'matches'}`}
                  </ThemedText>
                </>
              ) : (
                <ThemedText
                  style={{
                    color: matchType === 'exact' ? theme.success : theme.lotteryBallMutedText,
                  }}>
                  {matchCountsLabel}
                </ThemedText>
              )}
            </ThemedText>
            {lastMatchedDate ? (
              <ThemedText
                numberOfLines={1}
                themeColor="textSecondary"
                style={styles.matchDate}>
                {`Last matched: ${lastMatchedDate}`}
              </ThemedText>
            ) : null}
          </Pressable>
        ) : null}
        {trashed ? (
          <ThemedText
            numberOfLines={1}
            style={[styles.coordinates, { color: theme.textSecondary }]}>
            {`Moved to Trash ${deletedTime}`}
          </ThemedText>
        ) : null}
      </View>
      <View style={styles.trailing}>
        {tags.length > 0 ? (
          <View style={styles.tagsLine} accessibilityLabel={`${tags.length} assigned tags`}>
            {tags.slice(0, 2).map((tag) => (
              <TagChip key={tag.id} tag={tag} compact />
            ))}
            {tags.length > 2 ? (
              <ThemedText themeColor="textSecondary" style={styles.moreTags}>
                {`+${tags.length - 2}`}
              </ThemedText>
            ) : null}
          </View>
        ) : null}
        <ThemedText
          numberOfLines={1}
          style={[styles.time, { color: theme.textSecondary }]}>
          {time}
        </ThemedText>
        <Animated.View style={[styles.chevron, chevronStyle]}>
          <AppIcon name="chevron.right" size="small" tone="textSecondary" />
        </Animated.View>
      </View>
      {trashed ? null : (
        <Pressable
          onPress={handleFavoritePress}
          onPressIn={(event) => event?.stopPropagation?.()}
          hitSlop={FAVORITE_HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel={
            isFavorite
              ? `Remove ${digits} from favorites`
              : `Add ${digits} to favorites`
          }
          accessibilityState={{ selected: isFavorite }}
          style={({ pressed }) => [
            styles.favoriteButton,
            pressed && styles.favoritePressed,
          ]}>
          <AppIcon
            name={isFavorite ? 'star' : 'star.slash'}
            size="small"
            tone={isFavorite ? 'lotteryBall' : 'textSecondary'}
          />
        </Pressable>
      )}
    </Pressable>
  );

  return (
    <SwipeActionRow rowId={entryId} actions={rowActions} contentStyle={surfaceStyle}>
      {content}
    </SwipeActionRow>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: TouchTarget,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three + Spacing.half,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: Interaction.pressedOpacity,
  },
  checkbox: {
    height: CHECKBOX_SIZE,
    flexShrink: 0,
    overflow: 'hidden',
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkVisible: {
    opacity: 1,
  },
  checkHidden: {
    opacity: 0,
  },
  primary: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.two,
    gap: Spacing.half,
  },
  digits: {
    fontSize: Typography.size.subtitle,
    lineHeight: Typography.lineHeight.subtitle,
    fontWeight: Typography.weight.semibold,
    fontFamily: Fonts.mono,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  digitsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: Spacing.one,
  },
  digitSum: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  matchBadge: {
    flexShrink: 0,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.half / 2,
  },
  matchBadgeText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    letterSpacing: 0.4,
  },
  coordinates: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
  matchDetails: {
    alignSelf: 'flex-start',
    gap: Spacing.half,
    paddingVertical: Spacing.half,
  },
  matchDetailsText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
  },
  matchDate: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  tagsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
    minWidth: 0,
  },
  moreTags: {
    fontSize: Typography.size.caption,
    flexShrink: 0,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '60%',
    gap: Spacing.one,
    marginRight: Spacing.two,
    paddingTop: Spacing.one,
  },
  chevron: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  time: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
  favoriteButton: {
    width: FAVORITE_ICON_SIZE,
    height: FAVORITE_ICON_SIZE,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.two,
  },
  favoritePressed: {
    opacity: Interaction.pressedOpacity,
  },
  dragHandle: {
    width: DRAG_HANDLE_WIDTH,
    height: Typography.lineHeight.subtitle,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
