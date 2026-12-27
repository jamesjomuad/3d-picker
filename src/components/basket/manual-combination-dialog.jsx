import { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import { PossibleCombinationsPicker } from '@/components/basket/possible-combinations-picker';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getDigitSum } from '@/utils/digit-sum';
import { parseCombinationDigits, validateManualCombination } from '@/utils/manual-combination';

/**
 * Shared form for adding or editing one combination.
 *
 * The dialog owns only the form text. Saving, duplicate messages, toast and
 * store access stay in the Collection screen.
 */
export function CombinationFormDialog({
  visible,
  initialEntry = null,
  title = 'Add Combination',
  description = 'Enter three digits to see possible combinations, or save the typed combination.',
  submitting = false,
  error = null,
  onCancel,
  onClearError,
  onSubmit,
  selectionMode = null,
  existingEntries = [],
  onSubmitMany,
}) {
  const theme = useTheme();
  const initialDigits = initialEntry?.digits ?? '';
  const [digits, setDigits] = useState(initialDigits);
  const [touched, setTouched] = useState(false);
  const [selectedCombinations, setSelectedCombinations] = useState([]);

  useEffect(() => {
    if (!visible) return;
    setDigits(initialDigits);
    setTouched(false);
    setSelectedCombinations([]);
  }, [visible, initialDigits]);

  const validation = useMemo(
    () => validateManualCombination({ digits }),
    [digits]
  );
  const digitSum = useMemo(
    () => (validation.valid ? getDigitSum(validation.digits) : null),
    [validation]
  );
  const handleDigitsChange = useCallback(
    (text) => {
      setDigits(text);
      setTouched(true);
      setSelectedCombinations([]);
      if (parseCombinationDigits(text)) Keyboard.dismiss();
      onClearError?.();
    },
    [onClearError]
  );

  const handleConfirm = useCallback(() => {
    setTouched(true);
    if (submitting) return;
    if (selectionMode === 'multiple') {
      if (selectedCombinations.length === 0 || !onSubmitMany) return;
      onSubmitMany(selectedCombinations);
      return;
    }
    if (!validation.valid) return;
    const path = initialEntry?.digits === validation.digits
      && Array.isArray(initialEntry.path)
      ? initialEntry.path
      : [];
    onSubmit({ digits: validation.digits, path });
  }, [initialEntry, onSubmit, onSubmitMany, selectedCombinations, selectionMode, submitting, validation]);

  return (
    <ConfirmDialog
      visible={visible}
      title={title}
      message={error ?? description}
      confirmLabel={submitting ? 'Saving…' : 'Save'}
      confirmDisabled={submitting || !validation.valid || (
        selectionMode === 'multiple'
        && (!onSubmitMany || selectedCombinations.length === 0)
      )}
      onConfirm={handleConfirm}
      onCancel={onCancel}>
      <Input
        label="Combination"
        placeholder="007"
        value={digits}
        onChangeText={handleDigitsChange}
        error={touched ? validation.digitError : null}
        disabled={submitting}
        clearable={!submitting}
        keyboardType="number-pad"
        maxLength={3}
        autoCapitalize="characters"
        autoCorrect={false}
        accessibilityLabel="Combination digits"
      />
      {digitSum !== null ? (
        <View
          accessible
          accessibilityLabel={`Sum ${digitSum}`}
          style={[
            styles.sum,
            { backgroundColor: theme.backgroundElement },
          ]}>
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>Sum</Text>
          <Text style={[styles.sumValue, { color: theme.text }]}>{digitSum}</Text>
        </View>
      ) : null}
      {selectionMode && validation.valid ? (
        <PossibleCombinationsPicker
          key={`${selectionMode}-${validation.digits}`}
          digits={validation.digits}
          existingEntries={existingEntries}
          selectionMode={selectionMode}
          selectedDigits={validation.digits}
          currentDigits={initialEntry?.digits}
          submitting={submitting}
          onClearError={onClearError}
          onSelectionChange={setSelectedCombinations}
          onSelectDigit={handleDigitsChange}
        />
      ) : null}
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  sum: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: BorderRadius.sm,
  },
  sumLabel: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  sumValue: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
});

/** Compact dialog for adding one combination by hand. */
export function ManualCombinationDialog(props) {
  return (
    <CombinationFormDialog
      description="Enter three digits and select the possible combinations to add."
      {...props}
      selectionMode="multiple"
    />
  );
}
