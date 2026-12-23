import { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard } from 'react-native';

import { PossibleCombinationsPicker } from '@/components/basket/possible-combinations-picker';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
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
  const initialDigits = initialEntry?.digits ?? '';
  const [digits, setDigits] = useState(initialDigits);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDigits(initialDigits);
    setTouched(false);
  }, [visible, initialDigits]);

  const validation = useMemo(
    () => validateManualCombination({ digits }),
    [digits]
  );
  const handleDigitsChange = useCallback(
    (text) => {
      setDigits(text);
      setTouched(true);
      if (parseCombinationDigits(text)) Keyboard.dismiss();
      onClearError?.();
    },
    [onClearError]
  );

  const handleConfirm = useCallback(() => {
    setTouched(true);
    if (submitting || !validation.valid) return;
    const path = initialEntry?.digits === validation.digits
      && Array.isArray(initialEntry.path)
      ? initialEntry.path
      : [];
    onSubmit({ digits: validation.digits, path });
  }, [initialEntry, onSubmit, submitting, validation]);

  return (
    <ConfirmDialog
      visible={visible}
      title={title}
      message={error ?? description}
      confirmLabel={submitting ? 'Saving…' : 'Save'}
      confirmDisabled={submitting || !validation.valid}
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
          onSelectDigit={handleDigitsChange}
          onSubmitMany={onSubmitMany}
        />
      ) : null}
    </ConfirmDialog>
  );
}

/** Compact dialog for adding one combination by hand. */
export function ManualCombinationDialog(props) {
  return <CombinationFormDialog {...props} selectionMode="multiple" />;
}
