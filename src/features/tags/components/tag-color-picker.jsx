import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hexToHsv, hsvFromPlanePoint, hsvToHex, hueFromTrackPoint } from '@/features/tags/utils/tag-color';

const CURSOR_SIZE = 20;
const HUE_COLORS = ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'];

export function TagColorPicker({
  color,
  recentColors = [],
  recentColorsLoading = false,
  recentColorsError = '',
  onColorChange,
}) {
  const theme = useTheme();
  const initialColor = useMemo(() => hexToHsv(color), [color]);
  const hue = useSharedValue(initialColor.hue);
  const saturation = useSharedValue(initialColor.saturation);
  const brightness = useSharedValue(initialColor.value);
  const planeWidth = useSharedValue(0);
  const planeHeight = useSharedValue(0);
  const hueTrackWidth = useSharedValue(0);

  useEffect(() => {
    const nextColor = hexToHsv(color);
    hue.set(nextColor.hue);
    saturation.set(nextColor.saturation);
    brightness.set(nextColor.value);
  }, [brightness, color, hue, saturation]);

  const planeHueStyle = useAnimatedStyle(() => ({
    backgroundColor: hsvToHex(hue.get(), 1, 1),
  }));

  const planeCursorStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.max(0, Math.min(planeWidth.get() - CURSOR_SIZE, saturation.get() * planeWidth.get() - CURSOR_SIZE / 2)) },
      { translateY: Math.max(0, Math.min(planeHeight.get() - CURSOR_SIZE, (1 - brightness.get()) * planeHeight.get() - CURSOR_SIZE / 2)) },
    ],
  }));

  const hueIndicatorStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.max(0, Math.min(hueTrackWidth.get() - CURSOR_SIZE, hue.get() / 360 * hueTrackWidth.get() - CURSOR_SIZE / 2)) },
    ],
  }));

  const previewStyle = useAnimatedStyle(() => ({
    backgroundColor: hsvToHex(hue.get(), saturation.get(), brightness.get()),
  }));

  const planeGesture = useMemo(() => {
    const updateFromEvent = (event) => {
      'worklet';
      const next = hsvFromPlanePoint(event.x, event.y, planeWidth.get(), planeHeight.get());
      saturation.set(next.saturation);
      brightness.set(next.value);
    };

    return Gesture.Pan()
      .minDistance(0)
      .maxPointers(1)
      .onBegin(updateFromEvent)
      .onUpdate(updateFromEvent)
      .onEnd(() => {
        'worklet';
        scheduleOnRN(onColorChange, hsvToHex(hue.get(), saturation.get(), brightness.get()));
      });
  }, [brightness, hue, onColorChange, planeHeight, planeWidth, saturation]);

  const hueGesture = useMemo(() => {
    const updateFromEvent = (event) => {
      'worklet';
      hue.set(hueFromTrackPoint(event.x, hueTrackWidth.get()));
    };

    return Gesture.Pan()
      .minDistance(0)
      .maxPointers(1)
      .onBegin(updateFromEvent)
      .onUpdate(updateFromEvent)
      .onEnd(() => {
        'worklet';
        scheduleOnRN(onColorChange, hsvToHex(hue.get(), saturation.get(), brightness.get()));
      });
  }, [brightness, hue, hueTrackWidth, onColorChange, saturation]);

  return (
    <View style={styles.container}>
      <ThemedText themeColor="textSecondary" style={styles.label}>
        Saturation and brightness
      </ThemedText>
      <GestureDetector gesture={planeGesture}>
        <Animated.View
          accessibilityRole="adjustable"
          accessibilityLabel="Saturation and brightness color field"
          accessibilityHint="Drag horizontally for saturation and vertically for brightness."
          accessibilityValue={{ text: color }}
          collapsable={false}
          onLayout={(event) => {
            planeWidth.set(event.nativeEvent.layout.width);
            planeHeight.set(event.nativeEvent.layout.height);
          }}
          style={[styles.plane, planeHueStyle]}
          testID="tag-color-plane">
          <Svg
            width="100%"
            height="100%"
            pointerEvents="none"
            style={StyleSheet.absoluteFillObject}
            viewBox="0 0 100 100"
            preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="tag-color-saturation" x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#FFFFFF" />
                <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="tag-color-brightness" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#000000" stopOpacity={0} />
                <Stop offset="100%" stopColor="#000000" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#tag-color-saturation)" />
            <Rect width="100%" height="100%" fill="url(#tag-color-brightness)" />
          </Svg>
          <Animated.View
            pointerEvents="none"
            style={[styles.planeCursor, planeCursorStyle]}>
            <View style={styles.cursorInner} />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      <ThemedText themeColor="textSecondary" style={styles.label}>
        Hue
      </ThemedText>
      <GestureDetector gesture={hueGesture}>
        <Animated.View
          accessibilityRole="adjustable"
          accessibilityLabel="Hue slider"
          accessibilityHint="Drag horizontally to choose a hue."
          accessibilityValue={{ min: 0, max: 360, now: Math.round(initialColor.hue) }}
          collapsable={false}
          onLayout={(event) => hueTrackWidth.set(event.nativeEvent.layout.width)}
          style={styles.hueTrack}
          testID="tag-hue-slider">
          <Svg
            width="100%"
            height="100%"
            pointerEvents="none"
            style={StyleSheet.absoluteFillObject}
            viewBox="0 0 100 100"
            preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="tag-color-hue" x1="0%" y1="0%" x2="100%" y2="0%">
                {HUE_COLORS.map((hueStop, index) => (
                  <Stop
                    key={hueStop + index}
                    offset={`${(index / (HUE_COLORS.length - 1)) * 100}%`}
                    stopColor={hueStop}
                  />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" rx="8" fill="url(#tag-color-hue)" />
          </Svg>
          <Animated.View style={[styles.hueIndicator, hueIndicatorStyle]} />
        </Animated.View>
      </GestureDetector>
      <View style={styles.preview}>
        <ThemedText themeColor="textSecondary" style={styles.previewLabel}>
          Selected color
        </ThemedText>
        <Animated.View
          accessibilityLabel={`Selected color preview ${color}`}
          style={[styles.previewSwatch, { borderColor: theme.border }, previewStyle]}
          testID="tag-color-preview"
        />
        <ThemedText style={styles.previewHex}>{color}</ThemedText>
      </View>
      <View style={styles.recentSection}>
        <ThemedText themeColor="textSecondary" style={styles.label}>
          Recent Colors
        </ThemedText>
        {recentColorsError ? (
          <ThemedText style={[styles.recentMessage, { color: theme.destructive }]}>
            {recentColorsError}
          </ThemedText>
        ) : recentColorsLoading ? (
          <ThemedText themeColor="textSecondary" style={styles.recentMessage}>
            Loading recent colors
          </ThemedText>
        ) : recentColors.length ? (
          <ScrollView
            horizontal
            contentContainerStyle={styles.recentColors}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled">
            {recentColors.map((recentColor) => {
              const selected = recentColor === color.toUpperCase();
              return (
                <Pressable
                  key={recentColor}
                  onPress={() => onColorChange(recentColor)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Select recent color ${recentColor}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.recentColorButton,
                    {
                      borderColor: selected ? theme.primary : theme.border,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}>
                  <View style={[styles.recentColorSwatch, { backgroundColor: recentColor }]} />
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <ThemedText themeColor="textSecondary" style={styles.recentMessage}>
            No recent colors yet
          </ThemedText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  label: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.medium,
  },
  plane: {
    height: 144,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
  },
  planeCursor: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: CURSOR_SIZE,
    height: CURSOR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRadius: BorderRadius.full,
  },
  cursorInner: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#000000',
    borderRadius: BorderRadius.full,
  },
  hueTrack: {
    height: TouchTarget,
    justifyContent: 'center',
  },
  hueIndicator: {
    position: 'absolute',
    top: (TouchTarget - 24) / 2,
    left: 0,
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderRadius: BorderRadius.full,
    backgroundColor: '#202124',
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 36,
  },
  previewLabel: {
    fontSize: Typography.size.body,
  },
  previewSwatch: {
    width: 44,
    height: 28,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
  },
  previewHex: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.medium,
  },
  recentSection: {
    gap: Spacing.one,
  },
  recentColors: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  recentColorButton: {
    width: TouchTarget,
    height: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
  },
  recentColorSwatch: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.full,
  },
  recentMessage: {
    fontSize: Typography.size.caption,
  },
});
