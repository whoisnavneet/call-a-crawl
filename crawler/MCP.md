# Native MCP over stdio

Use the feature branch checkout with Node.js 22.13 or newer. The published v0.9.2 ZIP predates this command. From the crawler directory run `npm ci --omit=dev` once. No HTTP dashboard, API key or separate MCP package is required. The client starts the process and owns stdin and stdout. The banner and diagnostics go to stderr.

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
| start_crawl | url and optional maxPages (default 10) |
| stop_crawl | crawlId of a running session job |

List calls default to 20 rows with a maximum of 50. Offset starts at 0. Poll crawl_status after starting a job and wait for completion before interpreting audit totals. A stopped job may have incomplete findings.

## Verification

Run `node --test test/mcp.test.js` from crawler. The child-process tests use newline-delimited JSON-RPC, a disposable SQLite fixture and simulated HTTP responses. For a manual check, confirm six tools in read-only mode, eight with an allowed origin or nine with file downloads enabled, then call list_crawls. Supported protocol revisions are 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.

## Download discovered files

In the desktop Assets table, click **Download** on a row to save the current source file using your browser. Files are fetched again and may differ from the original crawl. Only download files you are authorized to use.

For MCP, call `list_assets` with crawlId and optional limit and offset. To enable `download_asset`, append these arguments to the client configuration and restart the client. Choose an existing private directory and the exact origin of the file. This also enables live crawls for that origin.

```json
["--allow-origin", "https://example.org", "--download-dir", "/absolute/path/downloads"]
```

Call `download_asset` with crawlId and numeric assetId from the list. One file is saved per call. No arbitrary URLs, output paths, or overwrites are accepted. Keep client approval enabled. Use a separate directory per project to avoid ID collisions.

Both interfaces require a direct public HTTPS response on port 443 over IPv4, up to 25 MiB. Redirects, HTML, compressed transfer content encodings and authenticated sessions are unsupported. Filenames have an asset ID prefix and unrecognized or active extensions such as JavaScript receive a .bin suffix. Treat all downloaded files as untrusted.
