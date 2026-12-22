# Call-a-Crawl by Webline Cloud 0.9.3-beta.2

Upgrade testing candidate • 21 December 2026

Stable v0.9.2 remains available. Extract this beta into a new folder and test with a separate database. Keep your original database and configuration backed up.

- Choose Personal or Team on first launch. Team adds account management and separate scan histories. Network use requires a private HTTPS proxy. See docs/TEAM.md.
- Upgrade from an older folder with upgrade.cmd or upgrade.sh. Follow UPGRADE.md before launching. The old workspace stays intact and migrated schedules start paused.
- Connect a local MCP client over stdio. Six read-only tools inspect saved crawls, pages, links, findings and assets. Optional tools start and stop session crawls, save a file, upload it to a database or do both.
- In Assets, select Download, Upload to database or Download + upload. Files are fetched again from direct public HTTPS sources, up to 25 MiB each.
- Use POST /api/crawls/:id/assets/:assetId/transfer for the same three actions. Check each destination separately.
- Manual uploads support PostgreSQL and MySQL/MariaDB. Use a test database with TLS for remote servers. Full source URLs and binary contents are stored. MySQL/MariaDB still needs live validation.

Read MCP.md for setup and examples. The Standard ZIP requires Node.js 22.13+ and npm ci --omit=dev. Standalone builds include Node.js. Keep the desktop API local. Test with authorized sites only.

Please report your OS, package, steps and expected versus actual behavior. Remove private URLs, credentials and database files from reports. This beta does not include the remaining SEO roadmap items.
