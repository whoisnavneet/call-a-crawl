# Call-a-Crawl desktop upgrade review

Development branch `dev/competitive-seo` from [beta.3](https://github.com/whoisnavneet/call-a-crawl/commit/c305f6feed77cf36d8ce98f6430e5a64f08978ea). The [audit and plan](COMPETITIVE-AUDIT.md) preceded code changes. The independent beta.3 website rollout is complete. This desktop work remains unreleased. The beta.3 packages do not include these changes.

## Architecture and compatibility

The existing Node desktop CLI, personal and team gateway, Fastify routes, HTML/CSS/JavaScript dashboard, CrawlManager, HTTP crawler and Playwright fallback remain in place. Cheerio and Readability share a document. SQLite retains the queue, projects, links, settings and results. REST and MCP reuse the same comparison functions. The graph, catalog, report and export code stay in their existing modules. PR #35's site review, product, mobile, session, network and segment features are part of the baseline.

No dependencies, version, package lock, licenses, public downloads or deployment settings changed. No AI service was added. The only new table, `sitemap_entries(crawl_id,url)`, has a composite primary key. It is created if missing and cleared with its crawl. Existing projects have no historical sitemap provenance. Version 1 bundles accept an optional sitemapUrls list. New observations live in page JSON and named profiles in account-specific settings. Existing default detail responses retain full records. Only the desktop's optional table view omits page bodies.

Review found a dependency on an auditor module in the standalone upgrade path. Moving the explanation mapping into the store restored standalone operation. Other review fixes included a duplicate dashboard identifier, invalid default instance labels, cleanup after interrupted extraction and source URL handling in the results table. A generated PDF revealed an inherited hard-coded engine label. The report now reads the installed package version and identifies it as the report generator. Repeated tests covered these areas. The desktop workflow has read-only repository permissions, runs on this development branch and has no package or release step.

## Feature status

Each row applies to the scope named. “Fully implemented and tested” describes a passing, bounded capability. “Implemented but awaiting integration testing” identifies a working path still lacking the stated end-to-end check. “Partially implemented” describes a narrower capability. “Not implemented” describes an absent capability. Inherited functionality is identified separately from branch changes.

| Area and scope | Status | Evidence and limits |
|---|---|---|
| HTTP responses, internal broken links and source URLs, redirect chains and loop termination | Fully implemented and tested | Existing status and chain reports now stop cycles before requesting the same URL twice. Broken-link evidence includes anchor and destination. |
| External link auditing | Partially implemented | New exact-URL join against a selected completed project reports sources, errors and unknowns. It never crawls arbitrary third-party destinations. Responses may be stale. |
| Canonical validation and indexing signals | Partially implemented | Multiple, invalid, indirect and known non-indexable targets, combined robots meta and general X-Robots-Tag directives. Candidate is an estimate. No crawler-specific precedence model or search-engine index confirmation. |
| Robots and XML sitemaps | Partially implemented | Merged equal user-agent groups, syntax warnings, gzip, nested same-origin discovery, timeout, abort and size limits. Sitemap coverage, non-indexable entries and samples of omissions are recorded. No full XML schema validation. |
| Title, description and heading structure | Fully implemented and tested | Existing missing and length checks where available, repeated metadata and skipped heading levels. |
| Duplicate and thin content | Fully implemented and tested | Existing body hashes, short-page checks and similarity analysis. Duplicate examples capped at 20 with the total retained. Thresholds are heuristics. |
| Hreflang, JSON-LD validation, pagination, URL parameters | Partially implemented | Self, locale, duplicates, observed return links, JSON syntax, types and hash, broken or self pagination, repeated keys or four-plus keys. No complete rich-result eligibility, locale registry or paginated-series validation. |
| Images, alt text, HTTPS and mixed content | Partially implemented | Existing inventory, dimensions, perceptual grouping, mixed asset and empty alt rules. New HTTP page finding and incremental asset scan. Decorative empty alt still needs manual review. |
| Inbound and outbound links, click depth, link distribution, hierarchy and graph | Fully implemented and tested | Existing graph, PageRank, inspector, depth and cluster views now use smaller page records. Depth represents discovery and can include sitemap seeds. |
| Orphans, single inbound links, anchor quality and internal redirects | Partially implemented | Excludes self-links, retains listed seeds and identifies generic anchors and redirects. Depends on crawl scope. Only one stored anchor per source and destination pair. |
| Concurrency, memory use and large sites | Partially implemented | Existing worker pool retained. Faster document reuse, grouped counts, bounded listing, duplicate evidence and streamed exports. Original 10,000-page and eight-worker limits remain. |
| JavaScript rendering and Chromium lifecycle | Fully implemented and tested | Existing shell detection, fallback, pool and isolated contexts with additional cleanup and stop guards. Browser fixtures exercise extraction, authentication isolation and viewport checks. |
| Stop, restart, interruption recovery and background scheduling | Partially implemented | Existing durable queue and schedules. Successful extraction commits with queue completion. A forced Linux process stop and a stale-row fixture recovered all expected records. Multi-hour and hardware power-loss tests remain. |
| Depth, URL expressions, user agents, list mode and named profiles | Fully implemented and tested | Explicit start page, filtered seeds, RE2 expressions, zero-depth and list-only fixtures, profile save and restore, existing robots enforcement. |
| Request headers, cookies, session and authentication persistence | Partially implemented | HTTP Accept, Accept-Language and Cache-Control on the original origin. Existing personal HTTPS Basic and short-lived isolated form sessions. Authenticated jobs require a fresh start. No general secret storage. |
| CSS, regex, HTML, source search, Open Graph, JSON-LD, products, variants, reusable templates and bulk data | Fully implemented and tested | Existing selector and catalog components feed new named metadata and RE2 source rules. Structured data appears in custom fields. CSV and JSON round trips tested. |
| XPath | Partially implemented | Existing browser extraction supports XPath. No unrestricted XPath rule in the HTTP-only queue. |
| Previous/current URLs, titles, descriptions, canonical, body, indexability, destination swaps and structured data | Fully implemented and tested | Existing word diffs plus destination sets and schema fingerprints. Schema changes require two new observations. JSON ordering can affect a fingerprint. |
| Health trends and new, resolved or persistent findings | Fully implemented and tested | Same-start history uses the summary score. Issue identity is exact URL plus rule. Recently added rules can change the score without a site change. |
| Staging and production | Partially implemented | Optional start-origin mapping preserves path and query for page comparisons. Audit regressions use exact URLs. |
| Dashboard, projects, configuration, progress, tables, search, saved views and columns | Partially implemented | Existing progress, presets, scheduled jobs, filters, saved segments and project management. Added project naming, server-side pagination, cross-page search, column preferences and profile controls. No complete dashboard redesign. |
| Context actions, shortcuts, dark and light themes, resizing, feedback, help and autosave | Partially implemented | Existing themes and tooltips. New row actions, slash search, Enter to inspect, vertical resizing, field feedback and tab-scoped numeric limits. No full unsaved form recovery. |
| PDF, Excel, CSV, JSON, issue priority, technical summaries and guidance | Fully implemented and tested | Existing formats, bounded HTTP CSV/JSON/JSONL, priority ordering, URL, issue, impact, verification and remediation. Standard PDF and spreadsheet generation tested. |
| Client name, brief and standard templates, baseline report in HTML | Fully implemented and tested | Escaped text, 10 or 35 prioritized findings, and exact-URL issue counts. Export all rows for evidence. |
| Combined client, baseline and brief PDF through the desktop controls | Implemented but awaiting integration testing | Linux Chromium downloaded a customized brief PDF. A separate Linux text check verified the client name, 15 new findings, 10-item limit, verification text and fix. The last macOS rerun and visual pagination review remain. |
| Header negotiation, third-party destination evidence and saved settings against authenticated production sites | Implemented but awaiting integration testing | Used controlled fixtures and isolated personal sessions. No live customer credentials were provided. |
| Free-form layout editor, client logo library, background live third-party validation and persistent authenticated crawl replay | Not implemented | Remain outside this increment. Avoid storing credentials in profiles or replaying them from imports. |

## Operator notes

1. In Advanced Crawl Settings, choose depth and limits. A list-only crawl processes the start URL and accepted seeds. Include and exclude expressions match normalized URLs, excluding the explicit start URL from filtering. Exclusion wins. These control discovery, not redirect handling. Use the configured origin scope for redirects.
2. Name extraction fields and choose CSS text, attribute, HTML, Source RE2, JSON-LD, Open Graph or products. Source RE2 returns the first match up to 4,096 characters. Use short expressions. Save a profile for settings and rules. Profiles with the same name are replaced. Do not enter secrets. URLs, webhooks and authentication are omitted.
3. In Results Explorer press / to search or right-click a row. Select Columns to hide fields. The result count covers all pages. Drag the bottom edge to resize the table. Numeric limits can be restored in the same personal browser tab.
4. Select a completed baseline in the audit workspace. Use Compare pages and optionally Match staging paths. Use Check external links with a crawl of an authorized destination site. Unknown indicates that no HTTP status was recorded. Use the named report controls for client summaries. Client labels are passed as URL parameters, so avoid confidential text.
5. After interruption, select the stopped project and resume. Start authenticated crawls afresh. Preserve the original database and use the existing verified upgrade path for a test copy before beta qualification.

## Testing and integration

The untouched beta.3 baseline passed 40 tests. The branch adds 18 automated cases and extends the existing Chromium suite. The local Linux run with Node 24, TEST_PDF enabled, passed 58 of 58 tests. Both browser suites exited successfully. All desktop JavaScript modules and inline scripts passed syntax checks. The two desktop pages had no duplicate static IDs.

The [three-platform run](https://github.com/whoisnavneet/call-a-crawl/actions/runs/52936716398) at aa4a7ec passed on Windows, macOS and Ubuntu. Each ran 58 tests with zero failures or skips, the SEO browser fixtures and the personal/team desktop flow. This exercises the application from source with Node 22. It does not certify platform-native installers or bundled runtimes. The [follow-up run](https://github.com/whoisnavneet/call-a-crawl/actions/runs/52937076369) at cbe955d adds the report generator label fix and a combined PDF download test. Ubuntu and Windows passed all 58 cases with zero skips and both browser scripts. GitHub had not allocated the macOS runner at the review cutoff. Check the linked job before considering that final PDF change verified on macOS.

The Linux job fetched the public project beta page with scope restricted to one page plus robots policy. The response was HTTP 200 and contained beta.3 content. Its 320 extracted words and zero recorded findings apply to that page only. No customer authentication, traffic submission or unrestricted third-party crawl was used.

A separate Linux recovery check launched a child process with an isolated disk database, four workers and 1,000 listed synthetic pages. After 76 completed pages and with fetches outstanding, the child was terminated with SIGKILL. A fresh manager detected interruption. Resume finished 1,000 successful pages with 1,000 distinct asset sources, zero pending items and a passing SQLite integrity check. This one-off check used temporary data and did not modify any personal projects.

## Measurements

Local Linux, Node 24.24, four crawler workers, zero deliberate jitter, fresh temporary disk-backed SQLite databases. The baseline was c305f6f. The three paired runs were made at 2a22155 before the later download, extraction and report changes. Each pair ran the baseline first. Use the same scripts in both source trees. Values are medians across processes, using ten query timings per process for the listing benchmark. Peak RSS is the process high-water mark, including setup. CPU for the query benchmark covers ten reads.

| Measure | beta.3 | Development |
|---|---:|---:|
| 10,000 stored pages, retrieve 50 at offset 5,000, status 2xx | 435.79 ms | 16.87 ms |
| Ten reads, combined user and system CPU | 6.97 s | 0.228 s |
| Listing benchmark peak RSS | 577.5 MiB | 49.9 MiB |
| 2,000 synthetic HTML pages, full queue and audit | 7.93 s | 7.53 s |
| Synthetic pages per second | 252.2 | 265.6 |
| Crawl CPU | 9.77 s | 9.01 s |
| Crawl peak RSS | 266.9 MiB | 244.2 MiB |

The tree fixtures returned 2,000 successful pages, 1,999 links and no pending work each time. The branch also identified 1,999 single-inlink pages as informational. Crawl elapsed ranges were 6.88–10.81 s and 5.36–8.01 s respectively. Their overlap makes the size of the throughput gain uncertain. Network latency, throttling and Chromium are absent from these numbers. They are unsuitable for predicting live site speed.

At aa4a7ec the same tree expanded to 10,000 pages and depth 14 completed in 32.42 s, with 9,999 links, 36.53 CPU seconds, 330.7 MiB peak RSS, 19,999 findings and no pending rows or logged errors. This is a scale test. A multi-hour soak remains outstanding.

Run from crawler with Node 22 or 24 and Playwright Chromium installed. Use `npm test` with TEST_PDF set to 1, `node test/seo-browser.mjs`, `node ../.github/desktop-ui.mjs` with a fresh RUNNER_TEMP directory, `node test/page-benchmark.mjs` and `node test/site-benchmark.mjs`. The optional `node test/owned-site.mjs` requests the project beta page with robots enabled and link expansion disabled.

## Review scope

| Files | Focus |
|---|---|
| crawler/dist/core/engine.js, manager.js, fetchers.js, url.js | Existing worker lifecycle, header scoping, stop guards, redirect cycles and durable completion |
| crawler/dist/core/robots.js, sitemap.js | User-agent matching, discovery boundaries, gzip, malformed inputs and cancellation |
| crawler/dist/core/extract.js, schema.js, auditor.js, graph.js | Shared DOM order, actionable evidence, duplicate samples, link and orphan semantics |
| crawler/dist/core/store.js, research.js | SQLite parameters, score compatibility, pagination, comparison identity, standalone upgrade |
| crawler/dist/core/exporters.js, report.js | Stream batches, legacy formats, version 1 bundle imports, HTML escaping, report labeling and PDF |
| crawler/dist/instance.js, mcp.js, server.js | First-run labels, optional comparison flags, per-store profiles and response compatibility |
| crawler/public/index.html | Existing navigation, paged explorer, keyboard and pointer actions, reports and configuration |
| crawler/test/competitive.test.js, seo-browser.mjs, owned-site.mjs, page-benchmark.mjs, site-benchmark.mjs | Fixtures, integration, bounded public check and performance reproducibility |
| .github/desktop-ui.mjs, .github/workflows/competitive-checks.yml | Setup diagnostics and three-platform development checks |
| crawler/docs/COMPETITIVE-AUDIT.md, COMPETITIVE-REVIEW.md | Architecture, plan, feature coverage, measurements and residual risk |

## Remaining work before another beta

- Test representative multilingual, JavaScript-heavy and authenticated sites with permission. Validate locale-specific robots semantics, schema field constraints, ambiguous canonicals, asset alternatives and URL pagination with SEO reviewers.
- Run multi-hour workloads, repeated forced restarts on each platform, browser process monitoring and large graph, workbook and bundle stress cases. Search still parses candidate JSON rows. Comparisons keep URL sets and the graph retains edges. Full Excel, Markdown and bundle generation can materialize complete crawls. Streamed downloads of a changing project are best taken after completion.
- Validate explicit customer-approved authentication and header scenarios, PDF typography and long URL wrapping, independent dependency and security review, native fresh installs and upgrades using backed-up legacy projects on all target architectures. No redistribution or new packages were created for this work.
- Resolve the remaining partial features before claiming parity. Keep production merge, version assignment, signing, release and deployment separate from this branch.
