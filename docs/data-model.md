# Solmi Wiki data model

> This document is the human-readable companion to the database schema and
> migrations. A change to the schema, content format, or relationship rules
> must update this document in the same change.

## Publishing model

The dashboard and PostgreSQL database run on the author's computer. Publishing
creates a static, public snapshot and uploads that snapshot to Vercel. The
public site must never require a connection to the author's local database.

## Existing entities

| Entity | Purpose | Important relationships |
| --- | --- | --- |
| `Post` | A document, draft, or public post | one optional `Tag`; many `Keyword`, `Place`, and post links |
| `Tag` | A primary post category | one tag can contain many posts |
| `Keyword` | Extracted search term | many-to-many with posts |
| `Place` | A location shown in the map | many-to-many with posts |
| `User` | Dashboard user | authentication only at present |

Existing Keystone tables stay untouched while the dashboard is developed.

## Planned entities

| Entity | Fields | Rules |
| --- | --- | --- |
| `Category` | `id`, `name` | A post belongs to zero or one category. |
| `Post` additions | `categoryId`, `contentVersion` | `categoryId` is nullable. `contentVersion` identifies the editor format. |

Folders and drag-and-drop ordering are deliberately not part of the model.

## Content versions

`contentVersion: 1` is the current Keystone Document JSON. `contentVersion: 2`
is the new editor JSON. A post is only written as version 2 after its version-1
content has been converted successfully. The original JSON is backed up before
the production conversion.

## Version-2 document model

Every block-level node has a stable `blockId`. Moving or editing the block does
not change that ID.

| Feature | Stored as | Why |
| --- | --- | --- |
| Rich text and headings | JSON document tree | Preserves order and text formatting without splitting every paragraph into DB rows. |
| Internal link | Inline mark/node with `targetPostId` and optional `targetBlockId` | A link can point to a post or an exact stable block. |
| Place reference | Inline mark/node with `placeId` | The location data remains in `Place`; the post-place relation is indexed when saving. |
| Footnote reference | Inline mark with `footnoteId` | The selected text range is the reference. |
| Footnote | Document-scoped object with `id`, `text`, `url`, `anchorBlockId`, `position` | The renderer inserts it below its anchor block. It is not forced to the page bottom. |
| Link index | Derived relationship records | Used for backlinks, graph data, and validation. The document JSON remains the source of truth. |

Footnotes can be selected from the current document in the editor. A footnote
may stay at its existing anchor or be moved when a new text range references it.
An old Keystone footnote has no source-range relationship, so migration keeps it
as an unreferenced footnote anchored below the nearest preceding text block.

## Legacy component policy

The first dashboard release edits paragraphs, headings, lists, formatting,
external links, internal links, places, and footnotes. `layout`, `carousel`,
`iframe`, `componentPreview`, and the detailed editors for `notice` and `quote`
are preserved as read-only legacy nodes. They render exactly as before and are
not silently discarded.

## Static public data

Publishing writes separate, minified public artefacts instead of one browser
download containing every document body:

- one static page (or document data file) per post;
- graph relationship data without document bodies;
- search data containing only the fields needed for search;
- map and photobook data containing only their needed fields.

