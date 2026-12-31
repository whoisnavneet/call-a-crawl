# Call-a-Crawl by Webline Cloud • engineering audit

Baseline for dev/competitive-seo is c305f6feed77cf36d8ce98f6430e5a64f08978ea (beta.3). The stable desktop on main is a different line. PR #35 contributed 21 files to the beta, including authenticated extraction, viewport checks, axe-core, product variants, local grammar, segment profiles, traffic, similarity and reporting. Its draft status does not mean these features are absent from the tagged package. Keep the website, packaging, licensing and version outside this development work.

## Stage 1 • architecture and reuse

Reviewed both recursive repository trees, beta desktop sources, test and packaging paths, PR #35, and the separately built website. The CLI hosts Fastify and the vanilla desktop UI. The instance gateway provisions personal or account-scoped SQLite stores. The CLI and scheduler call CrawlManager. MCP opens an existing database read-only and uses isolated memory stores for live sessions. The browser dashboard polls the REST API. Do not share authentication state or reuse one account's DB across another account.

CrawlManager normalizes options, controls lifecycle and hands the durable queue to CrawlEngine. Limits are 10,000 pages, depth 50 and eight workers. The store tracks pending, active and done rows, resets active work on recovery and records network events. Stop and resume already exist. Authenticated jobs intentionally require an explicit restart. HTTP uses manual redirects. Playwright handles eligible fallbacks. The extraction pool isolates browser contexts. Cheerio feeds extraction, assets, metadata and readability. Readability mutates the document and must run last. CSS, regex, XPath, Open Graph, JSON-LD and product extraction have different scope across single-page and bulk workflows.

Store (node:sqlite, WAL) owns crawls, queue, pages with JSON data, links, assets, forms, audit findings, logs, schedules, settings and optional segment profiles. Existing queue and link indexes support incremental reads. GraphDataService handles PageRank, hierarchy, orphan candidates, broken links and exports. The auditor stores URL, rule, severity, confidence, evidence and recommendation. Research, insights and segments provide search, histories, structured diffs, clustering and grouped analytics. Exporters already provide CSV, JSON, spreadsheets and bundles. Report uses printable HTML and Playwright PDF. Extend these paths. Preserve the route names and previous field meanings.

## Gaps and incremental plan

1. Replace eager page listing on the normal query path with SQLite pagination, preserve search semantics, aggregate severity counts in SQL and avoid loading complete HTML in audit and graph passes. Measure on identical disk-backed data before and after.
2. Preserve sitemap membership across resume. Validate discovery limits and redirects. Add scope filters and list-only mode. Extend the existing HTTP response and HTML signals with index directives, hreflang, headings, schema, pagination and parameters. Validate internal link quality against recorded destinations. Never infer a broken outbound link from an unvisited URL.
3. Reuse comparisons for path-aligned staging checks, destination and structured-data changes, health and error trends. Provide evidence, verification and remediation in existing reports. Add named settings, saved views and keyboard controls in existing screens.
4. Run the existing unit and browser suites, integration fixtures, controlled performance and recovery tests. Compare file-level changes, verify data compatibility and document gaps. Keep release workflows off this branch.

Constraints include whole-graph memory, full result materialization for some downloads, lack of crawl-specific source provenance on older records, incomplete external coverage and no production authentication credentials for validation. A real remote check must stay within the operator's authorization. No new framework, database replacement or AI feature is proposed.
