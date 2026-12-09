import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { LotteryCombination } from '@/components/results/lottery-combination';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatCombination } from '@/services/lottery-normalize';
import { validateResultCorrection } from '@/utils/results-correction';
import {
  DRAW_SESSIONS,
  formatDrawDate,
  getDrawSession,
} from '@/utils/results-history';

function ContextLine({ label, value }) {
  const theme = useTheme();
  if (!value) return null;
  return (
    <View style={styles.contextLine}>
      <Text style={[styles.contextLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.contextValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

/**
 * Compact dialog for correcting one available winning combination.
 *
 * The form owns only the three-digit text. Persistence, toasts and Collection
 * match reconciliation stay in the Results screen and store.
 */
export function ResultsEditDialog({
  visible,
  record,
  submitting = false,
  error = null,
  onCancel,
  onSubmit,
  onRestore,
  onClearError,
}) {
  const theme = useTheme();
  const currentDigits = formatCombination(record?.result);
  const [digits, setDigits] = useState(currentDigits);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDigits(currentDigits);
    setTouched(false);
  }, [visible, currentDigits]);

  const validation = useMemo(
    () => validateResultCorrection(digits, currentDigits),
    [digits, currentDigits]
  );

  const session = getDrawSession(record);
  const sessionLabel = DRAW_SESSIONS.find((item) => item.key === session)?.label ?? '';
  const drawDate = formatDrawDate(record?.drawDate);

  const handleChange = useCallback(
    (text) => {
      setDigits(text);
      setTouched(true);
      onClearError?.();
    },
    [onClearError]
  );

  const handleConfirm = useCallback(() => {
    setTouched(true);
    if (submitting || !validation.valid) return;
    onSubmit?.(validation.digits);
  }, [onSubmit, submitting, validation]);

  return (
    <ConfirmDialog
      visible={visible}
      title="Edit Combination"
      message={error ?? 'Correct the displayed digits. The latest API result is kept.'}
      confirmLabel={submitting ? 'Saving…' : 'Save'}
      confirmDisabled={submitting || !validation.valid}
      onConfirm={handleConfirm}
      onCancel={onCancel}>
      <View style={styles.context}>
        <ContextLine label="Draw date" value={drawDate} />
        <ContextLine label="Game" value={record?.gameName} />
        <ContextLine label="Draw time" value={sessionLabel} />
        <View style={styles.currentRow}>
          <Text style={[styles.contextLabel, { color: theme.textSecondary }]}>
            Current combination
          </Text>
          <View style={styles.currentValue}>
            <LotteryCombination result={record?.result} size={22} gap={Spacing.half} />
            {record?.isManuallyCorrected ? (
              <Text style={[styles.editedBadge, { color: theme.primary }]}>Edited</Text>
            ) : null}
          </View>
        </View>
      </View>

      <Input
        label="Winning combination"
        placeholder="007"
        value={digits}
        onChangeText={handleChange}
        error={touched ? validation.error : null}
        disabled={submitting}
        clearable={!submitting}
        keyboardType="number-pad"
        maxLength={3}
        autoCorrect={false}
        accessibilityLabel="Winning combination digits"
      />

      {record?.isManuallyCorrected ? (
        <Pressable
          onPress={onRestore}
          disabled={submitting}
          accessibilityRole="button"
          accessibilityLabel="Restore original combination"
          style={({ pressed }) => [
            styles.restoreButton,
            { borderColor: theme.buttonBorder ?? theme.border },
            pressed && styles.pressed,
            submitting && styles.disabled,
          ]}>
          <AppIcon name="arrow.clockwise" size="small" tone={theme.textSecondary} />
          <Text style={[styles.restoreText, { color: theme.textSecondary }]}>
            Restore Original
          </Text>
        </Pressable>
      ) : null}
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  context: {
    gap: Spacing.one,
  },
  contextLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  contextLabel: {
    fontSize: Typography.size.body,
  },
  contextValue: {
    flexShrink: 1,
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.medium,
    textAlign: 'right',
  },
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  currentValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  editedBadge: {
    fontSize: Typography.size.caption,
    fontWeight: Typography.weight.semibold,
  },
  restoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    minHeight: TouchTarget,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.md,
  },
  restoreText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.medium,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
});
