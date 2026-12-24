import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { CollectionSummary } from '@/components/basket/collection-summary';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TagFilterBar } from '@/features/tags/components/tag-filter-bar';

import { CollectionSearchField } from './collection-search-field';

const COLLECTION_FILTERS = [
  { value: 'all', title: 'All', labelText: 'Show all saved picks' },
  { value: 'favorites', title: 'Favorites', labelText: 'Show favorite picks only' },
  { value: 'trash', title: 'Trash', labelText: 'Show deleted picks in Trash' },
];

const SORT_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'recentlyAdded', label: 'Recently added' },
  { value: 'recentlyMatched', label: 'Recently matched' },
  { value: 'mostFrequentlyMatched', label: 'Most frequently matched' },
];

const SUM_OPTIONS = Array.from({ length: 28 }, (_, sum) => sum);

export function CollectionToolbar({
  contentPadding, contentWidth, filter, query, selectionMode, selectedCount,
  totalCount, favoriteCount, trashCount, visibleCount, isTrash,
  allVisibleSelected, onCancelSelection, onSelectAll, onOpenManual, onOpenImport,
  onStartSelection, onShare, onClearAll, onFilterChange, onClearAllFilters, onQueryChange, onClearQuery,
  tags = [], selectedTagIds = [], onToggleTag, onClearTagFilters, onManageTags,
  selectedSums = [], onToggleSum, onClearSumFilters,
  onOpenActivityLog,
  summary,
  matchedOnly = false,
  onMatchedOnlyChange,
  sortBy = 'default',
  onSortChange,
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const showSearch = searchOpen || query.length > 0;
  const selectedSort = SORT_OPTIONS.find((option) => option.value === sortBy) ?? SORT_OPTIONS[0];
  const activeFilterCount = (filter === 'all' ? 0 : 1)
    + (matchedOnly ? 1 : 0)
    + selectedTagIds.length
    + selectedSums.length;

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
        <View style={styles.filterActions}>
          <Pressable
            onPress={() => setFilterOpen(true)}
            hitSlop={{ top: Spacing.one, bottom: Spacing.one }}
            accessibilityRole="button"
            accessibilityLabel={activeFilterCount > 0
              ? `Filters, ${activeFilterCount} active`
              : 'Filters'}
            accessibilityState={{ selected: activeFilterCount > 0 }}
            style={({ pressed }) => [
              styles.filtersButton,
              {
                borderColor: activeFilterCount > 0 ? theme.primary : theme.border,
                backgroundColor: activeFilterCount > 0 ? theme.backgroundSelected : 'transparent',
              },
              pressed && styles.pressed,
            ]}>
            <AppIcon name="slider.horizontal.3" size="small" tone={activeFilterCount > 0 ? 'primary' : 'textSecondary'} />
            <ThemedText style={[
              styles.filtersButtonText,
              { color: activeFilterCount > 0 ? theme.text : theme.textSecondary },
            ]}>
              Filters
            </ThemedText>
            {activeFilterCount > 0 ? (
              <View style={[styles.filterCountBadge, { backgroundColor: theme.primary }]}>
                <ThemedText style={[styles.filterCountText, { color: theme.primaryText }]}>
                  {activeFilterCount}
                </ThemedText>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => onOpenActivityLog?.()}
            accessibilityRole="button"
            accessibilityLabel="Open Collection Activities"
            style={({ pressed }) => [styles.activityButton, pressed && styles.pressed]}>
            <ThemedText themeColor="textSecondary" style={styles.activityText}>Activities</ThemedText>
          </Pressable>
          <View style={styles.flexSpacer} />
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
      </View>
      {summary ? <CollectionSummary summary={summary} width={contentWidth} /> : null}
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
      <Modal
        visible={filterOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterOpen(false)}
        testID="collection-filter-interface">
        <Pressable
          style={styles.backdrop}
          onPress={() => setFilterOpen(false)}
          accessibilityRole="button"
          accessibilityLabel="Close filters">
          <View
            style={[
              styles.filterSheet,
              {
                backgroundColor: theme.backgroundElement,
                paddingBottom: insets.bottom + Spacing.three,
              },
            ]}
            onStartShouldSetResponder={() => true}>
            <View style={[styles.filterHeader, { borderBottomColor: theme.border }]}>
              <View style={styles.filterHeading}>
                <ThemedText style={styles.filterTitle}>Filters</ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.filterSubtitle}>
                  {activeFilterCount === 0 ? 'No filters applied' : `${activeFilterCount} active`}
                </ThemedText>
              </View>
              <Button
                size="sm"
                variant="ghost"
                disabled={activeFilterCount === 0}
                onPress={onClearAllFilters}>
                Clear all
              </Button>
              <IconButton
                symbol="xmark"
                accessibilityLabel="Close filters"
                onPress={() => setFilterOpen(false)}
              />
            </View>
            <ScrollView
              contentContainerStyle={styles.filterContent}
              keyboardShouldPersistTaps="handled">
              <View style={styles.filterSection}>
                <ThemedText style={styles.filterSectionTitle}>Collection</ThemedText>
                <View style={styles.collectionOptions}>
                  {COLLECTION_FILTERS.map(({ value, title, labelText }) => {
                    const count = value === 'all'
                      ? totalCount
                      : value === 'favorites' ? favoriteCount : trashCount;
                    const selected = filter === value;
                    return (
                      <FilterOption
                        key={value}
                        label={`${title} (${count})`}
                        accessibilityLabel={`${labelText}, ${count}`}
                        selected={selected}
                        onPress={() => onFilterChange(value)}
                      />
                    );
                  })}
                </View>
              </View>
              <View style={styles.filterSection}>
                <ThemedText style={styles.filterSectionTitle}>Results</ThemedText>
                <Pressable
                  onPress={() => onMatchedOnlyChange?.(!matchedOnly)}
                  disabled={isTrash}
                  accessibilityRole="checkbox"
                  accessibilityLabel="Show matched combinations only"
                  accessibilityState={{ checked: matchedOnly, disabled: isTrash }}
                  style={({ pressed }) => [
                    styles.matchToggle,
                    {
                      borderColor: matchedOnly ? theme.primary : theme.border,
                      backgroundColor: matchedOnly ? theme.backgroundSelected : 'transparent',
                      opacity: isTrash ? 0.55 : 1,
                    },
                    pressed && !isTrash && styles.pressed,
                  ]}>
                  <AppIcon
                    name={matchedOnly ? 'checkmark.circle' : 'slider.horizontal.3'}
                    size="small"
                    tone={matchedOnly ? 'primary' : 'textSecondary'}
                  />
                  <View style={styles.matchToggleCopy}>
                    <ThemedText style={[
                      styles.matchToggleText,
                      { color: matchedOnly ? theme.text : theme.textSecondary },
                    ]}>
                      Matched only
                    </ThemedText>
                    <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                      Exact or Rambol matches in loaded Results
                    </ThemedText>
                  </View>
                </Pressable>
                {isTrash ? (
                  <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                    Match filters are not applied while viewing Trash.
                  </ThemedText>
                ) : null}
              </View>
              <View style={styles.filterSection}>
                <View style={styles.tagSectionHeading}>
                  <ThemedText style={styles.filterSectionTitle}>Sum</ThemedText>
                  {selectedSums.length > 0 ? (
                    <View style={styles.sumSectionActions}>
                      <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                        {`${selectedSums.length} selected`}
                      </ThemedText>
                      <Pressable
                        onPress={onClearSumFilters}
                        accessibilityRole="button"
                        accessibilityLabel="Clear sum filters"
                        style={styles.clearSumButton}>
                        <ThemedText themeColor="textSecondary" style={styles.clearSumText}>
                          Clear
                        </ThemedText>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                  Show picks whose three digits total a selected value.
                </ThemedText>
                <View style={styles.sumGrid}>
                  {SUM_OPTIONS.map((sum) => {
                    const selected = selectedSums.includes(sum);
                    return (
                      <Pressable
                        key={sum}
                        testID={`collection-sum-filter-${sum}`}
                        onPress={() => onToggleSum?.(sum)}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`Sum ${sum}`}
                        accessibilityState={{ checked: selected }}
                        style={({ pressed }) => [
                          styles.sumOption,
                          {
                            borderColor: selected ? theme.primary : theme.border,
                            backgroundColor: selected ? theme.backgroundSelected : 'transparent',
                          },
                          pressed && styles.pressed,
                        ]}>
                        <ThemedText style={[
                          styles.sumOptionText,
                          { color: selected ? theme.text : theme.textSecondary },
                        ]}>
                          {sum}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              {!isTrash ? (
                <View style={styles.filterSection}>
                  <View style={styles.tagSectionHeading}>
                    <ThemedText style={styles.filterSectionTitle}>Tags</ThemedText>
                    {selectedTagIds.length > 0 ? (
                      <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                        {`${selectedTagIds.length} selected`}
                      </ThemedText>
                    ) : null}
                  </View>
                  {tags.length > 0 ? (
                    <>
                      <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                        Show picks with any selected tag.
                      </ThemedText>
                      <TagFilterBar
                        tags={tags}
                        selectedIds={selectedTagIds}
                        onToggle={onToggleTag}
                        onClear={onClearTagFilters}
                      />
                    </>
                  ) : (
                    <ThemedText themeColor="textSecondary" style={styles.filterHint}>
                      No tags yet. Create tags from More Collection actions.
                    </ThemedText>
                  )}
                </View>
              ) : null}
            </ScrollView>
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

function FilterOption({ label, accessibilityLabel, selected, onPress }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.filterOption,
        {
          borderColor: selected ? theme.primary : theme.border,
          backgroundColor: selected ? theme.backgroundSelected : 'transparent',
        },
        pressed && styles.pressed,
      ]}>
      <AppIcon name={selected ? 'checkmark.circle' : 'circle'} size="small" tone={selected ? 'primary' : 'textSecondary'} />
      <ThemedText style={[
        styles.filterOptionText,
        { color: selected ? theme.text : theme.textSecondary },
      ]}>
        {label}
      </ThemedText>
    </Pressable>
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
  filterActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one, marginTop: Spacing.one, minHeight: TouchTarget },
  filtersButton: { minHeight: TouchTarget - Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: BorderRadius.full, paddingHorizontal: Spacing.two },
  filtersButtonText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  filterCountBadge: { minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.one, borderRadius: BorderRadius.full },
  filterCountText: { fontSize: Typography.size.caption - 2, lineHeight: Typography.lineHeight.caption - 4, fontWeight: Typography.weight.semibold, fontVariant: ['tabular-nums'] },
  activityButton: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.two },
  activityText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  flexSpacer: { flex: 1 },
  matchToggle: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.two },
  matchToggleCopy: { flex: 1, gap: Spacing.half },
  matchToggleText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  sortButton: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingHorizontal: Spacing.one },
  sortText: { fontSize: Typography.size.caption },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  menu: { maxHeight: '80%', paddingTop: Spacing.two, paddingHorizontal: Spacing.three, borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
  filterSheet: { maxHeight: '85%', paddingHorizontal: Spacing.three, paddingTop: Spacing.three, borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
  filterHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingBottom: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  filterHeading: { flex: 1, gap: Spacing.half },
  filterTitle: { fontSize: Typography.size.subtitle, fontWeight: Typography.weight.semibold },
  filterSubtitle: { fontSize: Typography.size.caption },
  filterContent: { gap: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.three },
  filterSection: { gap: Spacing.one },
  filterSectionTitle: { fontSize: Typography.size.body, fontWeight: Typography.weight.semibold },
  collectionOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  filterOption: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: BorderRadius.full, paddingHorizontal: Spacing.two },
  filterOptionText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  sumSectionActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  clearSumButton: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.one },
  clearSumText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold },
  sumGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  sumOption: { width: TouchTarget, height: TouchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: BorderRadius.md },
  sumOptionText: { fontSize: Typography.size.caption, fontWeight: Typography.weight.semibold, fontVariant: ['tabular-nums'] },
  filterHint: { fontSize: Typography.size.caption, lineHeight: Typography.lineHeight.caption },
  tagSectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  menuTitle: { fontWeight: Typography.weight.semibold, paddingVertical: Spacing.two },
  menuAction: { minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.one },
  pressed: { opacity: 0.7 },
});
