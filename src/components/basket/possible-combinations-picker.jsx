import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BorderRadius, Interaction, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getDigitPermutations } from '@/utils/digit-permutations';

export function PossibleCombinationsPicker({
  digits,
  existingEntries = [],
  selectionMode = 'multiple',
  selectedDigits,
  currentDigits,
  submitting = false,
  onClearError,
  onSelectionChange,
  onSelectDigit,
}) {
  const theme = useTheme();
  const permutations = useMemo(() => getDigitPermutations(digits), [digits]);
  const existingByDigits = useMemo(
    () => new Map(existingEntries.map((entry) => [entry.digits, entry])),
    [existingEntries]
  );
  const available = permutations.filter((item) => (
    !existingByDigits.has(item)
    || (selectionMode === 'single' && item === currentDigits)
  ));
  const [selected, setSelected] = useState(() => new Set());
  const selectedPermutations = useMemo(
    () => (selectionMode === 'single'
      ? (permutations.includes(selectedDigits) ? [selectedDigits] : [])
      : available.filter((item) => selected.has(item))),
    [available, permutations, selected, selectedDigits, selectionMode]
  );

  const handleToggle = useCallback((permutation) => {
    if (selectionMode === 'single') {
      if (existingByDigits.has(permutation) && permutation !== currentDigits) return;
      onSelectDigit?.(permutation);
      onClearError?.();
      return;
    }
    const next = new Set(selected);
    if (next.has(permutation)) next.delete(permutation);
    else next.add(permutation);
    setSelected(next);
    onSelectionChange?.(available.filter((item) => next.has(item)));
    onClearError?.();
  }, [available, currentDigits, existingByDigits, onClearError, onSelectDigit, onSelectionChange, selected, selectionMode]);

  const handleToggleAll = useCallback(() => {
    if (selectionMode !== 'multiple') return;
    const next = selectedPermutations.length > 0 ? new Set() : new Set(available);
    setSelected(next);
    onSelectionChange?.(available.filter((item) => next.has(item)));
    onClearError?.();
  }, [available, onClearError, onSelectionChange, selectedPermutations.length, selectionMode]);

  return (
    <View style={styles.section}>
      <View style={styles.selectionHeader}>
        <View style={styles.headerText}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Possible combinations</Text>
          <Text style={[styles.summary, { color: theme.textSecondary }]} accessibilityLiveRegion="polite">
            {permutations.length} possible · {selectedPermutations.length} selected · {permutations.length - available.length} already in Collection
          </Text>
        </View>
        {selectionMode === 'multiple' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={selectedPermutations.length > 0 ? 'Deselect All' : 'Select All'}
            disabled={submitting || available.length === 0}
            onPress={handleToggleAll}
            style={({ pressed }) => [
              styles.selectAll,
              pressed && !submitting && styles.pressed,
            ]}>
            <Text style={[styles.selectAllText, { color: theme.primary }]}>
              {selectedPermutations.length > 0 ? 'Clear' : 'Select all'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View
        style={styles.grid}
        accessibilityRole={selectionMode === 'single' ? 'radiogroup' : 'group'}
        accessibilityLabel="Possible combinations">
        {permutations.map((permutation) => {
          const entry = existingByDigits.get(permutation);
          const alreadyAdded = Boolean(entry) && !(selectionMode === 'single' && permutation === currentDigits);
          const checked = selectionMode === 'single'
            ? selectedDigits === permutation
            : selected.has(permutation) && !alreadyAdded;
          const disabled = submitting || alreadyAdded;
          const label = alreadyAdded
            ? `${permutation}, Already in Collection${entry.deletedAt ? ', in Trash' : ''}`
            : `${permutation}, ${checked ? 'Selected' : 'Not selected'}`;

          return (
            <Pressable
              key={permutation}
              accessibilityRole={selectionMode === 'single' ? 'radio' : 'checkbox'}
              accessibilityLabel={label}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => handleToggle(permutation)}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: checked ? theme.backgroundSelected : theme.backgroundElement,
                  borderColor: checked ? theme.primary : theme.border,
                },
                pressed && !disabled && styles.pressed,
                disabled && styles.disabled,
              ]}>
              <Text selectable style={[styles.digits, { color: checked ? theme.primary : theme.text }]}>
                {permutation}
              </Text>
              {alreadyAdded ? (
                <Text style={[styles.optionStatus, { color: theme.textSecondary }]}>
                  {entry.deletedAt ? 'In Trash' : 'Already added'}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {selectionMode === 'multiple' && available.length === 0 ? (
        <Text style={[styles.summary, { color: theme.textSecondary }]}>
          All possible combinations are already in Collection or Trash.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.one,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
  selectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.one,
  },
  sectionTitle: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  summary: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontVariant: ['tabular-nums'],
  },
  selectAll: {
    minHeight: TouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  selectAllText: {
    fontWeight: Typography.weight.semibold,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  option: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.one,
  },
  digits: {
    fontSize: Typography.size.bodyLarge,
    lineHeight: Typography.lineHeight.bodyLarge,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  optionStatus: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  disabled: {
    opacity: Interaction.disabledOpacity,
  },
  pressed: {
    opacity: Interaction.pressedOpacity,
  },
});
