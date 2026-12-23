import { BottomSheet, RNHostView } from '@expo/ui';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { LotteryCombination } from '@/components/results/lottery-combination';
import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatCollectionMatchDate } from '@/utils/collection-results';

function MatchResultRow({ match, showDivider }) {
  const theme = useTheme();
  const { record, combination, matchType } = match;
  const isExact = matchType === 'exact';
  const isRambol = matchType === 'rambol';

  return (
    <View style={[styles.resultRow, showDivider && { borderTopColor: theme.border }]}>
      <View style={styles.resultHeading}>
        <ThemedText style={styles.date}>
          {formatCollectionMatchDate(record.drawDate)}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.time}>
          {record.drawTime || record.slot || 'Time unavailable'}
        </ThemedText>
        <View
          style={[
            styles.matchType,
            {
              backgroundColor: isExact
                ? theme.successSurface
                : isRambol ? theme.lotteryBallMuted : theme.backgroundElement,
              borderColor: isExact
                ? theme.success
                : isRambol ? theme.lotteryBallMutedBorder : theme.border,
            },
          ]}>
          <ThemedText
            style={[
              styles.matchTypeText,
              {
                color: isExact
                  ? theme.success
                  : isRambol ? theme.lotteryBallMutedText : theme.textSecondary,
              },
            ]}>
            {isExact ? 'Exact' : isRambol ? 'Rambol' : 'Type unavailable'}
          </ThemedText>
        </View>
      </View>
      <View style={styles.combination}>
        <LotteryCombination result={record.result} size={24} gap={Spacing.one} />
        <ThemedText themeColor="textSecondary" style={styles.winningCombination}>
          Winning combination {combination}
        </ThemedText>
      </View>
    </View>
  );
}

export function CollectionMatchDetailsSheet({
  visible,
  digits,
  matchInfo,
  onClose,
}) {
  const theme = useTheme();
  const matches = matchInfo?.matches ?? [];

  return (
    <BottomSheet
      isPresented={visible && matches.length > 0}
      onDismiss={onClose}
      snapPoints={['half', 'full']}
      contentPadding={0}
      containerColor={theme.backgroundElement}
      testID="collection-match-details-sheet">
      <RNHostView style={styles.host}>
        <View style={[styles.sheetContent, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.header, { borderBottomColor: theme.border }]}>
            <View>
              <ThemedText style={styles.title}>Matches for {digits}</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.subtitle}>
                {matches.length} matching {matches.length === 1 ? 'draw' : 'draws'}
              </ThemedText>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close match details"
              hitSlop={Spacing.two}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
              <AppIcon name="xmark" size="action" tone="textSecondary" />
            </Pressable>
          </View>
          <FlatList
            data={matches}
            keyExtractor={(item) => String(item.record.id)}
            renderItem={({ item, index }) => (
              <MatchResultRow match={item} showDivider={index > 0} />
            )}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
          />
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
    minHeight: 280,
  },
  sheetContent: {
    flex: 1,
    minHeight: 280,
  },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: Typography.size.subtitle,
    lineHeight: Typography.lineHeight.subtitle,
    fontWeight: Typography.weight.semibold,
  },
  subtitle: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
  },
  resultRow: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resultHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  date: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  time: {
    flex: 1,
    fontSize: Typography.size.caption,
    fontVariant: ['tabular-nums'],
  },
  matchType: {
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  matchTypeText: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
  },
  combination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  winningCombination: {
    flex: 1,
    textAlign: 'right',
    fontSize: Typography.size.caption,
  },
  listContent: {
    paddingBottom: Spacing.four,
  },
  pressed: {
    opacity: 0.7,
  },
});
