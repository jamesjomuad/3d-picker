import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppIcon } from '@/components/ui/app-icon';
import { Button } from '@/components/ui/button';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { activityLog } from '@/services/activity-log/activity-log-service';
import { COLLECTION_SUBJECT_TYPE } from '@/services/activity-log/collection-activity-log';

import { buildTimelineItems, eventLabel, fullTimestampLabel, sourceLabel } from '../activity-format';
import { ActivityTimelineRow } from '../components/activity-timeline-row';

const LOG_NAME = 'collection';
const PAGE_SIZE = 50;

function detailRows(activity) {
  const rows = [];
  const properties = activity.properties ?? {};
  const attributes = properties.attributes ?? {};
  const oldValues = properties.old ?? {};

  const source = sourceLabel(properties.source);
  if (source) rows.push({ key: 'source', label: 'Source', value: source });
  if (attributes.combination) {
    rows.push({ key: 'combination', label: 'Combination', value: attributes.combination });
  }
  if (Array.isArray(attributes.coordinates) && attributes.coordinates.length > 0) {
    rows.push({ key: 'coordinates', label: 'Path', value: attributes.coordinates.join('  ') });
  }
  if (typeof attributes.addedAt === 'string') {
    rows.push({ key: 'addedAt', label: 'Saved date', value: fullTimestampLabel(attributes.addedAt) });
  }
  if (typeof attributes.isFavorite === 'boolean') {
    rows.push({ key: 'favorite', label: 'Favorite', value: attributes.isFavorite ? 'Yes' : 'No' });
  }
  if (Array.isArray(properties.tags) && properties.tags.length > 0) {
    rows.push({
      key: 'tags',
      label: 'Tags',
      value: properties.tags.map((tag) => tag.name ?? tag.id).join(', '),
    });
  }
  for (const [key, value] of Object.entries(oldValues)) {
    const next = attributes[key];
    rows.push({
      key: `old-${key}`,
      label: key === 'combination' ? 'Combination change' : key === 'coordinates' ? 'Path change' : key === 'addedAt' ? 'Date change' : key,
      value: `${Array.isArray(value) ? value.join('  ') : String(value)}  →  ${
        Array.isArray(next) ? next.join('  ') : String(next)
      }`,
    });
  }
  return rows;
}

/**
 * Activity timeline for the whole Collection log, or — when `subjectId` is
 * given — for one saved pick only (opened from its detail sheet).
 */
export function ActivityLogScreen({ subjectId = null }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [activities, setActivities] = useState([]);
  const [status, setStatus] = useState('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState(null);
  const pageRef = useRef(0);
  const busyRef = useRef(false);

  const load = useCallback(async (reset) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoadingMore(true);
    try {
      const offset = reset ? 0 : pageRef.current * PAGE_SIZE;
      const result = await activityLog.getPaginated({
        logName: LOG_NAME,
        ...(subjectId ? { subjectType: COLLECTION_SUBJECT_TYPE, subjectId } : {}),
        limit: PAGE_SIZE,
        offset,
      });
      pageRef.current = Math.floor(offset / PAGE_SIZE) + 1;
      setActivities((previous) => (reset ? result.items : [...previous, ...result.items]));
      setHasMore(result.hasMore);
      setStatus('ready');
    } catch (error) {
      console.error('Failed to load Activity Log:', error);
      setStatus((previous) => (previous === 'ready' ? 'ready' : 'error'));
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }, [subjectId]);

  useEffect(() => {
    load(true);
  }, [load]);

  const loadMore = useCallback(() => {
    if (status !== 'ready' || !hasMore || loadingMore) return;
    load(false);
  }, [hasMore, load, loadingMore, status]);

  const timelineItems = useMemo(() => buildTimelineItems(activities), [activities]);

  const renderItem = useCallback(({ item }) => {
    if (item.type === 'header') {
      return (
        <ThemedText themeColor="textSecondary" style={styles.dayHeader}>
          {item.label}
        </ThemedText>
      );
    }
    return (
      <ActivityTimelineRow
        activity={item.activity}
        onPress={() => setSelected(item.activity)}
      />
    );
  }, []);

  const keyExtractor = useCallback((item) => item.key, []);

  const emptyContent = () => {
    if (status === 'loading') {
      return (
        <View style={styles.empty}>
          <ActivityIndicator color={theme.primary} />
          <ThemedText themeColor="textSecondary">Loading activity</ThemedText>
        </View>
      );
    }
    if (status === 'error') {
      return (
        <View style={styles.empty}>
          <ThemedText themeColor="textSecondary" style={styles.emptyText}>
            Activity could not be loaded.
          </ThemedText>
          <Button variant="secondary" onPress={() => load(true)}>
            Retry
          </Button>
        </View>
      );
    }
    return (
      <View style={styles.empty}>
        <AppIcon name="calendar.clock" size="prominent" tone="textSecondary" />
        <ThemedText themeColor="textSecondary" style={styles.emptyText}>
          {subjectId
            ? 'No activity recorded for this pick yet.'
            : 'No activity yet. Picks you add, edit, tag, or delete will show up here.'}
        </ThemedText>
      </View>
    );
  };

  const detailRowsList = selected ? detailRows(selected) : [];

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <FlatList
        data={timelineItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.listContent}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        initialNumToRender={20}
        windowSize={7}
        ListEmptyComponent={emptyContent}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <ActivityIndicator color={theme.primary} />
            </View>
          ) : null
        }
      />
      <Modal
        visible={selected !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setSelected(null)}
          accessibilityRole="button"
          accessibilityLabel="Close activity details">
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.backgroundElement, paddingBottom: insets.bottom + Spacing.three },
            ]}
            onStartShouldSetResponder={() => true}>
            {selected ? (
              <>
                <View style={styles.sheetHeader}>
                  <ThemedText style={styles.sheetTitle}>
                    {eventLabel(selected.event)}
                  </ThemedText>
                  <Pressable
                    onPress={() => setSelected(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Close activity details"
                    style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                    <AppIcon name="xmark" size="action" tone="text" />
                  </Pressable>
                </View>
                <ThemedText style={styles.sheetDescription}>{selected.description}</ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.sheetTime}>
                  {fullTimestampLabel(selected.createdAt)}
                </ThemedText>
                <ScrollView style={styles.detailScroll} keyboardShouldPersistTaps="handled">
                  {detailRowsList.map((row) => (
                    <View key={row.key} style={[styles.detailRow, { borderBottomColor: theme.border }]}>
                      <ThemedText themeColor="textSecondary" style={styles.detailLabel}>
                        {row.label}
                      </ThemedText>
                      <ThemedText style={styles.detailValue}>{row.value}</ThemedText>
                    </View>
                  ))}
                </ScrollView>
                <Button variant="secondary" onPress={() => setSelected(null)}>
                  Close
                </Button>
              </>
            ) : null}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  listContent: { flexGrow: 1, padding: Spacing.three, gap: Spacing.one },
  dayHeader: {
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.semibold,
    textTransform: 'uppercase',
    marginTop: Spacing.two,
    marginBottom: Spacing.one,
  },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.four },
  emptyText: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    textAlign: 'center',
  },
  footer: { paddingVertical: Spacing.three, alignItems: 'center' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    maxHeight: '80%',
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: {
    fontSize: Typography.size.subtitle,
    lineHeight: Typography.lineHeight.subtitle,
    fontWeight: Typography.weight.semibold,
  },
  close: { minHeight: TouchTarget, minWidth: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  sheetDescription: {
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
    fontWeight: Typography.weight.medium,
  },
  sheetTime: { fontSize: Typography.size.caption, lineHeight: Typography.lineHeight.caption },
  detailScroll: { flexGrow: 0, maxHeight: 260 },
  detailRow: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailLabel: {
    width: 110,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
  },
  detailValue: {
    flex: 1,
    fontSize: Typography.size.body,
    lineHeight: Typography.lineHeight.body,
  },
});
