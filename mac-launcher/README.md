# Solmi Wiki Launcher

A small native macOS app for this workspace. It has buttons for starting `back`,
`dashboard`, and `front`, plus a production Vercel deployment for `front`.

Run `./build-mac-app.sh` to create `dist/Solmi Wiki Launcher.app`.

The app runs commands with a login `zsh` shell, so Node version managers configured
in your normal shell profile are available. Development servers run only while the
launcher remains open; use each button again to stop one.
