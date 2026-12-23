# Local development

- `dashboard`: `npm run dev`
- `dashboard`: `npm run watch:public` to export saved dashboard data and rebuild Pagefind search
- `front`: `npm run dev`

The front end reads only the exported public data. It does not connect to the
Keystone GraphQL API.

# Publish

From `dashboard`, run `npm run publish`. It exports dashboard data, creates the
Vercel production build from `front`, and deploys that prebuilt output.
