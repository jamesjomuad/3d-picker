/**
 * Focused tests for the manual-entry dialog.
 *
 * UI primitives are mocked so these tests cover form validation and the exact
 * payload sent to the Collection screen, not theme rendering.
 */

import { act, create } from 'react-test-renderer';
import { Keyboard, Text } from 'react-native';

import {
  CombinationFormDialog,
  ManualCombinationDialog,
} from '@/components/basket/manual-combination-dialog';

jest.mock('@/components/ui/confirm-dialog', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');

  return {
    ConfirmDialog: ({
      visible,
      title,
      message,
      children,
      confirmLabel,
      confirmDisabled,
      onConfirm,
      onCancel,
    }) =>
      visible ? (
        <View>
          <Text>{title}</Text>
          <Text>{message}</Text>
          {children}
          <Pressable accessibilityLabel="Cancel" onPress={onCancel}>
            <Text>Cancel</Text>
          </Pressable>
          <Pressable accessibilityLabel="Save" disabled={confirmDisabled} onPress={onConfirm}>
            <Text>{confirmLabel}</Text>
          </Pressable>
        </View>
      ) : null,
  };
});

jest.mock('@/components/ui/input', () => {
  const React = require('react');
  const { Text, TextInput, View } = require('react-native');

  return {
    Input: ({ label, error, accessibilityLabel, ...rest }) => (
      <View>
        {label ? <Text>{label}</Text> : null}
        <TextInput accessibilityLabel={accessibilityLabel} {...rest} />
        {error ? <Text>{error}</Text> : null}
      </View>
    ),
  };
});

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#ffffff',
    backgroundElement: '#f1f1f1',
    backgroundSelected: '#e0e1e6',
    border: '#cccccc',
    primary: '#f48c06',
    text: '#111111',
    textSecondary: '#666666',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function renderDialog(props = {}, Dialog = ManualCombinationDialog) {
  let tree;
  act(() => {
    tree = create(<Dialog visible onSubmit={jest.fn()} {...props} />);
  });
  return tree;
}

function findInput(tree, label) {
  return tree.root.findByProps({ accessibilityLabel: label });
}

function findSave(tree) {
  return tree.root.findByProps({ accessibilityLabel: 'Save' });
}

function findOption(tree, digits) {
  return tree.root.findAll((item) =>
    ['checkbox', 'radio'].includes(item.props.accessibilityRole)
    && item.props.accessibilityLabel.startsWith(`${digits},`)
  )[0];
}

function findAction(tree, label) {
  return tree.root.findAll((item) => item.props.accessibilityLabel === label)[0];
}

function textContent(tree) {
  return tree.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join('|');
}

describe('ManualCombinationDialog', () => {
  beforeEach(() => jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('blocks empty, incomplete, and invalid digit input with a clear message', () => {
    const tree = renderDialog();
    expect(findSave(tree).props.disabled).toBe(true);
    expect(tree.root.findAll((item) => item.props.accessibilityLabel?.startsWith('Sum '))).toHaveLength(0);

    act(() => findInput(tree, 'Combination digits').props.onChangeText('12'));
    expect(findSave(tree).props.disabled).toBe(true);
    expect(textContent(tree)).toContain('Enter exactly three digits (000–999).');
    expect(tree.root.findAll((item) => item.props.accessibilityLabel?.startsWith('Sum '))).toHaveLength(0);

    act(() => findInput(tree, 'Combination digits').props.onChangeText('12a'));
    expect(findSave(tree).props.disabled).toBe(true);
    expect(textContent(tree)).toContain('Enter exactly three digits (000–999).');
    expect(tree.root.findAll((item) => item.props.accessibilityLabel?.startsWith('Sum '))).toHaveLength(0);
  });

  it.each([
    ['247', 13],
    ['009', 9],
    ['555', 15],
    ['000', 0],
  ])('shows the live sum for %s', (digits, sum) => {
    const tree = renderDialog();

    act(() => findInput(tree, 'Combination digits').props.onChangeText(digits));

    expect(tree.root.findByProps({ accessibilityLabel: `Sum ${sum}` })).toBeDefined();
  });

  it('submits leading zeros as a string with an empty path', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({ onSubmit });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('007'));
    expect(findSave(tree).props.disabled).toBe(false);

    act(() => findSave(tree).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({ digits: '007', path: [] });
  });

  it('omits the optional Coordinates field and clears a saved error without losing input', () => {
    const onClearError = jest.fn();
    const tree = renderDialog({ error: '007 is already saved.', onClearError });
    expect(textContent(tree)).toContain('007 is already saved.');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Coordinates' })).toHaveLength(0);

    act(() => findInput(tree, 'Combination digits').props.onChangeText('123'));
    expect(onClearError).toHaveBeenCalledTimes(1);
    expect(findInput(tree, 'Combination digits').props.value).toBe('123');
  });

  it('does not submit while a save is in flight', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({ submitting: true, onSubmit });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('123'));
    expect(findSave(tree).props.disabled).toBe(true);

    act(() => findSave(tree).props.onPress());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(findInput(tree, 'Combination digits').props.value).toBe('123');
  });

  it('starts with a blank form each time the dialog opens', () => {
    let tree;
    act(() => {
      tree = create(<ManualCombinationDialog visible onSubmit={jest.fn()} />);
    });
    act(() => findInput(tree, 'Combination digits').props.onChangeText('123'));
    act(() => {
      tree.update(<ManualCombinationDialog visible={false} />);
    });
    act(() => {
      tree.update(<ManualCombinationDialog visible onSubmit={jest.fn()} />);
    });
    expect(findInput(tree, 'Combination digits').props.value).toBe('');
  });

  it('selects and bulk-adds unique permutations while preserving manual input', async () => {
    const onSubmitMany = jest.fn().mockResolvedValue({ status: 'success', count: 2 });
    const tree = renderDialog({ onSubmitMany });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('007'));
    expect(textContent(tree)).toContain('3 possible · 3 selected · 0 already in Collection');
    expect(findOption(tree, '007').props.accessibilityState.checked).toBe(true);
    expect(findOption(tree, '070').props.accessibilityState.checked).toBe(true);
    expect(findOption(tree, '700').props.accessibilityState.checked).toBe(true);

    act(() => findAction(tree, 'Deselect All').props.onPress());
    act(() => findOption(tree, '007').props.onPress());
    act(() => findOption(tree, '700').props.onPress());
    expect(textContent(tree)).toContain('3 possible · 2 selected · 0 already in Collection');
    act(() => findAction(tree, 'Deselect All').props.onPress());
    expect(textContent(tree)).toContain('3 possible · 0 selected · 0 already in Collection');
    act(() => findOption(tree, '007').props.onPress());
    act(() => findOption(tree, '700').props.onPress());

    await act(async () => findAction(tree, 'Add Selected to Collection').props.onPress());
    expect(onSubmitMany).toHaveBeenCalledWith(['007', '700']);
    expect(textContent(tree)).toContain('3 possible · 0 selected · 0 already in Collection');
    expect(textContent(tree)).toContain('Added 2 combinations');
    expect(findInput(tree, 'Combination digits').props.value).toBe('007');
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 7' })).toBeDefined();
    expect(findSave(tree).props.disabled).toBe(false);
  });

  it('excludes existing active and trashed combinations and handles repeated digits', async () => {
    const onSubmitMany = jest.fn().mockResolvedValue({ status: 'success', count: 1 });
    const tree = renderDialog({
      existingEntries: [
        { digits: '112' },
        { digits: '211', deletedAt: '2026-01-01T00:00:00.000Z' },
      ],
      onSubmitMany,
    });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('112'));
    expect(textContent(tree)).toContain('3 possible · 1 selected · 2 already in Collection');
    expect(findOption(tree, '112').props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
    expect(findOption(tree, '211').props.accessibilityLabel).toContain('in Trash');
    expect(findOption(tree, '121').props.accessibilityState.checked).toBe(true);
    await act(async () => findAction(tree, 'Add Selected to Collection').props.onPress());
    expect(onSubmitMany).toHaveBeenCalledWith(['121']);

    act(() => findInput(tree, 'Combination digits').props.onChangeText('111'));
    expect(textContent(tree)).toContain('1 possible · 1 selected · 0 already in Collection');
    expect(findOption(tree, '111')).toBeDefined();
  });

  it('keeps selected combinations available for retry after a bulk-add failure', async () => {
    const onSubmitMany = jest.fn()
      .mockResolvedValueOnce({ status: 'error' })
      .mockResolvedValueOnce({ status: 'success', count: 1 });
    const tree = renderDialog({ onSubmitMany });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('123'));
    act(() => findAction(tree, 'Deselect All').props.onPress());
    act(() => findOption(tree, '123').props.onPress());

    await act(async () => findAction(tree, 'Add Selected to Collection').props.onPress());
    expect(textContent(tree)).toContain('6 possible · 1 selected · 0 already in Collection');

    await act(async () => findAction(tree, 'Add Selected to Collection').props.onPress());
    expect(onSubmitMany).toHaveBeenNthCalledWith(2, ['123']);
    expect(textContent(tree)).toContain('6 possible · 0 selected · 0 already in Collection');
  });
});

describe('CombinationFormDialog edit form', () => {
  const entry = {
    id: 'entry-1',
    digits: '007',
    path: [
      { row: 0, column: 0 },
      { row: 1, column: 1 },
      { row: 2, column: 2 },
    ],
    addedAt: '2026-11-23T12:00:00.000Z',
    isFavorite: true,
  };

  it('prefills an edit and shows its possible combinations without Coordinates', () => {
    const tree = renderDialog(
      {
        initialEntry: entry,
        title: 'Edit Combination',
        selectionMode: 'single',
        existingEntries: [entry],
      },
      CombinationFormDialog
    );

    expect(textContent(tree)).toContain('Edit Combination');
    expect(findInput(tree, 'Combination digits').props.value).toBe('007');
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 7' })).toBeDefined();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Coordinates' })).toHaveLength(0);
    expect(findOption(tree, '007').props.accessibilityRole).toBe('radio');
    expect(findOption(tree, '007').props.accessibilityState).toMatchObject({
      checked: true,
      disabled: false,
    });
    expect(findAction(tree, 'Add Selected to Collection')).toBeUndefined();
    expect(findSave(tree).props.disabled).toBe(false);
  });

  it('preserves the saved path when the edited digits are unchanged', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({
      initialEntry: entry,
      selectionMode: 'single',
      existingEntries: [entry],
      onSubmit,
    }, CombinationFormDialog);

    act(() => findSave(tree).props.onPress());

    expect(onSubmit).toHaveBeenCalledWith({
      digits: '007',
      path: [
        { row: 0, column: 0 },
        { row: 1, column: 1 },
        { row: 2, column: 2 },
      ],
    });
  });

  it('selects one possible arrangement and clears a stale path when digits change', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({
      initialEntry: entry,
      selectionMode: 'single',
      existingEntries: [entry],
      onSubmit,
    }, CombinationFormDialog);

    act(() => findOption(tree, '070').props.onPress());
    expect(findInput(tree, 'Combination digits').props.value).toBe('070');
    expect(tree.root.findByProps({ accessibilityLabel: 'Sum 7' })).toBeDefined();
    act(() => findSave(tree).props.onPress());

    expect(onSubmit).toHaveBeenCalledWith({ digits: '070', path: [] });
  });

  it('does not allow selecting a different combination that already exists', () => {
    const tree = renderDialog({
      initialEntry: entry,
      selectionMode: 'single',
      existingEntries: [entry, { id: 'entry-2', digits: '070' }],
    }, CombinationFormDialog);

    expect(findOption(tree, '070').props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
  });
});
