# Call-a-Crawl by Webline Cloud 0.9.3-beta.2

Created by [Navneet Kumar](https://whoisnavneet.com/)

[Upgrade an existing installation](UPGRADE.md) before starting this copy.

## Extract a page

Open **Advanced Tools → Choose output formats**, enter an authorized public URL and select **Extract Page**. The default outputs are Markdown, metadata, main HTML, raw HTML and links. Additional results include diagnostics and a screenshot preview with a save link. Download JSON saves all chosen outputs. The output reflects the source page and may contain personal information. Only collect data you are authorized to use.

The REST endpoint accepts the same format names and optional objects. Omitting formats in REST returns Markdown and metadata. Send a nonempty list with each type at most once.

```json
{
  "url": "https://example.org/",
  "formats": [
    { "type": "markdown", "includeImages": false, "includeLinks": true },
    { "type": "links", "includeText": true },
    { "type": "images", "detailed": true },
    { "type": "parse", "rules": [
      { "name": "heading", "selector": "h1" },
      { "name": "canonical", "selector": "link[rel=canonical]", "type": "attribute", "attribute": "href" }
    ] },
    "metadata", "json", "emails", "phoneNumbers", "product", "branding", "accessibility", "proofread"
  ]
}
```

POST the JSON to `/api/scrape`. On success read `data`. Invalid formats and unsupported options return a failed request. These operations run locally without a model or provider account.

| Format | Output and limits |
| --- | --- |
| markdown, html | Main content by default. Set onlyMainContent to false for the full document. Treat HTML as untrusted. |
| rawHtml, rawBase64 | UTF-8 decoded HTTP HTML or the HTTP body after transport decoding. Raw requests over 4 MiB fail. Binary responses can use rawBase64 alone. Combining raw and rendered outputs may fetch twice. |
| metadata, json | Page metadata with social tags, or headings and embedded JSON-LD. |
| links, images | Resolved URLs. Request includeText for linksWithText, or detailed for imageDetails with alt, declared dimensions and source attributes. Extra image fetches require enrichment or visual grouping. |
| emails, phoneNumbers | Unique candidates from mailto, tel and page text. Include a calling code or set defaultCountry. The parser cannot verify deliverability or all CSS visibility rules. |
| parse | Up to 20 named CSS rules with text, html or attribute outputs in parsed. Missing values return an empty string and multiple matches return an array. |
| product | First JSON-LD Product or ProductGroup with its first offer and inline variants. Returns null if absent. Image URLs deduplicate unless dedupeImages is false. |
| branding | Page name, likely logo, favicon, theme color, inline hex colors and font declarations. External stylesheets are excluded. |
| accessibility | Static checks for alternative text, accessible names, heading sequence, language and page title. Follow up manually. |
| proofread | Flags adjacent repeated words and a small list of common English typos. Add a replacements object with lowercase keys to extend the list. Up to 100 suggestions. |

### Browser formats

Use the desktop app or REST with Playwright Chromium installed. The following options request a rendered page.

```json
{
  "url": "https://example.org/",
  "formats": [
    { "type": "screenshot", "fullPage": true, "format": "jpeg", "quality": 80, "settleAnimations": true },
    "mobile",
    { "type": "xpath", "expressions": ["//main/h1"] },
    { "type": "network", "urls": ["/catalog.json"] }
  ]
}
```

- **screenshot** returns a PNG or JPEG data URL. Choose a CSS selector or fullPage. Optional viewport width and height each accept 240–2560 pixels. Capture is limited to 16 megapixels, 16,000 pixels per side and 8 MiB. Save it locally. Optional local preview links are described below.
- **mobile** measures viewport metadata, horizontal overflow, small controls and small text at 390 × 844 unless overridden. These are review hints.
- **xpath** reads up to 100 nodes per expression with up to 1,024 characters per node.
- **network** watches up to ten exact, same-origin GET URLs without queries or fragments. Returns the first matching response per URL observed before extraction. Only uncompressed text, JSON or JavaScript with declared length up to 128 KiB can include a body. Private or no-store responses are skipped. Review captured content before sharing. Set waitForSelector or waitForMs for delayed data.

### Site checks and reporting

In **Advanced Crawl Settings → Seeds & Archive Bundle**, enable page review for accessibility and copy checks. Alternatively set `reviewPages` to true when posting to `/api/crawls` or using MCP start_crawl. Review suggestions in the SEO audit. New crawls group duplicate pages by normalized main text. Crawl comparisons also check stored Markdown for edits that keep the same title and word count.

Under **Technical SEO overview → Segments & Data Studio export**, group by directory, hostname, status, outcome or depth. Filter using literal text in URLs or Markdown. Preview the first 100 groups or export all rows. Use `GET /api/crawls/:id/segments?group=directory&search=shop&format=csv` or omit format for JSON. Upload the CSV as a Data Studio source and use segment as the dimension with pages, successful, httpErrors, words and totalMs as numeric metrics. Total time is the sum of recorded page durations.

### Authorized HTTPS Basic crawls

Personal mode only. Configure CAC_BASIC_ORIGIN as a bare HTTPS origin with no trailing slash and CAC_BASIC_AUTH as username and password separated by a colon. Supply the values through a protected process environment. Keep them out of shell history, URLs, requests, source control and shared machines. Use a dedicated read-only account. Restart with the environment removed to disable the profile.

Select **Use configured HTTPS Basic profile** or explicitly pass `useBasicAuth: true` to POST /api/crawls or an authorized MCP start_crawl. Only the configured origin is eligible. Credentials are held in memory for requests and excluded from stored settings. Private page contents can still be saved in crawl results and exports. Protect those files. Authenticated runs enforce robots rules and skip browser fallback, automatic sitemap discovery, retries, webhooks and resume. Form login and cookie import are unsupported.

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

## Advanced extraction and reports in beta.2

In **Advanced Tools → Choose output formats**, select a source and the outputs you need. Example POST /api/scrape body, also accepted by MCP scrape_page with an allowed origin.

```json
{
  "url":"https://example.org/",
  "formats":[
    {"type":"markdown","sourcePreference":["markdown-direct","html-conversion"]},
    "metadata",
    {"type":"phoneNumbers","defaultCountry":"IN"},
    {"type":"images","enrich":["dimensions","file","classification"],"dedupe":"visual"},
    {"type":"json","schema":{"type":"object","required":["title"],"properties":{
      "title":{"type":"string","selector":"h1"},
      "urls":{"type":"array","selector":"main a[href]","items":{"type":"string","attribute":"href","format":"uri"}}
    }}}
  ]
}
```

Direct Markdown requests text/markdown using the Accept header. The default is HTML conversion. Specify both sources to permit fallback. Filtering links or images requires conversion. A direct source plus DOM formats can require two requests. Check metadata.markdownSource.

The JSON Schema subset supports objects, properties, required keys, arrays with items, string, integer, number, boolean and URI strings. CSS selectors are relative to the parent. Use attribute to read an attribute. Without selectors, named fields use itemprop, name, ID or tag. Required mismatches fail explicitly. Limits are 64 fields, depth five, 500 elements per array and 2,000 values. Phone validation uses numbering plans, including national formats with a two-letter country code. It cannot confirm an active subscriber. See phoneDetails for country and type.

Image enrichment fetches up to 40 public HTTPS images (PNG, JPEG, GIF or WebP, first frame) with an 8 MiB per-file and 24 megapixel limit. Link-only extraction stays lightweight. File details include size, type and SHA-256. Classification uses dimensions. Visual matching compares small RGB thumbnails with similar aspect ratios. Inspect duplicateOf before discarding anything. Skipped files remain listed. MCP limits downloads to the authorized origin.

### Screenshots and resource limits

Use `{"type":"screenshot","clip":{"x":0,"y":0,"width":640,"height":400}}` for a rectangle. Choose one of clip, selector and fullPage. An optional top-level captureMinutes from 1 to 1440 returns a local capture.path in REST. This temporary URL uses the same workspace access as the app. The browser download itself does not expire. Restarting the app or exceeding 16 images or 32 MiB can evict previews earlier.

Under **Results Explorer → Advanced search & bulk screenshots**, select the first successful page and batch size. POST /api/crawls/:id/screenshots with the X-Call-a-Crawl header set to download and a JSON body such as `{"offset":0,"limit":25,"fullPage":true}`. Advance offset by limit for the next batch. Only successful public pages are revisited. Each page is restricted to its origin and redirects are blocked. Cross-origin assets may be missing. Each ZIP includes a manifest of capture results in batch order. Only use on authorized sites.

The extractor reuses Chromium in one workspace with new isolated contexts, up to two at once (one below a 2 GiB configured budget). Idle browsers close after 30 seconds. The budget check measures Node RSS. Browser memory is additional.

### Stored reports

Use **Results Explorer** for advanced searches and the **SEO audit** for history and comparisons. POST JSON under /api/crawls/:id/ with the following actions. The same arguments work with the MCP equivalents plus crawlId.

- search / search_pages — try `{"field":"title","pattern":"^product|shop","regex":true,"status":"2xx","minWords":100,"maxDepth":3}`. Combine field, caseSensitive, exclude, method, outcome, minDepth, maxDepth, minWords and maxWords. RE2 syntax excludes backreferences and lookaround. Use limit up to 50 and zero-based offset.
- history / crawl_history — send {} to view up to 30 runs for the exact start URL with pages, errors, word counts, average durations and audit issue totals.
- changes / compare_crawls — pass baseline with an older crawl ID and optional offset and limit. Add pageUrl for a word diff. Long or complex changes return excerpts around the first difference.

## Advanced audits on the development branch

The following options apply to source builds of this branch. They are absent from previously issued ZIPs. Run `npm ci` and `npx playwright install chromium` in the crawler directory. The desktop, REST and MCP use the same extraction engine. No AI provider is used.

### Page checks

Choose outputs under **Page Extractor → Choose output formats** or send this JSON to POST /api/scrape. Use a public site you have permission to test.

```json
{
  "url": "https://example.org/",
  "formats": ["branding", "designSystem", "product", "wcag",
    {"type":"mobile","devices":["compact","phone","landscape","tablet"]}]
}
```

- Pair branding with designSystem to see identity metadata alongside computed typography, colours, spacing, shadows, radii, component samples and selected root variables. Counts sample visible elements among the first 2,500 DOM nodes. The 20 most common values per property are returned.
- Product keeps the first result in product and lists up to 50 JSON-LD roots in products. The combined budget is 250 products and variants, with up to 50 images and offers each. ProductGroup, hasVariant, isVariantOf and local @id references are supported. Compare prices, availability, seller, identifiers, colours and sizes. Unmarked product selectors and cart state are outside this check.
- Mobile profiles resize a single Chromium page to 320×640, 390×844, 844×390 and 768×1024 CSS pixels. Review overflow, small text and targets. These checks share the same user agent and do not reproduce physical device hardware.
- WCAG checks use the local axe-core library (4.10.3, MPL-2.0, [source](https://github.com/dequelabs/axe-core/tree/v4.10.3), notices in node_modules/axe-core). They report top-document automated violations and manual review items for selected A/AA tags. Test keyboard navigation, assistive technology and embedded frames separately.
- For spelling and grammar, start a [local LanguageTool server](https://dev.languagetool.org/http-server) bound to loopback on port 8081, then start the crawler with CAC_LANGUAGETOOL=1. Select Local LanguageTool or include `{"type":"grammar","language":"en-US"}`. The default is auto. Up to 100,000 characters of page copy are checked in chunks, with up to 300 findings. Offsets refer to normalized text. The existing proofread option runs without a server. LanguageTool is optional and runs separately.

### Form sign-in for individual pages

Use a trusted site and a dedicated account with minimal permissions. Run the following from a desktop with a display. Replace the example addresses and path. Use a new file in a private directory outside the app and any synced folders. Restrict Windows access to your user account.

```sh
node dist/login.js https://example.org/login "$HOME/cac-private.json"
export CAC_FORM_STATE="$HOME/cac-private.json"
export CAC_FORM_ORIGIN=https://example.org
export CAC_FORM_URLS="https://example.org/orders https://example.org/profile"
npm start
```

Sign in directly in the temporary Chromium window, complete any MFA and return to the original site before typing SAVE in the terminal. The helper stores only matching cookies and local storage. The file grants access to your account. The crawler refuses files older than one hour and requires owner-only permissions on Unix. Delete the file and revoke the session after use. Expiry in the crawler does not revoke the site's cookies.

Select **Use approved form session** and a URL from the space-separated list. REST requires local personal mode, JSON, the X-CAC-Session header set to use and `{"url":"https://example.org/orders","useFormSession":true,"formats":["markdown"]}`. Only an approved HTTPS page can be navigated to. Same-origin GET and HEAD resources are permitted. Redirects, external resources, POST actions, stored previews, direct Markdown negotiation, raw sources, network bodies, image downloads and LanguageTool are unavailable in this mode. Forms relying on sessionStorage, external resources or write requests may not render. Inspect output privately. Never include it in public reports. Background crawls do not inherit this session.

### Saved filters, trends and comparisons

Open **SEO audit → Segments & Data Studio export**. Save a named profile before using its RE2 pattern, depth and status constraints. Choosing an existing name updates that profile after confirmation. Profiles belong to the workspace database. CSV and trend totals honor the selected profile. Similarity and traffic use their own filters.

| REST request | Input |
| --- | --- |
| GET /api/segment-profiles | Read profiles |
| POST /api/segment-profiles | `{"name":"Shop","group":"directory","urlPattern":"/products/","status":"2xx","minDepth":0,"maxDepth":4,"search":""}` |
| DELETE /api/segment-profiles/Shop | Remove one profile |
| GET /api/crawls/:id/segments?profile=Shop&format=csv | Filtered export |
| POST /api/crawls/:id/dashboard | `{"profile":"Shop"}` or {} for the most recent 12 completed crawls with the same start URL |
| POST /api/crawls/:id/traffic | `{"host":"example.org","type":"xhr","method":"GET","mime":"json","status":"2xx","minMs":300,"minBytes":100,"limit":50,"offset":0}` |
| POST /api/crawls/:id/clusters | `{"threshold":80,"limit":200,"offset":0}` |

Traffic reports omit queries and headers. Similarity compares sets of consecutive word triples against group representatives using Jaccard similarity. Thresholds range from 40 to 100 percent. Windows contain 2–500 successful pages in URL order. Only the first 12,000 characters and 502 words are sampled. Pages with fewer than five words are skipped. Separate windows do not compare with each other.

### Google Data Studio via Google Sheets

The desktop dashboard works offline. For Google reporting, use the separate helper on a trusted computer. Choose a dedicated empty tab with at least 13 rows and 6 columns. The helper **replaces A1:F13** on that tab, clearing obsolete values inside the range. It sends dates, page counts, successes, HTTP errors, word counts and mean times only. No page URLs, IDs or page text are uploaded.

1. Run `node dist/sheets.js DB_PATH CRAWL_ID SPREADSHEET_ID TAB_GID --preview` to check the figures locally. Optionally set CAC_SEGMENT to a saved profile name. Use a completed crawl ID. The seed selects subsequent runs automatically.
2. Enable the Google Sheets API in your Google project. Give the dedicated account edit access to only the target spreadsheet. Configure Google Application Default Credentials outside the app. Install the optional client in the source directory with `npm install --no-save --package-lock=false google-auth-library@10`. Reinstall after npm ci.
3. Change --preview to --once for one write or --watch for sequential refreshes every 15 minutes while the process is running. Stop with Ctrl+C. The browser and MCP cannot trigger a Google write.
4. Open the printed Google Data Studio setup link and authorize the Sheets connector. Save the default report. Use date as a date-time dimension, pages and successful as time series, httpErrors as a scorecard and meanMs as a trend. Google controls report cache freshness separately. Keep sharing private.
