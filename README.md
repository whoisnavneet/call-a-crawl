# Call-a-Crawl by Webline Cloud

Created by [Navneet Kumar (whoisnavneet.com)](https://whoisnavneet.com/)

[Website](https://crawl.webline.cloud/) · [Download 0.9.2](https://github.com/whoisnavneet/call-a-crawl/releases/tag/v0.9.2) · [Installation](crawler/docs/INSTALL.md) · [License](crawler/LICENSE.txt)

The desktop crawler uses local SQLite and runs independently on port 3001. Free for personal and commercial use. The [Community License v1.0](LICENSE) allows internal modifications, team deployments and paid audit reports. Redistribution, rebranding the app and hosting it for others require written permission. [Licensing guide](https://crawl.webline.cloud/license/) · [End-user terms](crawler/EULA.md) · [Brand use](crawler/TRADEMARK.md) · [Dependency notices](crawler/THIRD-PARTY-NOTICES.txt). Existing downloads keep their bundled licenses.

## How to use Call-a-Crawl

[Quick start](https://crawl.webline.cloud/docs/#start) · [Installation](https://crawl.webline.cloud/docs/#installation) · [Troubleshooting](https://crawl.webline.cloud/docs/#troubleshooting) · [Upgrade and recovery](https://crawl.webline.cloud/docs/#upgrade) · [FAQ](https://crawl.webline.cloud/docs/#faq)

1. Download the Standalone ZIP for your platform, verify its checksum and extract it. Launch the included start script and open the local dashboard at http://127.0.0.1:3001.
2. Enter a site you have permission to crawl. Start with ten pages, keep robots rules enabled and inspect the results before increasing the limit.
3. Review failed URLs and SEO findings. Export a report or save a .wcrawl bundle to compare after making changes.

### Use with an AI assistant

Open [SKILL.md](.github/skills/call-a-crawl/SKILL.md) for the agent workflow. In a compatible repository client, try “Use call-a-crawl to summarize my latest saved audit and list three fixes with evidence.” The skill includes CLI examples. It does not install software or grant access to data.

Stable v0.9.2 includes the [REST API and CLI](https://crawl.webline.cloud/docs/#api). For native MCP and file transfers use the [separate beta guide](https://crawl.webline.cloud/docs/#beta-mcp).

## Project resources

[Support](SUPPORT.md) · [Report a vulnerability privately](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Release checklist](COMPLIANCE.md)

## Development

Use Node 22.13 or later. From crawler run npm ci and npm test. Install Chromium with npx playwright install chromium and set TEST_PDF=1 for PDF testing.

From website run python pages.py to generate the pages, then node --test test.mjs secure-egress/fetch.test.mjs and node browser.mjs. The browser test uses the local crawler project's Playwright installation. Run node build.mjs for the single-module Direct Upload entry point at ../worker.mjs. Upload public assets, _headers and _redirects, with that entry point as _worker.js and route /api/* to it.

Apply website/schema.sql to D1, bind DB, set the Turnstile secret as TURNSTILE_SECRET and configure the public site key in config.js. Enable global_fetch_strictly_public for same-zone requests. Keep PUBLIC_SCAN_ENABLED unset except on tested Cloudflare deployments. Global fetch at the Cloudflare edge is part of the security boundary. Never expose the public scanner through local development servers. The Node secure-egress prototype is separate from Pages.

Five verified scan starts per UTC day are shared across SEO and crawl modes. Each continuation consumes a single-use D1 digest. No target HTML is saved. Restricted robots directives can conservatively exclude additional pages. Online crawling does not execute JavaScript or follow redirects.
