import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import {
  BorderRadius,
  Interaction,
  Spacing,
  TouchTarget,
  Typography,
} from '@/constants/theme';
import { getCollectionEntriesByDigits } from '@/features/collection/database/collection-repository';
import { useTheme } from '@/hooks/use-theme';
import { useBasketStore } from '@/store/basketStore';
import { getDigitPermutations } from '@/utils/digit-permutations';
import { parseCombinationDigits } from '@/utils/manual-combination';

const VALIDATION_DELAY_MS = 300;
const EMPTY_SELECTION = new Set();

function messageForImport(added, skipped) {
  if (added === 0) return `No new combinations added. ${skipped} already in Collection.`;
  if (skipped === 0) return `Added ${added} ${added === 1 ? 'combination' : 'combinations'}.`;
  return `Added ${added} ${added === 1 ? 'combination' : 'combinations'}. ${skipped} already in Collection.`;
}

export function CollectionSearchSuggestion({ query, width, compact = false, onAdded }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const digits = parseCombinationDigits(query);
  const permutations = useMemo(
    () => (digits ? getDigitPermutations(digits) : []),
    [digits]
  );
  const [validation, setValidation] = useState(null);
  const [selection, setSelection] = useState({ query, values: EMPTY_SELECTION });
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const submitting = useRef(false);
  const currentQuery = useRef(query);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    currentQuery.current = query;
  }, [query]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!digits) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const entries = await getCollectionEntriesByDigits(permutations);
        if (cancelled) return;
        const existing = new Set(entries.map((entry) => entry.digits));
        setValidation({ query, status: 'ready', entries });
        setSelection({
          query,
          values: new Set(permutations.filter((item) => !existing.has(item))),
        });
      } catch (error) {
        console.error('Failed to check Collection combinations:', error);
        if (!cancelled) {
          setValidation({
            query,
            status: 'error',
            message: 'Could not check these combinations. Please try again.',
          });
        }
      }
    }, VALIDATION_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [digits, permutations, query, retry]);

  if (!digits) return null;

  const currentValidation = validation?.query === query ? validation : null;
  const isChecking = !currentValidation;
  const entries = currentValidation?.status === 'ready' ? currentValidation.entries : [];
  const existingByDigits = new Map(entries.map((entry) => [entry.digits, entry]));
  const available = permutations.filter((item) => !existingByDigits.has(item));
  const selected = selection.query === query ? selection.values : EMPTY_SELECTION;
  const selectedPermutations = available.filter((item) => selected.has(item));
  const allAvailableSelected = available.length > 0
    && selectedPermutations.length === available.length;

  function handleToggle(permutation) {
    setSelection((current) => {
      const values = current.query === query ? current.values : EMPTY_SELECTION;
      const next = new Set(values);
      if (next.has(permutation)) next.delete(permutation);
      else next.add(permutation);
      return { query, values: next };
    });
  }

  function handleSelectAll() {
    setSelection({
      query,
      values: allAvailableSelected ? new Set() : new Set(available),
    });
  }

  function handleRetry() {
    setValidation(null);
    setRetry((value) => value + 1);
  }

  function handleOpenDialog() {
    Keyboard.dismiss();
    setDialogVisible(true);
  }

  function handleCloseDialog() {
    if (!submitting.current) setDialogVisible(false);
  }

  async function handleAddSelected() {
    const submittedQuery = query;
    const submittedDigits = parseCombinationDigits(submittedQuery);
    const requested = permutations.filter((item) => selected.has(item));
    if (
      !submittedDigits
      || requested.length === 0
      || requested.some((item) => !/^\d{3}$/.test(item))
      || submitting.current
      || currentValidation?.status !== 'ready'
    ) return;

    submitting.current = true;
    setSaving(true);
    const isCurrent = () => mounted.current && currentQuery.current === submittedQuery;
    try {
      const currentEntries = await getCollectionEntriesByDigits(requested);
      if (!isCurrent()) return;
      const existing = new Set(currentEntries.map((entry) => entry.digits));
      const newCombinations = requested.filter((item) => !existing.has(item));
      const result = newCombinations.length > 0
        ? await importCombinations(newCombinations, {
            activitySource: 'manual',
            activityEvent: 'created',
          })
        : { status: 'success', count: 0 };
      if (!isCurrent()) return;
      if (result?.status !== 'success') {
        const message = result?.status === 'busy'
          ? 'Another Collection import is in progress. Try again.'
          : `Could not add combinations: ${result?.error?.message ?? String(result?.error ?? 'unknown error')}`;
        setValidation({ query: submittedQuery, status: 'error', message });
        return;
      }

      const added = Number(result.count) || 0;
      const skipped = requested.length - added;
      Keyboard.dismiss();
      onAdded?.(messageForImport(added, skipped), added);
      setDialogVisible(false);
      setSelection({ query: submittedQuery, values: new Set() });

      try {
        const updatedEntries = await getCollectionEntriesByDigits(permutations);
        if (!isCurrent()) return;
        setValidation({ query: submittedQuery, status: 'ready', entries: updatedEntries });
      } catch (error) {
        console.error('Failed to refresh Collection combination availability:', error);
        if (isCurrent()) {
          setValidation({
            query: submittedQuery,
            status: 'error',
            message: 'Combinations were added, but availability could not be refreshed. Please retry.',
          });
        }
      }
    } catch (error) {
      console.error('Failed to add Collection combinations:', error);
      if (isCurrent()) {
        setValidation({
          query: submittedQuery,
          status: 'error',
          message: `Could not add combinations: ${error?.message ?? String(error)}`,
        });
      }
    } finally {
      submitting.current = false;
      if (mounted.current) setSaving(false);
    }
  }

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

      <Modal
        visible={dialogVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseDialog}
        statusBarTranslucent>
        <View
          style={[
            styles.overlay,
            {
              paddingTop: insets.top + Spacing.two,
              paddingBottom: insets.bottom + Spacing.two,
            },
          ]}>
          <View style={[styles.dialog, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <ThemedText style={[styles.title, { color: theme.text }]}>
                Add to Collection
              </ThemedText>
              <Text selectable style={[styles.original, { color: theme.text }]}>
                {digits}
              </Text>
              <ThemedText themeColor="textSecondary">
                Select the digit arrangements you want to save.
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                {permutations.length} unique {permutations.length === 1 ? 'permutation' : 'permutations'}
              </ThemedText>

              {isChecking ? (
                <View style={styles.checking}>
                  <ActivityIndicator color={theme.primary} />
                  <ThemedText themeColor="textSecondary">Checking Collection...</ThemedText>
                </View>
              ) : currentValidation.status === 'error' ? (
                <View style={styles.checking}>
                  <ThemedText themeColor="textSecondary" selectable>
                    {currentValidation.message}
                  </ThemedText>
                  <Button size="sm" variant="outline" icon="arrow.clockwise" onPress={handleRetry}>
                    Retry
                  </Button>
                </View>
              ) : (
                <>
                  <View style={styles.selectionHeader}>
                    <View>
                      <ThemedText
                        type="smallBold"
                        accessibilityLiveRegion="polite">
                        {selectedPermutations.length} selected
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {available.length} available · {permutations.length - available.length} already added
                      </ThemedText>
                    </View>
                    <Button
                      size="sm"
                      variant="ghost"
                      accessibilityLabel={allAvailableSelected ? 'Deselect All' : 'Select All'}
                      onPress={handleSelectAll}
                      disabled={available.length === 0 || saving}>
                      {allAvailableSelected ? 'Deselect all' : 'Select all'}
                    </Button>
                  </View>

                  <View
                    style={styles.grid}
                    accessibilityRole="group"
                    accessibilityLabel="Possible combinations">
                    {permutations.map((permutation) => {
                      const entry = existingByDigits.get(permutation);
                      const alreadyAdded = Boolean(entry);
                      const checked = selected.has(permutation) && !alreadyAdded;
                      const disabled = alreadyAdded || saving;
                      const label = alreadyAdded
                        ? `${permutation}, Already Added${entry.deletedAt ? ', in Trash' : ''}`
                        : `${permutation}, ${checked ? 'Selected' : 'Not selected'}`;

                      return (
                        <Pressable
                          key={permutation}
                          accessibilityRole="checkbox"
                          accessibilityLabel={label}
                          accessibilityHint={entry?.deletedAt ? 'Restore this combination from Trash to use it again.' : undefined}
                          accessibilityState={{ checked, disabled }}
                          disabled={disabled}
                          onPress={() => handleToggle(permutation)}
                          style={({ pressed }) => [
                            styles.option,
                            {
                              backgroundColor: theme.backgroundElement,
                              borderColor: theme.buttonBorder ?? (checked ? theme.primary : theme.border),
                            },
                            checked && { borderColor: theme.primary },
                            pressed && !disabled && styles.pressed,
                            alreadyAdded && styles.alreadyAdded,
                            saving && styles.disabled,
                          ]}>
                          <View style={styles.optionDigits}>
                            <Text style={[styles.indicator, { color: checked ? theme.primary : theme.textSecondary }]}>
                              {checked || alreadyAdded ? '☑' : '☐'}
                            </Text>
                            <Text selectable style={[styles.digits, { color: theme.text }]}>
                              {permutation}
                            </Text>
                          </View>
                          {alreadyAdded ? (
                            <Text style={[styles.optionStatusText, { color: theme.textSecondary }]}>
                              {entry.deletedAt ? 'Already Added · Trash' : 'Already Added'}
                            </Text>
                          ) : checked ? (
                            <Text style={[styles.optionStatusText, { color: theme.primary }]}>
                              Selected
                            </Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>

                  {available.length === 0 ? (
                    <ThemedText themeColor="textSecondary">
                      All possible combinations are already in your Collection or Trash.
                    </ThemedText>
                  ) : null}
                </>
              )}
              {currentValidation?.status === 'ready' ? (
                <Button
                  accessibilityLabel="Add Selected to Collection"
                  onPress={handleAddSelected}
                  disabled={selectedPermutations.length === 0}
                  loading={saving}>
                  Add Selected to Collection
                </Button>
              ) : null}
              <Button variant="secondary" onPress={handleCloseDialog} disabled={saving}>
                Cancel
              </Button>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.two,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '100%',
    alignSelf: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  title: {
    fontSize: Typography.size.subtitle,
    fontWeight: Typography.weight.semibold,
  },
  original: {
    fontSize: Typography.size.title,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  checking: {
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.three,
  },
  selectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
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
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingVertical: Spacing.one,
  },
  optionDigits: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  indicator: {
    fontSize: Typography.size.bodyLarge,
  },
  digits: {
    fontSize: Typography.size.bodyLarge,
    lineHeight: Typography.lineHeight.bodyLarge,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  optionStatusText: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    textAlign: 'center',
  },
  pressed: {
    opacity: Interaction.pressedOpacity,
  },
  disabled: {
    opacity: Interaction.disabledOpacity,
  },
  alreadyAdded: {
    opacity: 0.72,
  },
});
