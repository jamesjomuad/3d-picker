import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Typography } from '@/constants/theme';
import { getCollectionEntryByDigits } from '@/features/collection/database/collection-repository';
import { useTheme } from '@/hooks/use-theme';
import { useBasketStore } from '@/store/basketStore';
import { parseCombinationDigits } from '@/utils/manual-combination';

const VALIDATION_DELAY_MS = 300;

export function CollectionSearchSuggestion({ query, onAdded }) {
  const theme = useTheme();
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const digits = parseCombinationDigits(query);
  const [validation, setValidation] = useState(null);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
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
        const entry = await getCollectionEntryByDigits(digits);
        if (!cancelled) setValidation({ query, status: entry ? 'duplicate' : 'available', entry });
      } catch (error) {
        console.error('Failed to check Collection combination:', error);
        if (!cancelled) setValidation({ query, status: 'error' });
      }
    }, VALIDATION_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [digits, query, retry]);

  async function handleAdd() {
    const submittedQuery = query;
    const submittedDigits = parseCombinationDigits(submittedQuery);
    if (!submittedDigits || submitting.current || validation?.query !== submittedQuery
      || validation.status !== 'available') return;

    submitting.current = true;
    setSaving(true);
    const isCurrent = () => mounted.current && currentQuery.current === submittedQuery;
    try {
      const existing = await getCollectionEntryByDigits(submittedDigits);
      if (!isCurrent()) return;
      if (existing) {
        setValidation({ query: submittedQuery, status: 'duplicate', entry: existing });
        return;
      }

      const result = await importCombinations([submittedDigits]);
      if (result?.status === 'success' && result.count === 1) {
        Keyboard.dismiss();
        onAdded(`Added ${submittedDigits}`);
      } else if (isCurrent() && result?.status === 'success' && result.count === 0) {
        const entry = await getCollectionEntryByDigits(submittedDigits);
        if (isCurrent()) setValidation({ query: submittedQuery, status: 'duplicate', entry });
      } else if (isCurrent()) {
        setValidation({ query: submittedQuery, status: 'error' });
      }
    } catch (error) {
      console.error('Failed to add Collection combination:', error);
      if (isCurrent()) setValidation({ query: submittedQuery, status: 'error' });
    } finally {
      submitting.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  if (!digits) {
    return (
      <ThemedText themeColor="textSecondary" style={styles.text}>
        Enter exactly three digits to add a combination.
      </ThemedText>
    );
  }

  const status = validation?.query === query ? validation.status : 'checking';
  if (status === 'checking') {
    return (
      <>
        <ActivityIndicator color={theme.primary} />
        <ThemedText themeColor="textSecondary" style={styles.text}>
          Checking Collection...
        </ThemedText>
      </>
    );
  }
  if (status === 'duplicate') {
    return (
      <ThemedText themeColor="textSecondary" style={styles.text}>
        {validation.entry?.deletedAt
          ? `${digits} is in Trash. Restore it to add it back to your Collection.`
          : `${digits} is already in your Collection.`}
      </ThemedText>
    );
  }
  if (status === 'error') {
    return (
      <>
        <ThemedText themeColor="textSecondary" style={styles.text}>
          Could not check or add this combination. Please try again.
        </ThemedText>
        <Button size="sm" variant="outline" icon="arrow.clockwise" onPress={() => {
          setValidation(null);
          setRetry((value) => value + 1);
        }}>
          Retry
        </Button>
      </>
    );
  }
  return (
    <Button size="sm" variant="outline" icon="plus" loading={saving} onPress={handleAdd}>
      {`Add ${digits} to Collection`}
    </Button>
  );
}

const styles = StyleSheet.create({
  text: {
    textAlign: 'center',
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
});
