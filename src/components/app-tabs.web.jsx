import { useEffect, useMemo } from 'react';
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
} from 'expo-router/ui';
import { Pressable, View, StyleSheet } from 'react-native';

import {
  BorderRadius,
  MaxContentWidth,
  Spacing,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useBasketStore } from '@/store/basketStore';
import { useResultsStore } from '@/store/resultsStore';
import { countUnreadCollectionMatches } from '@/utils/collection-results';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';
import { AppIcon } from './ui/app-icon';

export default function AppTabs() {
  const activeEntries = useBasketStore((state) => state.activeEntries);
  const loadCollection = useBasketStore((state) => state.load);
  const loadResults = useResultsStore((state) => state.load);
  const unreadMatchCount = useMemo(
    () => countUnreadCollectionMatches(activeEntries),
    [activeEntries]
  );

  useEffect(() => {
    loadResults();
    loadCollection();
  }, [loadCollection, loadResults]);

  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="picker" href="/" asChild>
            <TabButton icon="house">Picker</TabButton>
          </TabTrigger>
          <TabTrigger name="collection" href="/collection" asChild>
            <TabButton icon="collection" badgeCount={unreadMatchCount}>Collection</TabButton>
          </TabTrigger>
          <TabTrigger name="boards" href="/boards" asChild>
            <TabButton icon="square.grid.2x2">Boards</TabButton>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings" asChild>
            <TabButton icon="gearshape">Settings</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({ children, isFocused, icon, badgeCount = 0, ...props }) {
  const theme = useTheme();
  return (
    <Pressable
      {...props}
      accessibilityLabel={badgeCount > 0
        ? `${children}, ${badgeCount} unique matched combinations`
        : String(children)}
      style={({ pressed }) => pressed && styles.pressed}>
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={styles.tabButtonView}>
        <View style={styles.tabButtonContent}>
          {icon ? (
            <AppIcon name={icon} size="small" tone={isFocused ? 'text' : 'textSecondary'} />
          ) : null}
          <ThemedText type="small" themeColor={isFocused ? 'text' : 'textSecondary'}>
            {children}
          </ThemedText>
          {badgeCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: theme.primary }]}>
              <ThemedText style={[styles.badgeText, { color: theme.primaryText }]}>
                {badgeCount}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        <ThemedText type="smallBold" style={styles.brandText}>
          3D Picker
        </ThemedText>

        {props.children}
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabListContainer: {
    position: 'absolute',
    width: '100%',
    padding: Spacing.three,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.five,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
  },
  brandText: {
    marginRight: 'auto',
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  badge: {
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
    borderRadius: BorderRadius.full,
  },
  badgeText: {
    fontSize: Typography.size.caption - 2,
    lineHeight: Typography.lineHeight.caption - 4,
    fontWeight: Typography.weight.semibold,
    fontVariant: ['tabular-nums'],
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
});
