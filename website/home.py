from guide import screens
from html import escape
from search_tools import tools

def homepage(checker, report):
    views = [
        ('graph', 'Link map', 'See how pages connect and where links break.'),
        ('audit', 'SEO report', 'Review each finding alongside the URL that needs attention.'),
        ('inventory', 'Assets', 'Find images with missing alt text and the pages that use them.'),
    ]
    previews = ''
    for key, label, description in views:
        width, height, alt = screens[key]
        loading = 'fetchpriority="high"' if key == 'graph' else 'loading="lazy"'
        previews += f'''<figure id="preview-{key}" class="product-view">
<button type="button" class="shot-open" aria-label="Enlarge {label}">
<img src="/screens/{key}.webp" alt="{escape(alt)}" width="{width}" height="{height}" {loading}></button>
<figcaption>{description}</figcaption></figure>'''
    controls = ''.join(f'<button type="button" aria-controls="preview-{key}" aria-pressed="{str(key=="graph").lower()}">{label}</button>' for key,label,_ in views)
    links = ''.join(f'<li><a href="/tools/{slug}/">{label}</a></li>' for slug,_,label,*_ in tools)
    return f'''<section class="pitch">
<div class="pitch-copy">
<p class="product-type">Free SEO checker &amp; website crawler</p>
<h1>Audit up to <em>10,000 pages</em> on your desktop.</h1>
<p class="promise">Find broken links, missing titles and duplicate pages. See exactly which URLs need work, then run the crawl again to check your fixes.</p>
<div class="actions"><a class="button install" href="/download/">Download free desktop app ↓</a>
<a href="#online">Try it online</a></div>
<p class="platforms">Windows · Linux · macOS</p>
<small>v0.9.2 · Free for personal and commercial use</small>
<p><a href="/beta/">Testing release · See what’s new in beta.3 →</a></p>
</div>
<div class="showcase">
<div class="view-switch" role="group" aria-label="Desktop screenshots" hidden>{controls}</div>
{previews}
</div></section>
<section class="start-path"><h2>What do you need to check?</h2><div><a href="/crawler/"><strong>Broken links</strong>Scan 25 pages online →</a><a href="/tools/meta-tag-checker/"><strong>Titles and metadata</strong>Check a saved HTML sample →</a><a href="/crawl-planner/"><strong>A larger website</strong>Estimate desktop crawl time →</a></div></section>
<section class="field-test" aria-label="IsItFree crawl results">
<div><small>Desktop case study</small><h2>IsItFree.webline.cloud</h2></div>
<div><strong>2,000</strong><small>pages crawled</small></div>
<div><strong>5m 42s</strong><small>total crawl time</small></div>
<a href="/case-study/">See the findings →</a>
</section>
<section id="online" class="try-online">
<div><h2>Start with one URL</h2><p>Check titles, headings, links and indexing rules on one page, or follow internal links across up to 25 pages.</p>
<p><button type="button" id="run-example" hidden>Open the IsItFree sample report →</button></p>
<a href="/crawler/">Open the online website crawler</a></div>
{checker}</section>
{report}
<section class="desktop" id="desktop-next">
<div><h2>Keep your crawl history on your machine.</h2>
<p>Run a crawl whenever you need one, without a daily quota. Compare results over time and share the findings as a spreadsheet or PDF.</p>
<a href="/features/">Explore desktop features →</a></div>
<dl class="features"><dt>Large sites</dt><dd>Choose a 500-page or 2,000-page preset, or set your own limit.</dd>
<dt>JavaScript sites</dt><dd>Use optional Chromium rendering to inspect pages that load content after the initial HTML.</dd>
<dt>Automation</dt><dd>Schedule recurring crawls or use the local REST API, CLI and webhooks. <a href="/download/#beta">Try the MCP and file transfer beta →</a></dd></dl>
</section>
<div class="install-strip"><div><h2>Download Call-a-Crawl</h2><a href="/get-started/">Installation guide</a> · <a href="/upgrade/">Upgrading an existing copy?</a></div><a class="button install" href="/download/">Get the free desktop app ↓</a></div>
<div class="home-more"><section><h2>Before you scan</h2>
<details><summary>How many pages can I check?</summary><p>Analyze SEO checks one page. Crawl Website follows links on the same HTTPS origin up to 25 pages. A live scan uses one of five shared starts per day. Saved reports and pasted HTML are free of quota limits.</p></details>
<details><summary>Can I check a site that uses JavaScript?</summary><p>The online checker reads the original HTML. Use the <a href="/get-started/">desktop app with Chromium</a> for rendered pages.</p></details>
<details><summary>Does pasted HTML leave my browser?</summary><p>No. Pasted HTML is analyzed locally. URL scans require a separate request to the online service.</p></details>
<p><a href="/faq/">More questions</a> · <a href="/compare/">Compare with Screaming Frog and Firecrawl</a></p></section>
<section><h2>Free SEO tools</h2><ul>{links}</ul></section></div>'''
