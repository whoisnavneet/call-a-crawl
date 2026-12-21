from html import escape

# Route, analyzer key, heading, purpose, input, example, interpretation
tools = [
    ('meta-tag-checker', 'Metadata', 'Meta tag checker',
     'Check a page title, meta description, canonical URL, robots directives, H1 headings and missing image alt attributes in pasted HTML.',
     'Copy the HTML from View Page Source. Include the head and body to check both metadata and headings.',
     '<title>Trail maps</title>\n<meta name="description" content="Find walking routes by distance.">\n<link rel="canonical" href="https://example.org/maps/">\n<h1>Walking routes</h1>\n<img src="trail.jpg">',
     'The sample has a title, a description and one H1. The image has no alt attribute, so the missing count is one. Check whether each image needs descriptive text or an empty alt attribute for decoration. Compare the canonical with the URL you intend to share. This check reads the pasted markup without running scripts.'),
    ('robots-txt-checker', 'Robots', 'Robots.txt checker',
     'Review user-agent groups, Allow and Disallow lines and sitemap references from your robots.txt file.',
     'Open /robots.txt at the root of the exact host you want to check. Paste the complete file, including all user-agent groups.',
     'User-agent: *\nDisallow: /drafts/\nAllow: /drafts/public/\nSitemap: https://example.org/sitemap.xml',
     'The sample lists a restriction on drafts and a more specific exception for the public folder. Use the original file to check which rules belong to each agent. The output groups lines by directive and does not simulate a crawler or confirm indexing.'),
    ('xml-sitemap-checker', 'Sitemap', 'XML sitemap checker',
     'Count location entries in an XML sitemap or sitemap index, find repeated URLs and spot XML parsing errors.',
     'Paste the XML source, including the opening and closing tags. For a compressed sitemap, decompress the file first.',
     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://example.org/maps/</loc></url>\n  <url><loc>https://example.org/maps/</loc></url>\n</urlset>',
     'The example has two locations and one duplicate. Keep one entry for each preferred URL. In a sitemap index, the locations usually point to child sitemaps. Check each child separately. The tool counts loc elements and exact repeats without fetching URLs or validating the full sitemap schema.'),
    ('http-header-checker', 'Headers', 'HTTP header checker',
     'Inspect HTTP status lines and response headers, review indexing directives and identify missing security headers.',
     'In your browser’s Network panel, select the document request and copy its response headers. Remove cookies and private values before pasting.',
     'HTTP/2 200\nContent-Type: text/html\nX-Robots-Tag: noindex\nX-Content-Type-Options: nosniff',
     'This example returns a successful status while the X-Robots-Tag asks crawlers to exclude the page from search results. If the page should be public, check where the directive is set. The security list checks header presence only. Repeated header names retain their last value.'),
    ('redirect-checker', 'Redirects', 'Redirect chain checker',
     'Trace HTTP status codes and Location headers in a pasted redirect log to find extra hops or unexpected destinations.',
     'Copy the response headers for each hop in order. You can collect a sample with curl -IL https://example.org/ in a terminal.',
     'HTTP/1.1 301 Moved Permanently\nLocation: https://example.org/maps/\n\nHTTP/2 200',
     'The sample has one permanent redirect followed by a successful response. Check whether the destination matches the intended canonical URL. Repeated destinations may indicate a loop. Update internal links to point directly to the final page where possible. This tool reads your trace without following links.'),
]

def directory(exclude=None):
    items = ''.join(f'<li><a href="/tools/{slug}/">{title}</a> — {desc}</li>'
                    for slug, _, title, desc, *_ in tools if slug != exclude)
    heading = 'Related SEO tools' if exclude else 'Choose a check'
    return f'<section><h2>{heading}</h2><ul>{items}</ul></section>'

def render_tools(page):
    for slug, key, title, desc, hint, example, reading in tools:
        body = f'''<section class="panel" data-analyzer="{key}">
<h2 id="tooltitle">Check your input</h2><p id="hint">{hint}</p>
<label for="source">Source input</label><textarea id="source" rows="7"></textarea>
<div class="row"><button id="run" class="primary">Analyze</button><button id="sample">Try example</button><button id="clear">Clear</button></div>
<pre id="result" role="status" hidden></pre><p>Your input stays in this browser tab.</p></section>
<h2>Example input</h2><pre id="example">{escape(example)}</pre>
<h2>How to read the result</h2><p>{reading}</p>
<p><a href="/crawler/">Crawl a website</a> to review multiple pages or <a href="/docs/">read the SEO audit guide</a>.</p>
{directory(slug)}'''
        page('tools/'+slug, title, desc, body, 'app')
