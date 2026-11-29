import { useCallback, useEffect, useMemo, useState } from 'react';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { getPathReference } from '@/utils/cell-reference';
import { validateManualCombination } from '@/utils/manual-combination';

/**
 * Shared form for adding or editing one combination.
 *
 * The dialog owns only the form text. Saving, duplicate messages, toast and
 * store access stay in the Collection screen.
 */
export function CombinationFormDialog({
  visible,
  grid,
  initialEntry = null,
  title = 'Add Combination',
  description = 'Enter a three-digit pick. Coordinates are optional.',
  submitting = false,
  error = null,
  onCancel,
  onClearError,
  onSubmit,
}) {
  const initialDigits = initialEntry?.digits ?? '';
  const initialCoordinates = useMemo(
    () => (Array.isArray(initialEntry?.path) && initialEntry.path.length > 0
      ? getPathReference(initialEntry.path)
      : ''),
    [initialEntry]
  );
  const [digits, setDigits] = useState(initialDigits);
  const [coordinates, setCoordinates] = useState(initialCoordinates);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDigits(initialDigits);
    setCoordinates(initialCoordinates);
    setTouched(false);
  }, [visible, initialDigits, initialCoordinates]);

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

/** Compact dialog for adding one combination by hand. */
export function ManualCombinationDialog(props) {
  return <CombinationFormDialog {...props} />;
}
