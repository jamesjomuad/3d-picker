import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { TagChip } from './tag-chip';

export function TagSelectionModal({
  visible,
  title,
  tags,
  initialSelectedIds = [],
  selectionCount,
  bulk = false,
  onCancel,
  onApply,
  onRemove,
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [selectedIds, setSelectedIds] = useState([]);
  const initialKey = initialSelectedIds.join('\u0000');

  useEffect(() => {
    if (visible) setSelectedIds(initialKey ? initialKey.split('\u0000') : []);
  }, [initialKey, visible]);

  function toggleTag(tagId) {
    setSelectedIds((current) =>
      current.includes(tagId)
        ? current.filter((id) => id !== tagId)
        : [...current, tagId]
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onCancel}>
      <Pressable
        style={styles.backdrop}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel="Close tag selector">
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.backgroundElement,
              paddingBottom: insets.bottom + Spacing.two,
            },
          ]}
          onStartShouldSetResponder={() => true}>
          <ThemedText style={styles.title}>
            {selectionCount
              ? `${title} · ${selectionCount} ${selectionCount === 1 ? 'pick' : 'picks'}`
              : title}
          </ThemedText>
          {tags.length > 0 ? (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.tagList}
              keyboardShouldPersistTaps="handled">
              {tags.map((tag) => (
                <TagChip
                  key={tag.id}
                  tag={tag}
                  selected={selectedIds.includes(tag.id)}
                  showSelectionIndicator
                  onPress={() => toggleTag(tag.id)}
                />
              ))}
            </ScrollView>
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              No tags yet. Create tags from Manage Tags.
            </ThemedText>
          )}
          {bulk ? (
            <View style={styles.actions}>
              <Button
                variant="primary"
                onPress={() => onApply(selectedIds)}
                disabled={selectedIds.length === 0}>
                Assign selected tags
              </Button>
              <Button
                variant="destructive"
                onPress={() => onRemove(selectedIds)}
                disabled={selectedIds.length === 0}>
                Remove selected tags
              </Button>
            </View>
          ) : (
            <Button
              variant="primary"
              onPress={() => onApply(selectedIds)}
              disabled={tags.length === 0}>
              Save tags
            </Button>
          )}
          <Button variant="outline" onPress={onCancel}>
            Cancel
          </Button>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    maxHeight: '80%',
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
  },
  title: {
    fontSize: Typography.size.subtitle,
    fontWeight: Typography.weight.semibold,
  },
  list: {
    flexShrink: 1,
    minHeight: 0,
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  empty: {
    paddingVertical: Spacing.four,
  },
  actions: {
    gap: Spacing.one,
  },
});
