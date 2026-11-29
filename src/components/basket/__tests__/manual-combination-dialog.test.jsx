/**
 * Focused tests for the manual-entry dialog.
 *
 * UI primitives are mocked so these tests cover form validation and the exact
 * payload sent to the Collection screen, not theme rendering.
 */

import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';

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
  it('blocks empty, incomplete, and invalid digit input with a clear message', () => {
    const tree = renderDialog();
    expect(findSave(tree).props.disabled).toBe(true);

    act(() => findInput(tree, 'Combination digits').props.onChangeText('12'));
    expect(findSave(tree).props.disabled).toBe(true);
    expect(textContent(tree)).toContain('Enter exactly three digits (000–999).');

    act(() => findInput(tree, 'Combination digits').props.onChangeText('12a'));
    expect(findSave(tree).props.disabled).toBe(true);
    expect(textContent(tree)).toContain('Enter exactly three digits (000–999).');
  });

  it('submits leading zeros as a string with an empty path when coordinates are blank', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({ onSubmit });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('007'));
    expect(findSave(tree).props.disabled).toBe(false);

    act(() => findSave(tree).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({ digits: '007', path: [] });
  });

  it('parses three optional cell references against the active board', () => {
    const onSubmit = jest.fn();
    const grid = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const tree = renderDialog({ grid, onSubmit });

    act(() => findInput(tree, 'Combination digits').props.onChangeText('042'));
    act(() => findInput(tree, 'Coordinates').props.onChangeText('A1 → B2 → D3'));

    act(() => findSave(tree).props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({
      digits: '042',
      path: [
        { row: 0, column: 0 },
        { row: 1, column: 1 },
        { row: 2, column: 3 },
      ],
    });
  });

  it('shows coordinate errors and clears a saved error without losing input', () => {
    const onClearError = jest.fn();
    const tree = renderDialog({ error: '007 is already saved.', onClearError });
    expect(textContent(tree)).toContain('007 is already saved.');

    act(() => findInput(tree, 'Combination digits').props.onChangeText('123'));
    expect(onClearError).toHaveBeenCalledTimes(1);
    expect(findInput(tree, 'Combination digits').props.value).toBe('123');

    act(() => findInput(tree, 'Coordinates').props.onChangeText('A0'));
    expect(findSave(tree).props.disabled).toBe(true);
    expect(textContent(tree)).toContain('Use cell references like A1 → B2 → C3.');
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

  it('prefills the existing combination and coordinates from an entry', () => {
    const tree = renderDialog(
      { initialEntry: entry, title: 'Edit Combination' },
      CombinationFormDialog
    );

    expect(textContent(tree)).toContain('Edit Combination');
    expect(findInput(tree, 'Combination digits').props.value).toBe('007');
    expect(findInput(tree, 'Coordinates').props.value).toBe('A1 → B2 → C3');
    expect(findSave(tree).props.disabled).toBe(false);
  });

  it('submits prefilled values without requiring a new edit', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({ initialEntry: entry, onSubmit }, CombinationFormDialog);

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

  it('clears coordinates while preserving leading-zero digits', () => {
    const onSubmit = jest.fn();
    const tree = renderDialog({ initialEntry: entry, onSubmit }, CombinationFormDialog);

    act(() => findInput(tree, 'Coordinates').props.onChangeText(''));
    act(() => findSave(tree).props.onPress());

    expect(onSubmit).toHaveBeenCalledWith({ digits: '007', path: [] });
  });
});
