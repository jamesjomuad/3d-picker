import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { BorderRadius, Interaction, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { getGroupSelectionState } from '@/utils/basket-selection';

const CHECKBOX_SIZE = 22;
const CHECKBOX_HIT_SLOP = 11;

/**
 * Always-expanded date header for a Collection group card.
 *
 * No disclosure control: every group stays open, so the header presents the
 * group checkbox, the local date label and how many combinations it holds. The
 * checkbox appears only in selection mode and reflects the group's visible
 * entries: unchecked, checked, or indeterminate when only some are selected.
 *
 * It subscribes to the selection store itself, so a toggle re-renders this
 * small header and not the group card or its rows.
 *
 * @param {Object} props
 * @param {string} props.title - Today, Yesterday, or full local date
 * @param {number} props.count - visible combinations saved on that date
 * @param {Array<{id?: string, digits: string}>} props.entries - visible group entries
 * @param {(ids: Array<string>) => void} [props.onToggleGroup]
 * @param {number} [props.width] - centred column width
 */
export function CollectionSectionHeader({ title, count, entries, onToggleGroup, width }) {
  const theme = useTheme();
  const ids = useMemo(
    () => entries.map((entry) => entry.id ?? entry.digits),
    [entries]
  );
  const selectionMode = useCollectionSelectionStore((state) => state.selectionMode);
  const selectionState = useCollectionSelectionStore((state) =>
    getGroupSelectionState(state.selectedIds, ids)
  );

  const checked = selectionState === 'all';
  const indeterminate = selectionState === 'some';
  const actionLabel = checked ? 'Deselect' : 'Select';

  return (
    <View style={[styles.header, { width }]} accessibilityRole="header">
      <View style={styles.titleRow}>
        {selectionMode ? (
          <Pressable
            onPress={() => onToggleGroup?.(ids)}
            hitSlop={CHECKBOX_HIT_SLOP}
            accessibilityRole="checkbox"
            accessibilityLabel={`${actionLabel} all ${count} ${
              count === 1 ? 'combination' : 'combinations'
            } on ${title}`}
            accessibilityState={{
              checked: checked ? true : indeterminate ? 'mixed' : false,
            }}
            style={({ pressed }) => [
              styles.checkboxButton,
              pressed && styles.pressed,
            ]}>
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: checked || indeterminate ? theme.primary : theme.border,
                  backgroundColor:
                    checked || indeterminate ? theme.primary : theme.background,
                },
              ]}>
              {checked || indeterminate ? (
                <AppIcon
                  name={checked ? 'checkmark' : 'minus'}
                  size="inline"
                  tone="primaryText"
                />
              ) : null}
            </View>
          </Pressable>
        ) : null}
        <ThemedText type="smallBold" style={styles.title} numberOfLines={1}>
          {title}
        </ThemedText>
      </View>
      <ThemedText themeColor="textSecondary" style={styles.count}>
        {count} {count === 1 ? 'combination' : 'combinations'}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingBottom: Spacing.two,
  },
  titleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  checkboxButton: {
    width: CHECKBOX_SIZE,
    height: CHECKBOX_SIZE,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: CHECKBOX_SIZE,
    height: CHECKBOX_SIZE,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: Interaction.pressedOpacity,
  },
  title: {
    flexShrink: 1,
    fontSize: Typography.size.bodyLarge,
    fontWeight: Typography.weight.semibold,
    lineHeight: Typography.lineHeight.bodyLarge,
  },
  count: {
    flexShrink: 0,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
});
