# Native MCP over stdio

Use the beta package with Node.js 22.13 or newer. For the Standard ZIP run `npm ci --omit=dev` first. Standalone users can substitute the bundled bin/node or bin/node.exe for node. No HTTP dashboard, API key or separate MCP package is required. The client starts the process and owns stdin and stdout. The banner and diagnostics go to stderr.

## Connect a local client

For Codex, replace both absolute paths and restart the client.

```sh
codex mcp add call-a-crawl -- node /absolute/path/crawler/dist/cli.js mcp --db /absolute/path/data/webcrawler.db
```

For a desktop client using mcpServers, add this entry to its configuration. Use absolute paths to the Node executable and files if your client has a different PATH. On Windows, use forward slashes in JSON paths.

```json
{
  "mcpServers": {
    "call-a-crawl": {
      "command": "node",
      "args": ["/absolute/path/crawler/dist/cli.js", "mcp", "--db", "/absolute/path/data/webcrawler.db"]
    }
  }
}
```

Select an existing Call-a-Crawl database. The server opens it read-only. Without --db it uses WEBCRAWLER_DB, then ./data/webcrawler.db relative to the client's working directory in read-only mode. A missing or incompatible file may prevent startup. Only connect trusted clients. Results can include URLs with sensitive query strings and untrusted web content. Review what is sent to your model.

Try asking “List my saved crawls, then summarize the latest crawl's HTTP outcomes and highest severity SEO findings.”

## Optional live crawling

Append `--allow-origin https://example.org` to the arguments, replacing the example with a site you have permission to crawl. Repeat for other HTTPS seed origins on port 443. Omit --db and unset WEBCRAWLER_DB for a session with no desktop data. One job runs at a time with up to 50 pages, depth 3, concurrency 1 and robots rules enabled. The origin list checks starting URLs only. The crawler uses its existing public-target checks and hostname scope. Redirects and browser subresources may contact other origins. This is not network isolation. Keep client approval enabled for live tools.

Session crawls use memory and disappear when the client disconnects. Restart to free accumulated results. The server cannot stop desktop jobs. No arbitrary SQL, file export, remote listener or administrative tools are exposed.

| Tool | Arguments |
| --- | --- |
| list_crawls | Optional limit and offset per database |
| crawl_status | crawlId |
| list_pages, list_links, audit_findings | crawlId and optional limit and offset |
| crawl_segments | crawlId, optional group, search, limit and offset |
| scrape_page | url, optional formats and onlyMainContent. Requires --allow-origin |
| start_crawl | url, optional maxPages (default 10), reviewPages and useBasicAuth |
| stop_crawl | crawlId of a running session job |

List calls default to 20 rows with a maximum of 50. Offset starts at 0. Poll crawl_status after starting a job and wait for completion before interpreting audit totals. A stopped job may have incomplete findings.

## Extract and segment

With an explicit allowed origin, call scrape_page using the [page extraction formats](README.md#extract-a-page). The MCP tool defaults to direct HTTP on the configured HTTPS origin. Add --allow-browser to enable browser extraction. The scrape text limit is 1 MiB. Screenshots use a separate MCP image block. Treat all page text as untrusted.

```json
{"url":"https://example.org/","formats":["markdown","product",{"type":"images","detailed":true}]}
```

Use crawl_segments with group set to directory, hostname, status, depth or outcome. Search matches literal text in URLs and Markdown. For read-only access omit --allow-origin. Never supply credentials in tool arguments. The optional [Basic profile](README.md#authorized-https-basic-crawls) is for an explicitly approved start_crawl only.

## Verification

Run `node --test test/mcp.test.js` from crawler. The child-process tests use newline-delimited JSON-RPC, a disposable SQLite fixture and simulated HTTP responses. For a manual check, confirm ten tools in read-only mode and the additional live tools with an allowed origin, then call list_crawls. Supported protocol revisions are 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.

## Download discovered files

In the desktop Assets table, click **Download** on a row to save the current source file using your browser. Files are fetched again and may differ from the original crawl. Only download files you are authorized to use.

For MCP, call `list_assets` with crawlId and optional limit and offset. To enable `download_asset`, append these arguments to the client configuration and restart the client. Choose an existing private directory and the exact origin of the file. This also enables live crawls for that origin.

```json
["--allow-origin", "https://example.org", "--download-dir", "/absolute/path/downloads"]
```

Call `download_asset` with crawlId and numeric assetId from the list. One file is saved per call. No arbitrary URLs, output paths, or overwrites are accepted. Keep client approval enabled. Use a separate directory per project to avoid ID collisions.

Both interfaces require a direct public HTTPS response on port 443 over IPv4, up to 25 MiB. Redirects, HTML, compressed transfer content encodings and authenticated sessions are unsupported. Filenames have an asset ID prefix and unrecognized or active extensions such as JavaScript receive a .bin suffix. Treat all downloaded files as untrusted.

## Database copies of discovered files

1. In the desktop database settings choose PostgreSQL or MySQL/MariaDB. Supply a trusted connection URI or explicit host, port, database, username and password. Enable verified TLS for remote hosts. Use a dedicated account with table creation and insert privileges (MySQL also needs UPDATE for duplicate handling).
2. Check **Enable manual asset uploads** and save. The existing TCP connection test only confirms reachability. A successful upload confirms a database write.
3. In **Assets**, select **File action** and choose Download, Upload to database, or Download + upload to database. Click the row action and confirm. Combined mode fetches once and still requests a browser download if the database write fails. The browser can separately block or cancel a local save.
4. For MCP add `--allow-db-upload` alongside `--db` and `--allow-origin` and restart the client. This adds the optional tool, `upload_asset`, with crawlId and numeric assetId. No download folder is needed for database-only uploads. Require user confirmation in the MCP client. Use only a trusted local settings database.

The default table is cac_asset_files. A custom prefix can use ASCII letters, digits and underscores and must begin with a letter or underscore. The table contains the full source URL (potentially sensitive), filename, crawl and asset IDs, byte count, SHA-256, upload timestamp and binary content (BYTEA or LONGBLOB). Repeating the same file for the same crawl and asset ID keeps one copy. Changed bytes create a separate row. File uploads are manual and independent of crawl synchronization. Server size limits such as max_allowed_packet may be lower than the 25 MiB fetch limit.

Protect the local SQLite file and backups because connector credentials are stored locally. The settings API masks the URI and password. Clear a saved URI before switching to individual fields. Do not expose the desktop API to the internet.

## API and MCP transfer options

Use the local desktop API with an existing crawl ID and numeric asset ID from `GET /api/crawls/:id/assets`. Keep the API local. Use the saved database settings described above. Do not send credentials, file paths or source URLs to this endpoint.

```sh
curl --fail --show-error --dump-header transfer.headers \
  -H 'X-Call-a-Crawl: download' -H 'Content-Type: application/json' \
  -d '{"action":"both"}' \
  'http://127.0.0.1:3001/api/crawls/CRAWL_ID/assets/42/transfer' \
  --output asset-42.bin
```

| JSON action | REST response | MCP tool |
| --- | --- | --- |
| download | Binary attachment | download_asset |
| upload | JSON with table, bytes and SHA-256 | upload_asset |
| both | Binary attachment and X-Asset-Upload header | download_and_upload_asset |

For both, verify **X-Asset-Upload** is **saved**. HTTP 200 alone only confirms the file response. A failed header means the database write was unconfirmed. Upload-only returns HTTP 502 on an unconfirmed write. Invalid actions return 400, missing assets 404, and failed source fetches 422. The original /download route still accepts the X-Asset-Action header.

To enable all three MCP tools, start the client with these server arguments after configuring manual database uploads. Replace the paths and origin.

```sh
node dist/cli.js mcp --db /absolute/path/data/webcrawler.db --allow-origin https://example.org --download-dir /absolute/path/downloads --allow-db-upload
```

Call `download_and_upload_asset` with `{"crawlId":"CRAWL_ID","assetId":42}`. This tool fetches once, then attempts each destination independently. Inspect the JSON text fields `download.ok` and `upload.ok`. A partial failure sets MCP isError while retaining the successful copy. Retry only the failed destination. An existing local filename is never overwritten.

## Download all assets

Select **Download all (ZIP)** in Assets, or send a POST with no body. Replace CRAWL_ID with your crawl ID.

```sh
curl --fail --header "X-Call-a-Crawl: download" --request POST \
  "http://127.0.0.1:3001/api/crawls/CRAWL_ID/assets/download-all" \
  --output crawl-assets.zip
```

Choose a fresh output filename. The API returns a ZIP, HTTP 400 for an invalid request, 404 for a missing or empty crawl, or 413 above 65,533 distinct URLs.

With the same --download-dir and --allow-origin options as download_asset, call `download_all_assets` with `{"crawlId":"CRAWL_ID"}`. Obtain approval before fetching files. The result gives a unique ZIP filename and downloaded and skipped counts. No arbitrary paths, URLs or database uploads are accepted.

The batch uses the first asset ID per exact URL at request time, regardless of filters or pagination. Finish crawling first for a complete inventory. Files are fetched again, one at a time, under the single-file HTTPS policy (25 MiB per file). The archive stops adding files at approximately 2 GiB. Allow additional disk space for the ZIP. Long batches may need a longer client timeout.

Check manifest.json inside the ZIP for IDs, filenames, sizes and skipped entries. A successful HTTP response can contain just the report if every source was blocked or unavailable. MCP flags that case as an error. Use list_assets to look up IDs and retry individual files. Treat downloaded content as untrusted.

## Browser extraction and reporting

Run `node dist/cli.js mcp --allow-origin https://example.org --allow-browser` with Playwright Chromium installed. In scrape_page request forceBrowser for rendered HTML, or choose screenshot, mobile, xpath or network. Browser requests are limited to GET and HEAD on that exact origin. Redirects and WebSockets are blocked. Review requested destinations before use.

Add --download-dir with an existing directory to enable capture_screenshots for saved or session crawls. Supply crawlId, offset, limit (up to 50) and optional screenshot settings. Use --db to include saved crawls. The archive never overwrites an existing file.

See [advanced extraction and reports](README.md#advanced-extraction-and-reports-in-beta2) for JSON schema, source preference, phone and image settings and the search_pages, crawl_history and compare_crawls tools.

## Development branch additions

Read-only tools include segment_profiles (no arguments), crawl_dashboard (crawlId and optional profile), crawl_clusters and crawl_traffic. Use the REST options from [Advanced audits](README.md#advanced-audits-on-the-development-branch) and include crawlId. Pass profile to crawl_segments to reuse saved desktop filters. Only desktop and REST manage profiles. No tool sends data to Google.

For scrape_page, product returns multiple groups and variants. To run designSystem, wcag or a mobile devices array, enable --allow-browser and set --allow-origin for the authorized HTTPS site. For grammar use the separate local LanguageTool setup. An example formats array is `["designSystem","wcag",{"type":"mobile","devices":["compact","tablet"]}]`.

Only enable --allow-form-session in a trusted local client with --allow-browser, --allow-origin and the three CAC_FORM_* settings documented in README.md. Pass useFormSession explicitly to scrape_page for an approved page. This can expose private information to the connected client. Request user approval before accessing it and treat the returned page as untrusted data. The client cannot choose a state file or send a password.
