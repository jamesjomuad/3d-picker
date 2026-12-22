import { useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useBasketStore } from '@/store/basketStore';
import { parseCollectionImport, previewCollectionImport } from '@/utils/collection-import';

export function CollectionImportModal({ onClose, onImported }) {
  const theme = useTheme();
  const activeEntries = useBasketStore((state) => state.activeEntries);
  const trashedEntries = useBasketStore((state) => state.trashedEntries);
  const isLoaded = useBasketStore((state) => state.isLoaded);
  const importCombinations = useBasketStore((state) => state.importCombinations);
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState(null);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const preview = useMemo(
    () => parsed && previewCollectionImport(parsed, activeEntries, trashedEntries),
    [parsed, activeEntries, trashedEntries]
  );

  function handleChange(value) {
    setText(value);
    setParsed(null);
    setError(null);
  }

  function handlePreview() {
    Keyboard.dismiss();
    if (!text.trim()) {
      setError('Paste some text before previewing.');
      setParsed(null);
      return;
    }
    setError(null);
    setParsed(parseCollectionImport(text));
  }

  function handleClose() {
    if (!submittingRef.current) onClose();
  }

  async function handleImport() {
    if (submittingRef.current || !preview?.newCombinations.length) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await importCombinations(preview.newCombinations, {
        activitySource: 'import',
      });
      if (result.status === 'error') {
        setError(`Import failed: ${result.error?.message ?? String(result.error)}`);
      } else if (result.status === 'success' && result.count > 0) {
        onImported(result.count);
      } else if (result.status === 'success') {
        setError('These combinations are already in Collection. No picks were imported.');
      } else {
        setError('An import is already in progress.');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled">
            <ThemedText style={styles.title}>Import Combinations</ThemedText>
            <ThemedText themeColor="textSecondary">
              Paste three-digit picks. Separate periods with spaces; decimal-like numbers are ignored.
            </ThemedText>
            <Input
              label="Pasted text"
              placeholder="618 · 012 · 007"
              value={text}
              onChangeText={handleChange}
              multiline
              numberOfLines={6}
              disabled={submitting}
              autoCorrect={false}
              accessibilityLabel="Pasted combinations"
            />
            <View style={styles.actions}>
              <Button variant="secondary" onPress={() => handleChange('')} disabled={submitting || !text}>
                Clear
              </Button>
              <Button variant="secondary" onPress={handlePreview} disabled={submitting || !isLoaded}>
                Preview
              </Button>
            </View>
            {!isLoaded && (
              <ThemedText themeColor="textSecondary">
                Collection must load before importing. Close and retry loading if it failed.
              </ThemedText>
            )}
            {error && <ThemedText selectable style={{ color: theme.destructive }}>{error}</ThemedText>}
            {preview && (
              <View style={styles.preview}>
                <ThemedText style={styles.heading}>Preview</ThemedText>
                <ThemedText>Valid unique: {preview.combinations.length}</ThemedText>
                <ThemedText>Repeated in text: {preview.duplicateCount}</ThemedText>
                <ThemedText>Already in Collection (including Trash): {preview.existingCount}</ThemedText>
                <ThemedText>Invalid numeric entries ignored: {preview.ignoredCount}</ThemedText>
                {preview.combinations.length === 0 ? (
                  <ThemedText>No valid combinations found.</ThemedText>
                ) : preview.newCombinations.length === 0 ? (
                  <ThemedText>All valid combinations already exist.</ThemedText>
                ) : (
                  <>
                    <ThemedText style={styles.heading}>
                      Ready to import: {preview.newCombinations.length}
                    </ThemedText>
                    <ThemedText selectable>{preview.newCombinations.join(' · ')}</ThemedText>
                  </>
                )}
              </View>
            )}
            <View style={styles.actions}>
              <Button variant="secondary" onPress={handleClose} disabled={submitting}>Cancel</Button>
              <Button
                onPress={handleImport}
                disabled={!preview?.newCombinations.length}
                loading={submitting}>
                Import
              </Button>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  title: {
    fontSize: Typography.size.title,
    lineHeight: Typography.lineHeight.title,
    fontWeight: Typography.weight.semibold,
  },
  heading: { fontWeight: Typography.weight.semibold },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  preview: { gap: Spacing.one },
});
