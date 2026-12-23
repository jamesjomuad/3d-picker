import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const METRICS = [
  { key: 'totalCount', label: 'Unique' },
  { key: 'matchedCount', label: 'Matched' },
  { key: 'exactCount', label: 'Exact' },
  { key: 'rambolCount', label: 'Rambol' },
];

export function CollectionSummary({ summary, width }) {
  const theme = useTheme();
  const accessibilityLabel =
    `${summary.totalCount} unique combinations, ${summary.matchedCount} matched, ` +
    `${summary.exactCount} Exact, ${summary.rambolCount} Rambol`;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.container, { borderBottomColor: theme.border }]}>
      <View style={[styles.content, { width }]}>
        {METRICS.map(({ key, label }) => (
          <View key={key} style={styles.metric}>
            <ThemedText
              style={[
                styles.value,
                key === 'exactCount' ? { color: theme.success } : null,
                key === 'rambolCount' ? { color: theme.lotteryBallMutedText } : null,
              ]}>
              {summary[key]}
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.label}>
              {label}
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  metric: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
  },
  value: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
});
