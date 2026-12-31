"""Render the testing channel separately from stable release metadata."""
import re

def publish_beta(root):
    def change(slug,old,new):
        p=root/slug/'index.html'
        s=p.read_text()
        assert old in s,(slug,old)
        p.write_text(s.replace(old,new))
    def lead(slug,body):
        s=(root/slug/'index.html').read_text()
        lead=re.search('<p class="lead">.*?</p>',s)[0]
        change(slug,lead,lead+body)
    ver='0.9.3-beta.3'
    repo='https://github.com/whoisnavneet/call-a-crawl'
    release=repo+'/releases/tag/v'+ver
    assets=repo+'/releases/download/v'+ver+'/'
    guide=repo+'/blob/v'+ver+'/crawler/MCP.md'
    beta='<a href="/download/#beta">Get the beta</a>'
    docs='<a href="/docs/#beta-mcp">Beta setup and extraction guide</a>'
    editions=[('Windows x64','Windows-x64-Standalone'),('Linux x64','Linux-x64-Standalone'),('Linux ARM64','Linux-arm64-Standalone'),('macOS Apple silicon','macOS-arm64-Standalone'),('macOS Intel','macOS-x64-Standalone'),('Standard · bring your own Node.js','Standard')]
    links=''.join(f'<li><a href="{assets}Call-a-Crawl-{ver}-{suffix}.zip">{name} ↓</a></li>' for name,suffix in editions)
    change('download','Version 0.9.2 for Windows, Linux and macOS. Standalone includes Node.js. Standard requires Node.js 22.13 or later.</p>','Stable v0.9.2 for Windows, Linux and macOS. Standalone includes Node.js. Standard requires Node.js 22.13 or later. <a href="#beta">Looking for the beta?</a></p>')
    change('download','<div class="resource-links">',f'''<section id="beta" class="panel"><small class="eyebrow">Testing release · 31 December 2026</small>
<h2>Call-a-Crawl v{ver}</h2><p>Check a page at four screen sizes, inspect product variants and find similar pages across a crawl. <a href="/beta/">See all ten additions in beta.3</a> or <a href="/beta/audit-guide/">run a test audit</a>.</p><p>Standalone includes Node.js. Choose Standard if you already have Node.js 22.13 or later. Screenshots and rendered extraction require Playwright Chromium.</p>
<ul>{links}</ul><p><a href="{assets}SHA256SUMS.txt">SHA-256 checksums</a> · <a href="{release}">Release notes</a></p>
<p><strong>Keep stable installed.</strong> Extract the beta to a separate folder and use a test database. MySQL and MariaDB still need live validation. <a href="/get-started/#beta-install">Install safely</a> · {docs}</p></section><div class="resource-links">''')
    change('docs','<h3>6. MCP and private deployment</h3><p>v0.9.2 ships REST and CLI, not a native MCP transport or tool registry. A separate MCP adapter could map selected operations to REST; do not configure an MCP client directly against port 3001.', '<h3>6. MCP and private deployment</h3><p>Stable v0.9.2 supports REST and CLI. Native MCP is available in the <a href="#beta-mcp">testing build</a>. Port 3001 serves REST only.')
    change('docs','<!--beta-mcp-->',f'''<section id="beta-mcp" class="panel"><small class="eyebrow">v{ver} · Technical guide</small><h2>Use the testing release</h2>
<p>For v{ver}, use the <a href="/upgrade/">upgrade helper</a> on a backup or start with a new workspace. Choose Personal for one user or Team for separate accounts and crawl histories.</p>
<h3>Try the beta.3 checks</h3>
<p>Follow the <a href="/beta/audit-guide/">audit walkthrough</a> to inspect viewport overflow, review accessibility findings and compare a saved segment across runs. Read the <a href="/beta/#limits">integration limits</a> before enabling login sessions or Google reporting.</p>
<h3>Extract a page</h3>
<p>In Advanced Tools, choose your output formats. Select Direct, then HTML to request Markdown first. For structured fields, supply a JSON schema with CSS selectors. Add an ISO country code for local phone numbers. Enable image metadata or visual grouping to fetch image files. Review close matches before removing duplicates.</p>
<pre><code>POST /api/scrape
{{
  "url": "https://example.org/",
  "formats": [
    {{"type":"markdown","sourcePreference":["markdown-direct","html-conversion"]}},
    {{"type":"phoneNumbers","defaultCountry":"IN"}},
    {{"type":"images","enrich":["dimensions","file"],"dedupe":"visual"}},
    {{"type":"json","schema":{{"type":"object","properties":{{
      "heading":{{"type":"string","selector":"h1"}}
    }}}}}}
  ]
}}</code></pre>
<h3>Search and compare crawls</h3>
<p>In Results Explorer, open Advanced search &amp; bulk screenshots. Match a title or URL with RE2 regex, combine HTTP status, word count and depth filters, or exclude matches. In SEO audit, choose Show trends for up to 30 runs of the same starting URL. Choose a baseline and View diff to inspect edits. The segments CSV can feed a Data Studio report.</p>
<h3>Capture pages and files</h3>
<p>Choose Download all assets (ZIP) next to Export Report for unique files across a crawl. A separate screenshot ZIP covers up to 50 successful public pages per batch. Check manifest.json for skipped pages. Use Advanced Tools for a single viewport, full page, CSS element or clipped rectangle. Temporary preview links expire when the app restarts or the selected time elapses, and may be evicted sooner.</p>
<p>Install Chromium with <code>npx playwright install chromium</code> for browser features. Only capture pages you have permission to access. <a href="{repo}/blob/v{ver}/crawler/README.md">See API options, limits and examples</a>.</p>
<h2>Connect MCP and transfer files</h2>
<p>{beta} and extract it separately. Use a test crawl on a site you control. To inspect a running desktop crawl, point the MCP client at its SQLite file. The client starts a separate process over standard input and output.</p>
<h3>1. Connect a local MCP client</h3><p>For Standard, run <code>npm ci --omit=dev</code> first. Replace the example paths with absolute paths. For Standalone, use the included <code>bin/node</code> or <code>bin/node.exe</code> as the command.</p>
<pre><code>{{
  "mcpServers": {{
    "call-a-crawl": {{
      "command": "node",
      "args": [
        "/path/to/dist/cli.js", "mcp",
        "--db", "/path/to/data/webcrawler.db"
      ]
    }}
  }}
}}</code></pre>
<p>Restart your client. Ask it to list saved crawls and show the most recent audit. Fourteen read-only tools are available by default.</p>
<ul><li><code>list_crawls</code>, <code>crawl_status</code>, <code>list_pages</code>, <code>list_links</code>, <code>audit_findings</code>, <code>list_assets</code>, <code>crawl_segments</code>, <code>search_pages</code>, <code>crawl_history</code>, <code>compare_crawls</code>, <code>segment_profiles</code>, <code>crawl_dashboard</code>, <code>crawl_traffic</code> and <code>crawl_clusters</code> read results.</li>
<li>Add <code>--allow-origin https://example.org</code> for <code>scrape_page</code>, <code>start_crawl</code> and <code>stop_crawl</code>. Replace the example with an authorized HTTPS origin. Live jobs run one at a time in memory, default to 10 pages and stop at 50. Results expire on disconnect. The origin check covers the starting URL, not every redirect or browser request.</li>
<li>Add <code>--allow-browser</code> with an authorized HTTPS origin to enable screenshots, mobile checks, XPath and network capture. MCP browser requests stay on the selected origin. Redirects and third-party resources are blocked.</li>
<li>Add <code>--download-dir /absolute/folder</code> for <code>download_asset</code> and <code>download_all_assets</code>. Combine it with browser access for <code>capture_screenshots</code>. The directory must exist. Files are never overwritten.</li>
<li>Enable manual uploads in the desktop database settings and add <code>--allow-db-upload</code> for <code>upload_asset</code>. Use both flags to enable <code>download_and_upload_asset</code>. File tools require an allowed origin.</li></ul>
<h3>2. Choose a file destination</h3><p>In Assets, choose Download, Upload to database or Download + upload. Click the row action. Files are fetched again from direct public HTTPS links over IPv4 on port 443, up to 25 MiB each. Redirects, HTML and authenticated downloads are unsupported.</p>
<p>For a database copy, save a PostgreSQL or MySQL/MariaDB connection with verified TLS for remote hosts. Use a dedicated test account with create and insert permissions, plus update for MySQL. The default table <code>cac_asset_files</code> stores binary contents, full URL, filename, IDs, byte count, timestamp and SHA-256. Identical bytes for the same asset and crawl are stored once.</p>
<h3>3. Transfer via the local REST API</h3>
<p>Start the desktop app. Get the numeric file ID from <code>GET /api/crawls/:id/assets</code>. Replace CRAWL_ID and 42 in this shell example.</p>
<pre><code>curl --fail -D transfer.headers &#92;
  -H 'X-Call-a-Crawl: download' &#92;
  -H 'Content-Type: application/json' &#92;
  -d '{{"action":"both"}}' &#92;
  http://127.0.0.1:3001/api/crawls/CRAWL_ID/assets/42/transfer &#92;
  -o asset-42.bin</code></pre>
<p>Use <code>download</code> for a file, <code>upload</code> for a JSON receipt or <code>both</code> for a file and the <code>X-Asset-Upload</code> header. Check for <code>saved</code> before assuming the database write succeeded. For MCP, pass <code>{{"crawlId":"CRAWL_ID","assetId":42}}</code> and check <code>download.ok</code> and <code>upload.ok</code> independently.</p>
<p>Keep the API local. Confirm writes, protect credentials and review URLs for private parameters. <a href="{guide}">Full technical reference</a> · <a href="#beta-help">Troubleshoot transfers</a></p></section>''')
    change('features','Native MCP is not bundled in v0.9.2. An independently developed adapter could call the REST API.',f'Stable v0.9.2 supports REST and CLI. The beta adds local MCP with fourteen read-only tools and optional actions for crawl analysis, session crawls and file transfers. {docs}.')
    lead('features',f'<p><strong><a href="/beta/">New in beta.3</a></strong> · Inspect product variants and design tokens, compare layouts and review automated accessibility findings.</p><p><strong>Also in beta</strong> · Compare crawl history, download all assets as a ZIP, inspect images and export screenshots. Copy individual files to a database if needed. {beta} · <a href="/changelog/#upcoming">Upcoming features</a></p>')
    lead('faq',f'<p>{beta} · {docs}</p>')
    change('compare','No built-in MCP server in v0.9.2.','Native MCP is available separately in the <a href="/download/#beta">beta</a>.')
    change('compare','Ideas include an MCP server, AI-assisted','Native MCP is in beta. Ideas include rule-based')
    change('compare','<h2>Where performance could improve</h2>','<h2>Where performance could improve</h2><p><a href="/changelog/#upcoming">View the current roadmap and beta status</a></p>')
    change('changelog','<h2>0.9.2</h2>',f'''<section id="beta"><small class="eyebrow">31 December 2026 · Prerelease</small><h2>v{ver} · Saved filters, accessibility and page comparisons</h2>
<p>Save segment filters and compare up to 12 completed crawls. Inspect slow requests, similar pages, design tokens, product variants, viewport layouts and automated accessibility findings. Optional tools support form sessions, LanguageTool and Google Sheets refresh. <a href="/beta/">Read the beta.3 release guide</a>.</p><h3>30 December 2026 · v0.9.3-beta.2</h3><p>Added regex search, screenshot batches, direct Markdown, structured JSON and browser extraction over MCP. {beta} · {docs}</p></section>
<section id="upcoming"><h2>Upcoming features</h2><p>Native MCP, the SEO dashboard and historical comparisons are in beta testing. Stable v0.9.3 has no release date.</p>
<ul><li>Competitor website analysis</li><li>Scheduled audit history and change notifications</li><li>White-label PDF reports</li><li>Google Search Console integration</li></ul>
<p>Existing audits, comparisons, schedules and PDF exports remain available. Testing, documentation and upgrade checks continue before the next stable release. <a href="{repo}/issues/2">Follow the development roadmap</a></p></section><h2>0.9.2 · Stable</h2>''')
    block=f'<section id="beta-install"><h2>Testing the beta?</h2><p>{beta} and extract it into a new directory. Back up your database. Close the stable app before starting the beta to free port 3001. Use the included start script with a fresh data directory. For Standard, install Node.js 22.13+ and run <code>npm ci --omit=dev</code> first. Confirm v{ver} in the startup banner. To bring across a workspace, follow the <a href="/upgrade/">upgrade workflow</a>. To switch back, close it and launch your original installation. {docs}.</p></section>'
    lead('get-started',block)
    change('docs','<!--beta-install-->',block.replace('/docs/#','#'))
    lead('privacy','<h2>Optional beta integrations</h2><p>The sign-in helper saves a private browser session on your device. Delete the file when finished. LanguageTool receives page text on localhost when enabled. The separate Google Sheets helper sends aggregate crawl metrics to the spreadsheet you choose. <a href="/beta/#limits">Review the limits</a>.</p><h2>Optional beta file transfers</h2><p>The desktop app requests files again from their original hosts. If you approve a database upload, the configured server receives the file, full URL and metadata. URLs can contain sensitive parameters. Local settings and backups may contain credentials. Connected MCP clients can read crawl data and may send it to their model provider. Use trusted clients and test data.</p>')
    block=f'''<section id="beta-help"><h2>Beta troubleshooting</h2><p><strong>Checks missing?</strong> Verify the beta.3 version. Install Chromium for design tokens, viewport and WCAG checks. For grammar, check your local LanguageTool server. <a href="/beta/audit-guide/#optional">Check optional integrations</a>.</p><p><strong>Missing tools?</strong> Check the startup version and absolute database path. Fourteen tools are read-only. Additional tools need explicit flags and a client restart.</p><p><strong>Transfer failed?</strong> Confirm a direct HTTPS file of at most 25 MiB. For uploads, check the saved opt-in, TLS, table permissions and database packet limits. A TCP test only confirms reachability. Check each destination before retrying. {docs}.</p></section>'''
    lead('troubleshooting',block)
    change('docs','<!--beta-help-->',block.replace('/docs/#','#'))



def beta_pages(page):
    page('beta', 'What’s new in v0.9.3-beta.3',
         'Try four screen sizes, review accessibility findings and compare saved groups of pages across crawls.',
         '''<div class="panel"><small class="eyebrow">Testing release · 31 December 2026</small>
<h2>Choose a build</h2><p>Use beta.3 in a separate folder with a copy of your database. For everyday work, keep stable v0.9.2 installed.</p>
<div class="actions"><a class="button" href="/download/#beta">Download beta.3</a> <a href="/beta/audit-guide/">Run a test audit →</a></div>
<p>Windows x64 · Linux x64 and ARM64 · macOS Intel and Apple silicon · Standard for Node.js 22.13+</p></div>
<h2>Inspect a page</h2>
<div class="grid">
<section class="panel"><h3>Mobile layouts</h3><p>Compare a compact phone, a larger phone, landscape and tablet widths. Spot horizontal scrolling, small text and hard-to-tap controls.</p></section>
<section class="panel"><h3>Accessibility</h3><p>Review automated WCAG findings from axe-core, including affected elements. Keep the manual review list for keyboard and assistive technology testing.</p></section>
<section class="panel"><h3>Design tokens</h3><p>Find the colours, fonts, spacing and corner radii used by visible elements. Compare sample buttons and headings with your design system.</p></section>
<section class="panel"><h3>Product variants</h3><p>Inspect linked JSON-LD products, sizes, colours, prices and availability. Check that each offer belongs to the intended variant.</p></section>
</div>
<h2>Investigate a crawl</h2>
<ul><li><strong>Saved segments.</strong> Combine URL patterns, text, depth and HTTP status. Reuse filters for CSV exports and trends across 12 completed runs.</li>
<li><strong>Network filters.</strong> Find the slowest matching requests by hostname, method, resource type, status, MIME type, time and size.</li>
<li><strong>Similar content.</strong> Compare groups of consecutive words to flag pages for review. A high score can come from a shared template.</li></ul>
<h2 id="limits">Three optional integrations</h2>
<p>Start with test data. Login isolation was checked on a local test site. LanguageTool and Google Sheets were tested with simulated responses.</p>
<ul><li><strong>Form sessions.</strong> Sign in locally for individual approved HTTPS pages. The session is limited to one hour and is not inherited by background crawls.</li>
<li><strong>Spelling and grammar.</strong> Connect a local LanguageTool server. The built-in copy checks still work without it.</li>
<li><strong>Google Data Studio.</strong> The separate Sheets helper can refresh aggregate metrics every 15 minutes while running. It requires your own Google setup.</li></ul>
<p><a href="/beta/audit-guide/#optional">Set up optional tools</a> · <a href="/docs/#beta-mcp">Connect MCP</a> · <a href="/license/">Community License</a> · <a href="/changelog/">Changelog</a></p>''')

    page('beta/audit-guide', 'Run a beta.3 test audit',
         'Check one page first, then compare a group of pages across repeat crawls using the desktop app or REST API.',
         '''<p><a href="/beta/">Beta.3 overview</a> · <a href="/download/#beta">Downloads and checksums</a></p>
<h2>1. Start with a separate workspace</h2>
<p>Verify your download against SHA256SUMS.txt. Extract it into a new folder. Use a fresh database or follow the <a href="/upgrade/">backup and upgrade guide</a>. Install Chromium with <code>npx playwright install chromium</code> from the application directory for browser checks.</p>
<h2>2. Check one page at four widths</h2>
<p>Open Page Extractor, enter a page you control and choose Mobile usability. Select the four profiles under Mobile checks. Add WCAG checks and Design tokens, then choose Extract Page. The equivalent local request uses <code>POST /api/scrape</code>.</p>
<pre><code>{
  "url": "https://example.org/",
  "formats": [
    "designSystem", "wcag",
    {"type": "mobile", "devices": [
      "compact", "phone", "landscape", "tablet"
    ]}
  ]
}</code></pre>
<p>Look for <code>overflowPixels</code> above zero. A table may fit at 768 pixels and overflow at 320. Recheck the affected page in a real browser after changing its CSS. Viewport emulation cannot reproduce every device.</p>
<h2>3. Save a group of pages</h2>
<p>Run a crawl, open SEO audit and expand Segments &amp; Data Studio export. For a shop, enter <code>/products/</code> as the URL pattern, choose <code>2xx</code> for status and save the profile as Shop. Adjust the path to match your site. Export a CSV, then run a second crawl with the same start URL and settings.</p>
<p>Open the 12-run dashboard and select the saved profile. For a full error count, clear the 2xx filter first. Use the network filters to investigate large or slow requests. Compare 200 pages to identify similar text. Results apply to the selected window, so change the offset for the next group.</p>
<h2 id="optional">4. Test optional integrations separately</h2>
<p><strong>Form login.</strong> Use a dedicated test account in personal mode. Set the allowed origin and page list following the <a href="https://github.com/whoisnavneet/call-a-crawl/blob/v0.9.3-beta.3/crawler/README.md">desktop configuration guide</a>. Protect the session file like a password. Delete it and revoke the session after testing.</p>
<p><strong>Grammar.</strong> Start LanguageTool on <code>127.0.0.1:8081</code> and launch the crawler with <code>CAC_LANGUAGETOOL=1</code>. Select Local LanguageTool. Review the suggested corrections before editing copy.</p>
<p><strong>Google reporting.</strong> Use a dedicated empty tab. Preview the metrics locally with <code>--preview</code> before enabling <code>--once</code> or <code>--watch</code>. Each refresh replaces cells A1:F13. Google controls report caching separately.</p>
<p><a href="/docs/#beta-help">Troubleshooting</a> · <a href="/contact/">Report a problem</a></p>''')
