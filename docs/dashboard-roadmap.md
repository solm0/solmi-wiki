# Local dashboard roadmap

## Safety boundary

1. Keep Keystone and the current production database operational.
2. Take a database backup and create a small test copy.
3. Develop and run the new dashboard against the test copy.
4. Validate conversion for every post, including warnings for ambiguous legacy
   links and unreferenced footnotes.
5. Only then run a reviewed, one-way production migration with a retained
   backup.

The test database is a safety sandbox, not a response to database size.

## Implementation phases

1. **Foundation:** dashboard shell, data-model documentation, legacy content
   reader, conversion diagnostics, and queryable data tables.
2. **Core authoring:** metadata, rich text, inline internal links,
   inline place references, and anchored footnotes.
3. **Publishing:** generate per-document static data and pages, then run the
   existing Vercel prebuilt deployment from the local machine.
4. **Legacy blocks:** add editable controls for preserved read-only nodes.
5. **Launcher:** package a small desktop app with Dashboard and Publish buttons
   and a streamed command log.

## Launcher behaviour

The launcher may execute only fixed project commands, such as `npm run dev` and
`npm run publish`; it is not a general terminal. It starts the local dashboard
when necessary, opens it in the default browser, streams stdout and stderr,
prevents two concurrent publishes, and offers cancellation.

## Current public-data connection

The front end reads dashboard-generated files in `front/public/data`; it does
not query Keystone. Run `npm run watch:public` in `dashboard` during local
development to regenerate public data and the Pagefind search index after
database changes. The publish command runs the same export before the Vercel
prebuilt build and deployment.

