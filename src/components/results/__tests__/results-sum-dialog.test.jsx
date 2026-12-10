import React from 'react';
import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';

import { ResultsSumDialog } from '../results-sum-dialog';
import { Input } from '@/components/ui/input';

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#fff', backgroundElement: '#eee', border: '#ccc',
    primary: '#123', primaryText: '#fff', text: '#111', textSecondary: '#666',
  }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function button(root, label) {
  return root.root.findAll((node) =>
    node.props.accessibilityRole === 'button'
    && typeof node.props.onPress === 'function'
    && node.findAllByType(Text).some((text) => text.props.children === label)
  ).at(-1);
}

it('validates, applies a daily range and clears the sum independently', () => {
  const onApply = jest.fn();
  const onClose = jest.fn();
  let root;
  act(() => {
    root = create(<ResultsSumDialog visible filter={null} onApply={onApply} onClose={onClose} />);
  });
  act(() => root.root.findByType(Input).props.onChangeText('-1'));
  act(() => button(root, 'Apply').props.onPress());
  expect(onApply).not.toHaveBeenCalled();
  expect(root.root.findByType(Input).props.error).toContain('0 to 27');

  act(() => button(root, 'Daily total').props.onPress());
  act(() => root.root.findByType(Input).props.onChangeText('44-46'));
  act(() => button(root, 'Apply').props.onPress());
  expect(onApply).toHaveBeenCalledWith({ target: 'daily', values: [44, 45, 46], label: '44–46' });
  expect(onClose).toHaveBeenCalled();

  act(() => root.update(
    <ResultsSumDialog visible filter={{ target: 'daily', values: [45], label: '45' }} onApply={onApply} onClose={onClose} />
  ));
  act(() => button(root, 'Clear sum filter').props.onPress());
  expect(onApply).toHaveBeenLastCalledWith(null);
  act(() => root.unmount());
});
