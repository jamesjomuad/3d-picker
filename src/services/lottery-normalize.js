export function formatCombination(result) {
  return Array.isArray(result) ? result.join('') : '';
}

export function getRecordStatus(record) {
  if (record?.isManuallyEntered) return 'Manual entry';
  if (record?.conflict) return 'Conflicting';
  if (record?.provisional) return 'Provisional';
  if (record?.lastVerifiedAt) return 'Verified';
  return 'Pending verification';
}
