import { act, create } from 'react-test-renderer';
import { ScrollView } from 'react-native';

import { OptionSheet } from '@/components/settings/option-sheet';

jest.mock('react-native', () => {
  const React = require('react');
  const component = (name) => {
    const Component = (props) =>
      React.createElement(name, props, props.children);
    Component.displayName = name;
    return Component;
  };

  return {
    Modal: ({ visible, children }) => (visible ? children : null),
    Pressable: component('Pressable'),
    ScrollView: component('ScrollView'),
    StyleSheet: {
      create: (styles) => styles,
      hairlineWidth: 1,
    },
    Platform: { select: (values) => values.default },
    View: component('View'),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('expo-symbols', () => ({
  SymbolView: () => null,
}));

jest.mock('@/components/themed-text', () => {
  const React = require('react');
  return {
    ThemedText: ({ children }) => React.createElement('Text', null, children),
  };
});

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    backgroundElement: '#f0f0f3',
    border: '#cccccc',
    primary: '#0057ff',
    text: '#111111',
    textSecondary: '#666666',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

describe('OptionSheet responsive layout', () => {
  it('bounds the sheet, scrolls options independently, and respects the bottom inset', () => {
    let tree;
    act(() => {
      tree = create(
        <OptionSheet
          visible
          title="Theme"
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          value="light"
          onSelect={jest.fn()}
          onClose={jest.fn()}
        />
      );
    });

    const scrollView = tree.root.findByType(ScrollView);
    expect(scrollView.props.style.flexShrink).toBe(1);
    expect(scrollView.props.style.minHeight).toBe(0);
    expect(scrollView.findAllByType('Pressable')).toHaveLength(2);
    expect(tree.root.findAllByType('Pressable')).toHaveLength(4);

    const sheet = tree.root.find(
      (node) => typeof node.props.onStartShouldSetResponder === 'function'
    );
    expect(sheet.props.style[0].maxHeight).toBe('90%');
    expect(sheet.props.style[1].paddingBottom).toBeGreaterThan(24);

    act(() => tree.unmount());
  });
});
