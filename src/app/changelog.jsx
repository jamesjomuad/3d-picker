import { InfoLink, InfoScreen } from '@/components/info/info-screen';

const SECTIONS = [
  {
    title: 'Version 2.18.0 — December 28, 2026',
    items: [
      'Mark all unread Collection matches as read and see unread counts on the Collection tab',
      'Set numeric amounts on Collection tags',
      'Add combinations from Results search using the Collection Add Combination screen',
      'Simplify Collection sorting and improve its tab and header controls',
      'Use clearer tag selection and access Create Tag at the bottom of the tag picker',
      'Use more compact Results filter controls',
      'Retry Collection snapshots when SQLite is temporarily locked',
    ],
  },
  {
    title: 'Version 2.17.0 — December 27, 2026',
    items: [
      'Search Results using Exact, Rambol, or Contains matching, with positional wildcards and comma-separated OR terms',
      'Assign custom tag colors with a visual picker and reuse recently applied colors',
      'Copy assigned tags alongside Collection combinations',
      'Use a numeric keyboard for Results search',
      'Schedule fresh Results hard refreshes for 2:10 PM, 5:10 PM, and 9:10 PM Asia/Manila',
    ],
  },
  {
    title: 'Version 2.16.1 — December 26, 2026',
    items: [
      'Retry manual Results refresh after success, failure, timeout, or restored connectivity',
      'Keep saved Results unchanged when a manual refresh fails',
      'Reduce Android release APK size; release builds support 64-bit ARM devices only',
    ],
  },
  {
    title: 'Version 2.16.0 — December 24, 2026',
    items: [
      'Filter Results by Zeros, Doubles, and Eskalera combination types',
      'Combine combination type filters with date and sum filters',
      'Highlight matching Results and optionally hide dates without matches',
      'Remove drag-and-drop ordering from Collection',
    ],
  },
  {
    title: 'Version 2.15.0 — December 23, 2026',
    items: [
      'Collection tracks saved pick matches and shows daily Exact and Rambol outcomes',
      'Match detail sheets link each combination to matching saved Results',
      'Manual combination entry can preview and select unique permutations',
      'Collection filters consolidate in the toolbar and preserve match history',
      'Match badges only appear for Results that are loaded locally',
    ],
  },
  {
    title: 'Version 2.14.0 — December 23, 2026',
    items: [
      'Fetch latest Results directly from Lottobalita and recover missing historical draws',
      'Preserve existing Results and manual corrections during synchronization',
      'Manual Results refresh can fetch outside scheduled Manila refresh windows',
      'Shorten Android native object paths to support Windows builds',
    ],
  },
  {
    title: 'Version 2.13.0 — December 22, 2026',
    items: [
      'Collection tracks added, removed, restored, edited, favorite and tag activity',
      'Activities appear after Favorites in the Collection tab menu',
      'Each pick detail sheet can open its own Activity history',
      'Streamlined Collection preview actions and bottom spacing',
    ],
  },
  {
    title: 'Version 2.12.0 — December 18, 2026',
    items: [
      'Results Search highlights Exact and Rambol combinations and can show only dates with matches',
      'Other draws on matching dates remain visible in their original slots',
      'Results Search uses a numeric keyboard, with denser Results filters and Collection selection actions',
      'Fixed Collection Search not clearing after adding combinations',
      'Fixed Results refresh failing in Android APK builds',
    ],
  },
  {
    title: 'Version 2.11.1 — December 17, 2026',
    items: [
      'Fixed Results refresh failing in Android APK builds',
    ],
  },
  {
    title: 'Version 2.11.0 — December 17, 2026',
    items: [
      'Add missing Results draws manually, then edit or delete them',
      'Choose unique permutations before adding combinations to Collection',
      'Collection match indicators distinguish Exact and Rambol results',
      'Manual Results are protected from sync overwrites and included in backups',
    ],
  },
  {
    title: 'Version 2.10.0 — December 12, 2026',
    items: [
      'Results detail sheet plots the combination on an embedded Angle Board preview',
      'Drag the Results detail sheet handle down to close it',
      'Add combinations from a Plus button in the Collection header',
      'Collection cell coordinates show in the pick sheet header instead of each row',
      'Picker drops the idle hint and the combination search label',
    ],
  },
  {
    title: 'Version 2.9.0 — December 11, 2026',
    items: [
      'Collection selection actions show two per row in a denser sheet, with full-size touch targets',
    ],
  },
  {
    title: 'Version 2.8.0 — December 11, 2026',
    items: [
      'Results sum filters match individual draws or daily totals by exact value, list or range using saved data',
      'Search stays visible, and date and sum filters open in a reusable top sheet',
      'Filter Results by multiple months and page through matching saved history',
      'Search loads matching date groups in batches and adds matching dates as you scroll',
      'Fixed Collection plotting not adding saved combinations to Picker search like Results',
    ],
  },
  {
    title: 'Version 2.7.0 — December 10, 2026',
    items: [
      'Copy the winning combination from the Results preview, keeping leading zeros',
      'Plot appends combinations to the Angle Board search as a comma-separated list, skipping duplicates',
      'Compact two-row Results preview actions without Outcome details',
      'Fixed Plot not filling the Angle Board search field',
    ],
  },
  {
    title: 'Version 2.6.0 — December 9, 2026',
    items: [
      'Create and manage tags, assign them to Collection picks, and filter by tags',
      'Tags and assignments are included in backups',
      'Add valid new combinations directly from an empty Collection search',
      'Faster Collection tag updates and smaller virtualized groups',
      'Tag filters scroll horizontally, with a loading indicator while clearing filters',
      'Fixed tag table initialization for existing databases',
    ],
  },
  {
    title: 'Version 2.5.0 — December 7, 2026',
    items: [
      'Import combinations into Collection from pasted text, with a preview of duplicates and existing picks',
      'Choose unique digit permutations in a Results preview before adding them to Collection',
      'Move active picks to Today from selection mode or the pick preview',
      'Clearer Collection actions and contextual preview actions',
      'Board editor shows grid size, visual editing hints and clearer JSON actions',
    ],
  },
  {
    title: 'Version 2.4.3 — December 6, 2026',
    items: [
      'Collection search matches the same digits in any order, with a numeric keyboard',
      'Adding a duplicate combination to the Collection shows an alert',
      'Results rows are more compact, with slightly larger balls',
      'Results list re-renders fewer rows while scrolling and updating',
      'Denser bottom tab labels and Collection filter chips',
    ],
  },
  {
    title: 'Version 2.4.2 — December 5, 2026',
    items: [
      'Search Collection by cell coordinates such as A1 using the on-screen keyboard',
      'Collection tabs have larger touch targets and clearer screen-reader semantics',
      'A failed Collection load offers retry instead of appearing empty',
      'Fixed favorite and Trash actions reporting successful SQLite writes as failures',
    ],
  },
  {
    title: 'Version 2.4.1 — December 5, 2026',
    items: [
      'Collection All, Favorites and Trash switch without reloading SQLite',
      'Unchanged Collection views and date groups are reused, with per-tab scroll positions preserved',
      'Collection entries and counts stay synchronized after changes and Results match updates',
      'Fun Pick checks all active Collection entries for duplicates regardless of the current view',
    ],
  },
  {
    title: 'Version 2.4.0 — December 3, 2026',
    items: [
      'Share only selected Collection combinations, keeping leading zeros and saved coordinates',
      'Collection and Results detail actions stay visible while long content scrolls',
      'Settings option sheets adapt to short screens and Android system navigation insets',
      'Updated Android app icon',
    ],
  },
  {
    title: 'Version 2.3.0 — December 2, 2026',
    items: ['Collection entries show when their combination matches a Results draw'],
  },
  {
    title: 'Version 2.2.0 — November 30, 2026',
    items: [
      'Results search accepts comma-separated digit terms in any order',
      'Day-of-month filter selects days 1–31 across all saved Results',
      'Matching draws show yellow balls; other draws on matching dates show grey',
      {
        text: 'Changed',
        detail:
          'Date rows without a match are hidden, clear filter buttons align inline, and a floating back-to-top button appears while scrolling.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail:
          'Search and day filtering use local SQLite only and never trigger API requests.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 2.1.0 — November 29, 2026',
    items: [
      'Edit saved Collection picks from swipe actions or the pick details sheet',
      'Add manual combinations and save picks from cached Results',
      'Full SQLite backup restore and merge with post-import refresh',
      {
        text: 'Changed',
        detail:
          'Results search is debounced, Boards are virtualized, and library writes are serialized.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail:
          'Clear App Data wipes cached SQLite data. Invalid month filters reset without extra queries.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 2.0.0 — November 28, 2026',
    items: [
      'Cached Results with local SQLite history, pending/upcoming states, pull-to-refresh and paging',
      'Month, day and numeric search filters for cached Results',
      'Collection basket persisted in SQLite with swipe actions, bulk select and a modal sheet',
      {
        text: 'Changed',
        detail:
          'Filtered results show a dash for missing sessions. Fun Pick accepts straight board walks as well as 90-degree turns.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail:
          'Contextual sheets hide bottom tabs and pass outside taps through. Collection select mode and row highlight behave correctly.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 1.4.0 — November 27, 2026',
    items: [
      'Configurable rectangular grids: 2–20 rows and 2–12 columns in the visual editor',
      'Angle Board selection uses double tap; double tap and drag extends the range',
      'Editable cells open with an empty field on double tap',
      'Tap a board card to open More options, Set Board with a toast, or read-only Preview',
      {
        text: 'Changed',
        detail:
          'Edit board actions use one compact row. JSON board output keeps each grid row on one line.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail:
          'Visual edits save before closing or switching editors. JSON Apply validates current text without requiring Preview.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 1.3.0 — November 25, 2026',
    items: [
      'Backup and restore saved boards and collection with JSON export and import',
      'In-app pages for What’s New, Privacy Policy and open-source licenses',
      'Selected Cells Insights grouped in a simple bordered card',
      {
        text: 'Changed',
        detail:
          'Dark active tab icons use the app primary color. Clear App Data now clears cached draw results too.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail: 'Foldable cards and option sheets no longer nest web buttons.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 1.2.0 — November 25, 2026',
    items: [
      'JSON board editor with syntax highlighting, line numbers, errors, preview and apply',
      'New Board asks for a name before creating a board',
      'Fun Pick bottom sheet generates and filters picks while the board stays visible',
      'Multi-select digit, direction and L-pattern filters with Distinct grouping',
      'Collection detail sheets preview saved picks on the active board',
      'Numeric keyboard for Android combination search',
      {
        text: 'Changed',
        detail:
          'Board edit layout and fixed footer, clearer replace actions, stable generation chips, virtualized collection, shorter share text and no temporary highlight.',
        icon: 'arrow.clockwise',
      },
      {
        text: 'Fixed',
        detail:
          'More-menu actions, dialog and sheet dismissal, and copied boards now deep-copy the grid without inheriting favorite or active state.',
        icon: 'checkmark.circle',
      },
    ],
  },
  {
    title: 'Version 1.1.0 — November 24, 2026',
    items: [
      'Settings rebuilt as grouped panels with theme mode, update check, clear data and share',
      'Collection tab, Add to Collection and sequence search',
      'Exhaustive Fun Pick generation with updated rules and columns',
      'Favorite stars, relative update times and Active badges in the board library',
      'Foldable cards, selected-cell insights and refreshed bottom tab icons',
    ],
  },
  {
    title: 'Version 1.0.0',
    items: [
      'Initial release with the Angle Board, combination search, Fun Pick and board library',
      'Shared themed UI primitives for Android',
    ],
  },
];

export default function ChangelogScreen() {
  return (
    <InfoScreen
      title="What's New"
      intro="Release notes for the version installed on this device."
      sections={SECTIONS}
      footer={
        <>
          <InfoLink href="https://github.com/jamesjomuad/3d-picker/releases/tag/v2.4.3">
            View v2.4.3 release notes
          </InfoLink>
          <InfoLink href="https://expo.dev/artifacts/eas/8YQGxIz6KmzJSpaC3CXkEr4CslHmiPVlS3wjUEeN9eg.apk">
            Download latest available APK (v2.4.3)
          </InfoLink>
          <InfoLink href="https://github.com/jamesjomuad/3d-picker/releases">
            View all releases
          </InfoLink>
        </>
      }
    />
  );
}
