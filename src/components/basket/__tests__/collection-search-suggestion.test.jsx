import { act } from 'react';
import { Keyboard } from 'react-native';
import TestRenderer from 'react-test-renderer';

import { CollectionSearchSuggestion } from '@/components/basket/collection-search-suggestion';
import { Button } from '@/components/ui/button';
import { getCollectionEntryByDigits } from '@/features/collection/database/collection-repository';

const mockImport = jest.fn();

jest.mock('@/features/collection/database/collection-repository', () => ({
  getCollectionEntryByDigits: jest.fn(),
}));
jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector({ importCombinations: mockImport }),
}));
jest.mock('@/components/themed-text', () => ({
  ThemedText: ({ children }) => children,
}));
jest.mock('@/components/ui/button', () => ({ Button: () => null }));
jest.mock('@/hooks/use-theme', () => ({ useTheme: () => ({ primary: '#000' }) }));

global.IS_REACT_ACT_ENVIRONMENT = true;

function button(tree, label) {
  return tree.root.findAllByType(Button).find((item) => item.props.children === label);
}

async function validate() {
  await act(async () => { jest.advanceTimersByTime(300); });
}

describe('Collection search suggestion', () => {
  let tree;
  let dismissKeyboard;
  const onAdded = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    dismissKeyboard = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    getCollectionEntryByDigits.mockResolvedValue(null);
    mockImport.mockResolvedValue({ status: 'success', count: 1 });
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    dismissKeyboard.mockRestore();
    tree = null;
    jest.useRealTimers();
  });

  it.each([
    ['123', '123'],
    ['007', '007'],
    ['000', '000'],
    [' 123 ', '123'],
  ])('validates and adds %s as %s', async (query, digits) => {
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query={query} onAdded={onAdded} />); });
    expect(button(tree, `Add ${digits} to Collection`)).toBeUndefined();
    expect(getCollectionEntryByDigits).not.toHaveBeenCalled();
    await validate();
    expect(getCollectionEntryByDigits).toHaveBeenCalledWith(digits);
    await act(async () => button(tree, `Add ${digits} to Collection`).props.onPress());
    expect(getCollectionEntryByDigits).toHaveBeenCalledTimes(2);
    expect(mockImport).toHaveBeenCalledWith([digits]);
    expect(dismissKeyboard).toHaveBeenCalledTimes(1);
    expect(onAdded).toHaveBeenCalledWith(`Added ${digits}`);
  });

  it.each(['', '12', '1234', '12A', '1 23', '1,23'])(
    'does not query SQLite or offer an action for %j',
    async (query) => {
      act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query={query} onAdded={onAdded} />); });
      await validate();
      expect(getCollectionEntryByDigits).not.toHaveBeenCalled();
      expect(tree.root.findAllByType(Button)).toHaveLength(0);
      expect(JSON.stringify(tree.toJSON())).toContain('Enter exactly three digits');
    }
  );

  it('reports an existing active or trashed entry without offering an action', async () => {
    getCollectionEntryByDigits.mockResolvedValueOnce({ digits: '123' });
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
    await validate();
    expect(JSON.stringify(tree.toJSON())).toContain('123 is already in your Collection.');
    expect(tree.root.findAllByType(Button)).toHaveLength(0);

    getCollectionEntryByDigits.mockResolvedValueOnce({ digits: '007', deletedAt: '2026-01-01' });
    act(() => tree.update(<CollectionSearchSuggestion query="007" onAdded={onAdded} />));
    await validate();
    expect(JSON.stringify(tree.toJSON())).toContain('007 is in Trash.');
  });

  it('ignores stale checks and cancels queries before the debounce expires', async () => {
    let resolveOld;
    getCollectionEntryByDigits.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
    await validate();
    act(() => tree.update(<CollectionSearchSuggestion query="007" onAdded={onAdded} />));
    await act(async () => { resolveOld(null); });
    expect(button(tree, 'Add 007 to Collection')).toBeUndefined();
    act(() => tree.update(<CollectionSearchSuggestion query="000" onAdded={onAdded} />));
    await validate();
    expect(getCollectionEntryByDigits.mock.calls.map(([digits]) => digits)).toEqual(['123', '000']);
    expect(button(tree, 'Add 000 to Collection')).toBeDefined();
  });

  it('prevents repeated taps and handles a duplicate inserted during the save', async () => {
    let resolveImport;
    mockImport.mockImplementationOnce(() => new Promise((resolve) => { resolveImport = resolve; }));
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
    await validate();
    await act(async () => {
      const add = button(tree, 'Add 123 to Collection');
      add.props.onPress();
      add.props.onPress();
      await Promise.resolve();
    });
    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(dismissKeyboard).not.toHaveBeenCalled();
    expect(button(tree, 'Add 123 to Collection').props.loading).toBe(true);
    await act(async () => { resolveImport({ status: 'success', count: 0 }); });
    expect(JSON.stringify(tree.toJSON())).toContain('123 is already in your Collection.');
    expect(dismissKeyboard).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('rechecks SQLite before inserting and ignores a changed search during that check', async () => {
    let resolveCheck;
    getCollectionEntryByDigits
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveCheck = resolve; }));
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
    await validate();
    act(() => { button(tree, 'Add 123 to Collection').props.onPress(); });
    act(() => tree.update(<CollectionSearchSuggestion query="007" onAdded={onAdded} />));
    await act(async () => { resolveCheck(null); });
    expect(mockImport).not.toHaveBeenCalled();
  });

  it('does not insert if the combination appears after validation', async () => {
    getCollectionEntryByDigits
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ digits: '123' });
    act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
    await validate();
    await act(async () => button(tree, 'Add 123 to Collection').props.onPress());
    expect(mockImport).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('123 is already in your Collection.');
  });

  it('shows failures and permits a retry', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      getCollectionEntryByDigits.mockRejectedValueOnce(new Error('disk full'));
      act(() => { tree = TestRenderer.create(<CollectionSearchSuggestion query="123" onAdded={onAdded} />); });
      await validate();
      expect(JSON.stringify(tree.toJSON())).toContain('Could not check or add');
      expect(dismissKeyboard).not.toHaveBeenCalled();
      act(() => button(tree, 'Retry').props.onPress());
      await validate();
      mockImport.mockResolvedValueOnce({ status: 'error', error: new Error('disk full') });
      await act(async () => button(tree, 'Add 123 to Collection').props.onPress());
      expect(JSON.stringify(tree.toJSON())).toContain('Could not check or add');
      expect(onAdded).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
