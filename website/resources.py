from html import escape as esc
from pathlib import Path
from site_content import FAQ_GROUPS
from guide import screens
import json,re

def questions():
    groups=[]
    for line in Path('questions.txt').read_text().splitlines():
        if line.startswith('#'):
            title, slug=line[1:].split('|')
            groups.append((title,slug,[]))
        elif line:
            groups[-1][2].append(tuple(line.split('|')))
    for (_,pairs),idx in zip(FAQ_GROUPS,[1,0,6,9,3]):
        groups[idx][2].extend(pairs)
    return groups

def destination(question, default):
    routes = [
        ('meta tags|alt text|page titles', 'tools/meta-tag-checker','Check page metadata'),
        ('sitemap','tools/xml-sitemap-checker','Validate an XML sitemap'),
        ('redirect chain','tools/redirect-checker','Inspect redirects'),
        ('robots.txt','tools/robots-txt-checker','Review robots rules'),
        ('estimate how long','crawl-planner','Estimate crawl time'),
        ('support inquiry','contact','Prepare a support email'),
        ('online scan quota','status','See service status'),
        ('screaming frog','screaming-frog-alternative','Compare desktop options'),
        ('firecrawl','firecrawl-alternative','Compare extraction options'),
        ('installation|mcp|zip|chromium','docs','Open technical documentation')]
    for pattern,path,label in routes:
        if re.search(pattern,question,re.I):
            return path,label
    return default,{'crawler':'Try the online crawler','features':'Find desktop features','compare':'Compare crawler features','alternatives':'Find alternative tools'}.get(default,'Read the guide')

def faq():
    options=''.join(f'<option value="{i}">{title}</option>' for i,(title,_,_) in enumerate(questions()))
    body=f'''<div class="hub-controls panel"><label>Find a question<input type="search" id="question" placeholder="Try redirects, pricing or MCP"></label>
<label>Topic<select id="topic"><option value="">All topics</option>{options}</select></label>
<label>Order<select id="order"><option>By topic</option><option>A–Z</option></select></label><button type="button" id="reset-q">Reset</button></div>
<p id="found" role="status"></p><div id="answers">'''
    index=[]
    for i,(title,slug,pairs) in enumerate(questions()):
        body+=f'<section data-topic="{i}"><h2>{title}</h2>'
        for j,(q,a) in enumerate(pairs):
            key='q-'+re.sub('[^a-z0-9]+','-',q.lower()).strip('-')
            path,label=destination(q,slug)
            other=pairs[(j+1)%len(pairs)][0]
            target='q-'+re.sub('[^a-z0-9]+','-',other.lower()).strip('-')
            index.append([q,'/faq/#'+key,title])
            body+=f'<details id="{key}"><summary>{esc(q)}</summary><p>{esc(a)}</p><a href="/{path}/">{label}</a> · Related question <a href="#{target}">{esc(other)}</a></details>'
        body+='</section>'
    assert len({q[1] for q in index})==len(index)>=100
    return body+'</div><p>Still stuck? <a href="/contact/">Prepare a support request</a></p>',index

pages={
'first-crawl':('How to run your first website crawl','Start with a public page, check that the crawl reaches real content and turn the first result into one specific repair.','overview','crawler',[
('Choose a representative page','Open a category that links to a product and an article. Note both destinations before scanning. If neither appears in the first results, check whether the links are ordinary anchors or only appear after a click.'),
('Test a small sample','Use the online crawler for up to 25 pages. A category with hundreds of filter links may fill the sample before it reaches the product. In that case, repeat from a narrower section or move to desktop.'),
('Confirm one repair','Choose a broken link. Save the referring URL, the link text and the destination status. After the editor updates the page, test the same route. A working destination is useful only if the original page now links to it.')]),
'seo-audit-guide':('Technical SEO audit checklist for a website','Review crawl coverage, HTTP errors, titles and indexing signals in a sensible order. Finish with an evidence-based repair list.','audit','tools/meta-tag-checker',[
('Measure coverage before counting errors','Collect the sitemap URLs and a few important landing pages. Compare each list with a crawl from the homepage. An absent URL may indicate a scope limit, an isolated page or a script-generated link. Record the cause before flagging it.'),
('Separate access from relevance','Group 4xx and 5xx responses by referring template. Check a sample manually. On successful pages compare title, H1 and main text. A page returning 200 with a login message does not provide the expected public content.'),
('Reconcile indexing signals','For a product that should appear in search, compare its canonical, robots directive, sitemap entry and internal links. If they disagree, decide which page should represent the product before editing any tags.'),
('Prioritize by affected journey','Give the owner one row per fix with a source URL, expected behavior, current result and a retest date. Fix a broken category template before a cosmetic issue on one archived article. Use Search Console separately to review indexing.')]),
'migration-checklist':('Website migration checklist and redirect testing','Map old URLs to new destinations, check redirect chains and compare content before and after a domain or CMS change.','network','tools/redirect-checker',[
('Build a baseline before launch','Save the old sitemap, crawl export and your most important landing pages. Include PDF downloads and older articles that still receive links. For each URL record the intended destination and why it is equivalent.'),
('Run a redirect rehearsal','Follow a sample from each template. An old /shop/red address should reach the new red product directly, rather than detouring through a category. Flag loops, unrelated homepage redirects and content that moved behind a login.'),
('Compare equivalent pages','For unchanged URLs, use beta crawl comparisons to inspect status, headings and text. On a domain change, join exports using your mapping table instead. A URL-based diff alone would classify moved content as deleted and added.'),
('Recheck the launch','Verify canonical URLs and sitemap hosts, then inspect a few pages in Search Console. Keep the old mapping and the post-launch response trace for the next deployment.')]),
'extraction-guide':('Extract Markdown and structured JSON from a website','Choose a source, build a small product schema and test whether the same fields survive a template change in beta.2.','formats','docs',[
('Pick the right representation','Choose direct Markdown for a server that offers it. Use HTML conversion for control over images and links. If a browser inserts the article body after load, enable rendering and wait for the article selector.'),
('Start with one required field','For a product list, select the repeated card first. Inside that card read the heading as a string and the price from a plain numeric attribute. A missing price should fail a required check rather than silently becoming zero.'),
('Test beyond the happy path','Try a discounted item, a sold-out variant and a card with no image. Compare the item count and order with the rendered page. Keep the example inputs with the schema so you can repeat this check after the next redesign.')]),
'screaming-frog-alternative':('Free Screaming Frog alternative for larger desktop crawls','Compare the free editions on a 1,200-URL site and decide when a paid SEO Spider licence makes sense.','graph','compare',[
('Where the free limits matter','The free SEO Spider is capped at 500 URLs. A 1,200-page catalogue exceeds that limit. Call-a-Crawl desktop allows up to 10,000 pages in a run, subject to available resources and reachable links.'),
('Test your existing workflow','Choose 50 URLs with redirects, product filters and duplicate titles. Run both tools under similar settings. Compare the referring URLs, status codes and export columns your team actually uses. Keep the original reports for comparison.'),
('When to keep SEO Spider','Consider its paid licence if your workflow depends on its specific integrations or larger crawls. For an occasional local audit, compare the setup time with what you save on licence costs. Do not assume two health scores use the same rules.')]),
'firecrawl-alternative':('Firecrawl alternative for local page extraction','Compare a local Markdown and JSON workflow with a hosted scraping API, including browser dependencies and credit costs.','mapper','extraction-guide',[
('Choose who operates the browser','A developer running a local catalogue job can use beta.2 with Playwright. The developer maintains the runtime and handles restarts. A hosted API is useful when the team wants to offload browser operations. Firecrawl also offers local tooling.'),
('Compare useful outputs per job','Use one article, one complex listing and one JavaScript detail page. Check whether headings, prices and links are correct and how often a retry is needed. Count the credits for the entire sample, then estimate the monthly workload.'),
('Test a migration safely','Keep the old integration while testing the new response shape. Match required fields and missing values explicitly. The same output name does not guarantee identical response structure, error codes or billing units.')]),
'crawl-planner':('Website crawl time calculator','Estimate desktop crawl duration from a measured pilot, compare repeat runs and plan a realistic maintenance window.','limits','case-study',[
('Measure a representative sample','Use the same rendering and delay settings as your planned run. Include slow templates and redirects. Measure elapsed wall time rather than adding page durations, since concurrent requests overlap.'),
('Allow for uncertainty','The estimate scales observed throughput linearly. Rate limits, large pages and browser fallback can change it. Run a second pilot on your slowest category and use the longer estimate for scheduling.')])}

sources='''<p class="sources">Check current plans and terms · <a href="https://www.screamingfrog.co.uk/seo-spider/pricing/">SEO Spider</a> · <a href="https://www.firecrawl.dev/pricing">Firecrawl</a> · <a href="https://ahrefs.com/webmaster-tools">Ahrefs Free</a> · <a href="/terms/">Call-a-Crawl terms</a></p>'''
planner='''<form id="planner" class="panel hub-controls"><label>Target pages<input name="pages" type="number" min="1" max="10000" required value="2000"></label><label>Pilot pages<input name="sample" type="number" min="1" max="10000" required value="100"></label><label>Pilot seconds<input name="seconds" type="number" min="0.1" max="86400" step="0.1" required value="30"></label><label>Runs per month<input name="runs" type="number" min="1" max="1000" required value="4"></label><button class="primary">Estimate time</button><output aria-live="polite"></output></form>'''
finder='''<div class="panel hub-controls"><label>My priority<select id="need"><option value="all">Compare all</option><option value="start">Quick first check</option><option value="local">Local desktop audits</option><option value="api">Hosted extraction</option><option value="verified">Verified site monitoring</option></select></label><label>Budget<select id="budget"><option value="all">Any plan</option><option value="free">Free entry</option><option value="paid">Paid options</option></select></label></div>
<p id="fit" role="status"></p>
<div id="options">
<section data-fit="start local free"><h2>Call-a-Crawl</h2><p>Free online checks cover one page or a 25-page crawl. Desktop handles up to 10,000 pages per run. You maintain the machine and browser runtime. Choose this for local exports and repeat audits.</p><a href="/first-crawl/">Try a first crawl</a></section>
<section data-fit="local free paid"><h2>Screaming Frog SEO Spider</h2><p>Use the free desktop edition for up to 500 URLs. The annual paid licence removes that cap and adds advanced functionality. A sensible shortlist for professional teams that need its particular integrations.</p><a href="/screaming-frog-alternative/">Compare desktop limits</a></section>
<section data-fit="api free paid"><h2>Firecrawl Cloud</h2><p>The free plan lists 1,000 monthly credits. Hobby lists 15,000 credits for $16 per month billed annually. Budget by operation and reruns. A managed API reduces runtime maintenance but introduces usage accounting.</p><a href="/firecrawl-alternative/">Compare extraction workflows</a></section>
<section data-fit="verified free paid"><h2>Ahrefs Free</h2><p>For verified properties, the free offer includes 5,000 crawl credits per project per month. Choose it for a hosted audit tied to a site you control. Ownership verification limits use on unrelated domains. Paid plans offer additional capacity.</p><a href="https://ahrefs.com/webmaster-tools">Check verification requirements</a></section></div>'''
contact='''<form id="inquiry" method="post" class="panel"><label>Topic<select name="topic"><option>Technical support</option><option>Installation</option><option>Commercial use</option><option>Product feedback</option><option>Review for publication</option></select></label>
<label>Version and operating system<input maxlength="90" name="version" placeholder="Example: beta.2 on Windows 11"></label>
<label>Question or experience<textarea name="message" rows="6" minlength="15" maxlength="900" required></textarea></label>
<p>This prepares an email on your device. Remove passwords, access tokens, customer URLs and private crawl data. For reviews, describe a task you actually completed. Publication requires separate permission.</p>
<button disabled class="primary">Prepare email</button><div id="draft" role="status"></div></form><p>Prefer your own mail app? <a href="mailto:info@webline.cloud">info@webline.cloud</a></p>
<h2>Check the evidence</h2><p>Read the <a href="/case-study/">published crawl case study</a> for measured results. It is a project test, not a customer endorsement.</p>'''

def generate(page,root,links):
    body,idx=faq()
    page('faq','Website crawler FAQ and SEO troubleshooting','Search 113 answers on web crawling, SEO checks, installation, costs, comparisons and technical troubleshooting.',body)
    page('alternatives','Free and paid website crawler alternatives','Match your task and budget to a local crawler, managed extraction API or hosted audit for a verified site.',finder+sources)
    page('contact','Contact Call-a-Crawl and share feedback','Prepare a support inquiry or share a review of your experience with the crawler.',contact)
    for slug,(title,desc,key,nextpage,sections) in pages.items():
        w,h,alt=screens[key]
        lead=planner if slug=='crawl-planner' else ''
        article=''.join(f'<h2>{heading}</h2><p>{text}</p>' for heading,text in sections)
        image=f'<figure><img class="resource-img" loading="lazy" width="{w}" height="{h}" src="/screens/{key}.webp" alt="{esc(alt)}"><figcaption>{esc(alt)}</figcaption></figure>'
        page(slug,title,desc,lead+article+image+(sources if 'alternative' in slug else '')+f'<a class="button" href="/{nextpage}/">Continue to {nextpage.replace("-"," ")}</a>')
    return idx

def build_index(root,links,idx):
    entries=[[title,path,"Guide"] for path,title in links.items()]+idx
    (root/'find.json').write_text(json.dumps(entries,ensure_ascii=False))

def related(slug):
    if slug in ('404','sitemap','privacy','terms','status'):return ''
    routes={
        '':['first-crawl','alternatives','seo-audit-guide'],
        'compare':['screaming-frog-alternative','firecrawl-alternative','alternatives'],
        'alternatives':['compare','download','crawl-planner'],
        'download':['upgrade','first-crawl','compare'],
        'faq':['troubleshooting','docs','alternatives'],
        'extraction-guide':['firecrawl-alternative','download','docs'],
        'migration-checklist':['tools/xml-sitemap-checker','seo-audit-guide','crawler'],
        'tools':['crawl-planner','seo-audit-guide','first-crawl'],
        'features':['extraction-guide','compare','download'],
        'seo-audit-guide':['migration-checklist','crawl-planner','crawler'],
        'crawler':['first-crawl','crawl-planner','seo-audit-guide']}
    titles={k:v[0] for k,v in pages.items()}
    titles.update({'tools/xml-sitemap-checker':'Check your XML sitemap','crawler':'Crawl up to 25 pages online','alternatives':'Find a crawler for your budget','download':'Download the desktop app','compare':'Compare crawler features','docs':'Technical documentation','troubleshooting':'Troubleshooting','upgrade':'Upgrade safely','faq':'Search 113 questions'})
    choices=routes.get(slug,['migration-checklist','seo-audit-guide','faq'] if slug.startswith('tools/') else ['alternatives','faq','download'])
    items=''.join(f'<a href="/{k}/">{titles[k]} →</a>' for k in choices if k!=slug)
    return '<aside class="next-steps"><h2>Explore next</h2>'+items+'</aside>'
