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
    ver='0.9.3-beta.1'
    repo='https://github.com/whoisnavneet/call-a-crawl'
    release=repo+'/releases/tag/v'+ver
    assets=repo+'/releases/download/v'+ver+'/'
    guide=repo+'/blob/v'+ver+'/crawler/MCP.md'
    beta='<a href="/download/#beta">Get the beta</a>'
    docs='<a href="/docs/#beta-mcp">MCP and file transfer guide</a>'
    change('', 'Windows · Linux · macOS</p>', 'Windows · Linux · macOS</p><p><a href="/download/#beta">Try the MCP and file transfer beta →</a></p>')
    editions=[('Windows x64','Windows-x64-Standalone'),('Linux x64','Linux-x64-Standalone'),('Linux ARM64','Linux-arm64-Standalone'),('macOS Apple silicon','macOS-arm64-Standalone'),('macOS Intel','macOS-x64-Standalone'),('Standard · bring your own Node.js','Standard')]
    links=''.join(f'<li><a href="{assets}Call-a-Crawl-{ver}-{suffix}.zip">{name} ↓</a></li>' for name,suffix in editions)
    change('download','Version 0.9.2 for Windows, Linux and macOS. Standalone includes Node.js. Standard requires Node.js 22.13 or later.</p>','Stable v0.9.2 for Windows, Linux and macOS. Standalone includes Node.js. Standard requires Node.js 22.13 or later. <a href="#beta">Looking for the beta?</a></p>')
    change('download','<div class="resource-links">',f'''<section id="beta" class="panel"><small class="eyebrow">Testing release · 21 December 2026</small>
<h2>Call-a-Crawl v{ver}</h2><p>Connect a local MCP client, save discovered files or copy them to PostgreSQL or MySQL. Choose a standalone ZIP for your system, or use Standard with Node.js 22.13+.</p>
<ul>{links}</ul><p><a href="{assets}SHA256SUMS.txt">SHA-256 checksums</a> · <a href="{release}">Release notes</a></p>
<p><strong>Keep stable installed.</strong> Extract the beta to a separate folder and use a test database. MySQL and MariaDB still need live validation. <a href="/get-started/#beta-install">Install safely</a> · {docs}</p></section><div class="resource-links">''')
    change('docs','<h3>6. MCP and private deployment</h3><p>v0.9.2 ships REST and CLI, not a native MCP transport or tool registry. A separate MCP adapter could map selected operations to REST; do not configure an MCP client directly against port 3001.', '<h3>6. MCP and private deployment</h3><p>Stable v0.9.2 supports REST and CLI. Native MCP is available in the <a href="#beta-mcp">testing build</a>. Port 3001 serves REST only.')
    change('docs','<div class="manual">','<p><a href="#beta-mcp">Beta guide · Connect MCP and transfer files ↓</a></p><div class="manual">')
    change('docs','</article>',f'''<section id="beta-mcp" class="panel"><small class="eyebrow">v{ver} · Technical guide</small><h2>Connect MCP and transfer files</h2>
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
<p>Restart your client. Ask it to list saved crawls and show the most recent audit. Six read-only tools are available by default.</p>
<ul><li><code>list_crawls</code>, <code>crawl_status</code>, <code>list_pages</code>, <code>list_links</code>, <code>audit_findings</code> and <code>list_assets</code> read results.</li>
<li>Add <code>--allow-origin https://example.org</code> for <code>start_crawl</code> and <code>stop_crawl</code>. Replace the example with an authorized HTTPS origin. Live jobs run one at a time in memory, default to 10 pages and stop at 50. Results expire on disconnect. The origin check covers the starting URL, not every redirect or browser request.</li>
<li>Add <code>--download-dir /absolute/folder</code> for <code>download_asset</code>. The directory must exist. Files are never overwritten.</li>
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
<p>Keep the API local. Confirm writes, protect credentials and review URLs for private parameters. <a href="{guide}">Full technical reference</a> · <a href="/troubleshooting/#beta-help">Troubleshoot transfers</a></p></section></article>''')
    change('features','Native MCP is not bundled in v0.9.2. An independently developed adapter could call the REST API.',f'Stable v0.9.2 supports REST and CLI. The beta adds local MCP with up to 11 tools for crawl analysis, session crawls and file transfers. {docs}.')
    lead('features',f'<p><strong>In beta</strong> · Download discovered assets, upload their bytes to a database or do both in one request. {beta} · <a href="/changelog/#upcoming">Upcoming features</a></p>')
    change('faq','No native MCP server ships in v0.9.2. A separate MCP adapter could call the REST API; it is not included or tested.','Yes, in v0.9.3-beta.1. Local stdio supports six read-only tools and five optional tools for session crawls and file transfers. Stable v0.9.2 supports REST and CLI.')
    lead('faq',f'<p>{beta} · {docs}</p>')
    change('compare','No built-in MCP server in v0.9.2.','Native MCP is available separately in the <a href="/download/#beta">beta</a>.')
    change('compare','Ideas include an MCP server, AI-assisted','Native MCP is in beta. Ideas include AI-assisted')
    change('compare','<h2>Where performance could improve</h2>','<h2>Where performance could improve</h2><p><a href="/changelog/#upcoming">View the current roadmap and beta status</a></p>')
    change('changelog','<h2>0.9.2</h2>',f'''<section id="beta"><small class="eyebrow">21 December 2026 · Prerelease</small><h2>v{ver} · MCP and file transfers</h2>
<p>Connect a local AI client over stdio. Inspect saved crawls, run optional session crawls and transfer discovered files from the desktop, REST API or MCP. Database uploads are opt-in. {beta} · {docs}</p></section>
<section id="upcoming"><h2>Upcoming features</h2><p>Native MCP is in testing. Stable v0.9.3 has no release date. Seven additional roadmap items remain planned.</p>
<ul><li>SEO audit dashboards with issue drill-downs</li><li>Historical crawl comparisons with trends</li><li>AI-assisted SEO recommendations</li><li>Competitor website analysis</li><li>Scheduled audit history and change notifications</li><li>White-label PDF reports</li><li>Google Search Console integration</li></ul>
<p>Existing audits, comparisons, schedules and PDF exports remain available. The stable release requires all eight roadmap items to be implemented, enabled, documented and tested. <a href="{repo}/issues/2">Follow the development roadmap</a></p></section><h2>0.9.2 · Stable</h2>''')
    lead('get-started',f'<section id="beta-install"><h2>Testing the beta?</h2><p>{beta} and extract it into a new directory. Back up your database. Close the stable app before starting the beta to free port 3001. Use the included start script with a fresh data directory. For Standard, install Node.js 22.13+ and run <code>npm ci --omit=dev</code> first. Confirm the beta version in the startup banner. To switch back, close it and launch your original installation. {docs}.</p></section>')
    lead('privacy','<h2>Optional beta file transfers</h2><p>The desktop app requests files again from their original hosts. If you approve a database upload, the configured server receives the file, full URL and metadata. URLs can contain sensitive parameters. Local settings and backups may contain credentials. Connected MCP clients can read crawl data and may send it to their model provider. Use trusted clients and test data.</p>')
    lead('troubleshooting',f'''<section id="beta-help"><h2>Beta troubleshooting</h2><p><strong>Missing tools?</strong> Check the startup version and absolute database path. Six tools are read-only. Additional tools need explicit flags and a client restart.</p><p><strong>Transfer failed?</strong> Confirm a direct HTTPS file of at most 25 MiB. For uploads, check the saved opt-in, TLS, table permissions and database packet limits. A TCP test only confirms reachability. Check each destination before retrying. {docs}.</p></section>''')
