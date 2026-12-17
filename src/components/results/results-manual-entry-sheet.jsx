import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TopSheet } from '@/components/ui/top-sheet';
import {
  BorderRadius,
  Spacing,
  TouchTarget,
  Typography,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { validateManualResultInput } from '@/utils/manual-result';
import {
  DRAW_SESSIONS,
  formatDrawDate,
  getDrawSession,
  getTodayInManila,
} from '@/utils/results-history';
import { formatCombination } from '@/services/lottery-normalize';

function pickerDate(drawDate) {
  const [year, month, day] = drawDate.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function isoDateFromPicker(date) {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function initialSlot(record) {
  const session = getDrawSession(record);
  return DRAW_SESSIONS.find((item) => item.key === session)?.label ?? '';
}

export function ResultsManualEntrySheet({
  visible,
  record = null,
  submitting = false,
  onClose,
  onSave,
  onOpenExisting,
}) {
  const theme = useTheme();
  const [drawDate, setDrawDate] = useState(getTodayInManila());
  const [slot, setSlot] = useState('');
  const [digits, setDigits] = useState('');
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [duplicateRecord, setDuplicateRecord] = useState(null);
  const recordDate = record?.drawDate ?? null;
  const recordSlot = record ? initialSlot(record) : '';
  const recordDigits = formatCombination(record?.result);

  useEffect(() => {
    if (!visible) return;
    setDrawDate(recordDate ?? getTodayInManila());
    setSlot(recordSlot);
    setDigits(recordDigits);
    setDatePickerVisible(false);
    setTouched(false);
    setSaveError(null);
    setDuplicateRecord(null);
  }, [visible, record?.id, recordDate, recordDigits, recordSlot]);

  const validation = useMemo(
    () => validateManualResultInput({ drawDate, slot, result: digits }),
    [drawDate, slot, digits]
  );

  const clearFeedback = useCallback(() => {
    setSaveError(null);
    setDuplicateRecord(null);
  }, []);

  const handleSave = useCallback(async () => {
    setTouched(true);
    if (!validation.valid || submitting) return;

    clearFeedback();
    const outcome = await onSave?.({
      drawDate,
      slot,
      result: validation.digits,
    });
    if (outcome?.reason === 'duplicate') {
      setDuplicateRecord(outcome.record ?? null);
      setSaveError(outcome.error ?? 'A result already exists for this date and schedule.');
    } else if (outcome && !outcome.success) {
      setSaveError(outcome.error ?? 'Could not save the result.');
    }
  }, [clearFeedback, drawDate, onSave, slot, submitting, validation]);

  const title = record ? 'Edit Manual Result' : 'Add Manual Result';

  return (
    <TopSheet visible={visible} title={title} onClose={onClose}>
      <View style={styles.form}>
        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>Draw date</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose draw date"
            accessibilityValue={{ text: formatDrawDate(drawDate) }}
            disabled={submitting}
            onPress={() => setDatePickerVisible(true)}
            style={({ pressed }) => [
              styles.dateButton,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              pressed && styles.pressed,
              submitting && styles.disabled,
            ]}>
            <Text style={[styles.dateText, { color: theme.text }]}>
              {formatDrawDate(drawDate)}
            </Text>
            <Text style={[styles.dateHint, { color: theme.textSecondary }]}>{drawDate}</Text>
          </Pressable>
          {datePickerVisible ? (
            <DateTimePicker
              value={pickerDate(drawDate)}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'default'}
              presentation={Platform.OS === 'android' ? 'dialog' : 'inline'}
              positiveButton={{ label: 'Select' }}
              negativeButton={{ label: 'Cancel' }}
              onValueChange={(_event, selectedDate) => {
                if (selectedDate instanceof Date && Number.isFinite(selectedDate.getTime())) {
                  setDrawDate(isoDateFromPicker(selectedDate));
                  clearFeedback();
                }
                setDatePickerVisible(false);
              }}
              onDismiss={() => setDatePickerVisible(false)}
              accentColor={theme.primary}
            />
          ) : null}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>Draw schedule</Text>
          <View accessibilityRole="radiogroup" style={styles.slots}>
            {DRAW_SESSIONS.map(({ label }) => {
              const selected = slot === label;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ selected, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => {
                    setSlot(label);
                    clearFeedback();
                  }}
                  style={({ pressed }) => [
                    styles.slot,
                    {
                      backgroundColor: selected ? theme.primary : theme.backgroundElement,
                      borderColor: selected ? theme.primary : (theme.buttonBorder ?? theme.border),
                    },
                    pressed && styles.pressed,
                    submitting && styles.disabled,
                  ]}>
                  <Text style={[styles.slotText, { color: selected ? theme.primaryText : theme.text }]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Input
          label="Winning combination"
          placeholder="007"
          accessibilityLabel="Winning combination"
          value={digits}
          onChangeText={(value) => {
            setDigits(value);
            clearFeedback();
          }}
          error={touched && !validation.valid ? validation.error : null}
          disabled={submitting}
          clearable={!submitting}
          keyboardType="number-pad"
          maxLength={3}
          autoCorrect={false}
          inputStyle={styles.digitInput}
        />

        {saveError ? (
          <View
            accessibilityRole="alert"
            style={[styles.feedback, { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.feedbackText, { color: theme.destructive }]}>
              {saveError}
            </Text>
            {duplicateRecord && onOpenExisting ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit existing result"
                disabled={submitting}
                onPress={() => onOpenExisting(duplicateRecord)}
                style={({ pressed }) => [
                  styles.existingButton,
                  { borderColor: theme.buttonBorder ?? theme.border },
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.existingText, { color: theme.text }]}>
                  Edit existing result
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button variant="outline" onPress={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={handleSave}
            disabled={submitting || !validation.valid}>
            {submitting ? 'Saving…' : record ? 'Save changes' : 'Add result'}
          </Button>
        </View>
      </View>
    </TopSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  fieldGroup: {
    gap: Spacing.one,
  },
  label: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.medium,
  },
  dateButton: {
    minHeight: TouchTarget,
    justifyContent: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.md,
  },
  dateText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  dateHint: {
    fontSize: Typography.size.caption,
  },
  slots: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  slot: {
    flex: 1,
    minHeight: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
  },
  slotText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.semibold,
  },
  digitInput: {
    fontSize: Typography.size.title,
    fontWeight: Typography.weight.bold,
    letterSpacing: 4,
    textAlign: 'center',
  },
  feedback: {
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: BorderRadius.md,
  },
  feedbackText: {
    fontSize: Typography.size.body,
  },
  existingButton: {
    minHeight: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.md,
  },
  existingText: {
    fontSize: Typography.size.body,
    fontWeight: Typography.weight.medium,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.5,
  },
});
