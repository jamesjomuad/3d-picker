import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { CollectionSearchField } from './collection-search-field';

const FILTERS = [
  { value: 'all', title: 'All', labelText: 'Show all saved picks' },
  { value: 'favorites', title: 'Favorites', labelText: 'Show favorite picks only' },
  { value: 'trash', title: 'Trash', labelText: 'Show deleted picks in Trash' },
];

/**
 * Fixed Collection controls: page actions, search, and the active view tabs.
 */
export function CollectionToolbar({
  contentPadding,
  contentWidth,
  filter,
  query,
  selectionMode,
  selectedCount,
  totalCount,
  favoriteCount,
  trashCount,
  visibleCount,
  isTrash,
  onCancelSelection,
  onOpenManual,
  onStartSelection,
  onShare,
  onFilterChange,
  onQueryChange,
  onClearQuery,
}) {
  const theme = useTheme();
  const headerPadding = {
    paddingTop: contentPadding.paddingTop,
    paddingLeft: contentPadding.paddingLeft,
    paddingRight: contentPadding.paddingRight,
  };

  return (
    <View
      style={[
        styles.header,
        headerPadding,
        { backgroundColor: theme.background, borderBottomColor: theme.border },
      ]}>
      <View style={[styles.headerInner, { width: contentWidth }]}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitle}>
            <ThemedText type="default" style={styles.headerTitleText}>
              Collection
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.countText}>
              {selectionMode
                ? `${selectedCount} selected`
                : isTrash
                  ? `${trashCount} ${trashCount === 1 ? 'pick' : 'picks'} in Trash`
                  : `${totalCount} ${totalCount === 1 ? 'pick' : 'picks'} saved`}
            </ThemedText>
          </View>
          {selectionMode ? (
            <View style={styles.headerActions}>
              <Button
                size="sm"
                variant="secondary"
                onPress={onCancelSelection}
                accessibilityLabel="Cancel selection"
                icon="xmark">
                Cancel
              </Button>
            </View>
          ) : isTrash ? (
            <View style={styles.headerActions}>
              {visibleCount > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={onStartSelection}
                  icon="checkmark">
                  Select
                </Button>
              )}
            </View>
          ) : (
            <View style={styles.headerActions}>
              <Button
                size="sm"
                variant="secondary"
                onPress={onOpenManual}
                accessibilityLabel="Add combination"
                icon="plus">
                Add
              </Button>
              {visibleCount > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={onStartSelection}
                  icon="checkmark">
                  Select
                </Button>
              )}
              {totalCount > 0 && (
                <Button
                  size="sm"
                  onPress={onShare}
                  icon="square.and.arrow.up">
                  Share
                </Button>
              )}
            </View>
          )}
        </View>
        <CollectionSearchField
          value={query}
          onChangeText={onQueryChange}
          onClear={onClearQuery}
        />
        <View style={styles.filterRow} accessibilityRole="tablist">
          {FILTERS.map(({ value, title, labelText }) => {
            const count = value === 'all'
              ? totalCount
              : value === 'favorites'
                ? favoriteCount
                : trashCount;
            const label = `${title} (${count})`;
            const isActive = filter === value;

            return (
              <Pressable
                key={value}
                onPress={() => onFilterChange(value)}
                accessibilityRole="tab"
                accessibilityLabel={labelText}
                accessibilityState={{ selected: isActive }}
                style={({ pressed }) => [
                  styles.filterChip,
                  {
                    backgroundColor: isActive ? theme.primary : theme.backgroundElement,
                    borderColor: isActive ? theme.primary : theme.border,
                  },
                  pressed && styles.pressed,
                ]}>
                <ThemedText
                  style={[
                    styles.filterChipText,
                    { color: isActive ? theme.primaryText : theme.text },
                  ]}>
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerInner: {
    alignSelf: 'center',
    paddingBottom: Spacing.two,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: Spacing.two,
  },
  headerTitle: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  headerTitleText: {
    fontSize: Typography.size.title,
    lineHeight: Typography.lineHeight.title,
    fontWeight: Typography.weight.semibold,
  },
  countText: {
    fontSize: Typography.size.body,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  filterChip: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  pressed: {
    opacity: 0.7,
  },
});
