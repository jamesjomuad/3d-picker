import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { CollectionRow } from '@/components/basket/collection-row';
import { CollectionSectionHeader } from '@/components/basket/collection-section-header';
import { BorderRadius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * One date group in Collection: a header outside a single shared card.
 *
 * Every pick saved on the same local date lives inside one card, so the card
 * is the group container rather than a wrapper around each row. Thin hairline
 * dividers separate rows without making separate cards. There is no collapse
 * control; the group is always expanded.
 *
 * @param {Object} props
 * @param {{key: string, title: string, count: number, data: Array}} props.section
 * @param {number} [props.width] - centred column width
 * @param {boolean} [props.isFirst=false] - first visible group in the list
 * @param {string|null} props.selectedId - open detail sheet target
 * @param {(id: string) => void} props.onSelect
 * @param {(ids: Array<string>) => void} [props.onToggleGroup]
 * @param {(id: string) => void} [props.onRequestEdit]
 * @param {(id: string) => void} [props.onRequestRemove]
 * @param {(id: string, isFavorite: boolean) => void} [props.onToggleFavorite]
 * @param {boolean} [props.trashed=false]
 * @param {(id: string) => void} [props.onRestore]
 * @param {(id: string) => void} [props.onRequestPermanentDelete]
 */
export const CollectionGroupCard = memo(function CollectionGroupCard({
  section,
  width,
  isFirst = false,
  selectedId,
  onSelect,
  onToggleGroup,
  onRequestEdit,
  onRequestRemove,
  onToggleFavorite,
  trashed = false,
  onRestore,
  onRequestPermanentDelete,
}) {
  const theme = useTheme();
  const rowWidth = width == null ? undefined : Math.max(0, width - 2);

  return (
    <View style={[styles.group, isFirst && styles.firstGroup, { width }]}>
      <CollectionSectionHeader
        title={section.title}
        count={section.count}
        entries={section.data}
        onToggleGroup={onToggleGroup}
        width={width}
      />
      <View
        style={[
          styles.card,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        ]}
      >
        {section.data.map((entry, index) => (
          <CollectionRow
            key={entry.id ?? entry.digits}
            entry={entry}
            width={rowWidth}
            selected={entry.id === selectedId}
            showDivider={index > 0}
            onSelect={onSelect}
            onRequestEdit={onRequestEdit}
            onRequestRemove={onRequestRemove}
            onToggleFavorite={onToggleFavorite}
            trashed={trashed}
            onRestore={onRestore}
            onRequestPermanentDelete={onRequestPermanentDelete}
          />
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  group: {
    alignSelf: 'center',
    marginBottom: Spacing.three,
  },
  firstGroup: {
    marginTop: 5,
  },
  card: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    paddingVertical: Spacing.half,
  },
});
