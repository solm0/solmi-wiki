# Min3rd Launcher

A small native macOS app for this workspace. It has buttons for starting `back`,
`dashboard`, and `front`, plus a production Vercel deployment for `front`.

Run `./build-mac-app.sh` to create `dist/Min3rd Launcher.app`.

The build records the project directory as the app's default workspace, so it
can be opened from Finder without configuring a shell environment. Set the
`MIN3RD_WORKSPACE` environment variable to an absolute project path to override
that default when launching the app. For example:

```sh
MIN3RD_WORKSPACE="/path/to/solmi-wiki" "mac-launcher/dist/Min3rd Launcher.app/Contents/MacOS/Min3rd Launcher"
```

Finder-launched apps do not normally inherit variables from shell startup files.
If the project moves, rebuild the app or set the variable in the environment
that launches it. The selected workspace is used for both server commands and
the learning agent.

The app runs commands only when a button is pressed, using a login `zsh` shell so
Node version managers configured in your normal shell profile are available. Front
also starts the dashboard's public-data watcher, which requires the test database.
Development servers run only while the launcher remains open; use each button again
to stop one. Full data generation also requires Cloudinary credentials in front.

## Learning agent prototype

The Agent sidebar contains Generate, Annotations, and Threads. Start Ollama
and install a chat model before using the agent; use Reconnect to refresh the
installed model list. The agent reads `dashboard/.env.local` and, like the
dashboard, requires `DASHBOARD_DATABASE_MODE=test`. It creates
`LearningAnnotation`, `LearningThread`, and `LearningMessage` in that database
when first needed. Dashboard dependencies must be installed.
Generation defaults can be changed in `dashboard/scripts/learning-agent-config.ts`.

Use Continue with ChatGPT to connect an eligible ChatGPT plan, then choose an
available model in the picker. Authentication uses the official Sign in with
ChatGPT SDK and encrypted credentials backed by macOS Keychain. ChatGPT requests
send the selected post content to OpenAI; Ollama runs locally. ChatGPT plan
usage is subject to account limits. Before enabling the credit confirmation,
disable credit use for apps in ChatGPT Settings > Usage and check that automatic
credit purchases are disabled. The app cannot read or enforce those settings;
it never uses an API key or purchases credits. Compare models runs the same post
once per selected provider and warns if the post changes between runs. Different
providers can have different supported model parameters and outputs.

Generate builds a rolling overview of the whole post, compares question
candidates for relevance, collects related passages from all portions and
performs a final review. It can return no questions. Longer posts require more
model calls. Each run's elapsed time, prompts, responses and stage timings are
stored in the test database in `LearningGenerationRun`, including runs with no
questions or errors. The trace contains post text and can be viewed in the app.
Only exact, unambiguous quotes from the chosen block are saved. The model's
review and informal-language checks are fallible. Block paths refer to the converted dashboard document;
legacy block IDs are generated and may change on edits. Offsets count UTF-16
code units within the stored block text. Automatic re-anchoring and public
highlighting are not implemented yet.

Sources are not searched or verified in this prototype. Questions are ideas
for exploration, not verified corrections. Generation is manual; scheduling,
bulk follow-up updates, related-post links, and menu-bar notifications are not
implemented yet. Deleting an annotation also deletes its attached thread and
messages, after confirmation.
