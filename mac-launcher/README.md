# Min3rd Launcher

A small native macOS app for this workspace. It has buttons for starting `back`,
`dashboard`, and `front`, plus a production Vercel deployment for `front`.

Run `./build-mac-app.sh` to create `dist/Min3rd Launcher.app`.

The app runs commands only when a button is pressed, using a login `zsh` shell so
Node version managers configured in your normal shell profile are available. Front
also starts the dashboard's public-data watcher, which requires the test database.
Development servers run only while the launcher remains open; use each button again
to stop one. Full data generation also requires Cloudinary credentials in front.
