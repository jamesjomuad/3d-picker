import { useCallback, useEffect, useMemo, useState } from 'react';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { validateManualCombination } from '@/utils/manual-combination';

/**
 * Compact dialog for adding one combination by hand.
 *
 * The dialog owns only the form text. Saving, duplicate messages, toast and
 * store access stay in the Collection screen.
 */
export function ManualCombinationDialog({
  visible,
  grid,
  submitting = false,
  error = null,
  onCancel,
  onClearError,
  onSubmit,
}) {
  const [digits, setDigits] = useState('');
  const [coordinates, setCoordinates] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDigits('');
    setCoordinates('');
    setTouched(false);
  }, [visible]);

  const validation = useMemo(
    () => validateManualCombination({ digits, coordinates, grid }),
    [digits, coordinates, grid]
  );

  const handleDigitsChange = useCallback(
    (text) => {
      setDigits(text);
      setTouched(true);
      onClearError?.();
    },
    [onClearError]
  );

  const handleCoordinatesChange = useCallback(
    (text) => {
      setCoordinates(text);
      setTouched(true);
      onClearError?.();
    },
    [onClearError]
  );

  const handleConfirm = useCallback(() => {
    setTouched(true);
    if (submitting || !validation.valid) return;
    onSubmit({ digits: validation.digits, path: validation.path });
  }, [submitting, validation, onSubmit]);

  return (
    <ConfirmDialog
      visible={visible}
      title="Add Combination"
      message={error ?? 'Enter a three-digit pick. Coordinates are optional.'}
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
      <Input
        label="Coordinates (optional)"
        placeholder="A1 → B2 → C3"
        value={coordinates}
        onChangeText={handleCoordinatesChange}
        error={touched ? validation.coordinateError : null}
        disabled={submitting}
        clearable={!submitting}
        autoCapitalize="characters"
        autoCorrect={false}
        accessibilityLabel="Coordinates"
      />
    </ConfirmDialog>
  );
}
