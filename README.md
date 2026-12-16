# Hakan İSMAİL

Static GNOME/Adwaita-inspired portfolio and 28 local developer and system-administration utilities. Built with HTML, CSS and native JavaScript modules; no runtime npm dependencies or backend. Tool input stays in the browser. HTTPS or localhost is required for secure browser APIs.

## Usage

Use the main form for everyday operations; expand the advanced section for precise calculations, network set operations, permission expressions, timestamp units, JWT HMAC verification, RAID reservation, and systemd options. Paste or import UTF-8 text files locally. Copy or Save results; edits invalidate manual results. Ctrl/Command+K searches the catalog (or opens quick access on other pages), Ctrl/Command+Shift+K opens quick access anywhere, and Ctrl/Command+Enter runs the primary action. The star button saves only tool IDs as local favorites, shared by all interface languages. Tools opened from the catalog occupy a full-window workspace with a shared header and Back button. Catalog search, category filters and focus are retained. Non-sensitive tool inputs are kept in memory when switching tools; Hash, JWT, Random, URL and Header inputs are discarded on tool exit. Drafts are cleared on pagehide; ordinary text/JSON editors still retain in-document input while switching tools. Browser memory, extensions, clipboard and downloads are outside this guarantee. Drafts are never written to browser storage. On narrow screens, switch between Input and Result; the main action remains at the bottom. Direct tool URLs remain usable without the workspace. Small control transitions and toast notifications respect reduced-motion settings. Journal time filters offer localized presets, native date/time pickers and explicit manual expressions. Date/time picker values refer to the target system clock; the generated command keeps systemd syntax.

Important limits: JSON formatting and JSON Pointer preserve numeric lexemes and escape spelling. Sorting still uses ordinary JavaScript parsing (decimal rounding is possible); unsafe integers and duplicate members are rejected for sorting. A pointer to a duplicate member is rejected. JWT verification supports local HMAC keys only; it is not an authentication policy. Regex runs in a time-limited worker, with literal replacements. Infrastructure tools generate previews, not live network queries or machine changes. Review generated configurations before use; RAID estimates exclude controller and filesystem overhead. Cron previews support a fixed UTC offset or an IANA timezone; the latter skips nonexistent local times and includes repeated local times. This is a wall-clock preview, not a guarantee of a particular daemon’s DST policy. Tool data is not sent to a backend or persisted by the tools. Copying and saving intentionally place results outside the page.

## Languages and technical formats

All three interface languages (English, Türkçe, Deutsch) share the same 31 canonical URLs. The language menu defaults to Automatic, matching the first supported language in `navigator.languages` (English fallback). This is the browser's reported preference, not a direct OS query. Manual selection applies immediately without changing the URL, reloading or replacing forms. By default it lasts for the current tab (`sessionStorage`); enable **Remember language preference** to store only the language code in `localStorage`. Automatic clears both choices. If storage is blocked, the current page still switches languages and displays a warning. Old `/tr/` and `/de/` page URLs redirect to the common paths. No-JavaScript pages and static search metadata are English; there are no separately indexed language URLs.

All editable interface text is in `src/locales/en.json`, `tr.json` and `de.json`. The same semantic IDs (for example `common.copy` and `tools.journal.title`) must exist in every catalog. Edit a value, not its ID; use `l(id)` in static markup and `translateKey(id)` in browser UI code. The build validates keys, duplicates and interpolation placeholders, then emits a local JavaScript catalog in the content-addressed asset directory. No runtime JSON request or extra dependency is needed. Legacy English calculation errors/cron formatting callbacks are still understood by the compatibility boundary; the old catalog module names are compatibility exports for regression tests only. Protocol fields, code, commands, input values, examples and existing technical results are not translated. Live Cron previews and IPv4 display labels are re-rendered in the selected language without changing the calculation. Some completed textual calculation results stay in their original language until recalculated. Unknown browser diagnostics and some project metadata may remain English. Browser-native controls follow browser/OS settings.

The Text tool supports locale-aware case conversion, collation and word boundaries for 12 languages. It does not translate user text. Encoder produces JavaScript, Python, Rust and Go string literals; generated Rust/Go literals reject invalid Unicode scalar values. Color supports opaque OKLab/OKLCH within the sRGB gamut; out-of-gamut coordinates are rejected. Regex provides structured UTF-16 match offsets and captures as JSON, using the existing worker and output limits.

## Development

Node.js 22 recommended (20.19+ supported).

```sh
npm ci
npm test
npm run build
npm start
```

Open `http://localhost:4200/`. Set `PORT` to change the port.

## Deploy (Cloudflare Pages)

Connect `Hakanbaban53/Hakan-ISMAIL` to the existing Pages project. Set the repository root as the build root, `npm run build` as the build command and `dist` as the build output directory. Node.js 22 is recommended. No secrets, Rust toolchain or additional Worker are required to build the site.

The existing portfolio origin `portfolio-files.hakanismail.info` and the Edge Gateway for `hakanismail.info` can remain in place. Keep the separate Zarestia routes and origins unchanged. Preview the deployment before promoting it to production. Assets use a content-addressed directory to avoid mixing cached versions; keep HTML caching short. The build emits a sitemap, robots.txt and Pages `_headers` file. The hardened gateway is in `edge/worker.mjs` (deploy it separately as a Cloudflare Worker, not as a Pages build asset). It rejects write operations and only exposes allowed public metadata routes for Hakanbaban53 and Zarestia-Dev, including verified numeric repository IDs. Client credentials never reach GitHub. An optional Worker secret `GITHUB_TOKEN` may be a fine-grained PAT with no repository access and no repository or organization permissions. The exact RClone Manager roadmap GraphQL read query is accepted over POST at /api/github/graphql; other GraphQL operations and project IDs are rejected. It verifies organization, project number and public visibility, filters unpublished cards and private/internal repository items, and caches only the filtered public payload for 60 seconds. It uses the existing fine-grained GITHUB_TOKEN or, if additional Projects read access is necessary, a separate fine-grained GITHUB_PROJECTS_TOKEN with organization Projects read only, no repository access and no write permissions. OAuth is disabled until a complete secure implementation exists. Revoke any previously used broad-scope tokens, review GitHub audit/security logs and purge old gateway caches. Configure rate limiting for `/api/github/*` (optional Worker binding `GITHUB_RATE_LIMIT` or a dashboard rule). Localhost CORS is off unless `ALLOW_LOCAL_CORS=true`. Public anonymous GitHub requests have a lower quota. Keep static origins and the three route prefixes; verify all routes in a staging Worker before release. The apps share the same browser origin, so they must all be trusted; separate hostnames are preferable if they require isolation.

## Tests

`npm test` runs unit tests, the 4,542-case v5 regression corpus, generated-link checks and local HTTP integration. Run browser tests separately:

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
npm run test:browser
npm run test:github-browser
```

The browser suite uses a virtual secure HTTPS origin or `SITE_URL` for a running server. Set `CHROMIUM_PATH` to use an installed Chromium. `RENDER_LOCALES=en,tr,de npm run test:render` runs offline rendering checks using browser locale settings (not a replacement for full browser navigation/secure API tests). `npm run test:ux` runs focused offline workspace regressions. `LANGUAGE_ONLY=1` adds live language-switch checks for selected pages; `RENDER_ROUTES` and `RENDER_WIDTHS` can restrict the run. `WORKSPACE_OFFLINE=1 RENDER_ROUTES=/tools/ npm run test:render` additionally exercises workspace mounting and same-document history using fragment addresses in the offline harness. Full path navigation and secure APIs require the regular browser suite. Test screenshots are ignored by Git.

## Project data

`data/projects.json` is the curated repository snapshot. Curated descriptions reference a `descriptionKey` from the language catalogs; newly synchronized repository descriptions remain literal data. `npm run sync:github` updates it; `npm run sync:logo` retrieves reviewed project artwork. These commands are optional and network-dependent. The build itself never downloads anything. Home and Projects refresh the curated cards’ repository language and archive status from the same-origin gateway, keeping snapshot data on failure. New cards are added by snapshot sync. They may also load the listed official image fallbacks with no referrer; tool pages use local assets only and block network connections. The `rcman` image is not bundled unless retrieved from its official source. The GitHub metadata sync accepts an optional token only in the local build environment; it filters non-public repositories. Logo sync uses no token. Keep secrets out of the repository.

## Layout

- `src/assets/`: shared styling, scripts, worker, logo and portrait.
- `src/lib/`: browser-compatible utility functions and icons.
- `src/pages/`: tool definitions, markup and explicit localization rendering.
- `src/locales/`: semantic English, Turkish and German JSON catalogs.
- `data/`: project and logo metadata.
- `scripts/`: build, local preview and optional metadata synchronization.
- `tests/`: algorithm, fixture, build and browser tests.

MIT license; see `LICENSE`.
