# Project conventions

- All `mac-launcher` user-facing copy, including alerts, statuses, and error
  messages, must be written in English.

# Dashboard conventions

- Keep `dashboard`'s `npm run export:front` responsible for refreshing all static data required by front, including photobook data and search indexes.

- All dashboard user-facing copy, including validation and API error messages
  surfaced in the UI, must be written in English.
- When building dashboard UI, first find visually or behaviorally similar existing
  controls. Extract shared behavior and styling into reusable components instead
  of creating near-duplicate controls. Match the existing control's interaction,
  dimensions, spacing, focus behavior, and hover states.
- Never change an input or control's border width between idle, hover, focus, or
  validation states. Keep its dimensions fixed and use color, outline, or
  box-shadow for state feedback so focus never causes layout shift.
- For dashboard Content custom components, validate fields inside a modal before
  it can save and show field errors there. For errors that cannot be resolved
  within the component, validate on Post save; then mark both the relevant block
  and the Content editor border as invalid. Do not show a block error before a
  Post save has failed.
- In dashboard schemas, `readOnly: true` means keep the field visible but
  non-editable. Relationship fields must use the same read-only presentation as
  Keywords: no search input, no removal controls, and the existing read-only
  treatment. Keep read-only fields after all editable fields in the form.
