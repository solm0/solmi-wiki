# Legacy block editor component specification

This document defines the custom TipTap/React editing interfaces that replace
the existing Keystone component blocks. It is intentionally separate from
`dashboard-editor-spec.md`: this is a component design and migration contract,
not a page-layout specification.

## Goals

- Existing posts must open without data loss.
- A block's editing form, serialized JSON, preview, and public renderer must
  agree on one documented shape.
- Block editing should feel like one editor system, not unrelated mini forms.
- Every custom block has a safe read-only fallback when its editor is not
  registered or its data is malformed.

## Shared building blocks

### `BlockFrame`

Wraps every block node in edit mode.

- Drag handle, block type icon, label, duplicate action, remove action.
- Selection, hover, focus, and error states use the same radius and transition.
- Shows a compact summary when collapsed.
- Keeps destructive remove separate from ordinary controls.
- Must be keyboard reachable; drag always has a non-drag move fallback.

### `BlockInspector`

The contextual panel/popover for the selected block.

- Edits block attributes without covering the text the author is editing.
- Shows inline field validation, never raw JSON errors.
- Supports `Reset block settings` only after confirmation.
- Displays a read-only `blockId` in an advanced/details section.

### `BlockPreview`

A shared preview shell used by carousel, embed, component preview, notice,
quote, and code blocks.

- Uses the same public renderer where practical.
- Contains a loading state and a non-network fallback.
- Does not autoplay media in the dashboard.
- Sanitises external URLs before rendering.

### `LegacyNodeFallback`

Used for an unconverted or unsupported legacy node.

- Displays block type, migration state, and a compact raw-data summary.
- Allows copy/export of raw JSON for recovery.
- Prevents deletion without an explicit confirmation.
- Does not write or mutate unknown fields merely by opening and saving.

## Existing Keystone block inventory

| Existing component | New editor component | Phase | Notes |
| --- | --- | --- | --- |
| `codeBlock` | `CodeBlockNode` | Core | Caption plus code content. |
| `internalLink` | `InternalLinkMark` | Core | Convert from block to inline selected-text mark. |
| `quote` | `QuoteBlockNode` | Legacy UI | Quote content and attribution. |
| `notice` | `NoticeBlockNode` | Legacy UI | Content plus semantic intent. |
| `carousel` | `CarouselBlockNode` | Legacy UI | Array editor with media previews. |
| `iframe` | `EmbedBlockNode` | Legacy UI | Safe URL/embed editing. |
| `place` | `PlaceReferenceMark` | Core | Convert from block to inline Place reference. |
| `componentPreview` | `ComponentPreviewBlockNode` | Legacy UI | Preview registered component by name. |
| `footnote` | `FootnoteMark` + `FootnoteEntry` | Core | Convert to inline reference and anchored entry. |
| Keystone `layout` | `LayoutBlockNode` | Legacy UI | Nested editable layout areas. |

## Component specifications

### `CodeBlockNode`

**Stored data**

```ts
{ type: 'codeBlock', attrs: { blockId, caption?: string, language?: string }, content: [...] }
```

**Editor UI**

- Caption input, optional language selector, monospaced editable code area.
- Tab inserts indentation; Escape returns focus to the editor.
- Copy code action is non-destructive.
- Preview applies syntax highlighting only after a language is selected.

**Migration**

- Preserve Keystone `caption` inline child and `code` block child.
- Unknown formatting inside code is retained as plain text with a warning.

### `QuoteBlockNode`

**Stored data**

```ts
{ type: 'quote', attrs: { blockId }, content: [...], attribution: [...] }
```

**Editor UI**

- Main quote rich-text area and a separate attribution field.
- Compact preview shows the left rule, quote, and em dash attribution.
- Empty attribution is valid.

### `NoticeBlockNode`

**Stored data**

```ts
{ type: 'notice', attrs: { blockId, intent: 'info' | 'warning' | 'error' | 'success' }, content: [...] }
```

**Editor UI**

- Intent segmented control with icon and accessible text label.
- Rich-text content area.
- Preview uses semantic colour tokens, not hard-coded Keystone colours.

### `CarouselBlockNode`

**Stored data**

```ts
{
  type: 'carousel',
  attrs: {
    blockId,
    items: [{ id, alt, imageSrc, type: 'image' | 'video' | 'audio', fit: 'ver' | 'hor', isGif }]
  }
}
```

**Editor UI**

- Sortable item list with thumbnail, media type, alt text, fit, GIF toggle, and
  remove action.
- `Add media` opens a focused item form; it does not expose raw Cloudinary URL
  construction.
- Validate Cloudinary public IDs, media type, and missing alt text.
- Preview is paused/static by default and has a media-unavailable placeholder.

**Migration note**

- Add an `id` to every legacy item during migration; never use list position as
  identity.

### `EmbedBlockNode` (legacy `iframe`)

**Stored data**

```ts
{ type: 'embed', attrs: { blockId, src, title?: string, aspectRatio?: 'video' | 'wide' | 'square' } }
```

**Editor UI**

- URL field with host validation and an aspect-ratio selector.
- Preview only for allowed hosts; otherwise show a safe link card.
- Never accept arbitrary iframe HTML or inline scripts.

**Policy needed before implementation**

- Maintain an explicit allow-list of embed domains and URL transformations.

### `ComponentPreviewBlockNode`

**Stored data**

```ts
{ type: 'componentPreview', attrs: { blockId, componentName } }
```

**Editor UI**

- Searchable selector over a registered component catalogue, not a free-form
  string in normal mode.
- A development-only advanced field may show the raw name for migration repair.
- Preview uses a sandboxed iframe and clear unavailable state.

### `LayoutBlockNode`

**Stored data**

```ts
{ type: 'layout', attrs: { blockId, columns: [1, 1] }, content: [layoutArea, layoutArea] }
```

**Editor UI**

- Preset selector: `1:1`, `1:1:1`, `2:1`, `1:2`, `1:2:1`.
- Each layout area contains a nested editor with its own drop target.
- Changing the preset preserves child content and requires confirmation only
  when areas must merge.
- On narrow screens preview stacks columns while preserving editor ownership.

### `InternalLinkMark`

**Stored data**

```ts
{ type: 'internalLink', attrs: { targetPostId, targetBlockId?: string } }
```

**Editor UI**

- Appears after selecting text, like the ordinary link UI.
- Search Posts by title; after selecting a Post, optionally search its
  headings/blocks.
- Shows target title and block context in the popover.
- Warns on deleted target Post/block; never silently retargets.

### `PlaceReferenceMark`

**Stored data**

```ts
{ type: 'placeReference', attrs: { placeId } }
```

**Editor UI**

- Appears after selecting text or inserting an inline chip.
- Search Places by name and show coordinates as disambiguation.
- Provide `Create place` only after basic Place editor exists.

### `FootnoteMark` and `FootnoteEntry`

**Stored data**

```ts
{ type: 'footnoteReference', attrs: { footnoteId } }
// document.footnotes[]: { id, text, url?, anchorBlockId, position }
```

**Editor UI**

- Selecting text and clicking Footnote opens a popover.
- Search/select existing notes in this Post or create a note.
- Edit note text and URL in the same popover.
- `Move note here` changes `anchorBlockId`; `Keep at current location` creates
  an additional reference without moving it.
- The public renderer inserts entries below their anchor block.

## Cross-cutting validation and testing

- Round-trip test: legacy JSON → new node → saved JSON → public renderer.
- Snapshot test for each block's public rendering.
- Keyboard tests for selection, popover close, remove, duplicate, and nested
  layout navigation.
- Test malformed legacy props and missing relationship targets.
- Test narrow viewport, reduced motion, and no-network preview behaviour.

## Recommended build order

1. `BlockFrame`, fallback, and shared inspector.
2. `CodeBlockNode`, `QuoteBlockNode`, `NoticeBlockNode`.
3. `InternalLinkMark`, `PlaceReferenceMark`, and footnotes.
4. `CarouselBlockNode` and `EmbedBlockNode`.
5. `LayoutBlockNode` and `ComponentPreviewBlockNode`.
