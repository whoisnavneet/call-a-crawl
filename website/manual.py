"""Compose the handbook using the same sources as the standalone help pages."""
from guide import guide
from sections import installation, troubleshooting
from site_content import API_GUIDE, FAQ_BODY
from upgrade import upgrade
from search_tools import directory

groups = [
    ('Get started', [('start','Quick start'),('installation','Installation'),('standard','Standard ZIP'),('beta-install','Install the beta')]),
    ('Get help', [('troubleshooting','Troubleshooting'),('beta-help','Beta troubleshooting')]),
    ('Crawl and audit', [('online','Online SEO reports'),('crawl','Desktop crawls'),('audit','SEO findings'),('links','Internal links'),('inspect','Assets and requests'),('extract','Page extraction'),('export','Export reports'),('workspace','Schedules and comparisons'),('settings','Data and settings')]),
    ('Developers', [('api','REST API and CLI'),('beta-mcp','MCP and transfers · Beta')]),
    ('Maintenance', [('upgrade','Upgrade'),('rollback','Rollback'),('faq','FAQ'),('tools','Browser tools')])
]

def handbook(release, online):
    menu = ''.join('<div><strong>'+group+'</strong>'+''.join(
        f'<a href="#{key}">{label}</a>' for key,label in entries)+'</div>' for group,entries in groups)
    html = f'''<div class="manual" id="handbook">
<aside aria-label="Documentation navigation">
<div class="doc-lookup" hidden><label for="doc-query">Search the docs</label>
<input type="search" id="doc-query" placeholder="Try SQLite or PDF" autocomplete="off">
<small id="doc-count" role="status"></small><div id="doc-results"></div></div>
<details id="doc-menu" open><summary>Contents</summary>{menu}</details></aside>
<div id="chapters">
<section id="start"><small class="eyebrow">Stable · v0.9.2</small><h2>Quick start</h2>
<div class="row"><a class="button" href="#troubleshooting">Troubleshooting</a><a href="#installation">Installation</a><a href="#upgrade">Upgrade</a></div>
<p>For one public page, open the <a href="/">online SEO checker</a>. For a larger site or saved crawl history, start with the desktop app.</p>
<ol><li><a href="/download/">Download the standalone ZIP</a> for your computer. Verify it and extract the entire folder.</li>
<li>Open PowerShell in the extracted folder and run <code>.&#92;start.cmd</code> on Windows. On Linux or macOS, run <code>sh start.sh</code> in Terminal.</li>
<li>Open <code>http://127.0.0.1:3001</code>. Start with five pages on a site you manage, then <a href="#audit">review the findings</a>.</li></ol>
</section>
<section id="installation"><small class="eyebrow">Get started</small><h2>Installation</h2>
<p>Standalone includes Node.js. If you already have Node.js 22.13 or later and npm, you can use the <a href="#standard">Standard ZIP</a>.</p>
{installation(release)}</section>
<!--beta-install-->
<section id="troubleshooting"><h2>Troubleshooting</h2>
<p>Search by error code or symptom, then open a result for steps to try. For issues with the beta, see <a href="#beta-help">MCP and file transfers</a>.</p>{troubleshooting()}</section>
<!--beta-help-->
{guide(online)}
{API_GUIDE}
<!--beta-mcp-->
<section id="upgrade"><h2>Upgrade and recovery</h2>
<p>Keep the old installation until you have verified the new one. <a href="/upgrade/">Open the standalone upgrade checklist</a>.</p>{upgrade}</section>
<section id="faq"><h2>Frequently asked questions</h2>{FAQ_BODY}</section>
<div id="tools">{directory()}</div>
<p><a href="#start">Back to quick start ↑</a> · <a href="/case-study/">Read the crawl case study</a> · <a href="/changelog/">Release history</a></p>
</div></div>'''
    return (html.replace('href="/get-started/"','href="#installation"')
            .replace('href="/troubleshooting/"','href="#troubleshooting"')
            .replace('href="/docs/#','href="#').replace('href="/docs/"','href="#start"'))
