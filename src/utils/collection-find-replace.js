export function previewCollectionReplacement(selectedEntries, allEntries, findDigit, replaceDigit) {
  if (!/^\d$/.test(findDigit) || !/^\d$/.test(replaceDigit)) {
    throw new Error('Find and replacement must be single digits.');
  }

  const occupied = new Set(allEntries.map((entry) => entry.digits));
  const candidates = selectedEntries.map((entry) => {
    const replacement = /^\d{3}$/.test(entry.digits)
      ? entry.digits.split(findDigit).join(replaceDigit)
      : entry.digits;
    return { entry, replacement };
  });
  const targetCounts = new Map();
  for (const { entry, replacement } of candidates) {
    if (replacement !== entry.digits) {
      targetCounts.set(replacement, (targetCounts.get(replacement) ?? 0) + 1);
    }
  }

  const changes = [];
  const conflicts = [];
  let unchangedCount = 0;
  let conflictCount = 0;
  for (const candidate of candidates) {
    if (candidate.replacement === candidate.entry.digits) {
      unchangedCount += 1;
    } else if (occupied.has(candidate.replacement) || targetCounts.get(candidate.replacement) > 1) {
      conflictCount += 1;
      conflicts.push(candidate);
    } else {
      changes.push(candidate);
    }
  }
  return { changes, conflicts, unchangedCount, conflictCount };
}
