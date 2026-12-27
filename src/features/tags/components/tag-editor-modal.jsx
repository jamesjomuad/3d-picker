import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { TagColorPicker } from '@/features/tags/components/tag-color-picker';
import {
  loadRecentTagColors,
  rememberRecentTagColor,
} from '@/features/tags/services/recent-tag-colors-storage';
import {
  isValidTagColor,
  MAX_TAG_NAME_LENGTH,
  getTagAmountError,
  normalizeTagAmount,
  normalizeTagColor,
} from '@/features/tags/utils/tag-validation';
import { useTheme } from '@/hooks/use-theme';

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
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState('');
  const [isPickingCustom, setIsPickingCustom] = useState(false);
  const [customColor, setCustomColor] = useState(TAG_COLORS[0]);
  const [lastValidCustomColor, setLastValidCustomColor] = useState(TAG_COLORS[0]);
  const [recentColors, setRecentColors] = useState([]);
  const [recentColorsLoading, setRecentColorsLoading] = useState(false);
  const [recentColorsError, setRecentColorsError] = useState('');
  const [customColorError, setCustomColorError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [applyingColor, setApplyingColor] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(tag?.name ?? '');
    setColor(tag?.color ?? null);
    setAmount(tag?.amount === null || tag?.amount === undefined ? '' : String(tag.amount));
    setAmountError('');
    setIsPickingCustom(false);
    const initialCustomColor = isValidTagColor(tag?.color)
      ? normalizeTagColor(tag.color)
      : TAG_COLORS[0];
    setCustomColor(initialCustomColor);
    setLastValidCustomColor(initialCustomColor);
    setCustomColorError('');
    setError('');
  }, [tag, visible]);

  useEffect(() => {
    if (!visible) return undefined;
    let active = true;
    setRecentColorsLoading(true);
    setRecentColorsError('');
    loadRecentTagColors()
      .then((colors) => {
        if (active) setRecentColors(colors);
      })
      .catch((loadError) => {
        console.error('Failed to load recent tag colors:', loadError);
        if (active) setRecentColorsError('Recent colors could not be loaded.');
      })
      .finally(() => {
        if (active) setRecentColorsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible]);

  function openCustomColorPicker() {
    const initialCustomColor = isValidTagColor(color) ? normalizeTagColor(color) : TAG_COLORS[0];
    setCustomColor(initialCustomColor);
    setLastValidCustomColor(initialCustomColor);
    setCustomColorError('');
    setIsPickingCustom(true);
  }

  const handleVisualColorChange = useCallback((value) => {
    const normalizedColor = normalizeTagColor(value);
    setCustomColor(normalizedColor);
    setLastValidCustomColor(normalizedColor);
    setCustomColorError('');
  }, []);

  function cancelCustomColorPicker() {
    setCustomColorError('');
    setIsPickingCustom(false);
  }

  async function applyCustomColor() {
    if (applyingColor) return;
    if (!isValidTagColor(customColor)) {
      setCustomColorError('Enter a valid six-digit HEX color (e.g. #FF5733).');
      return;
    }
    setApplyingColor(true);
    setCustomColorError('');
    try {
      const normalizedColor = normalizeTagColor(customColor);
      const updatedRecentColors = await rememberRecentTagColor(normalizedColor);
      setRecentColors(updatedRecentColors);
      setColor(normalizedColor);
      setIsPickingCustom(false);
    } catch (saveError) {
      console.error('Failed to save recent tag color:', saveError);
      setCustomColorError('Could not save this recent color. Please try again.');
    } finally {
      setApplyingColor(false);
    }
  }

  async function handleSave() {
    if (saving) return;
    const nextAmountError = getTagAmountError(amount);
    setAmountError(nextAmountError);
    if (nextAmountError) return;

    setSaving(true);
    setError('');
    try {
      await onSave({
        name: name.trim(),
        color,
        amount: normalizeTagAmount(amount),
      });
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
      onRequestClose={isPickingCustom ? cancelCustomColorPicker : onCancel}>
      <GestureHandlerRootView style={styles.gestureRoot}>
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
            {isPickingCustom ? (
              <>
                <ThemedText style={styles.title}>Custom Color</ThemedText>
                <TagColorPicker
                  color={lastValidCustomColor}
                  recentColors={recentColors}
                  recentColorsLoading={recentColorsLoading}
                  recentColorsError={recentColorsError}
                  onColorChange={handleVisualColorChange}
                />
                <Input
                  label="HEX color"
                  placeholder="#FF5733"
                  value={customColor}
                  onChangeText={(value) => {
                    setCustomColor(value);
                    if (isValidTagColor(value)) {
                      setLastValidCustomColor(normalizeTagColor(value));
                      setCustomColorError('');
                    }
                  }}
                  maxLength={7}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  error={customColorError}
                />
                <View style={styles.actions}>
                  <Button variant="outline" onPress={cancelCustomColorPicker} disabled={applyingColor}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    onPress={applyCustomColor}
                    loading={applyingColor}>
                    Apply
                  </Button>
                </View>
              </>
            ) : (
              <>
                <ScrollView
                  style={styles.formScroll}
                  contentContainerStyle={styles.formContent}
                  keyboardShouldPersistTaps="handled">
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
                    <Pressable
                      onPress={openCustomColorPicker}
                      accessibilityRole="button"
                      accessibilityLabel="Custom Color"
                      style={[
                        styles.customOption,
                        {
                          borderColor: color && !TAG_COLORS.includes(color)
                            ? (theme.buttonBorder ?? theme.text)
                            : theme.border,
                        },
                      ]}>
                      <View
                        style={[
                          styles.customSwatch,
                          {
                            backgroundColor: color && !TAG_COLORS.includes(color)
                              ? color
                              : theme.backgroundSelected,
                          },
                        ]}
                      />
                      <ThemedText style={styles.customOptionText}>Custom Color</ThemedText>
                    </Pressable>
                  </ScrollView>
                  <Input
                    label="Amount"
                    placeholder="Optional"
                    value={amount}
                    onChangeText={(value) => {
                      setAmount(value);
                      setAmountError(getTagAmountError(value));
                    }}
                    keyboardType="decimal-pad"
                    error={amountError}
                  />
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
              </>
            )}
          </View>
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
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
    maxHeight: '90%',
    gap: Spacing.two,
    padding: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.lg,
  },
  formScroll: {
    flexShrink: 1,
  },
  formContent: {
    gap: Spacing.two,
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
  customOption: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  customSwatch: {
    width: 18,
    height: 18,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.35)',
  },
  customOptionText: {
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
