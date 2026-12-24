import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Loading, error, and resolved-empty states for the Collection list.
 */
export function CollectionEmptyState({
  isLoaded,
  isLoading,
  loadError,
  width,
  hasQuery,
  isTrash,
  hasFavoritesFilter,
  hasTagFilter = false,
  hasSumFilter = false,
  hasCollectionItems = true,
  isMatchedOnly = false,
  searchSuggestion = null,
  onRetry,
  onClearQuery,
  onClearMatchedOnly,
  onShowAll,
  onGoToPicker,
  onClearTagFilters,
  onClearSumFilters,
  onClearAllFilters,
}) {
  const theme = useTheme();

  if (!isLoaded) {
    return (
      <View style={[styles.container, { width }]}>
        {loadError ? (
          <>
            <ThemedText themeColor="textSecondary" style={styles.text}>
              Your Collection could not be loaded. Your saved picks have not been changed.
            </ThemedText>
            <Button
              size="sm"
              onPress={onRetry}
              loading={isLoading}
              icon="arrow.clockwise">
              Retry
            </Button>
          </>
        ) : (
          <>
            <ActivityIndicator color={theme.primary} />
            <ThemedText themeColor="textSecondary" style={styles.text}>
              Loading Collection...
            </ThemedText>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.container, { width }]}>
      {hasSumFilter && (hasTagFilter || isMatchedOnly) ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            No picks match the selected filters.
          </ThemedText>
          <Button size="sm" onPress={onClearAllFilters} icon="xmark.circle">
            Clear all filters
          </Button>
        </>
      ) : hasSumFilter && hasQuery ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {`No ${isTrash ? 'trashed ' : ''}picks match the selected sums and that search.`}
          </ThemedText>
          <Button size="sm" onPress={onClearSumFilters} icon="xmark.circle">
            Clear sum filters
          </Button>
          <Button size="sm" variant="ghost" onPress={onClearQuery} icon="magnifyingglass">
            Clear search
          </Button>
        </>
      ) : hasSumFilter ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            No picks match the selected sums.
          </ThemedText>
          <Button size="sm" onPress={onClearSumFilters} icon="xmark.circle">
            Clear sum filters
          </Button>
        </>
      ) : hasTagFilter && isMatchedOnly ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {`No combinations match the selected tags${hasQuery ? ' and search' : ''} and Matched Only in the currently loaded Results.`}
          </ThemedText>
          <Button size="sm" onPress={onClearMatchedOnly} icon="slider.horizontal.3">
            Show all picks
          </Button>
        </>
      ) : hasTagFilter ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            No picks match the selected tags and current filters.
          </ThemedText>
          <Button size="sm" onPress={onClearTagFilters} icon="xmark.circle">
            Clear tag filters
          </Button>
        </>
      ) : hasQuery ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {isMatchedOnly
              ? 'No combinations matching that search were found in the currently loaded Results.'
              : `No ${isTrash ? 'trashed ' : ''}picks match that search. Try a shorter digit sequence or a cell reference like A1.`}
          </ThemedText>
          {searchSuggestion}
          <Button size="sm" onPress={onClearQuery} icon="xmark.circle">
            Clear search
          </Button>
          {isMatchedOnly ? (
            <Button size="sm" variant="ghost" onPress={onClearMatchedOnly} icon="slider.horizontal.3">
              Show all picks
            </Button>
          ) : null}
        </>
      ) : !isTrash && !hasFavoritesFilter && !hasCollectionItems ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            The basket is empty. Generate combinations in Fun Pick and tap Add on the
            ones worth keeping — they collect here and stay saved.
          </ThemedText>
          <Button size="sm" onPress={onGoToPicker} icon="sparkles">
            Go to Fun Pick
          </Button>
        </>
      ) : isMatchedOnly ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            No matches were found in the currently loaded Results.
          </ThemedText>
          <Button size="sm" onPress={onClearMatchedOnly} icon="slider.horizontal.3">
            Show all picks
          </Button>
        </>
      ) : isTrash ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            Trash is empty. Removed picks appear here until you restore them or delete
            them permanently.
          </ThemedText>
          <Button size="sm" onPress={onShowAll} icon="arrow.clockwise">
            Show all picks
          </Button>
        </>
      ) : hasFavoritesFilter ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            No favorites yet. Tap a star on any saved pick to keep it here.
          </ThemedText>
          <Button size="sm" onPress={onShowAll} icon="star.slash">
            Show all picks
          </Button>
        </>
      ) : (
        <>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            The basket is empty. Generate combinations in Fun Pick and tap Add on the
            ones worth keeping — they collect here and stay saved.
          </ThemedText>
          <Button size="sm" onPress={onGoToPicker} icon="sparkles">
            Go to Fun Pick
          </Button>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  text: {
    textAlign: 'center',
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
});
