import { act, create } from 'react-test-renderer';

import { AppIcon } from '@/components/ui/app-icon';
import { TagChip } from '@/features/tags/components/tag-chip';
import { TagSelectionModal } from '@/features/tags/components/tag-selection-modal';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('@/hooks/use-theme', () => ({
  useTheme: () => ({
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    buttonBorder: null,
    primary: '#F48C06',
    text: '#000000',
  }),
}));
jest.mock('@/components/ui/app-icon', () => ({
  AppIcon: () => null,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

describe('TagSelectionModal', () => {
  it('shows selected and unselected indicators and toggles multiple tags immediately', () => {
    let tree;
    act(() => {
      tree = create(
        <TagSelectionModal
          visible
          title="Edit Tags"
          tags={[
            { id: 'morning', name: 'Morning', color: '#D9A441' },
            { id: 'evening', name: 'Evening', color: '#3569A8' },
          ]}
          initialSelectedIds={['morning']}
          onCancel={jest.fn()}
          onApply={jest.fn()}
        />
      );
    });

    const tagChips = () => tree.root.findAllByType(TagChip);
    const indicatorIcons = () => tree.root.findAllByType(AppIcon).map((icon) => icon.props.name);
    expect(tagChips()[0].props.selected).toBe(true);
    expect(tagChips()[0].props.showSelectionIndicator).toBe(true);
    expect(tagChips()[1].props.selected).toBe(false);
    expect(indicatorIcons()).toEqual(['checkmark', 'circle']);

    act(() => tagChips()[1].props.onPress());
    expect(tagChips().map((chip) => chip.props.selected)).toEqual([true, true]);
    expect(indicatorIcons()).toEqual(['checkmark', 'checkmark']);

    act(() => tagChips()[0].props.onPress());
    expect(tagChips().map((chip) => chip.props.selected)).toEqual([false, true]);
    expect(indicatorIcons()).toEqual(['circle', 'checkmark']);
    act(() => tree.unmount());
  });
});
