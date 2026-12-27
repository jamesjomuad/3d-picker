import { act, create } from 'react-test-renderer';
import { Keyboard } from 'react-native';

import { CollectionSearchSuggestion } from '@/components/basket/collection-search-suggestion';

const mockImport = jest.fn();

jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector({ importCombinations: mockImport }),
}));
jest.mock('@/components/ui/confirm-dialog', () => {
  const React = require('react');
  const { Pressable: NativePressable, Text: NativeText, View: NativeView } = require('react-native');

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
    }) => (
      visible ? (
        <NativeView>
          <NativeText>{title}</NativeText>
          <NativeText>{message}</NativeText>
          {children}
          <NativePressable
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            accessibilityState={{ disabled: confirmDisabled }}
            disabled={confirmDisabled}
            onPress={onConfirm}>
            <NativeText>{confirmLabel}</NativeText>
          </NativePressable>
          <NativePressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel}>
            <NativeText>Cancel</NativeText>
          </NativePressable>
        </NativeView>
      ) : null
    ),
  };
});
jest.mock('@/components/ui/input', () => {
  const React = require('react');
  const { Text: NativeText, TextInput: NativeTextInput, View: NativeView } = require('react-native');

  return {
    Input: ({ label, error, ...props }) => (
      <NativeView>
        {label ? <NativeText>{label}</NativeText> : null}
        <NativeTextInput {...props} />
        {error ? <NativeText>{error}</NativeText> : null}
      </NativeView>
    ),
  };
});
jest.mock('@/components/ui/button', () => {
  const React = require('react');
  const { Pressable: NativePressable, Text: NativeText } = require('react-native');

  return {
    Button: ({ children, onPress, disabled, loading, accessibilityLabel }) =>
      React.createElement(
        NativePressable,
        {
          accessibilityRole: 'button',
          accessibilityLabel: accessibilityLabel ?? children,
          accessibilityState: { disabled: Boolean(disabled || loading), busy: Boolean(loading) },
          disabled: Boolean(disabled || loading),
          onPress,
        },
        React.createElement(NativeText, null, children)
      ),
  };
});
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#fff',
    backgroundElement: '#f1f1f1',
    backgroundSelected: '#e0e1e6',
    border: '#ccc',
    buttonBorder: null,
    primary: '#f48c06',
    primaryText: '#fff',
    destructive: '#f00',
    disabled: '#eee',
    disabledText: '#888',
    text: '#111',
    textSecondary: '#666',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function findButton(tree, label) {
  return tree.root.findAll((item) =>
    item.props.accessibilityRole === 'button'
    && item.props.accessibilityLabel === label
  )[0];
}

function findInput(tree, label) {
  return tree.root.findByProps({ accessibilityLabel: label });
}

function findOption(tree, digits) {
  return tree.root.findAll((item) =>
    item.props.accessibilityRole === 'checkbox'
    && item.props.accessibilityLabel.startsWith(`${digits},`)
  )[0];
}

function hasText(tree, value) {
  const textFrom = (node) => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(textFrom).join('');
    return textFrom(node?.children ?? '');
  };
  return textFrom(tree.toJSON())
    .replace(/\s+/g, ' ')
    .includes(value);
}

function renderSuggestion(props = {}) {
  let tree;
  act(() => {
    tree = create(
      <CollectionSearchSuggestion query="123" onAdded={jest.fn()} {...props} />
    );
  });
  return tree;
}

function openDialog(tree, digits = '123') {
  act(() => findButton(tree, `Add combinations for ${digits}`).props.onPress());
}

describe('Collection search suggestion', () => {
  let dismissKeyboard;

  beforeEach(() => {
    jest.clearAllMocks();
    dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    mockImport.mockResolvedValue({ status: 'success', count: 1 });
  });

  afterEach(() => {
    dismissKeyboard.mockRestore();
  });

  it('opens the shared Add Combination dialog prefilled with the searched digits', () => {
    const tree = renderSuggestion();
    openDialog(tree);

    expect(hasText(tree, 'Add Combination')).toBe(true);
    expect(findInput(tree, 'Combination digits').props.value).toBe('123');
    expect(hasText(tree, '6 possible · 0 selected · 0 already in Collection')).toBe(true);
    expect(findOption(tree, '123').props.accessibilityState.checked).toBe(false);
    expect(findButton(tree, 'Save').props.accessibilityState.disabled).toBe(true);
    expect(findButton(tree, 'Add Selected to Collection')).toBeUndefined();
  });

  it('passes existing active and trashed combinations into the shared dialog', async () => {
    const onAdded = jest.fn();
    const tree = renderSuggestion({
      query: '112',
      onAdded,
      existingEntries: [
        { digits: '112' },
        { digits: '211', deletedAt: '2026-01-01T00:00:00.000Z' },
      ],
    });
    openDialog(tree, '112');

    expect(findOption(tree, '112').props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
    expect(findOption(tree, '211').props.accessibilityLabel).toContain('in Trash');
    act(() => findOption(tree, '121').props.onPress());
    expect(findButton(tree, 'Save').props.accessibilityState.disabled).toBe(false);

    await act(async () => findButton(tree, 'Save').props.onPress());
    expect(mockImport).toHaveBeenCalledWith(['121'], {
      activitySource: 'manual',
      activityEvent: 'created',
    });
    expect(onAdded).toHaveBeenCalledWith('Added 1 combination.', 1);
    expect(findButton(tree, 'Save')).toBeUndefined();
    expect(dismissKeyboard).toHaveBeenCalledTimes(2);
  });

  it('keeps the Save action disabled when all permutations are already saved', () => {
    const tree = renderSuggestion({
      query: '000',
      existingEntries: [{ digits: '000' }],
    });
    openDialog(tree, '000');

    expect(hasText(tree, 'All possible combinations are already in Collection or Trash.')).toBe(true);
    expect(findButton(tree, 'Save').props.accessibilityState.disabled).toBe(true);
  });

  it('keeps selected combinations available after an import failure', async () => {
    const onAdded = jest.fn();
    mockImport.mockResolvedValueOnce({ status: 'error', error: new Error('write failed') });
    const tree = renderSuggestion({ onAdded });
    openDialog(tree);
    act(() => findOption(tree, '123').props.onPress());

    await act(async () => findButton(tree, 'Save').props.onPress());
    expect(hasText(tree, 'Could not add combinations: write failed')).toBe(true);
    expect(findOption(tree, '123').props.accessibilityState.checked).toBe(true);
    expect(findButton(tree, 'Save').props.accessibilityState.disabled).toBe(false);
    expect(onAdded).not.toHaveBeenCalled();
  });

  it.each(['', '12', '1234', '12A', '1 23', '1,23'])(
    'does not render a suggestion for invalid query %j',
    (query) => {
      const tree = renderSuggestion({ query });
      expect(tree.toJSON()).toBeNull();
    }
  );
});
