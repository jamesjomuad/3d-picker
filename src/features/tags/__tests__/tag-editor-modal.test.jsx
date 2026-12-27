import { act } from 'react';
import TestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TagChip } from '@/features/tags/components/tag-chip';
import { TagEditorModal } from '@/features/tags/components/tag-editor-modal';
import {
  loadRecentTagColors,
} from '@/features/tags/services/recent-tag-colors-storage';

const RECENT_COLORS_KEY = 'tag-recent-colors-v1';

jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    background: '#FFFFFF',
    backgroundSelected: '#E0E1E6',
    border: '#D8D8DB',
    buttonBorder: '#F48C06',
    destructive: '#FF453A',
    disabled: '#F0F0F3',
    disabledText: '#B0B4BA',
    primary: '#F48C06',
    primaryText: '#FFFFFF',
    text: '#000000',
    textSecondary: '#60646C',
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }) => children,
}));
jest.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
jest.mock('@/features/tags/components/tag-color-picker', () => {
  const React = require('react');
  const { Pressable: MockPressable, View: MockView } = require('react-native');
  return {
    TagColorPicker: ({ color, recentColors = [], onColorChange }) => React.createElement(
      MockView,
      { accessibilityLabel: `Selected color preview ${color}` },
      ...recentColors.map((color) => React.createElement(MockPressable, {
        key: color,
        accessibilityLabel: `Select recent color ${color}`,
        onPress: () => onColorChange(color),
      }))
    ),
  };
});

global.IS_REACT_ACT_ENVIRONMENT = true;

function findButton(tree, label) {
  return tree.root.findAllByType(Button).find((button) => button.props.children === label);
}

async function renderEditor({ tag = null, onSave = jest.fn() } = {}) {
  let tree;
  await act(async () => {
    tree = TestRenderer.create(
      <TagEditorModal visible tag={tag} onCancel={jest.fn()} onSave={onSave} />
    );
    await Promise.resolve();
  });
  return { tree, onSave };
}

function openCustomColorPicker(tree) {
  act(() => tree.root.findByProps({ accessibilityLabel: 'Custom Color' }).props.onPress());
}

describe('TagEditorModal custom colors', () => {
  beforeEach(async () => {
    await AsyncStorage.removeItem(RECENT_COLORS_KEY);
  });

  it('creates a tag with an applied custom color', async () => {
    const { tree, onSave } = await renderEditor();
    act(() => tree.root.findByProps({ label: 'Tag name' }).props.onChangeText('Coral'));
    openCustomColorPicker(tree);
    act(() => tree.root.findByType(Input).props.onChangeText('#FF5733'));
    await act(async () => findButton(tree, 'Apply').props.onPress());

    await act(async () => findButton(tree, 'Save').props.onPress());

    expect(onSave).toHaveBeenCalledWith({ name: 'Coral', color: '#FF5733', amount: null });
    expect(await loadRecentTagColors()).toEqual(['#FF5733']);
    act(() => tree.unmount());
  });

  it('restores an existing custom color and applies an edited value', async () => {
    const tag = { id: 'tag-1', name: 'Existing', color: '#123456' };
    const { tree, onSave } = await renderEditor({ tag });
    openCustomColorPicker(tree);
    expect(tree.root.findByType(Input).props.value).toBe('#123456');

    act(() => tree.root.findByType(Input).props.onChangeText('#abcdef'));
    await act(async () => findButton(tree, 'Apply').props.onPress());
    await act(async () => findButton(tree, 'Save').props.onPress());

    expect(onSave).toHaveBeenCalledWith({
      name: 'Existing',
      color: '#ABCDEF',
      amount: null,
    });
    act(() => tree.unmount());
  });

  it('rejects invalid HEX and canceling leaves the selected color unchanged', async () => {
    const tag = { id: 'tag-1', name: 'Existing', color: '#123456' };
    const { tree, onSave } = await renderEditor({ tag });
    openCustomColorPicker(tree);
    act(() => tree.root.findByType(Input).props.onChangeText('#12GG00'));
    await act(async () => findButton(tree, 'Apply').props.onPress());
    expect(tree.root.findAllByType(Text).some(
      (item) => item.props.children === 'Enter a valid six-digit HEX color (e.g. #FF5733).'
    )).toBe(true);
    expect(findButton(tree, 'Apply')).toBeDefined();
    expect(onSave).not.toHaveBeenCalled();

    act(() => findButton(tree, 'Cancel').props.onPress());
    await act(async () => findButton(tree, 'Save').props.onPress());
    expect(onSave).toHaveBeenCalledWith({
      name: 'Existing',
      color: '#123456',
      amount: null,
    });
    expect(await loadRecentTagColors()).toEqual([]);
    act(() => tree.unmount());
  });

  it('selects a recent color into the preview and HEX input before Apply', async () => {
    await AsyncStorage.setItem(RECENT_COLORS_KEY, JSON.stringify({
      version: 1,
      colors: ['#AABBCC'],
    }));
    const { tree } = await renderEditor();
    openCustomColorPicker(tree);

    act(() => tree.root.findByProps({
      accessibilityLabel: 'Select recent color #AABBCC',
    }).props.onPress());

    expect(tree.root.findByType(Input).props.value).toBe('#AABBCC');
    expect(tree.root.findByProps({
      accessibilityLabel: 'Selected color preview #AABBCC',
    })).toBeDefined();
    expect(await loadRecentTagColors()).toEqual(['#AABBCC']);
    act(() => tree.unmount());
  });

  it('creates a tag with an optional decimal Amount as a number', async () => {
    const { tree, onSave } = await renderEditor();
    act(() => tree.root.findByProps({ label: 'Tag name' }).props.onChangeText('Morning'));
    const amountInput = tree.root.findByProps({ label: 'Amount' });
    expect(amountInput.props.keyboardType).toBe('decimal-pad');
    act(() => amountInput.props.onChangeText('50.50'));
    await act(async () => findButton(tree, 'Save').props.onPress());

    expect(onSave).toHaveBeenCalledWith({
      name: 'Morning',
      color: null,
      amount: 50.5,
    });
    act(() => tree.unmount());
  });

  it('edits a tag Amount and rejects invalid input inline', async () => {
    const tag = {
      id: 'tag-1',
      name: 'Morning',
      color: null,
      amount: 100,
    };
    const { tree, onSave } = await renderEditor({ tag });
    const amountInput = tree.root.findByProps({ label: 'Amount' });
    act(() => amountInput.props.onChangeText('-1'));
    expect(tree.root.findByProps({ label: 'Amount' }).props.error)
      .toBe('Enter a valid amount of zero or more.');
    await act(async () => findButton(tree, 'Save').props.onPress());
    expect(onSave).not.toHaveBeenCalled();

    act(() => tree.root.findByProps({ label: 'Amount' }).props.onChangeText('0'));
    await act(async () => findButton(tree, 'Save').props.onPress());

    expect(onSave).toHaveBeenCalledWith({
      name: 'Morning',
      color: null,
      amount: 0,
    });

    act(() => tree.unmount());
  });

  it('chooses readable text for bright and dark custom tag colors', () => {
    let tree;
    act(() => {
      tree = TestRenderer.create(<TagChip tag={{ name: 'Custom', color: '#FF5733' }} />);
    });
    const brightText = tree.root.findByType(Text);
    expect(brightText.props.style.at(-1).color).toBe('#000000');
    act(() => tree.unmount());

    act(() => {
      tree = TestRenderer.create(<TagChip tag={{ name: 'Custom', color: '#123456' }} />);
    });
    const darkText = tree.root.findByType(Text);
    expect(darkText.props.style.at(-1).color).toBe('#FFFFFF');
    act(() => tree.unmount());
  });
});
