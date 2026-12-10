import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { parseSumFilter, SUM_TARGETS } from '@/utils/results-sum-filter';

export function ResultsSumDialog({ visible, filter, onApply, onClose }) {
  const theme = useTheme();
  const [target, setTarget] = useState(SUM_TARGETS.DRAW);
  const [draft, setDraft] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTarget(filter?.target ?? SUM_TARGETS.DRAW);
    setDraft(filter?.label ?? '');
    setTouched(false);
  }, [visible, filter]);

  const parsed = parseSumFilter(draft, target);
  const apply = () => {
    setTouched(true);
    if (!parsed.valid) return;
    onApply(parsed.values.length ? { target, values: parsed.values, label: parsed.label } : null);
    onClose();
  };

  return (
    <ConfirmDialog
      visible={visible}
      title="Sum filter"
      message="Enter one sum, comma-separated sums, or a range."
      confirmLabel="Apply"
      onConfirm={apply}
      onCancel={onClose}>
      <View style={styles.targets}>
        {[
          { value: SUM_TARGETS.DRAW, label: 'Individual draw' },
          { value: SUM_TARGETS.DAILY, label: 'Daily total' },
        ].map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: target === option.value }}
            onPress={() => setTarget(option.value)}
            style={[styles.target, { borderColor: theme.border, backgroundColor: target === option.value ? theme.primary : theme.backgroundElement }]}>
            <Text style={{ color: target === option.value ? theme.primaryText : theme.text }}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Input
        label="Sums"
        accessibilityLabel="Sum filter values"
        placeholder="15, 6,12,15 or 10-15"
        value={draft}
        onChangeText={setDraft}
        error={touched && !parsed.valid ? `Enter valid sums from 0 to ${target === SUM_TARGETS.DAILY ? 81 : 27}.` : null}
        keyboardType="default"
        autoCorrect={false}
      />
      {filter && (
        <Pressable accessibilityRole="button" onPress={() => { onApply(null); onClose(); }}>
          <Text style={[styles.clear, { color: theme.primary }]}>Clear sum filter</Text>
        </Pressable>
      )}
    </ConfirmDialog>
  );
}

const styles = StyleSheet.create({
  targets: { flexDirection: 'row', gap: Spacing.one },
  target: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  clear: { fontSize: Typography.size.body, fontWeight: Typography.weight.semibold },
});
