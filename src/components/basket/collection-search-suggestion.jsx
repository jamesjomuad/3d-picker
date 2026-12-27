import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { ManualCombinationDialog } from '@/components/basket/manual-combination-dialog';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useBasketStore } from '@/store/basketStore';
import { parseCombinationDigits } from '@/utils/manual-combination';

const EMPTY_ENTRIES = Object.freeze([]);

function messageForImport(added, skipped) {
  if (added === 0) return `No new combinations added. ${skipped} already in Collection.`;
  if (skipped === 0) return `Added ${added} ${added === 1 ? 'combination' : 'combinations'}.`;
  return `Added ${added} ${added === 1 ? 'combination' : 'combinations'}. ${skipped} already in Collection.`;
}

export function CollectionSearchSuggestion({
  query,
  width,
  compact = false,
  existingEntries = EMPTY_ENTRIES,
  onAdded,
}) {
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const digits = parseCombinationDigits(query);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  if (!digits) return null;

  const handleOpenDialog = () => {
    Keyboard.dismiss();
    setError(null);
    setDialogVisible(true);
  };

  const handleCloseDialog = () => {
    if (submitting.current) return;
    setDialogVisible(false);
    setError(null);
  };

  const handleSubmitMany = async (combinations) => {
    if (submitting.current) return { status: 'busy' };
    submitting.current = true;
    setSaving(true);
    setError(null);

    try {
      const result = await importCombinations(combinations, {
        activitySource: 'manual',
        activityEvent: 'created',
      });
      if (result?.status !== 'success') {
        const message = result?.status === 'busy'
          ? 'Another Collection import is in progress. Try again.'
          : `Could not add combinations: ${result?.error?.message ?? String(result?.error ?? 'unknown error')}`;
        setError(message);
        return result ?? { status: 'error' };
      }

      const added = Number(result.count) || 0;
      const skipped = combinations.length - added;
      Keyboard.dismiss();
      setDialogVisible(false);
      onAdded?.(messageForImport(added, skipped), added);
      return result;
    } catch (submitError) {
      console.error('Failed to add Collection combinations:', submitError);
      setError(`Could not add combinations: ${submitError?.message ?? String(submitError)}`);
      return { status: 'error', error: submitError };
    } finally {
      submitting.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return (
    <>
      <View style={[
        styles.triggerContainer,
        compact && styles.compactTriggerContainer,
        width ? { width } : null,
      ]}>
        <Button
          size="sm"
          variant="outline"
          icon="plus"
          accessibilityLabel={`Add combinations for ${digits}`}
          onPress={handleOpenDialog}>
          Add Combinations
        </Button>
      </View>

      <ManualCombinationDialog
        visible={dialogVisible}
        initialEntry={{ digits }}
        existingEntries={existingEntries}
        submitting={saving}
        error={error}
        onCancel={handleCloseDialog}
        onClearError={() => setError(null)}
        onSubmitMany={handleSubmitMany}
      />
    </>
  );
}

const styles = StyleSheet.create({
  triggerContainer: {
    alignSelf: 'center',
    marginTop: Spacing.two,
    marginBottom: Spacing.three,
    alignItems: 'center',
    gap: Spacing.one,
  },
  compactTriggerContainer: {
    marginTop: 0,
    marginBottom: 0,
  },
});
