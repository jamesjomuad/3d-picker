import { groupBasketEntries } from '@/utils/basket-grouping';

export const COLLECTION_SORT_OPTIONS = Object.freeze([
  'default',
  'recentlyAdded',
  'recentlyMatched',
  'mostFrequentlyMatched',
  'manual',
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

export function orderBasketEntries(entries, orderByGroup, now = new Date()) {
  return groupBasketEntries(entries, now).flatMap((section) => {
    const savedOrder = orderByGroup?.[section.key];
    if (!Array.isArray(savedOrder) || savedOrder.length === 0) return section.data;

    const positions = new Map(savedOrder.map((id, index) => [id, index]));
    const newEntries = section.data.filter((entry) => !positions.has(entry.id));
    const orderedEntries = section.data
      .filter((entry) => positions.has(entry.id))
      .sort((left, right) => positions.get(left.id) - positions.get(right.id));
    return [...newEntries, ...orderedEntries];
  });
}

export function reorderVisibleBasketEntries({
  allEntries,
  currentVisibleIds,
  reorderedVisibleIds,
  orderByGroup,
  now = new Date(),
}) {
  if (
    !Array.isArray(allEntries)
    || !Array.isArray(currentVisibleIds)
    || !Array.isArray(reorderedVisibleIds)
    || currentVisibleIds.length !== reorderedVisibleIds.length
  ) {
    return null;
  }

  const visibleIds = new Set(currentVisibleIds);
  if (
    visibleIds.size !== currentVisibleIds.length
    || new Set(reorderedVisibleIds).size !== reorderedVisibleIds.length
    || reorderedVisibleIds.some((id) => !visibleIds.has(id))
  ) {
    return null;
  }

  const orderedEntries = orderBasketEntries(allEntries, orderByGroup, now);
  const entriesById = new Map(orderedEntries.map((entry) => [entry.id, entry]));
  if (currentVisibleIds.some((id) => !entriesById.has(id))) return null;

  const groupById = new Map();
  for (const section of groupBasketEntries(orderedEntries, now)) {
    for (const entry of section.data) groupById.set(entry.id, section.key);
  }

  const currentGroups = currentVisibleIds.map((id) => groupById.get(id));
  if (reorderedVisibleIds.some((id, index) => groupById.get(id) !== currentGroups[index])) {
    return null;
  }

  const nextOrderByGroup = { ...(orderByGroup ?? {}) };
  for (const section of groupBasketEntries(orderedEntries, now)) {
    const visibleInGroup = new Set(
      currentVisibleIds.filter((id) => groupById.get(id) === section.key)
    );
    if (visibleInGroup.size === 0) continue;

    const reorderedInGroup = reorderedVisibleIds.filter(
      (id) => groupById.get(id) === section.key
    );
    let nextVisibleIndex = 0;
    nextOrderByGroup[section.key] = section.data.map((entry) => (
      visibleInGroup.has(entry.id) ? reorderedInGroup[nextVisibleIndex++] : entry.id
    ));
  }

  return nextOrderByGroup;
}
