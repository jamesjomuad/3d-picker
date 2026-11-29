import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Fonts, BorderRadius, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Miniature read-only grid preview for board cards
 * Shows a small 10×10 digit grid
 *
 * @param {Object} props
 * @param {number[][]} props.grid - The board grid data
 * @param {number} [props.size=120] - Total size of the preview
 */
export const BoardPreview = memo(function BoardPreview({ grid, size = 120 }) {
  const theme = useTheme();
  const rows = grid?.length ?? 0;
  const cols = rows > 0 ? grid[0]?.length ?? 0 : 0;
  const cellSize = rows > 0 && cols > 0 ? Math.floor(size / Math.max(rows, cols)) : 0;

  const cellStyle = useMemo(
    () => [
      styles.cell,
      {
        width: cellSize,
        height: cellSize,
        backgroundColor: theme.backgroundElement,
        borderColor: theme.border + '40',
      },
    ],
    [cellSize, theme.backgroundElement, theme.border]
  );
  const cellTextStyle = useMemo(
    () => [
      styles.cellText,
      {
        color: theme.textSecondary,
        fontSize: Math.max(6, cellSize * 0.55),
      },
    ],
    [cellSize, theme.textSecondary]
  );

  if (rows === 0) {
    return (
      <View
        style={[
          styles.container,
          {
            width: size,
            height: size,
            backgroundColor: theme.backgroundElement,
            borderColor: theme.border,
          },
        ]}>
        <Text style={{ color: theme.textSecondary, fontSize: Typography.size.caption }}>Empty</Text>
      </View>
    );
  }

  const actualSize = cellSize * cols;

  return (
    <View
      style={[
        styles.container,
        {
          width: actualSize,
          height: cellSize * rows,
          borderColor: theme.border,
        },
      ]}>
      {grid.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((value, colIndex) => (
            <View key={colIndex} style={cellStyle}>
              <Text style={cellTextStyle}>{value}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
  },
  cell: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cellText: {
    fontFamily: Fonts.mono,
    fontWeight: Typography.weight.semibold,
  },
});
