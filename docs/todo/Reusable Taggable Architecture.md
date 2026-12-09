# 3D Picker — Implement Reusable Taggable Architecture

Implement a reusable, application-level **Taggable system** inspired by Spatie Laravel Tags.

This must be a shared tagging infrastructure, not a tagging feature hardcoded specifically for Collection. Collection will be the first consumer, but the architecture must support additional entity types in the future.

Keep the implementation lightweight, local-first, and compatible with the existing project architecture.

## 1. Inspect Existing Architecture First

Before implementation:

- Read `AGENTS.md`.
- Inspect the existing SQLite initialization, connection, migrations, and repository patterns.
- Inspect the Collection database schema and repository.
- Inspect Zustand stores and existing Collection interactions.
- Inspect existing navigation, bottom sheets, ContextualActionSheet, and UI components.
- Identify how Collection items are created, edited, imported, restored, moved to Trash, permanently deleted, and migrated.

Do not create duplicate database infrastructure or introduce a second persistence architecture.

## 2. Architecture

Create a reusable feature module:

```text
src/features/tags/
  components/
  screens/
  hooks/
  repositories/
    tags.repository.js
    taggable.repository.js
  services/
    taggable.service.js
  utils/
  index.js
```

Adapt the structure to existing project conventions if appropriate.

Separate responsibilities:

### Tag Repository

Responsible for:

- Creating tags.
- Retrieving tags.
- Renaming tags.
- Updating tag colors.
- Deleting tags.
- Retrieving tag usage counts.
- Checking tag-name uniqueness.

### Taggable Repository

Responsible for:

- Attaching tags to entities.
- Detaching tags from entities.
- Replacing an entity's tag assignments.
- Retrieving tags assigned to an entity.
- Filtering entities by tags.
- Bulk assignment and removal.
- Cleaning up relationships when an entity is deleted.

### Taggable Service

Expose a clean reusable API that coordinates the repositories, validation, and transactions.

Collection UI must consume this service instead of implementing tagging persistence or business logic itself.

## 3. SQLite Database Design

Reuse the existing SQLite database connection and migration system.

Create the following tables, adapting names and conventions if necessary.

### `tags`

| Column     | Purpose                      |
| ---------- | ---------------------------- |
| id         | Stable unique identifier     |
| name       | User-visible tag name        |
| slug       | Normalized identifier        |
| color      | Optional user-selected color |
| created_at | Creation timestamp           |
| updated_at | Last modification timestamp  |

### `taggables`

| Column        | Purpose                |
| ------------- | ---------------------- |
| tag_id        | Reference to a tag     |
| taggable_type | Entity type identifier |
| taggable_id   | Entity record ID       |
| created_at    | Assignment timestamp   |

Constraints:

- Composite primary key or unique constraint on `tag_id`, `taggable_type`, and `taggable_id`.
- Foreign key from `taggables.tag_id` to `tags.id`.
- Cascade deletion of tag assignments when a tag is deleted.
- Appropriate indexes for tag lookup and entity lookup.
- Prevent duplicate assignments.

Use stable entity type identifiers, not JavaScript class names or component names.

Initially register only:

`collection_item`

Keep the entity registry extensible so future features can register additional supported entity types.

Important: SQLite cannot enforce a conventional foreign key from `taggable_id` to multiple entity tables. Validate entity existence in the repository/service layer and explicitly clean up relationships during entity deletion, restoration, and permanent deletion workflows.

Do not create a separate database or duplicate migration framework.

## 4. Reusable API

Create a clean JavaScript API inspired by Spatie's tagging concepts.

Example interface:

```js
// Create
await Tag.create({
  name: "Doubles",
  color: "#D9A441",
});

// Rename
await Tag.rename(tagId, "Repeated Digits");

// Change color
await Tag.updateColor(tagId, "#79A88A");

// Delete
await Tag.delete(tagId);

// Attach
await Taggable.attach("collection_item", itemId, ["doubles"]);

// Detach
await Taggable.detach("collection_item", itemId, ["doubles"]);

// Replace assignments
await Taggable.sync("collection_item", itemId, ["normal", "lucky"]);

// Retrieve
await Taggable.getTags("collection_item", itemId);

// Filter: match at least one selected tag
await Taggable.withAnyTags("collection_item", ["normal", "doubles"]);

// Filter: require every selected tag
await Taggable.withAllTags("collection_item", ["normal", "lucky"]);
```

These are proposed interfaces. Adapt them to existing naming and repository conventions while preserving the reusable API.

Requirements:

- Accept tag IDs or normalized slugs consistently.
- Validate all inputs.
- Handle nonexistent tags and unsupported entity types clearly.
- Use parameterized SQL.
- Use transactions for operations involving multiple records.
- Prevent duplicate assignments.
- Return predictable results and useful errors.
- Do not expose raw SQL to UI components.

## 5. Tag Management UI

Add a **Manage Tags** screen accessible through the existing Collection three-dot overflow menu.

Users must be able to:

- Create a tag.
- Rename a tag.
- Change its color.
- Delete a tag.
- See the number of Collection items assigned to each tag.

Tag validation:

- Required name.
- Trim surrounding whitespace.
- Reject empty names.
- Case-insensitive duplicate-name prevention.
- Reasonable maximum name length.
- Prevent duplicate slugs.
- Confirm destructive deletion.

Deleting a tag removes its relationships but must never delete Collection combinations.

Use existing design components and dialog conventions.

## 6. Collection Integration — Individual Assignment

Add a Tags section to the existing combination preview bottom sheet.

Requirements:

- Display assigned tags as colored chips.
- Allow assigning multiple tags.
- Allow removing individual assignments.
- Provide an intuitive way to open the tag selector.
- Support tags created from Manage Tags.
- Update the visible item without reloading the entire Collection.

Preserve the existing preview sheet layout and actions.

Do not add permanent buttons to every Collection row.

## 7. Collection Integration — Bulk Assignment

Integrate tagging into the existing selection-mode ContextualActionSheet.

Add:

**Assign Tags**

Use an appropriate tag icon.

Behavior:

- Available when one or more active Collection items are selected.
- Open a tag-selection interface.
- Display the number of selected combinations.
- Allow selecting multiple tags.
- Attach selected tags to every selected item.
- Preserve existing assignments that were not explicitly removed.
- Provide an option to remove selected tags from all selected items.
- Use a single transaction for bulk operations.
- Show success or failure feedback.
- Clear selection according to existing bulk-action conventions.

Never apply these operations to trashed items.

Do not create another selection mechanism or permanent header action.

## 8. Collection Tag Filtering

Integrate tag filtering into the existing Collection search/filter interface.

Requirements:

- Display available tags.
- Allow multiple tag selections.
- Default to OR logic within the tag filter.

Example:

Selecting `Normal` and `Doubles` displays items assigned either tag.

Combine tag filtering with existing filters using AND logic.

Example:

```text
Search matches
AND Favorite (when active)
AND (Normal OR Doubles)
```

Support:

- No selected tags = unrestricted.
- Multiple selected tags = OR logic.
- Clear tag selection.
- Immediate results update.
- Correct date grouping after filtering.
- Useful empty state when no items match.

The reusable service should also support `withAllTags()` for future use, but do not add an unnecessary AND/OR toggle to the Collection UI in this implementation.

Use SQLite queries for filtering rather than loading the entire Collection into memory.

## 9. Collection Display

Show assigned tags as compact colored chips in Collection rows where practical.

Guidelines:

- Combination digits remain the primary visual element.
- Coordinates and time retain their current positions.
- Keep tags visually secondary.
- Limit the number of visible chips.
- Display `+N` when additional tags are hidden.
- Use consistent colors throughout the app.
- Ensure text contrast in light and dark themes.

Do not unnecessarily increase row height or compromise Collection scrolling performance.

## 10. Zustand and Performance

- SQLite remains the persistent source of truth.
- Use existing Zustand architecture for UI state.
- Keep tag management state separate from unrelated Collection state where appropriate.
- Avoid full-list re-renders when one item's tags change.
- Use stable IDs and memoized components.
- Avoid repeated tag queries per individual row (N+1 queries).
- Fetch tag data efficiently for visible items or query batches.
- Keep tag counts and filtered results consistent after assignments.
- Preserve scroll position when changing tags.
- Do not duplicate persistent tag data in multiple stores.

## 11. Entity Lifecycle Integration

Integrate Taggable cleanup with existing Collection lifecycle operations:

- Creating a Collection item: no tags by default.
- Editing a combination: preserve existing tags.
- Moving an item to Today: preserve tags.
- Moving an item to Trash: preserve tag assignments for restoration.
- Restoring from Trash: restore original assignments.
- Permanently deleting an item: remove its taggable relationships.
- Importing Collection items: do not invent tag assignments.
- Exporting and backing up: preserve tag definitions and assignments if the existing backup format supports related data.

Ensure existing migration and backup compatibility.

Do not modify Results, Results API integration, Results database, Angle Board, or Fun Pick.

## 12. Extensibility

The architecture must support future entity types without rewriting the core tagging system.

For example:

```js
Taggable.registerType("collection_item", {
  table: "collection_items",
  idColumn: "id",
});
```

This is illustrative; implement a safe entity registry compatible with existing repository conventions.

Only Collection needs to use the system now.

Do not prematurely integrate tags into Boards, Results, or Fun Pick.

## 13. UI/UX Guidelines

- Use the already-installed `ui-ux-pro-max-skill` directly as the design guide.
- Do not install, download, or reinstall it.
- Preserve existing Collection visual design and navigation.
- Reuse existing bottom-sheet and ContextualActionSheet components appropriately.
- Use the existing icon library.
- Support light and dark themes.
- Maintain accessible contrast and touch targets.
- Keep the interface compact and avoid unnecessary permanent buttons.
- Do not assume PanelUI is installed.

## 14. Technical Constraints

- Expo SDK 58.
- React Native and Expo Router.
- JavaScript / ESM only.
- No TypeScript, `.ts`, `.tsx`, or `tsconfig.json`.
- npm only.
- Existing SQLite infrastructure.
- Existing Zustand architecture.
- Local-first; no backend, authentication, cloud database, or synchronization.
- No unnecessary dependencies.

## 15. Verification

Test:

1. Create, rename, recolor, and delete tags.
2. Reject duplicate and empty tag names.
3. Attach and detach individual tags.
4. Sync tag assignments.
5. Prevent duplicate assignments.
6. Assign tags to multiple selected Collection items.
7. Preserve existing assignments during bulk attachment.
8. Remove selected tags in bulk.
9. Verify OR filtering.
10. Verify AND filtering at the entity-query level.
11. Verify tag filtering combined with search and Favorites.
12. Verify tag usage counts.
13. Verify persistence after app restart.
14. Verify Trash restoration preserves assignments.
15. Verify permanent deletion cleans up relationships.
16. Verify tag deletion never deletes Collection items.
17. Verify migration and backup compatibility.
18. Verify large Collection performance.
19. Verify no regressions in existing Collection functionality.

## Final Deliverables

After implementation, provide:

- Summary of architecture and files created or modified.
- SQLite schema and migration details.
- Public Tag and Taggable service API.
- Collection integration details.
- Tests performed and their results.
- Any limitations or future considerations.

Implement this as a reusable application-level Taggable system with Collection as its first consumer. Avoid building a Collection-specific tagging system that would need to be rewritten when additional entity types are introduced.
