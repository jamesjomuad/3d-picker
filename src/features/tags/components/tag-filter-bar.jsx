import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, Typography } from '@/constants/theme';
import { TagChip } from '@/features/tags/components/tag-chip';

export function TagFilterBar({
  tags,
  selectedIds,
  onToggle,
  onClear,
}) {
  if (tags.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.tags}>
        {tags.map((tag) => (
          <TagChip
            key={tag.id}
            tag={tag}
            selected={selectedIds.includes(tag.id)}
            onPress={() => onToggle(tag.id)}
          />
        ))}
      </View>
      {selectedIds.length > 0 ? (
        <Pressable
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel="Clear tag filters"
          style={styles.clear}>
          <ThemedText themeColor="textSecondary" style={styles.clearText}>
            Clear
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  tags: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  clear: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  clearText: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
  },
});
