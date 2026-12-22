import { act } from 'react';
import { Keyboard, Modal } from 'react-native';
import TestRenderer from 'react-test-renderer';

import { CollectionSearchSuggestion } from '@/components/basket/collection-search-suggestion';
import { getCollectionEntriesByDigits } from '@/features/collection/database/collection-repository';

const mockImport = jest.fn();

jest.mock('@/features/collection/database/collection-repository', () => ({
  getCollectionEntriesByDigits: jest.fn(),
}));
jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector({ importCombinations: mockImport }),
}));
jest.mock('@/components/themed-text', () => {
  const React = require('react');
  const { Text: NativeText } = require('react-native');
  return {
    ThemedText: ({ children, ...props }) => React.createElement(NativeText, props, children),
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
    text: '#111',
    textSecondary: '#666',
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function findButton(tree, label) {
  return tree.root.findAll((item) =>
    item.props.accessibilityRole === 'button'
    && item.props.accessibilityLabel === label
  )[0];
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

async function openDialog(tree, digits) {
  await act(async () => {
    findButton(tree, `Add combinations for ${digits}`).props.onPress();
  });
}

async function validate() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(300);
  });
}

describe('Collection search permutation selection', () => {
  let tree;
  let dismissKeyboard;
  const onAdded = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    getCollectionEntriesByDigits.mockResolvedValue([]);
    mockImport.mockResolvedValue({ status: 'success', count: 1 });
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    dismissKeyboard.mockRestore();
    tree = null;
    jest.useRealTimers();
  });

  it('shows sorted unique permutations and defaults to selecting every available one', async () => {
    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchSuggestion query="123" onAdded={onAdded} />
      );
    });
    expect(getCollectionEntriesByDigits).not.toHaveBeenCalled();
    await validate();
    await openDialog(tree, '123');

    expect(getCollectionEntriesByDigits).toHaveBeenCalledWith([
      '123', '132', '213', '231', '312', '321',
    ]);
    expect(hasText(tree, 'Add to Collection')).toBe(true);
    expect(hasText(tree, 'Select the digit arrangements you want to save.')).toBe(true);
    expect(hasText(tree, '6 selected')).toBe(true);
    expect(findButton(tree, 'Deselect All')).toBeDefined();
    expect(findOption(tree, '123').props.accessibilityState.checked).toBe(true);

    await act(async () => findButton(tree, 'Deselect All').props.onPress());
    expect(hasText(tree, '0 selected')).toBe(true);
    expect(findButton(tree, 'Add Selected to Collection').props.accessibilityState.disabled).toBe(true);

    await act(async () => findButton(tree, 'Select All').props.onPress());
    expect(hasText(tree, '6 selected')).toBe(true);
  });

  it('marks existing active and trashed permutations and adds a selected available one', async () => {
    getCollectionEntriesByDigits
      .mockResolvedValueOnce([
        { digits: '112' },
        { digits: '211', deletedAt: '2026-01-01T00:00:00.000Z' },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { digits: '112' },
        { digits: '121' },
        { digits: '211', deletedAt: '2026-01-01T00:00:00.000Z' },
      ]);
    mockImport.mockResolvedValueOnce({ status: 'success', count: 1 });
    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchSuggestion query="112" onAdded={onAdded} />
      );
    });
    await validate();
    await openDialog(tree, '112');

    expect(hasText(tree, '1 selected')).toBe(true);
    expect(findOption(tree, '112').props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
    expect(findOption(tree, '211').props.accessibilityLabel).toContain('in Trash');
    expect(findOption(tree, '121').props.accessibilityState.checked).toBe(true);

    await act(async () => findButton(tree, 'Add Selected to Collection').props.onPress());
    expect(getCollectionEntriesByDigits).toHaveBeenNthCalledWith(2, ['121']);
    expect(mockImport).toHaveBeenCalledWith(['121'], {
      activitySource: 'manual',
      activityEvent: 'created',
    });
    expect(onAdded).toHaveBeenCalledWith('Added 1 combination.', 1);
    expect(dismissKeyboard).toHaveBeenCalledTimes(2);
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('disables adding when all permutations already exist', async () => {
    getCollectionEntriesByDigits.mockResolvedValue(
      ['000'].map((digits) => ({ digits }))
    );
    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchSuggestion query="000" onAdded={onAdded} />
      );
    });
    await validate();
    await openDialog(tree, '000');

    expect(hasText(tree, 'All possible combinations are already')).toBe(true);
    expect(hasText(tree, '0 selected')).toBe(true);
    expect(findOption(tree, '000').props.accessibilityLabel).toContain('Already Added');
    expect(findButton(tree, 'Add Selected to Collection').props.accessibilityState.disabled).toBe(true);
  });

  it('rechecks duplicates before insertion and reports combinations skipped by a race', async () => {
    getCollectionEntriesByDigits
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ digits: '123' }])
      .mockResolvedValueOnce([{ digits: '123' }]);
    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchSuggestion query="123" onAdded={onAdded} />
      );
    });
    await validate();
    await openDialog(tree, '123');
    await act(async () => findButton(tree, 'Deselect All').props.onPress());
    await act(async () => findOption(tree, '123').props.onPress());
    expect(hasText(tree, '1 selected')).toBe(true);
    await act(async () => findButton(tree, 'Add Selected to Collection').props.onPress());

    expect(getCollectionEntriesByDigits).toHaveBeenNthCalledWith(2, ['123']);
    expect(mockImport).not.toHaveBeenCalled();
    expect(onAdded).toHaveBeenCalledWith(
      'No new combinations added. 1 already in Collection.',
      0
    );
    await openDialog(tree, '123');
    expect(findOption(tree, '123').props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
  });

  it('resets selection and ignores stale duplicate checks when the search changes', async () => {
    let resolveOldCheck;
    getCollectionEntriesByDigits
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOldCheck = resolve; }))
      .mockResolvedValueOnce([]);
    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchSuggestion query="123" onAdded={onAdded} />
      );
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    await act(async () => tree.update(
      <CollectionSearchSuggestion query="007" onAdded={onAdded} />
    ));
    await act(async () => { resolveOldCheck([{ digits: '123' }]); });
    await validate();
    await openDialog(tree, '007');

    expect(getCollectionEntriesByDigits).toHaveBeenNthCalledWith(1, [
      '123', '132', '213', '231', '312', '321',
    ]);
    expect(getCollectionEntriesByDigits).toHaveBeenNthCalledWith(2, ['007', '070', '700']);
    expect(hasText(tree, '3 selected')).toBe(true);
    expect(findOption(tree, '007').props.accessibilityState.checked).toBe(true);
  });

  it.each(['', '12', '1234', '12A', '1 23', '1,23'])(
    'does not query SQLite for non-standalone search %j',
    async (query) => {
      act(() => {
        tree = TestRenderer.create(
          <CollectionSearchSuggestion query={query} onAdded={onAdded} />
        );
      });
      await validate();
      expect(getCollectionEntriesByDigits).not.toHaveBeenCalled();
      expect(tree.toJSON()).toBeNull();
    }
  );
});
