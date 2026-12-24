import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { CollectionRow } from '@/components/basket/collection-row';
import { CollectionSectionHeader } from '@/components/basket/collection-section-header';
import { BorderRadius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * One date group in Collection: a header outside a single shared card.
 *
 * Each list item renders a bounded block of the date group's shared card.
 * Only the first block renders the header; the card continues across blocks.
 *
 * @param {Object} props
 * @param {{key: string, title: string, count: number, data: Array}} props.section
 * @param {number} [props.width] - centred column width
 * @param {Map} [props.matchIndex] - loaded Results matches keyed by digits
 * @param {boolean} [props.isFirst=false] - first visible group in the list
 * @param {string|null} props.selectedId - open detail sheet target
 * @param {(id: string) => void} props.onSelect
 * @param {(ids: Array<string>) => void} [props.onToggleGroup]
 * @param {(id: string) => void} [props.onRequestEdit]
 * @param {(id: string) => void} [props.onRequestRemove]
 * @param {(id: string, isFavorite: boolean) => void} [props.onToggleFavorite]
 * @param {(digits: string) => void} [props.onShowMatches]
 * @param {boolean} [props.trashed=false]
 * @param {(id: string) => void} [props.onRestore]
 * @param {(id: string) => void} [props.onRequestPermanentDelete]
 * @param {() => void} [props.drag]
 * @param {boolean} [props.isDragging=false]
 */
export const CollectionGroupCard = memo(function CollectionGroupCard({
  section,
  width,
  matchIndex,
  isFirst = false,
  selectedId,
  onSelect,
  onToggleGroup,
  onRequestEdit,
  onRequestRemove,
  onToggleFavorite,
  onShowMatches,
  trashed = false,
  onRestore,
  onRequestPermanentDelete,
  drag,
  isDragging = false,
}) {
  const theme = useTheme();
  const rowWidth = width == null ? undefined : Math.max(0, width - 2);
  const firstBlock = section.blockIndex === 0;
  const lastBlock = section.isLastBlock;

  return (
    <View style={[styles.group, lastBlock && styles.lastGroup, isFirst && styles.firstGroup, { width }]}>
      {firstBlock ? (
        <CollectionSectionHeader
          title={section.title}
          count={section.count}
          entries={section.groupEntries}
          onToggleGroup={onToggleGroup}
          width={width}
        />
      ) : null}
      <View
        style={[
          styles.card,
          firstBlock && styles.firstCard,
          lastBlock && styles.lastCard,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border },
        ]}
      >
        {section.data.map((entry, index) => (
          <CollectionRow
            key={entry.id ?? entry.digits}
            entry={entry}
            width={rowWidth}
            selected={entry.id === selectedId}
            showDivider={!firstBlock || index > 0}
            onSelect={onSelect}
            onRequestEdit={onRequestEdit}
            onRequestRemove={onRequestRemove}
            onToggleFavorite={onToggleFavorite}
            matchSummary={matchIndex?.get(entry.digits) ?? null}
            onShowMatches={onShowMatches}
            trashed={trashed}
            onRestore={onRestore}
            onRequestPermanentDelete={onRequestPermanentDelete}
            drag={drag}
            isDragging={isDragging}
          />
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  group: {
    alignSelf: 'center',
  },
  lastGroup: {
    marginBottom: Spacing.three,
  },
  firstGroup: {
    marginTop: 5,
  },
  card: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
  },
  firstCard: {
    borderTopWidth: 1,
    borderTopLeftRadius: BorderRadius.md,
    borderTopRightRadius: BorderRadius.md,
    paddingTop: Spacing.half,
  },
  lastCard: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: BorderRadius.md,
    borderBottomRightRadius: BorderRadius.md,
    paddingBottom: Spacing.half,
  },
});
