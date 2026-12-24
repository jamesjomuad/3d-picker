import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.tagsScroll}
        contentContainerStyle={styles.tags}>
        {tags.map((tag) => (
          <TagChip
            key={tag.id}
            tag={tag}
            selected={selectedIds.includes(tag.id)}
            borderRadius={BorderRadius.md}
            onPress={() => onToggle(tag.id)}
          />
        ))}
      </ScrollView>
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
  tagsScroll: {
    flex: 1,
    minWidth: 0,
  },
  tags: {
    flexDirection: 'row',
    alignItems: 'center',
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
