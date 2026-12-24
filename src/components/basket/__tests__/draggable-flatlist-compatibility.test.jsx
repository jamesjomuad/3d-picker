import React, { act } from 'react';
import TestRenderer from 'react-test-renderer';
import DraggableFlatList from 'react-native-draggable-flatlist/src';
import { Text, View } from 'react-native';
import {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated';

jest.mock('react-native-reanimated', () => {
  const reanimated = require('react-native-reanimated/mock');
  return {
    ...reanimated,
    useAnimatedReaction: jest.fn(reanimated.useAnimatedReaction),
    useAnimatedStyle: jest.fn(reanimated.useAnimatedStyle),
    useDerivedValue: jest.fn(reanimated.useDerivedValue),
  };
});
jest.mock('react-native-gesture-handler', () => {
  const { FlatList } = jest.requireActual('react-native');
  const createGesture = () => {
    let gesture;
    gesture = new Proxy({}, {
      get(target, property) {
        if (!(property in target)) {
          target[property] = jest.fn(() => gesture);
        }
        return target[property];
      },
    });
    return gesture;
  };
  return {
    FlatList,
    Gesture: { Pan: createGesture },
    GestureDetector: ({ children }) => children,
    State: { UNDETERMINED: 0 },
  };
});
jest.mock('react-native', () => {
  const native = jest.requireActual('react-native');
  Object.defineProperty(native, 'InteractionManager', {
    configurable: true,
    get() {
      throw new Error('InteractionManager has been removed from react-native core.');
    },
  });
  return native;
});

const entries = [{ id: 'first' }, { id: 'second' }];
const keyExtractor = (entry) => entry.id;
const renderItem = ({ item }) => (
  <View>
    <Text>{item.id}</Text>
  </View>
);

describe('DraggableFlatList React Native compatibility', () => {
  it('does not pass web-only dependency arrays to native Reanimated hooks', () => {
    const renderList = (data) => (
      <DraggableFlatList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
      />
    );
    let tree;

    act(() => {
      tree = TestRenderer.create(renderList(entries));
    });

    expect(useAnimatedReaction.mock.calls.length).toBeGreaterThan(0);
    expect(useAnimatedReaction.mock.calls.every((call) => call[2] === undefined)).toBe(true);
    expect(useAnimatedStyle.mock.calls.length).toBeGreaterThan(0);
    expect(useAnimatedStyle.mock.calls.every((call) => call[1] === undefined)).toBe(true);
    expect(useDerivedValue.mock.calls.length).toBeGreaterThan(0);
    expect(useDerivedValue.mock.calls.every((call) => call[1] === undefined)).toBe(true);

    act(() => tree.unmount());
  });

  it('defers data resets without accessing the removed InteractionManager API', () => {
    const frameCallbacks = [];
    const requestFrame = jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frameCallbacks.push(callback);
        return frameCallbacks.length;
      });
    const renderList = (data) => (
      <DraggableFlatList
        data={data}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
      />
    );
    let tree;

    try {
      act(() => {
        tree = TestRenderer.create(renderList(entries));
      });
      expect(() => {
        act(() => {
          tree.update(renderList([...entries].reverse()));
        });
      }).not.toThrow();
      expect(requestFrame).toHaveBeenCalledTimes(1);
      act(() => {
        frameCallbacks.forEach((callback) => callback(0));
      });
      act(() => tree.unmount());
    } finally {
      requestFrame.mockRestore();
    }
  });
});
