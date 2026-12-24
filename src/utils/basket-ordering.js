export const COLLECTION_SORT_OPTIONS = Object.freeze([
  'default',
  'recentlyAdded',
  'recentlyMatched',
  'mostFrequentlyMatched',
]);

export function flattenBasketSections(sections) {
  return sections.flatMap((section) => section.data.map((entry, index) => ({
    key: `${section.key}:${entry.id ?? entry.digits}`,
    entry,
    groupKey: section.key,
    section: {
      ...section,
      key: `${section.key}:${entry.id ?? entry.digits}`,
      data: [entry],
      groupEntries: section.data,
      blockIndex: index === 0 ? 0 : 1,
      isLastBlock: index === section.data.length - 1,
    },
  })));
}

