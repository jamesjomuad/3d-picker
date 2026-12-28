import React, { act } from 'react';
import { StyleSheet } from 'react-native';
import { create } from 'react-test-renderer';

import { ResultsPermutationDialog } from '@/components/results/results-permutation-dialog';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { BorderRadius, Colors, Interaction } from '@/constants/theme';

let mockScheme = 'light';

jest.mock('@/hooks/use-color-scheme', () => ({
  useColorScheme: () => mockScheme,
}));

jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

function render(element) {
  let tree;
  act(() => {
    tree = create(element);
  });
  return tree;
}

function buttonStyle(tree, label, pressed = false) {
  const button = tree.root.findAllByProps({ accessibilityLabel: label })
    .find((node) => node.props.style != null);
  const style = typeof button.props.style === 'function'
    ? button.props.style({ pressed })
    : button.props.style;
  return StyleSheet.flatten(style);
}

beforeEach(() => {
  mockScheme = 'light';
});

it('updates outlined and secondary borders on theme changes without changing light colors', () => {
  const tree = render(
    <>
      <Button variant="outline">Outline</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="ghost">Ghost</Button>
      <IconButton variant="outline" symbol="plus" accessibilityLabel="Icon" />
    </>
  );

  expect(buttonStyle(tree, 'Outline').borderColor).toBe(Colors.light.border);
  expect(buttonStyle(tree, 'Secondary').borderColor).toBe('transparent');
  expect(buttonStyle(tree, 'Icon').borderColor).toBe(Colors.light.border);

  mockScheme = 'dark';
  act(() => {
    tree.update(
      <>
        <Button variant="outline">Outline</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <IconButton variant="outline" symbol="plus" accessibilityLabel="Icon" />
      </>
    );
  });

  expect(buttonStyle(tree, 'Outline').borderColor).toBe(Colors.dark.primary);
  expect(buttonStyle(tree, 'Secondary').borderColor).toBe(Colors.dark.primary);
  expect(buttonStyle(tree, 'Icon').borderColor).toBe(Colors.dark.primary);
  expect(buttonStyle(tree, 'Ghost').borderColor).toBe('transparent');
  expect(buttonStyle(tree, 'Outline', true).opacity).toBe(Interaction.pressedOpacity);
});

it('keeps disabled outlined buttons visually disabled even when pressed', () => {
  mockScheme = 'dark';
  const tree = render(<Button variant="outline" disabled>Disabled</Button>);
  const style = buttonStyle(tree, 'Disabled', true);
  expect(style.borderColor).toBe(Colors.dark.primary);
  expect(style.opacity).toBe(Interaction.disabledOpacity);
});

it('renders bordered square icon buttons with the theme surface and border', () => {
  const tree = render(
    <IconButton
      symbol="plus"
      shape="square"
      bordered
      accessibilityLabel="Square icon"
    />
  );
  const style = buttonStyle(tree, 'Square icon');

  expect(style.borderRadius).toBe(BorderRadius.md);
  expect(style.borderColor).toBe(Colors.light.border);
  expect(style.backgroundColor).toBe(Colors.light.backgroundElement);
});

it('retains permutation selection and disabled feedback in dark mode', () => {
  mockScheme = 'dark';
  const tree = render(
    <ResultsPermutationDialog digits="123" submitting={false} onCancel={() => {}} onConfirm={() => {}} />
  );
  const option = tree.root.findAllByProps({ accessibilityLabel: '123' })
    .find((node) => node.props.style != null);
  expect(buttonStyle(tree, '123').borderColor).toBe(Colors.dark.primary);
  act(() => option.props.onPress());
  expect(option.props.accessibilityState.checked).toBe(false);
  expect(buttonStyle(tree, '123').borderColor).toBe(Colors.dark.primary);

  act(() => {
    tree.update(
      <ResultsPermutationDialog digits="123" submitting onCancel={() => {}} onConfirm={() => {}} />
    );
  });
  expect(buttonStyle(tree, '123').opacity).toBe(Interaction.disabledOpacity);
});
