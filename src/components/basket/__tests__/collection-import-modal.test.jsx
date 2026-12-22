import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import { CollectionImportModal } from '@/components/basket/collection-import-modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const mockImport = jest.fn();
let mockState;

jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector(mockState),
}));
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({ background: '#fff', text: '#000', destructive: '#f00' }),
}));
jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => children,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function button(tree, label) {
  return tree.root.findAllByType(Button).find((item) => item.props.children === label);
}

describe('CollectionImportModal', () => {
  beforeEach(() => {
    mockImport.mockReset();
    mockState = {
      activeEntries: [{ digits: '618' }],
      trashedEntries: [{ digits: '012' }],
      isLoaded: true,
      importCombinations: mockImport,
    };
  });

  it('previews before saving, reports errors, and does not submit twice', async () => {
    const onImported = jest.fn();
    let resolveImport;
    mockImport.mockImplementationOnce(() => new Promise((resolve) => {
      resolveImport = resolve;
    }));
    let tree;
    act(() => {
      tree = TestRenderer.create(<CollectionImportModal onClose={jest.fn()} onImported={onImported} />);
    });
    expect(button(tree, 'Import').props.disabled).toBe(true);
    act(() => tree.root.findByType(Input).props.onChangeText('618 012 007 007'));
    act(() => button(tree, 'Preview').props.onPress());
    expect(button(tree, 'Import').props.disabled).toBe(false);
    expect(mockImport).not.toHaveBeenCalled();

    await act(async () => {
      button(tree, 'Import').props.onPress();
      button(tree, 'Import').props.onPress();
      expect(mockImport).toHaveBeenCalledTimes(1);
      expect(mockImport).toHaveBeenCalledWith(['007'], { activitySource: 'import' });
      resolveImport({ status: 'error', error: new Error('disk full') });
    });
    expect(onImported).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('shows the actual failure and permits a successful retry', async () => {
    const onImported = jest.fn();
    mockImport
      .mockResolvedValueOnce({ status: 'error', error: new Error('disk full') })
      .mockResolvedValueOnce({ status: 'success', count: 1 });
    let tree;
    act(() => {
      tree = TestRenderer.create(<CollectionImportModal onClose={jest.fn()} onImported={onImported} />);
    });
    act(() => tree.root.findByType(Input).props.onChangeText('007'));
    act(() => button(tree, 'Preview').props.onPress());
    await act(async () => button(tree, 'Import').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain('Import failed: disk full');
    expect(onImported).not.toHaveBeenCalled();
    await act(async () => button(tree, 'Import').props.onPress());
    expect(onImported).toHaveBeenCalledWith(1);
    act(() => tree.unmount());
  });

  it('explains empty, invalid, and already saved input and clears stale previews', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(<CollectionImportModal onClose={jest.fn()} onImported={jest.fn()} />);
    });
    act(() => button(tree, 'Preview').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain('Paste some text before previewing.');
    act(() => tree.root.findByType(Input).props.onChangeText('1234'));
    act(() => button(tree, 'Preview').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain('No valid combinations found.');
    act(() => tree.root.findByType(Input).props.onChangeText('618 012'));
    act(() => button(tree, 'Preview').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain('All valid combinations already exist.');
    expect(button(tree, 'Import').props.disabled).toBe(true);
    act(() => tree.root.findByType(Input).props.onChangeText('007'));
    expect(JSON.stringify(tree.toJSON())).not.toContain('All valid combinations already exist.');
    expect(button(tree, 'Import').props.disabled).toBe(true);
    act(() => tree.unmount());
  });
});
