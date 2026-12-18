# Dashboard item creation and editor specification

This document is the implementation brief for item creation and editing pages.
It follows the list-query work already implemented in `dashboard/` and should
be updated whenever the editor behaviour or data model changes.

## Scope and visual direction

- Reference: Sanity Studio's focused item editor workflow, not its visual style.
- The dashboard uses the same design tokens as the public blog: restrained
  colours, consistent radius, no decorative descriptions, and transitions for
  interactive state changes.
- Inputs increase border weight on focus; they do not shift position.
- Do not add underlines to interactive text by default.
- Mobile layouts must stack panels without horizontal overflow.

## Routes

| Route | Header breadcrumb | Purpose |
| --- | --- | --- |
| `/{type}` | `min3rd database · Posts` | Queryable list of a collection. |
| `/{type}/create` | `Posts > Create` | Create a new item. |
| `/{type}/{id}` | `Posts > {item title}` | Edit an existing item. |

`type` is one of `posts`, `categories`, `tags`, `keywords`, or `places`.
Category is a first-level sidebar collection and an optional Post relation.

## Shared editor layout

1. **Global header:** `min3rd database`, then the contextual breadcrumb.
2. **Editor toolbar:** visible dirty state, Save changes, and destructive
   actions. Save is disabled while unchanged or saving.
3. **Main form:** responsive single column by default; use a secondary panel
   only where it clarifies metadata.
4. **Immutable Item ID:** show every persisted item's ID in a read-only field.
   IDs never appear in create forms before creation.
5. **Feedback:** show field errors next to their field and a form-level error
   at the toolbar. Successful saves update the initial form state and clear the
   dirty indicator.

## Save and unsaved-change behaviour

- Keep an immutable initial snapshot after load or successful save.
- Deep-compare the current draft with that snapshot to calculate dirty state.
- If navigation is attempted while dirty, show a discard-changes confirmation.
- Validate client-side for immediate feedback and server-side before writing.
- The server must return structured errors: `field`, `message`, and optional
  `code`; never discard the user's draft after an error.
- Disable duplicate submissions while a request is in flight.

## Delete behaviour

- Existing items show a destructive Delete button separated from Save.
- Clicking it opens a confirmation modal; there is no one-click deletion.
- The modal names the item and explains relationship effects where relevant.
- Deletion is blocked if the server detects an unsafe dependency. Show the
  dependency list and a remediation action instead.
- Successful deletion returns to the relevant collection list.

## Type-specific fields

### Posts

Editable fields, in this order:

1. `title` — required text.
2. `publishedAt` — required date/time.
3. `status` — draft or published.
4. `content` — TipTap document editor; see content section below.
5. `thumbnail`, `externalLink` — optional URL/text fields.
6. `tags` — optional one-to-one legacy Tag relation.
7. `category` — optional one-to-one Category relation.
8. `keywords`, `places`, `links`, `backlinks` — relationship selectors.
9. `work`, `disclaimerOn`, `muteMedia` — Boolean controls.
10. `order` — optional numeric field.
11. immutable `id` — read-only.

Relationship selectors search their related entity as the user types and show
selected items as removable chips. They do not require users to copy IDs.

### Tags and Keywords

- `name` is required and unique where the database requires it.
- Show associated Posts as a read-only relationship summary at first.
- Deletion checks for attached Posts.

### Places

- `name`, `lat`, and `lng` are editable.
- Validate latitude and longitude numeric ranges before save.
- Show attached Posts as a read-only relationship summary at first.

## Post content editor

### Heading semantics

- Post title is the sole page `<h1>`.
- Editor heading controls are named `본문 제목 1` through `본문 제목 4` and
  render as `h2` through `h5` respectively.
- Do not label an `h2` control as `h1`.

### First editable content set

- paragraphs, headings, lists, block quotes, dividers;
- bold, italic, underline, strikethrough, inline code, external links;
- inline internal post links, with optional target block;
- inline Place references;
- selected-text footnote references and anchored footnotes.

### Footnotes

- Selecting text and choosing Footnote creates an inline reference mark with a
  stable `footnoteId`.
- The popup lets the user create a footnote or search/select an existing
  footnote from the current Post.
- A footnote has `text`, optional `url`, `anchorBlockId`, and `position`.
- The frontend renders it below its anchor text block, not necessarily at the
  end of the document.
- Legacy Keystone footnotes have no source-range data. Preserve them at the
  nearest preceding text block as unreferenced notes and show a migration
  warning until an author attaches them.

### Legacy read-only content

Until their custom TipTap UIs ship, preserve and render without loss:

- `layout`, `carousel`, `iframe`, `componentPreview`;
- detailed editors for `notice`, `quote`, and `codeBlock`.

Authors may edit surrounding supported content. Read-only legacy nodes must be
visually distinct and must not be silently removed on save.

## Database and migration safety

- Develop against `solmi_wiki_test`, never the original Keystone database.
- New editor content is stored in `DashboardPostContent`; legacy
  `Post.content` remains untouched through migration validation.
- `Category` replaces the discarded Folder design. A Post has one optional
  `categoryId`; Category is not a sidebar document type.
- Before production migration: retain a backup, run the full conversion audit,
  and review every migration warning.

## Completion checklist

- [ ] Create, edit, validation, dirty state, and delete confirmation work for
      Posts, Tags, Keywords, and Places.
- [ ] Every persisted form displays a read-only Item ID.
- [ ] Relationship selectors use searchable options, not copied IDs.
- [ ] Post editor saves supported TipTap content without removing legacy nodes.
- [ ] Error and success states survive slow or failed local DB writes.
- [ ] Keyboard navigation and narrow-screen layouts are verified.
