# Call-a-Crawl by Webline Cloud 0.9.3-beta.2

Created by [Navneet Kumar](https://whoisnavneet.com/)

[Upgrade an existing installation](UPGRADE.md) before starting this copy.

## Download all assets
In **Workspace**, select a crawl and click **Download all assets (ZIP)** beside **Export Report** to fetch every distinct file URL recorded for the selected crawl across all pages. Filters and the individual file action do not affect the ZIP. Check manifest.json for skipped files. [REST and MCP instructions](MCP.md#download-all-assets).

## Native MCP
See [MCP setup and tools](MCP.md) for local read-only access and optional session crawls.

## First launch

Open the local dashboard and choose Personal or Team. Set the instance name, RAM budget and optional database connection. Team adds a private HTTPS hostname, an administrator and separate accounts with private scan histories. [Set up a team or run multiple instances](docs/TEAM.md).

## Standalone ZIP
Extract fully. Start with start.cmd on Windows or sh start.sh on Linux and macOS. Open http://127.0.0.1:3001. For optional rendering and PDF use the bundled bin/node (bin\node.exe on Windows) instead of node in the Chromium installation command below.

Supported platform: Windows, Linux and macOS (x64/ARM64 where supported by Node.js and Playwright).

## Standard ZIP installation
Extract the ZIP and open a terminal in the extracted directory.
Install Node.js 22.13+ with npm from https://nodejs.org/. Verify `node --version` and `npm --version`, then run `npm ci --omit=dev`.

```
node --version
node dist/cli.js serve
```
Open http://127.0.0.1:3001. Stop with Ctrl+C. No launcher is required.

## Configuration
Copy `config.env.example` to `config.env` and edit it. Start with:
```
node --env-file=config.env dist/cli.js serve
```
Keep HOST=127.0.0.1. Data is stored in ./data/webcrawler.db by default.

## Optional browser rendering
```
node node_modules/playwright/cli.js install chromium
```
Linux may require OS libraries: run the same command with `install-deps chromium` as an administrator on a supported distribution. Install Chromium as the application user. Internet is required for browser download.

## Tests and CLI
```
node --test test/release.test.js
node dist/cli.js help
```

## Server setup
See docs/SERVER.md, docs/TROUBLESHOOTING.md and deploy/. For system Node use the supplied system-node service variant and adjust the executable path to your installed Node. Never expose the unauthenticated engine directly to the public internet.

## Release limitations
Original TypeScript sources are unavailable; dist contains editable JavaScript. Browser binaries are not included. See LICENSE.txt for permitted use and third-party notices.

## Technical SEO dashboard

Open a crawl in Workspace and choose Technical Audit. The ring shows overall technical health out of 100 for the crawl. It stays blank while crawling or before pages are evaluated. It is not a prediction of search rankings.

The severity bars show shares of all findings, including a separate informational level. Select a bar to filter, then use category and search to narrow the results. “What to fix first” ranks up to five non-informational rules by highest severity, then distinct affected URLs. Selecting a rule replaces existing filters. Open a target URL for inspection or expand its evidence. Clear filters restores the list. CSV and Excel export all findings.

The local GET /api/crawls/:id/audit endpoint supports category, severity, issueId and search together. Filters apply to findings only. The summary always covers the entire crawl.
