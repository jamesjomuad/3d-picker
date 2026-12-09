import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { CollectionSearchSuggestion } from './collection-search-suggestion';

/**
 * Loading, error, and resolved-empty states for the Collection list.
 */
export function CollectionEmptyState({
  isLoaded,
  isLoading,
  loadError,
  width,
  hasQuery,
  rawQuery,
  isTrash,
  hasFavoritesFilter,
  hasTagFilter = false,
  onRetry,
  onClearQuery,
  onShowAll,
  onGoToPicker,
  onAdded,
  onClearTagFilters,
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
      {hasTagFilter ? (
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
            No {isTrash ? 'trashed ' : ''}picks match that search. Try a shorter digit
            sequence or a cell reference like A1.
          </ThemedText>
          <CollectionSearchSuggestion key={rawQuery} query={rawQuery} onAdded={onAdded} />
          <Button size="sm" onPress={onClearQuery} icon="xmark.circle">
            Clear search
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
