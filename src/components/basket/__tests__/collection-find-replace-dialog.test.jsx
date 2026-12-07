import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionFindReplaceDialog } from '@/components/basket/collection-find-replace-dialog';
import { Button } from '@/components/ui/button';
import { useCollectionSelectionStore } from '@/store/collectionSelectionStore';

const mockReplace = jest.fn();
let mockState;

jest.mock('@/store/basketStore', () => ({ useBasketStore: (selector) => selector(mockState) }));
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#fff', text: '#000', border: '#ccc', backgroundElement: '#eee',
    lotteryBall: '#ffd34d', lotteryBallBorder: '#e59400', lotteryBallText: '#4a2b00',
  }),
}));
jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }) => children }));

global.IS_REACT_ACT_ENVIRONMENT = true;

function radio(tree, label) {
  return tree.root.findAll((node) =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function'
  )[0];
}

function button(tree, label) {
  return tree.root.findAllByType(Button).find((node) => node.props.children === label);
}

beforeEach(() => {
  mockReplace.mockReset();
  mockState = {
    activeEntries: [
      { id: 'one', digits: '123', path: [] },
      { id: 'two', digits: '012', path: [] },
      { id: 'existing', digits: '423', path: [] },
    ],
    trashedEntries: [],
    replaceDigits: mockReplace,
  };
  useCollectionSelectionStore.setState({ selectionMode: true, selectedIds: new Set(['one', 'two']) });
});

afterEach(() => act(() => useCollectionSelectionStore.getState().cancelSelection()));

it('provides independent digit selections and previews changes and conflicts', () => {
  let tree;
  act(() => { tree = TestRenderer.create(<CollectionFindReplaceDialog onCancel={jest.fn()} onComplete={jest.fn()} />); });
  expect(tree.root.findAll((node) =>
    node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function'
  )).toHaveLength(20);
  expect(radio(tree, 'Find digit 0').props.accessibilityState.checked).toBe(true);
  expect(radio(tree, 'Replace with 1').props.accessibilityState.checked).toBe(true);
  act(() => radio(tree, 'Find digit 1').props.onPress());
  expect(button(tree, 'Apply Changes').props.disabled).toBe(true);
  act(() => radio(tree, 'Replace with 4').props.onPress());
  expect(radio(tree, 'Find digit 1').props.accessibilityState.checked).toBe(true);
  expect(radio(tree, 'Find digit 0').props.accessibilityState.checked).toBe(false);
  expect(radio(tree, 'Replace with 4').props.accessibilityState.checked).toBe(true);
  expect(radio(tree, 'Replace with 1').props.accessibilityState.checked).toBe(false);
  expect(JSON.stringify(tree.toJSON())).toContain('conflict, skipped');
  expect(JSON.stringify(tree.toJSON())).toContain('042');
  expect(button(tree, 'Apply Changes').props.disabled).toBe(false);
  act(() => radio(tree, 'Find digit 9').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('No selected combinations contain ');
  expect(button(tree, 'Apply Changes').props.disabled).toBe(true);
  act(() => tree.unmount());
});

it('cancels without saving, blocks repeated submissions and shows failures', async () => {
  const onCancel = jest.fn();
  const onComplete = jest.fn();
  let tree;
  act(() => { tree = TestRenderer.create(<CollectionFindReplaceDialog onCancel={onCancel} onComplete={onComplete} />); });
  act(() => button(tree, 'Cancel').props.onPress());
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(mockReplace).not.toHaveBeenCalled();
  let resolve;
  mockReplace.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  await act(async () => {
    const first = button(tree, 'Apply Changes').props.onPress();
    button(tree, 'Apply Changes').props.onPress();
    expect(mockReplace).toHaveBeenCalledTimes(1);
    resolve({ status: 'error', error: new Error('disk full') });
    await first;
  });
  expect(JSON.stringify(tree.toJSON())).toContain('Could not apply changes: disk full');
  expect(onComplete).not.toHaveBeenCalled();
  expect(useCollectionSelectionStore.getState().selectedIds.size).toBe(2);
  mockReplace.mockResolvedValueOnce({ status: 'success', count: 1, conflictCount: 0, unavailableCount: 0 });
  await act(async () => { await button(tree, 'Apply Changes').props.onPress(); });
  expect(mockReplace).toHaveBeenLastCalledWith([
    { id: 'two', digits: '012' },
  ], '0', '1');
  expect(onComplete).toHaveBeenCalledWith({ status: 'success', count: 1, conflictCount: 0, unavailableCount: 0 });
  act(() => tree.unmount());
});

it('submits only previewed changes and includes skipped preview conflicts in feedback', async () => {
  const onComplete = jest.fn();
  mockReplace.mockResolvedValueOnce({ status: 'success', count: 1, conflictCount: 0, unavailableCount: 0 });
  let tree;
  act(() => { tree = TestRenderer.create(<CollectionFindReplaceDialog onCancel={jest.fn()} onComplete={onComplete} />); });
  act(() => radio(tree, 'Find digit 1').props.onPress());
  act(() => radio(tree, 'Replace with 4').props.onPress());
  await act(async () => { await button(tree, 'Apply Changes').props.onPress(); });
  expect(mockReplace).toHaveBeenCalledWith([{ id: 'two', digits: '012' }], '1', '4');
  expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ count: 1, conflictCount: 1 }));
  act(() => tree.unmount());
});
