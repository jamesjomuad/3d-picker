import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { BorderRadius, Interaction, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getDigitPermutations } from '@/utils/digit-permutations';

export function ResultsPermutationDialog({ digits, submitting, error, onCancel, onConfirm }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [permutations] = useState(() => getDigitPermutations(digits));
  const [selected, setSelected] = useState(() => new Set(permutations));
  const allSelected = selected.size === permutations.length;

  function toggle(digit) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(digit)) next.delete(digit);
      else next.add(digit);
      return next;
    });
  }

  return (
    <View style={[styles.overlay, { paddingTop: insets.top + Spacing.two, paddingBottom: insets.bottom + Spacing.two }]}>
      <View style={[styles.dialog, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.title, { color: theme.text }]}>Add to Collection</Text>
          <Text selectable style={[styles.original, { color: theme.text }]}>{digits}</Text>
          <Text style={{ color: theme.textSecondary }}>Select the digit arrangements you want to save.</Text>
          <View style={styles.selectionHeader}>
            <Text accessibilityLiveRegion="polite" style={{ color: theme.textSecondary }}>
              {selected.size} selected
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={allSelected ? 'Deselect All' : 'Select All'}
              disabled={submitting}
              onPress={() => setSelected(allSelected ? new Set() : new Set(permutations))}
              style={styles.selectAll}>
              <Text style={[styles.selectAllText, { color: theme.primary }]}>
                {allSelected ? 'Deselect All' : 'Select All'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.grid}>
            {permutations.map((permutation) => {
              const checked = selected.has(permutation);
              return (
                <Pressable
                  key={permutation}
                  accessibilityRole="checkbox"
                  accessibilityLabel={permutation}
                  accessibilityState={{ checked, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => toggle(permutation)}
                  style={[
                    styles.option,
                    { borderColor: theme.buttonBorder ?? (checked ? theme.primary : theme.border), backgroundColor: theme.backgroundElement },
                    submitting && theme.buttonBorder && styles.disabled,
                  ]}>
                  <Text style={[styles.indicator, { color: checked ? theme.primary : theme.textSecondary }]}>
                    {checked ? '☑' : '☐'}
                  </Text>
                  <Text style={[styles.digits, { color: theme.text }]}>{permutation}</Text>
                </Pressable>
              );
            })}
          </View>
          {error ? <Text selectable accessibilityLiveRegion="polite" style={{ color: theme.destructive }}>{error}</Text> : null}
          <Button
            onPress={() => onConfirm(permutations.filter((item) => selected.has(item)))}
            disabled={selected.size === 0}
            loading={submitting}>
            Add Selected to Collection
          </Button>
          <Button variant="secondary" onPress={onCancel} disabled={submitting}>Cancel</Button>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.two, backgroundColor: 'rgba(0,0,0,0.5)' },
  dialog: { width: '100%', maxWidth: 380, maxHeight: '100%', borderRadius: BorderRadius.lg, borderWidth: StyleSheet.hairlineWidth },
  content: { padding: Spacing.three, gap: Spacing.two },
  title: { fontSize: Typography.size.subtitle, fontWeight: Typography.weight.semibold },
  original: { fontSize: Typography.size.title, fontWeight: Typography.weight.semibold, fontVariant: ['tabular-nums'] },
  selectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.one },
  selectAll: { minHeight: TouchTarget, justifyContent: 'center', paddingHorizontal: Spacing.one },
  selectAllText: { fontWeight: Typography.weight.semibold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  option: { flexBasis: '30%', flexGrow: 1, minHeight: TouchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one, borderWidth: 1, borderRadius: BorderRadius.md },
  disabled: { opacity: Interaction.disabledOpacity },
  indicator: { fontSize: Typography.size.bodyLarge },
  digits: { fontSize: Typography.size.bodyLarge, fontWeight: Typography.weight.semibold, fontVariant: ['tabular-nums'] },
});
