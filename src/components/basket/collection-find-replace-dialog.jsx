import { useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { BorderRadius, Interaction, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useBasketStore } from '@/store/basketStore';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';
import { previewCollectionReplacement } from '@/utils/collection-find-replace';

const DIGITS = '0123456789'.split('');

function DigitSelector({ label, value, onChange, disabled }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <ThemedText style={styles.heading}>{label}</ThemedText>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {DIGITS.map((digit) => {
          const selected = digit === value;
          return (
            <Pressable
              key={digit}
              accessibilityRole="radio"
              accessibilityLabel={`${label} ${digit}`}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => onChange(digit)}
              style={({ pressed }) => [
                styles.digit,
                {
                  backgroundColor: selected ? theme.lotteryBall : theme.backgroundElement,
                  borderColor: theme.buttonBorder ?? (selected ? theme.lotteryBallBorder : theme.border),
                },
                pressed && styles.pressed,
                disabled && theme.buttonBorder && styles.disabled,
              ]}>
              <ThemedText style={[styles.digitText, { color: selected ? theme.lotteryBallText : theme.text }]}>
                {digit}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function CollectionFindReplaceDialog({ onCancel, onComplete }) {
  const theme = useTheme();
  const activeEntries = useBasketStore((state) => state.activeEntries);
  const trashedEntries = useBasketStore((state) => state.trashedEntries);
  const selectedIds = useCollectionSelectionStore((state) => state.selectedIds);
  const replaceDigits = useBasketStore((state) => state.replaceDigits);
  const [findDigit, setFindDigit] = useState('0');
  const [replaceDigit, setReplaceDigit] = useState('1');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const submittingRef = useRef(false);
  const selected = useMemo(
    () => activeEntries.filter((entry) => selectedIds.has(entry.id)),
    [activeEntries, selectedIds]
  );
  const preview = useMemo(
    () => previewCollectionReplacement(selected, [...activeEntries, ...trashedEntries], findDigit, replaceDigit),
    [selected, activeEntries, trashedEntries, findDigit, replaceDigit]
  );

  function handleCancel() {
    if (!submittingRef.current) onCancel();
  }

  async function handleApply() {
    if (submittingRef.current || preview.changes.length === 0) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const currentIds = useCollectionSelectionStore.getState().selectedIds;
      const result = await replaceDigits(
        preview.changes.filter(({ entry }) => currentIds.has(entry.id))
          .map(({ entry: { id, digits } }) => ({ id, digits })),
        findDigit,
        replaceDigit
      );
      if (result.status === 'success') {
        onComplete({ ...result, conflictCount: result.conflictCount + preview.conflictCount });
      }
      else if (result.status === 'error') setError(`Could not apply changes: ${result.error?.message ?? String(result.error)}`);
      else setError('Another replacement is already in progress.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleCancel} statusBarTranslucent>
      <SafeAreaView style={styles.overlay}>
        <View style={[styles.dialog, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <ThemedText style={styles.title}>Find &amp; Replace</ThemedText>
            <ThemedText themeColor="textSecondary">Apply changes to selected combinations only.</ThemedText>
            <DigitSelector label="Find digit" value={findDigit} onChange={(digit) => { setFindDigit(digit); setError(null); }} disabled={submitting} />
            <DigitSelector label="Replace with" value={replaceDigit} onChange={(digit) => { setReplaceDigit(digit); setError(null); }} disabled={submitting} />
            <View style={styles.section}>
              <ThemedText style={styles.heading}>Find {findDigit} → Replace with {replaceDigit}</ThemedText>
              <ThemedText>{selected.length} selected · {preview.changes.length} will change</ThemedText>
              <ThemedText>{preview.unchangedCount} unchanged · {preview.conflictCount} conflicts</ThemedText>
              {preview.changes.length === 0 && (
                <ThemedText themeColor="textSecondary">
                  {findDigit === replaceDigit
                    ? 'Find and replacement digits are the same. No changes to apply.'
                    : preview.conflictCount > 0
                      ? 'All matching changes conflict with saved combinations.'
                      : `No selected combinations contain ${findDigit}.`}
                </ThemedText>
              )}
              {preview.changes.map(({ entry, replacement }) => (
                <ThemedText key={entry.id} selectable>{entry.digits} → {replacement}</ThemedText>
              ))}
              {preview.conflicts.map(({ entry, replacement }) => (
                <ThemedText key={entry.id} themeColor="textSecondary">
                  {entry.digits} → {replacement} (conflict, skipped)
                </ThemedText>
              ))}
              {preview.conflictCount > 0 && (
                <ThemedText themeColor="textSecondary">
                  Existing combinations, including Trash, and matching batch targets are skipped.
                </ThemedText>
              )}
              {error && <ThemedText selectable style={{ color: theme.destructive }}>{error}</ThemedText>}
            </View>
          </ScrollView>
          <View style={styles.actions}>
            <Button variant="secondary" onPress={handleCancel} disabled={submitting}>Cancel</Button>
            <Button onPress={handleApply} disabled={preview.changes.length === 0} loading={submitting}>
              Apply Changes
            </Button>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'center', padding: Spacing.three },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '95%', alignSelf: 'center', borderRadius: BorderRadius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three },
  content: { gap: Spacing.two, paddingBottom: Spacing.two },
  title: { fontSize: Typography.size.title, lineHeight: Typography.lineHeight.title, fontWeight: Typography.weight.semibold },
  heading: { fontWeight: Typography.weight.semibold },
  section: { gap: Spacing.one },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  digit: { width: '18%', flexGrow: 1, minHeight: TouchTarget, borderWidth: 1, borderRadius: BorderRadius.sm, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: Interaction.disabledOpacity },
  digitText: { fontSize: Typography.size.subtitle, fontWeight: Typography.weight.semibold },
  pressed: { opacity: Interaction.pressedOpacity },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two, paddingTop: Spacing.two },
});
