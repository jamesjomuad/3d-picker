import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { MAX_TAG_NAME_LENGTH } from '@/features/tags/utils/tag-validation';

const TAG_COLORS = [
  '#D9A441',
  '#79A88A',
  '#6587C5',
  '#C76D78',
  '#8B72B8',
  '#4E9DAB',
  '#D17C43',
  '#697681',
];

export function TagEditorModal({ visible, tag, onCancel, onSave }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [color, setColor] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(tag?.name ?? '');
    setColor(tag?.color ?? null);
    setError('');
  }, [tag, visible]);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await onSave({ name: name.trim(), color });
    } catch (saveError) {
      setError(saveError?.message || 'Could not save this tag. Your changes are still here.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}>
      <Pressable
        style={styles.backdrop}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel="Close tag editor">
        <View
          style={[
            styles.dialog,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: insets.bottom + Spacing.three,
            },
          ]}
          onStartShouldSetResponder={() => true}>
          <ThemedText style={styles.title}>{tag ? 'Edit Tag' : 'Create Tag'}</ThemedText>
          <Input
            label="Tag name"
            placeholder="e.g. Doubles"
            value={name}
            onChangeText={setName}
            maxLength={MAX_TAG_NAME_LENGTH}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={handleSave}
            error={error}
          />
          <ThemedText themeColor="textSecondary" style={styles.colorLabel}>
            Color
          </ThemedText>
          <ScrollView
            horizontal
            contentContainerStyle={styles.colors}
            showsHorizontalScrollIndicator={false}>
            <Pressable
              onPress={() => setColor(null)}
              accessibilityRole="radio"
              accessibilityLabel="Use default tag color"
              accessibilityState={{ selected: color === null }}
              style={[
                styles.noColor,
                { borderColor: theme.buttonBorder ?? (color === null ? theme.primary : theme.border) },
              ]}>
              <ThemedText style={styles.noColorText}>Default</ThemedText>
            </Pressable>
            {TAG_COLORS.map((value) => (
              <Pressable
                key={value}
                onPress={() => setColor(value)}
                accessibilityRole="radio"
                accessibilityLabel={`Choose ${value} tag color`}
                accessibilityState={{ selected: color === value }}
                style={[
                  styles.swatch,
                  {
                    backgroundColor: value,
                    borderColor: color === value ? (theme.buttonBorder ?? theme.text) : 'transparent',
                  },
                ]}
              />
            ))}
          </ScrollView>
          <View style={styles.actions}>
            <Button variant="outline" onPress={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onPress={handleSave}
              loading={saving}
              disabled={!name.trim()}>
              Save
            </Button>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    padding: Spacing.three,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    gap: Spacing.two,
    padding: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.lg,
  },
  title: {
    fontSize: Typography.size.subtitle,
    fontWeight: Typography.weight.semibold,
  },
  colorLabel: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.medium,
  },
  colors: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  noColor: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  noColorText: {
    fontSize: Typography.size.caption,
  },
  swatch: {
    width: 36,
    height: 36,
    borderWidth: 2,
    borderRadius: BorderRadius.full,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
});
