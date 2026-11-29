import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

function countLabel(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Read-only summary shown before a backup is restored or merged. All values
 * come from validated document data; this component never reads storage.
 */
export default function BackupPreview({ info, mode }) {
  const created = new Date(info.createdAt);
  const createdLabel = Number.isNaN(created.getTime())
    ? info.createdAt
    : created.toLocaleString();

  return (
    <View style={styles.container}>
      <ThemedText type="smallBold">{mode === 'merge' ? 'Merge preview' : 'Restore preview'}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Created {createdLabel}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Backup v{info.version} · Database schema v{info.schemaVersion}
      </ThemedText>

      <View style={styles.counts}>
        <ThemedText type="small">
          {countLabel(info.counts.boards, 'board')} ·{' '}
          {countLabel(info.favorites.boards, 'favorite board')}
        </ThemedText>
        <ThemedText type="small">
          {countLabel(info.counts.collection, 'saved pick')} ·{' '}
          {countLabel(info.favorites.collection, 'favorite pick')}
        </ThemedText>
        <ThemedText type="small">{countLabel(info.counts.results, 'result')}</ThemedText>
        <ThemedText type="small">
          Settings: {info.counts.settings ? 'included' : 'not included'}
        </ThemedText>
      </View>

      {info.warnings.map((warning) => (
        <ThemedText key={warning} type="small" themeColor="textSecondary">
          {warning}
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  counts: {
    gap: Spacing.half,
    paddingVertical: Spacing.one,
  },
});
