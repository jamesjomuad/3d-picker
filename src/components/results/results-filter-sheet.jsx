import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TopSheet } from '@/components/ui/top-sheet';
import { BorderRadius, Spacing, TouchTarget, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDateFilterLabel, formatMonthLabel } from '@/utils/results-history';
import { parseSumFilter, SUM_TARGETS } from '@/utils/results-sum-filter';
import {
  COMBINATION_TYPE_OPTIONS,
  normalizeCombinationTypes,
} from '@/utils/results-combination-type';

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const COMPACT_BUTTON_HEIGHT = 36;
const COMPACT_BUTTON_HIT_SLOP = Math.ceil(Math.max(0, (TouchTarget - COMPACT_BUTTON_HEIGHT) / 2));
const COMPACT_BUTTON_HIT_AREA = {
  top: COMPACT_BUTTON_HIT_SLOP,
  bottom: COMPACT_BUTTON_HIT_SLOP,
  left: COMPACT_BUTTON_HIT_SLOP,
  right: COMPACT_BUTTON_HIT_SLOP,
};
const EMPTY_COMBINATION_TYPES = Object.freeze([]);

function Choice({ label, selected, onPress, accessibilityLabel, style, textStyle }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={COMPACT_BUTTON_HIT_AREA}
      style={[styles.choice, style, {
        backgroundColor: selected ? theme.primary : theme.backgroundElement,
        borderColor: selected ? theme.primary : (theme.buttonBorder ?? theme.border),
      }]}>
      <Text style={[styles.choiceText, textStyle, { color: selected ? theme.lotteryBallText : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

function SelectedChips({ label, values }) {
  const theme = useTheme();
  return (
    <View style={styles.selectedChips}>
      {values.map((value) => (
        <View key={value} accessible accessibilityLabel={`Selected ${label} ${value}`} style={[styles.selectedChip, { backgroundColor: theme.primary }]}>
          <Text style={[styles.choiceText, { color: theme.lotteryBallText }]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

export function ResultsFilterSheet({ visible, onClose, onApply, monthFilter, selectedDays, dateFilter, sumFilter, combinationTypes = EMPTY_COMBINATION_TYPES, months, dates }) {
  const theme = useTheme();
  const [draft, setDraft] = useState(() => ({
    monthFilter, selectedDays, dateFilter,
    target: sumFilter?.target ?? SUM_TARGETS.DRAW,
    sum: sumFilter?.label ?? '',
    combinationTypes: normalizeCombinationTypes(combinationTypes),
  }));
  const [touched, setTouched] = useState(false);
  const wasOpen = useRef(false);
  const dirty = useRef(false);

  useEffect(() => {
    if (visible && !wasOpen.current && !dirty.current) {
      setDraft({
        monthFilter, selectedDays, dateFilter,
        target: sumFilter?.target ?? SUM_TARGETS.DRAW,
        sum: sumFilter?.label ?? '',
        combinationTypes: normalizeCombinationTypes(combinationTypes),
      });
      setTouched(false);
    }
    wasOpen.current = visible;
  }, [visible, monthFilter, selectedDays, dateFilter, sumFilter, combinationTypes]);

  const update = (changes) => {
    dirty.current = true;
    setDraft((current) => ({ ...current, ...changes }));
  };
  const apply = () => {
    const parsed = parseSumFilter(draft.sum, draft.target);
    setTouched(true);
    if (!parsed.valid) return;
    dirty.current = false;
    onApply({
      monthFilter: draft.monthFilter,
      selectedDays: draft.selectedDays,
      dateFilter: draft.dateFilter,
      sumFilter: parsed.values.length ? { target: draft.target, values: parsed.values, label: parsed.label } : null,
      combinationTypes: draft.combinationTypes,
    });
    onClose();
  };
  const clear = () => {
    const cleared = { monthFilter: 'all', selectedDays: [], dateFilter: 'all', target: SUM_TARGETS.DRAW, sum: '', combinationTypes: [] };
    setDraft(cleared);
    setTouched(false);
    dirty.current = false;
    onApply({ monthFilter: 'all', selectedDays: [], dateFilter: 'all', sumFilter: null, combinationTypes: [] });
  };
  const parsed = parseSumFilter(draft.sum, draft.target);
  const selectedMonths = draft.monthFilter === 'all'
    ? []
    : Array.isArray(draft.monthFilter) ? draft.monthFilter : [draft.monthFilter];

  return (
    <TopSheet visible={visible} title="Filters" onClose={onClose}>
          <View style={[styles.section, { borderColor: theme.border }]}>
            <Text style={[styles.heading, { color: theme.text }]}>Month</Text>
            {selectedMonths.length === 0
              ? <Text style={{ color: theme.textSecondary }}>All months</Text>
              : <SelectedChips label="month" values={selectedMonths.map(formatMonthLabel)} />}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.choices}>
                <Choice label="All months" selected={selectedMonths.length === 0} onPress={() => update({ monthFilter: 'all', dateFilter: 'all' })} />
                {months.map((month) => <Choice key={month} label={formatMonthLabel(month)} selected={selectedMonths.includes(month)} onPress={() => {
                  const nextMonths = selectedMonths.includes(month)
                    ? selectedMonths.filter((value) => value !== month)
                    : [...selectedMonths, month].sort().reverse();
                  update({ monthFilter: nextMonths.length ? nextMonths : 'all', dateFilter: 'all' });
                }} />)}
              </View>
            </ScrollView>
          </View>
          <View style={[styles.section, { borderColor: theme.border }]}>
            <Text style={[styles.heading, { color: theme.text }]}>Day of month</Text>
            {draft.selectedDays.length
              ? <SelectedChips label="day" values={draft.selectedDays} />
              : <Text style={{ color: theme.textSecondary }}>All days</Text>}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.choices}>
                <Choice label="All days" selected={!draft.selectedDays.length} onPress={() => update({ selectedDays: [], dateFilter: 'all' })} />
                {DAYS.map((day) => <Choice key={day} label={`${day}`} accessibilityLabel={`Day ${day}`} selected={draft.selectedDays.includes(day)} onPress={() => update({
                  dateFilter: 'all',
                  selectedDays: draft.selectedDays.includes(day) ? draft.selectedDays.filter((value) => value !== day) : [...draft.selectedDays, day].sort((a, b) => a - b),
                })} />)}
              </View>
            </ScrollView>
          </View>
          <View style={[styles.section, { borderColor: theme.border }]}>
            <Text style={[styles.heading, { color: theme.text }]}>Combination Type</Text>
            {draft.combinationTypes.length
              ? <SelectedChips
                  label="combination type"
                  values={COMBINATION_TYPE_OPTIONS
                    .filter(({ value }) => draft.combinationTypes.includes(value))
                    .map(({ label }) => label)}
                />
              : <Text style={{ color: theme.textSecondary }}>All combinations</Text>}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.choices}>
                {COMBINATION_TYPE_OPTIONS.map(({ value, label }) => (
                  <Choice
                    key={value}
                    label={label}
                    selected={draft.combinationTypes.includes(value)}
                    onPress={() => update({
                      combinationTypes: draft.combinationTypes.includes(value)
                        ? draft.combinationTypes.filter((type) => type !== value)
                        : [...draft.combinationTypes, value],
                    })}
                  />
                ))}
              </View>
            </ScrollView>
          </View>
          <View style={[styles.section, { borderColor: theme.border }]}>
            <Text style={[styles.heading, { color: theme.text }]}>Sum filter</Text>
            <View style={styles.sumControls}>
              <View style={[styles.choices, styles.sumChoices]}>
                <Choice label="Individual draw" selected={draft.target === SUM_TARGETS.DRAW} onPress={() => update({ target: SUM_TARGETS.DRAW })} style={styles.sumChoice} textStyle={styles.sumChoiceText} />
                <Choice label="Daily total" selected={draft.target === SUM_TARGETS.DAILY} onPress={() => update({ target: SUM_TARGETS.DAILY })} style={styles.sumChoice} textStyle={styles.sumChoiceText} />
              </View>
              <Input style={styles.sumInput} inputStyle={styles.sumInputField} hitSlop={COMPACT_BUTTON_HIT_AREA} accessibilityLabel="Sum filter values" clearButtonAccessibilityLabel="Clear Sums" placeholder="15, 6,12,15 or 10-15" value={draft.sum} onChangeText={(sum) => update({ sum })} keyboardType="number-pad" autoCorrect={false} error={touched && !parsed.valid ? `Enter valid sums from 0 to ${draft.target === SUM_TARGETS.DAILY ? 81 : 27}.` : null} />
            </View>
            {parsed.valid && parsed.label ? <SelectedChips label="sum" values={parsed.label.split(',')} /> : null}
          </View>
          {(dates.length > 0 || draft.dateFilter !== 'all') && (
            <View style={[styles.section, { borderColor: theme.border }]}>
              <Text style={[styles.heading, { color: theme.text }]}>Specific date</Text>
              {draft.dateFilter !== 'all' && <SelectedChips label="date" values={[formatDateFilterLabel(draft.dateFilter)]} />}
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.choices}>
                  <Choice label="All dates" selected={draft.dateFilter === 'all'} onPress={() => update({ dateFilter: 'all' })} />
                  {dates.map((date) => <Choice key={date} label={formatDateFilterLabel(date)} accessibilityLabel={`Filter by ${date}`} selected={draft.dateFilter === date} onPress={() => update({ dateFilter: date })} />)}
                </View>
              </ScrollView>
            </View>
          )}
          <View style={styles.actions}>
            <Button variant="outline" size="sm" hitSlop={COMPACT_BUTTON_HIT_AREA} style={styles.compactAction} onPress={clear}>Clear all</Button>
            <Button variant="primary" size="sm" hitSlop={COMPACT_BUTTON_HIT_AREA} style={styles.compactAction} onPress={apply}>Apply filters</Button>
          </View>
    </TopSheet>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two, paddingVertical: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  heading: { fontSize: Typography.size.bodyLarge, fontWeight: Typography.weight.semibold },
  choices: { flexDirection: 'row', gap: Spacing.one },
  sumControls: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.one },
  sumChoices: { flexShrink: 0, gap: Spacing.one },
  sumChoice: { minWidth: 0, height: COMPACT_BUTTON_HEIGHT, minHeight: COMPACT_BUTTON_HEIGHT, paddingVertical: 0, paddingHorizontal: Spacing.one },
  sumChoiceText: { fontSize: Typography.size.body },
  sumInput: { flex: 1, minWidth: 0 },
  sumInputField: { height: COMPACT_BUTTON_HEIGHT, minHeight: COMPACT_BUTTON_HEIGHT, paddingVertical: 0, paddingHorizontal: Spacing.one },
  selectedChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  selectedChip: { borderRadius: BorderRadius.full, paddingHorizontal: Spacing.two, paddingVertical: Spacing.one },
  choice: { minWidth: COMPACT_BUTTON_HEIGHT, minHeight: COMPACT_BUTTON_HEIGHT, paddingVertical: 0, paddingHorizontal: Spacing.one, borderWidth: 1, borderRadius: BorderRadius.md, justifyContent: 'center', alignItems: 'center' },
  choiceText: { fontSize: Typography.size.body, fontWeight: Typography.weight.semibold },
  compactAction: { minHeight: COMPACT_BUTTON_HEIGHT, paddingVertical: 0 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.one, paddingTop: Spacing.two },
});
