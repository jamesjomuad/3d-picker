import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { eventLabel, sourceLabel, timeLabel } from '../activity-format';

const EVENT_ICONS = Object.freeze({
  created: 'plus',
  updated: 'square.and.pencil',
  deleted: 'trash',
  restored: 'arrow.clockwise',
  force_deleted: 'trash',
  favorited: 'star',
  unfavorited: 'star.slash',
  tagged: 'tag',
  untagged: 'tag',
  imported: 'doc.text',
});

const DESTRUCTIVE_EVENTS = new Set(['deleted', 'force_deleted']);

/**
 * One activity row in the Activity Log timeline.
 * Memoized: rows re-render only when their own activity changes.
 */
export const ActivityTimelineRow = memo(function ActivityTimelineRow({ activity, onPress }) {
  const theme = useTheme();
  const source = sourceLabel(activity.properties?.source);
  const tone = DESTRUCTIVE_EVENTS.has(activity.event) ? 'destructive' : 'text';
  const label = `${eventLabel(activity.event)}: ${activity.description}. ${timeLabel(activity.createdAt)}`;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.border },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.iconWrap, { backgroundColor: theme.backgroundElement }]}>
        <AppIcon name={EVENT_ICONS[activity.event] ?? 'calendar.clock'} size="small" tone={tone} />
      </View>
      <View style={styles.body}>
        <ThemedText style={styles.description} numberOfLines={2}>
          {activity.description}
        </ThemedText>
        <View style={styles.meta}>
          <ThemedText themeColor="textSecondary" style={styles.time}>
            {timeLabel(activity.createdAt)}
          </ThemedText>
          {source ? (
            <View style={[styles.badge, { borderColor: theme.border }]}>
              <ThemedText themeColor="textSecondary" style={styles.badgeText}>
                {source}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </View>
      <AppIcon name="chevron.right" size="small" tone="textSecondary" style={styles.chevron} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    minHeight: TouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, gap: Spacing.half },
  description: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    fontWeight: Typography.weight.medium,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  time: { fontSize: Typography.size.caption, lineHeight: Typography.lineHeight.caption },
  badge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badgeText: { fontSize: Typography.size.caption, lineHeight: Typography.lineHeight.caption },
  chevron: { flexShrink: 0 },
});
