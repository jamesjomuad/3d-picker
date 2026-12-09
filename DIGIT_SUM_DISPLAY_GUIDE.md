# Digit Sum Display Guide

## Results Page Layout

The digit sum appears directly below each winning combination in the Results table.

```
┌─────────────────────────────────────────────────────────┐
│ Draw Date  │   2PM    │    5PM    │    9PM    │  Time   │
├─────────────────────────────────────────────────────────┤
│ 11-27      │  🔵 🔵 🔵 │   —       │   🔵 🔵 🔵  │ 14:00  │
│            │  Σ 6     │   PENDING │   Σ 15     │        │
├─────────────────────────────────────────────────────────┤
│ 11-26      │  🔵 🔵 🔵 │  🔵 🔵 🔵 │   🔵 🔵 🔵  │ 14:00  │
│            │  Σ 7     │  Σ 15     │   Σ 27     │        │
└─────────────────────────────────────────────────────────┘
```

**Styling:**
- Position: Directly below lottery balls (small vertical gap)
- Font: Caption size, secondary text color
- Format: "Σ [number]"
- Alignment: Center aligned
- Display: Only when result is available (not Pending, Upcoming, or Unknown)

## Collection Page Layout

The digit sum appears directly below the combination digits in each row.

```
┌──────────────────────────────────────────────────────────────┐
│ ☐  Digits    Coordinates        Tags        Time  ⋮ ★       │
├──────────────────────────────────────────────────────────────┤
│    123       Row 5 · Col 3                        14:32  ★   │
│    Σ 6                                                        │
├──────────────────────────────────────────────────────────────┤
│    007       Row 7 · Col 8        🏷️ Lucky   14:28  ☆       │
│    Σ 7                                                        │
├──────────────────────────────────────────────────────────────┤
│    999       Row 2 · Col 1                        13:15  ★   │
│    Σ 27                                                       │
└──────────────────────────────────────────────────────────────┘
```

**Styling:**
- Position: Below combination digits
- Font: Caption size, secondary text color
- Format: "Σ [number]"
- Alignment: Aligns with combination digits
- Gap: Consistent vertical spacing from digits
- Display: Always shown for valid 3-digit combinations
- Reactivity: Updates when combination is edited, imported, or changed via Find & Replace

## Calculation Examples

| Combination | Calculation | Sum |
|-------------|-------------|-----|
| 123         | 1 + 2 + 3   | 6   |
| 007         | 0 + 0 + 7   | 7   |
| 000         | 0 + 0 + 0   | 0   |
| 999         | 9 + 9 + 9   | 27  |
| 456         | 4 + 5 + 6   | 15  |
| 100         | 1 + 0 + 0   | 1   |

## Behavior Notes

### Results Page
- Sums only appear for available results
- Pending draws show "PENDING" (no sum)
- Upcoming draws show "UPCOMING" (no sum)
- Unavailable slots show "—" (no sum)
- Muted results (search filtered) still show sums
- Manually corrected results show sums

### Collection Page
- Sums appear for all valid 3-digit entries
- Invalid entries (fewer/more than 3 digits) show no sum
- Sums update automatically when digits change
- Sums persist through selection mode
- Sums appear in both active and trashed entries
- Coordinates, tags, and time remain unchanged

### No Sum Display For
- Search input fields
- Tag names or tag chips
- Coordinate display
- Collection share/export text
- Selection checkboxes
- Action labels
