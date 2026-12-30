# Call-a-Crawl website audit and test record

30 December 2026 · Baseline f024437 · Scope covers the public website and its online checks. Desktop releases are unchanged.

## Findings and changes

The site serves owners checking a page, SEO teams comparing repeat audits and developers extracting data locally. A free, quota-limited online check leads into a free desktop download. The important conversion is a successful first audit. A download click alone cannot establish installation or success.

The original 23 sitemap pages contained 91 static buttons, three data forms and 29 FAQ answers. The baseline generated link check found no broken internal paths. The main barriers were choosing between online and desktop, finding answers outside Docs, interpreting credit versus URL limits and locating a next step after a check. An older MCP question and Firecrawl pricing needed correction.

The shared navigation now includes Alternatives, FAQ and a keyboard-accessible search dialog. The footer keeps direct email and adds support. Search loads its 145-entry index on demand. The homepage offers task-based routes alongside the existing scanner, download and release channels. The single FAQ URL groups 113 questions into 12 subjects with shareable fragments. The short documentation FAQ remains for setup context. Filters and search do not generate extra indexed pages.

## Intent map and page inventory

Each row gives the primary visitor need and the relevant conversion or test. All paths are relative to https://crawl.webline.cloud.

| URL | Search intent and next action |
|---|---|
| / | Free SEO checker. Analyze one page or start a crawl |
| /crawler/ | Free website crawler online. Inspect pages, filter issues, start over |
| /tools/ | Browser SEO utilities. Switch inputs and inspect JSON |
| /tools/meta-tag-checker/ | Validate meta tags. Paste HTML and inspect missing attributes |
| /tools/robots-txt-checker/ | Review disallow rules in pasted text |
| /tools/xml-sitemap-checker/ | Detect duplicate sitemap URLs |
| /tools/http-header-checker/ | Inspect X-Robots-Tag and response headers |
| /tools/redirect-checker/ | Trace HTTP statuses from supplied responses |
| /first-crawl/ | Choose a seed and confirm a repair |
| /seo-audit-guide/ | Prioritize crawl coverage, errors and indexing checks |
| /migration-checklist/ | Compare old URLs and destinations after a move |
| /extraction-guide/ | Choose extraction formats and verify output |
| /crawl-planner/ | Estimate time from pilot throughput and run frequency |
| /features/ | Evaluate desktop capabilities and enlarge screenshots |
| /compare/ | Compare features, pricing and benchmark methodology |
| /alternatives/ | Filter four options by budget and workload |
| /screaming-frog-alternative/ | Evaluate a 1,200-URL desktop crawl |
| /firecrawl-alternative/ | Test a local extraction migration |
| /case-study/ | Review observed crawl results and raw evidence |
| /download/ | Choose a stable or testing package and inspect checksums |
| /get-started/ | Select platform-specific installation instructions |
| /docs/ | Search setup, REST, CLI, MCP and operational guidance |
| /upgrade/ | Plan backup, migration and rollback |
| /troubleshooting/ | Look up errors and fixes |
| /faq/ | Search and sort answers, follow a related question or tool |
| /status/ | Check online availability and shared capacity |
| /contact/ | Prepare an inquiry or review for manual email delivery |
| /privacy/ | Understand data processing and contact options |
| /terms/ | Check permitted use before scanning |
| /about/ | Identify the project and publisher |
| /changelog/ | Check version changes |
| /sitemap/ | Discover all other canonical pages |

The custom 404 is outside the index. Existing permanent redirects cover /get, /policies, /dpdp and /data-deletion. No new slug replaces an old one. The directory and all FAQ answers render in HTML, so pagination is unnecessary. Only search suggestions are capped at 30 with a refinement prompt.

## Competitor gaps and content priorities

- [SEO Spider](https://www.screamingfrog.co.uk/seo-spider/pricing/) combines a licence table with task tutorials and issue references. Match searches about moving beyond the free limit with a reproducible sample comparison. Include reasons to keep a paid workflow when integrations matter.
- [Firecrawl](https://www.firecrawl.dev/pricing) pairs plan and credit FAQs with [endpoint documentation](https://docs.firecrawl.dev/features/crawl). Explain who runs the browser and how to check output parity before replacing a managed API.
- [Ahrefs](https://ahrefs.com/webmaster-tools) emphasizes verified-site monitoring. Distinguish a hosted property audit from a one-off public check or local crawl. Do not convert monthly credits to a guaranteed URL count.

Prioritize existing online crawler and metadata pages for free-tool searches. Route audit questions to the checklist, first crawl, migration and troubleshooting. Route extraction questions to the format guide, Docs and API comparison. Route commercial searches to the comparison matrix, alternatives and download page. Keep these pages distinct. Review source pricing monthly and rerun the fixture checks with each release. Use Search Console landing page and query pairs over comparable 28-day periods to decide where examples or new supporting articles are warranted. Track aggregate download interest separately from completed requests. No ranking forecast.

## Technical review and QA

- Run python -B pages.py and node audit.mjs --check after installing crawler dependencies. The generated site has 32 unique canonical pages, 167 static buttons including repeated controls, five data forms and about 370 KB of HTML across the site. The static check covers linked paths, fragments, assets, titles, descriptions, H1s, image alt presence and parseable JSON-LD. Organization, WebSite, WebPage, breadcrumbs, applications, articles and the online service describe their respective pages. No FAQ rich result or review markup.
- The HTML directory and XML sitemap are generated together. Robots permits the pages and excludes API routes. Local search, native controls, existing WebP images, lazy loading on guides and a one-week screenshot cache limit repeat traffic. Search has a five-minute index cache. No new third-party tracking or external search provider.
- Chromium at 360 and 1366 px covered the sitemap and 404, horizontal overflow, uncaught page exceptions, navigation and selected interactions including scanner results, utilities, docs, zoom, signup/download, search, FAQ filters, comparison, estimate and draft encoding. Scanner responses, bot verification and download flows use fixtures. Tests cover representative actions, not all combinations of repeated controls.
- Seven Node tests passed including SQLite quota and replay, DNS safeguards, robots handling, verification, aggregate counters and email deduplication. Miniflare D1 and workerd exercised 25 crawl steps including one robots refusal, 24 page fetches, replay rejection and the single-page limit. No production records were written by these tests.
- All 26 distinct external HTTPS hrefs were checked. 21 returned HTTP 200 to automated HEAD checks. Five SEO Spider references refused automated HEAD with 403 and were independently opened for source review.
- The contact form validates locally and encodes the email draft. It has no new database or sender endpoint. Users send through their own email client. No testimonials were supplied. The case study is first-party evidence only.

Remaining validation includes real-device accessibility and browser diversity, live email delivery, human verification, external structured-data eligibility, field Core Web Vitals and post-deployment indexing. Confirm a GA4 property and consent plan before enabling analytics. No production signup or site scan is required for the automated suite.
