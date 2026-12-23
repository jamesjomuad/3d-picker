import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TagFilterBar } from '@/features/tags/components/tag-filter-bar';

import { CollectionSearchField } from './collection-search-field';

const FILTERS = [
  { value: 'all', title: 'All', labelText: 'Show all saved picks' },
  { value: 'favorites', title: 'Favorites', labelText: 'Show favorite picks only' },
  { value: 'activities', title: 'Activities', labelText: 'Open Collection Activities' },
  { value: 'trash', title: 'Trash', labelText: 'Show deleted picks in Trash' },
];

const SORT_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'recentlyAdded', label: 'Recently added' },
  { value: 'recentlyMatched', label: 'Recently matched' },
  { value: 'mostFrequentlyMatched', label: 'Most frequently matched' },
];

export function CollectionToolbar({
  contentPadding, contentWidth, filter, query, selectionMode, selectedCount,
  totalCount, favoriteCount, trashCount, visibleCount, isTrash,
  allVisibleSelected, onCancelSelection, onSelectAll, onOpenManual, onOpenImport,
  onStartSelection, onShare, onClearAll, onFilterChange, onQueryChange, onClearQuery,
  tags = [], selectedTagIds = [], onToggleTag, onClearTagFilters, onManageTags,
  onOpenActivityLog,
  matchedOnly = false,
  onMatchedOnlyChange,
  sortBy = 'default',
  onSortChange,
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const showSearch = searchOpen || query.length > 0;
  const selectedSort = SORT_OPTIONS.find((option) => option.value === sortBy) ?? SORT_OPTIONS[0];

  function toggleSearch() {
    if (showSearch) {
      onClearQuery();
      setSearchOpen(false);
    } else {
      setSearchOpen(true);
    }
  }

  function chooseAction(action) {
    setMoreOpen(false);
    action();
  }

  function chooseSort(value) {
    setSortOpen(false);
    onSortChange?.(value);
  }

  return (
    <View style={[
      styles.header,
      {
        paddingTop: contentPadding.paddingTop,
        paddingLeft: contentPadding.paddingLeft,
        paddingRight: contentPadding.paddingRight,
        backgroundColor: theme.background,
        borderBottomColor: theme.border,
      },
    ]}>
      <View style={[styles.headerInner, { width: contentWidth }]}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitle}>
            <ThemedText style={styles.headerTitleText}>
              {selectionMode ? `${selectedCount} selected` : 'Collection'}
            </ThemedText>
          </View>
          {selectionMode ? (
            <View style={styles.headerActions}>
              <Button size="sm" variant="ghost" onPress={onSelectAll} disabled={visibleCount === 0}>
                {allVisibleSelected ? 'Deselect All' : 'Select All'}
              </Button>
              <Button size="sm" variant="secondary" onPress={onCancelSelection}>
                Cancel
              </Button>
            </View>
          ) : (
            <View style={styles.headerActions}>
              <IconButton
                symbol={showSearch ? 'xmark' : 'magnifyingglass'}
                accessibilityLabel={showSearch ? 'Close search and clear query' : 'Search Collection'}
                onPress={toggleSearch}
              />
              <IconButton
                symbol="checkmark.circle"
                accessibilityLabel="Select combinations"
                disabled={visibleCount === 0}
                onPress={onStartSelection}
              />
              <IconButton
                symbol="plus"
                accessibilityLabel="Add combination"
                onPress={onOpenManual}
              />
              <IconButton symbol="ellipsis" accessibilityLabel="More Collection actions" onPress={() => setMoreOpen(true)} />
            </View>
          )}
        </View>
        {showSearch && (
          <CollectionSearchField
            value={query}
            onChangeText={onQueryChange}
            onClear={onClearQuery}
            autoFocus={searchOpen}
          />
        )}
        <View style={styles.filterRow} accessibilityRole="tablist">
          {FILTERS.map(({ value, title, labelText }) => {
            const isActivities = value === 'activities';
            const count = value === 'all' ? totalCount : value === 'favorites' ? favoriteCount : value === 'trash' ? trashCount : null;
            const isActive = filter === value;
            return (
              <Pressable
                key={value}
                onPress={() => isActivities ? onOpenActivityLog?.() : onFilterChange(value)}
                accessibilityRole="tab"
                accessibilityLabel={isActivities ? labelText : `${labelText}, ${count}`}
                accessibilityState={{ selected: isActive }}
                style={({ pressed }) => [
                  styles.filterTab,
                  { borderBottomColor: isActive ? theme.primary : 'transparent' },
                  pressed && styles.pressed,
                ]}>
                <ThemedText style={[
                  styles.filterText,
                  { color: isActive ? theme.text : theme.textSecondary },
                ]}>
                  {isActivities ? title : `${title} (${count})`}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {!isTrash && !selectionMode ? (
          <View style={styles.matchControls}>
            <Pressable
              onPress={() => onMatchedOnlyChange?.(!matchedOnly)}
              accessibilityRole="checkbox"
              accessibilityLabel="Show matched combinations only"
              accessibilityState={{ checked: matchedOnly }}
              style={({ pressed }) => [
                styles.matchToggle,
                {
                  borderColor: matchedOnly ? theme.primary : theme.border,
                  backgroundColor: matchedOnly ? theme.backgroundSelected : 'transparent',
                },
                pressed && styles.pressed,
              ]}>
              <AppIcon
                name={matchedOnly ? 'checkmark.circle' : 'slider.horizontal.3'}
                size="small"
                tone={matchedOnly ? 'primary' : 'textSecondary'}
              />
              <ThemedText
                style={[
                  styles.matchToggleText,
                  { color: matchedOnly ? theme.text : theme.textSecondary },
                ]}>
                Matched only
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setSortOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Sort: ${selectedSort.label}`}
              style={({ pressed }) => [styles.sortButton, pressed && styles.pressed]}>
              <AppIcon name="sort" size="small" tone="textSecondary" />
              <ThemedText themeColor="textSecondary" style={styles.sortText}>
                {selectedSort.label}
              </ThemedText>
            </Pressable>
          </View>
        ) : null}
        {!isTrash && (
          <TagFilterBar
            tags={tags}
            selectedIds={selectedTagIds}
            onToggle={onToggleTag}
            onClear={onClearTagFilters}
          />
        )}
      </View>
      <Modal visible={moreOpen && !selectionMode} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMoreOpen(false)} accessibilityRole="button" accessibilityLabel="Close Collection actions">
          <View
            style={[styles.menu, { backgroundColor: theme.backgroundElement, paddingBottom: insets.bottom + Spacing.two }]}
            onStartShouldSetResponder={() => true}>
            <ThemedText style={styles.menuTitle}>Collection actions</ThemedText>
            <ScrollView keyboardShouldPersistTaps="handled">
              <MenuAction label="Import combinations" icon="doc.text" onPress={() => chooseAction(onOpenImport)} />
              <MenuAction label="Manage Tags" icon="tag" onPress={() => chooseAction(onManageTags)} />
              {totalCount > 0 && <MenuAction label="Share Collection" icon="square.and.arrow.up" onPress={() => chooseAction(onShare)} />}
              {!isTrash && totalCount > 0 && <MenuAction label="Clear All" icon="trash" onPress={() => chooseAction(onClearAll)} destructive />}
            </ScrollView>
            <MenuAction label="Cancel" icon="xmark" onPress={() => setMoreOpen(false)} />
          </View>
        </Pressable>
      </Modal>
      <Modal visible={sortOpen && !selectionMode} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSortOpen(false)} accessibilityRole="button" accessibilityLabel="Close sort options">
          <View
            style={[styles.menu, { backgroundColor: theme.backgroundElement, paddingBottom: insets.bottom + Spacing.two }]}
            onStartShouldSetResponder={() => true}>
            <ThemedText style={styles.menuTitle}>Sort Collection</ThemedText>
            {SORT_OPTIONS.map(({ value, label }) => (
              <SortAction
                key={value}
                label={label}
                selected={sortBy === value}
                onPress={() => chooseSort(value)}
              />
            ))}
            <MenuAction label="Cancel" icon="xmark" onPress={() => setSortOpen(false)} />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function SortAction({ label, selected, onPress }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`Sort by ${label.toLowerCase()}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.menuAction, pressed && styles.pressed]}>
      <AppIcon name={selected ? 'checkmark' : 'slider.horizontal.3'} size="action" tone={selected ? 'primary' : 'textSecondary'} />
      <ThemedText style={{ color: selected ? theme.text : theme.textSecondary }}>{label}</ThemedText>
    </Pressable>
  );
}

function MenuAction({ label, icon, onPress, destructive = false }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.menuAction, pressed && styles.pressed]}>
      <AppIcon name={icon} size="action" tone={destructive ? 'destructive' : 'text'} />
      <ThemedText style={{ color: destructive ? theme.destructive : theme.text }}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  headerInner: { alignSelf: 'center' },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.one },
  headerTitle: { flex: 1, minWidth: 0 },
  headerTitleText: { fontSize: Typography.size.title, lineHeight: Typography.lineHeight.title, fontWeight: Typography.weight.semibold },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: Spacing.one },
  filterTab: { minHeight: TouchTarget, paddingHorizontal: Spacing.two, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'center' },
  filterText: { fontSize: Typography.size.body, fontWeight: Typography.weight.semibold },
  matchControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, minHeight: TouchTarget },
  matchToggle: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: BorderRadius.full, paddingHorizontal: Spacing.two },
  matchToggleText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  sortButton: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingHorizontal: Spacing.one },
  sortText: { fontSize: Typography.size.caption },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  menu: { maxHeight: '80%', paddingTop: Spacing.two, paddingHorizontal: Spacing.three, borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
  menuTitle: { fontWeight: Typography.weight.semibold, paddingVertical: Spacing.two },
  menuAction: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.one },
  pressed: { opacity: 0.7 },
});
