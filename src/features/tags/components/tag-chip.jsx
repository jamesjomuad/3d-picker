import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { BorderRadius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

function foregroundForColor(color, theme) {
  if (!/^#[\da-f]{6}$/i.test(color ?? '')) return theme.text;
  const channels = color.slice(1).match(/.{2}/g).map((value) => parseInt(value, 16) / 255);
  const luminance = channels
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
  const blackContrast = (luminance + 0.05) / 0.05;
  const whiteContrast = 1.05 / (luminance + 0.05);
  return blackContrast >= whiteContrast ? '#000000' : '#FFFFFF';
}

export function TagChip({
  tag,
  selected = false,
  compact = false,
  borderRadius = BorderRadius.full,
  leadingIcon,
  showSelectionIndicator = false,
  accessibilityLabel,
  onPress,
  onRemove,
}) {
  const theme = useTheme();
  const color = tag.color || theme.backgroundSelected;
  const foreground = foregroundForColor(tag.color, theme);
  const chip = (
    <View
      style={[
        styles.chip,
        compact && styles.compact,
        {
          borderRadius,
          backgroundColor: color,
          borderColor: (onPress || onRemove) && theme.buttonBorder
            ? theme.buttonBorder
            : selected ? theme.primary : color,
        },
      ]}>
      {leadingIcon ? <AppIcon name={leadingIcon} size="inline" tone={foreground} /> : null}
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          compact && styles.compactLabel,
          { color: foreground },
        ]}>
        {tag.name}
      </Text>
      {showSelectionIndicator ? (
        <AppIcon
          name={selected ? 'checkmark' : 'circle'}
          size="inline"
          tone={foreground}
        />
      ) : null}
      {onRemove ? <AppIcon name="xmark" size="inline" tone={foreground} /> : null}
    </View>
  );

  if (!onPress && !onRemove) return chip;
  return (
    <View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? `${selected ? 'Deselect' : 'Select'} ${tag.name} tag`}
          accessibilityState={{ selected }}
          style={({ pressed }) => [pressed && styles.pressed]}>
          {chip}
        </Pressable>
      ) : (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${tag.name} tag`}
          style={({ pressed }) => [pressed && styles.pressed]}>
          {chip}
        </Pressable>
      )}
      {onPress && onRemove ? (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${tag.name} tag`}
          style={styles.removeHitTarget}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    borderWidth: 1,
  },
  compact: {
    minHeight: 20,
    paddingHorizontal: Spacing.one,
    flexShrink: 1,
  },
  label: {
    maxWidth: 160,
    fontSize: Typography.size.caption,
    lineHeight: Typography.lineHeight.caption,
    fontWeight: Typography.weight.medium,
  },
  compactLabel: {
    maxWidth: 96,
    fontSize: 10,
    lineHeight: 14,
    flexShrink: 1,
  },
  removeHitTarget: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.7,
  },
});
