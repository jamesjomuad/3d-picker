import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Toast } from '@/components/ui/toast';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { Tag } from '@/features/tags';
import { TagChip } from '@/features/tags/components/tag-chip';
import { TagEditorModal } from '@/features/tags/components/tag-editor-modal';
import { useTagStore } from '@/features/tags/store/tagStore';
import { useTheme } from '@/hooks/use-theme';

export function ManageTagsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tags = useTagStore((state) => state.tags);
  const isLoaded = useTagStore((state) => state.isLoaded);
  const loadError = useTagStore((state) => state.loadError);
  const load = useTagStore((state) => state.load);
  const reloadTags = useTagStore((state) => state.reloadTags);
  const removeTagFromState = useTagStore((state) => state.removeTagFromState);
  const [editingTag, setEditingTag] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!isLoaded) load();
  }, [isLoaded, load]);

  const refresh = useCallback(async () => {
    const success = await reloadTags();
    if (!success) {
      Alert.alert(
        'Could not refresh tags',
        useTagStore.getState().loadError?.message || 'Please try again.'
      );
    }
  }, [reloadTags]);

  const retryInitialLoad = useCallback(async () => {
    const success = await load();
    if (!success) {
      Alert.alert(
        'Could not load tags',
        useTagStore.getState().loadError?.message || 'Please try again.'
      );
    }
  }, [load]);

  const handleSave = useCallback(async ({ name, color, amount }) => {
    if (editingTag?.id) {
      const updated = await Tag.update(editingTag.id, { name, color, amount });
      if (!updated) throw new Error('This tag no longer exists.');
    } else {
      await Tag.create({ name, color, amount });
    }
    setEditingTag(null);
    await refresh();
    setToast({ id: Date.now(), message: editingTag?.id ? 'Tag updated' : 'Tag created' });
  }, [editingTag, refresh]);

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      const deleted = await Tag.delete(deleteTarget.id);
      if (!deleted) throw new Error('This tag no longer exists.');
      removeTagFromState(deleteTarget.id);
      setDeleteTarget(null);
      setToast({ id: Date.now(), message: 'Tag deleted' });
    } catch (error) {
      Alert.alert('Could not delete tag', error?.message || 'Please try again.');
    }
  }, [deleteTarget, removeTagFromState]);

  const renderTag = useCallback(({ item }) => (
    <View style={[styles.tagRow, { borderBottomColor: theme.border }]}>
      <View style={styles.tagDetails}>
        <TagChip tag={item} />
        <ThemedText themeColor="textSecondary" style={styles.usage}>
          {`${item.usageCount} ${item.usageCount === 1 ? 'pick' : 'picks'}`}
        </ThemedText>
      </View>
      <Pressable
        onPress={() => setEditingTag(item)}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${item.name} tag`}
        style={styles.rowAction}>
        <AppIcon name="square.and.pencil" size="small" tone="text" />
      </Pressable>
      <Pressable
        onPress={() => setDeleteTarget(item)}
        accessibilityRole="button"
        accessibilityLabel={`Delete ${item.name} tag`}
        style={styles.rowAction}>
        <AppIcon name="trash" size="small" tone="destructive" />
      </Pressable>
    </View>
  ), [theme.border]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlatList
        style={styles.list}
        data={tags}
        keyExtractor={(item) => item.id}
        renderItem={renderTag}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <ThemedText themeColor="textSecondary" style={styles.description}>
              Tags can be reused across Collection items. Deleting a tag never deletes a pick.
            </ThemedText>
          </View>
        }
        ListEmptyComponent={
          !isLoaded ? (
            loadError ? (
              <View style={styles.empty}>
                <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                  Tags could not be loaded.
                </ThemedText>
                <Button variant="secondary" onPress={retryInitialLoad}>
                  Retry
                </Button>
              </View>
            ) : (
              <View style={styles.loading}>
                <ActivityIndicator color={theme.primary} />
                <ThemedText themeColor="textSecondary">Loading tags</ThemedText>
              </View>
            )
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.emptyText}>
              No tags yet. Create one to organize your Collection.
            </ThemedText>
          )
        }
      />
      <View
        style={[
          styles.footer,
          {
            backgroundColor: theme.background,
            borderTopColor: theme.border,
            paddingBottom: insets.bottom + Spacing.two,
          },
        ]}>
        <Button
          variant="primary"
          icon="plus"
          onPress={() => setEditingTag({})}>
          Create Tag
        </Button>
      </View>
      <TagEditorModal
        visible={editingTag !== null}
        tag={editingTag?.id ? editingTag : null}
        onCancel={() => setEditingTag(null)}
        onSave={handleSave}
      />
      <ConfirmDialog
        visible={deleteTarget !== null}
        title="Delete Tag"
        message={`Delete "${deleteTarget?.name ?? ''}"? Its assignments will be removed, but Collection picks will stay.`}
        confirmLabel="Delete Tag"
        confirmVariant="destructive"
        icon="trash"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
      {toast ? (
        <Toast
          key={toast.id}
          message={toast.message}
          onHide={() => setToast(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  header: {
    paddingBottom: Spacing.two,
  },
  footer: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  description: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
  tagRow: {
    minHeight: TouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tagDetails: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  usage: {
    fontSize: Typography.size.caption,
  },
  rowAction: {
    width: TouchTarget,
    height: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
  },
  empty: {
    paddingVertical: Spacing.four,
    gap: Spacing.two,
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
  },
  loading: {
    paddingVertical: Spacing.four,
    gap: Spacing.two,
    alignItems: 'center',
  },
});
