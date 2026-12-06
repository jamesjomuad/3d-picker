import { act } from 'react';
import { TextInput } from 'react-native';
import TestRenderer from 'react-test-renderer';

import { CollectionSearchField } from '@/components/basket/collection-search-field';

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('@/components/ui/input-clear-button', () => ({
  InputClearButton: () => null,
}));

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    backgroundElement: '#f0f0f3',
    border: '#d8d8db',
    disabledText: '#b0b4ba',
    text: '#000000',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

describe('CollectionSearchField', () => {
  it('accepts search text from the on-screen keyboard', () => {
    const onChangeText = jest.fn();
    let tree;

    act(() => {
      tree = TestRenderer.create(
        <CollectionSearchField value="" onChangeText={onChangeText} onClear={jest.fn()} />
      );
    });

    const input = tree.root.findByType(TextInput);
    expect(input.props.keyboardType).toBe('number-pad');
    expect(input.props.accessibilityHint).toContain('order does not matter');

    act(() => input.props.onChangeText('123'));
    expect(onChangeText).toHaveBeenCalledWith('123');

    act(() => tree.unmount());
  });
});
