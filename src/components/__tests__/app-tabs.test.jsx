import { act } from 'react';
import TestRenderer from 'react-test-renderer';

import AppTabs from '@/components/app-tabs';
import { useContextualSheetStore } from '@/store/contextualSheetStore';

const mockBasketState = { activeEntries: [], load: jest.fn() };
const mockResultsState = { records: [], load: jest.fn() };

jest.mock('expo-router/native-tabs', () => {
  const React = require('react');
  const { View } = require('react-native');

  function MockNativeTabs({ children, hidden, labelStyle }) {
    return React.createElement(View, { testID: 'native-tabs', hidden, labelStyle }, children);
  }

  function MockTrigger({ children, name }) {
    return React.createElement(View, { testID: `tab-${name}` }, children);
  }

  function MockPart({ children, ...props }) {
    return React.createElement(View, props, children);
  }
  function MockBadge({ children }) {
    return React.createElement(View, { testID: 'tab-badge' }, children);
  }

  MockNativeTabs.Trigger = MockTrigger;
  MockNativeTabs.Trigger.Label = MockPart;
  MockNativeTabs.Trigger.Icon = MockPart;
  MockNativeTabs.Trigger.Badge = MockBadge;

  return { NativeTabs: MockNativeTabs };
});

jest.mock('@/hooks/use-color-scheme', () => ({
  useColorScheme: () => 'light',
}));

jest.mock('@/store/basketStore', () => ({
  useBasketStore: (selector) => selector(mockBasketState),
}));

jest.mock('@/store/resultsStore', () => ({
  useResultsStore: (selector) => selector(mockResultsState),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

describe('AppTabs', () => {
  beforeEach(() => {
    mockBasketState.activeEntries = [];
    mockBasketState.load.mockReset();
    mockResultsState.records = [];
    mockResultsState.load.mockReset();
    act(() => {
      useContextualSheetStore.setState({
        visible: false,
        title: '',
        actions: [],
        onCancel: null,
      });
    });
  });

  it('hides the native tab bar only while a contextual sheet is visible', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(<AppTabs />);
    });

    const nativeTabs = () => tree.root.findByProps({ testID: 'native-tabs' });
    expect(nativeTabs().props.hidden).toBe(false);

    act(() => {
      useContextualSheetStore.setState({ visible: true });
    });
    expect(nativeTabs().props.hidden).toBe(true);

    act(() => {
      useContextualSheetStore.setState({ visible: false });
    });
    expect(nativeTabs().props.hidden).toBe(false);

    act(() => tree.unmount());
  });

  it('uses compact label sizing while retaining labels on all tabs', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(<AppTabs />);
    });

    expect(tree.root.findByProps({ testID: 'native-tabs' }).props.labelStyle).toEqual({
      default: { fontSize: 11 },
      selected: { color: '#000000', fontSize: 11 },
    });

    act(() => tree.unmount());
  });

  it('shows a badge for unique unread active combinations and hides it at zero', () => {
    mockBasketState.activeEntries = [
      { digits: '247', isMatchUnread: true },
      { digits: '247', isMatchUnread: true },
      { digits: '742', isMatchUnread: false },
      { digits: '730', isMatchUnread: true, deletedAt: '2026-12-20T00:00:00.000Z' },
    ];
    let tree;
    act(() => {
      tree = TestRenderer.create(<AppTabs />);
    });

    expect(tree.root.findByProps({ testID: 'tab-badge' }).props.children).toBe('1');
    expect(mockResultsState.load).toHaveBeenCalledTimes(1);
    expect(mockBasketState.load).toHaveBeenCalledTimes(1);

    mockBasketState.activeEntries = [
      { digits: '247', isMatchUnread: false },
    ];
    act(() => tree.update(<AppTabs />));
    expect(tree.root.findAllByProps({ testID: 'tab-badge' })).toHaveLength(0);

    act(() => tree.unmount());
  });
});
