# Upgrade Call-a-Crawl without overwriting your workspace

**Team installations** require a stopped, complete data directory backup. Follow [team backup and recovery](docs/TEAM.md#back-up-and-recover). The single-file helper below handles personal workspaces only.

Use the helper from the **new ZIP** before launching it. The original v0.9.2 and v0.9.3-beta.1 ZIPs do not include this helper. You can use either as the source for a compatible newer package. Stay on the stable channel unless you intend to test a beta.

## Before starting

- Download the correct OS and CPU edition and SHA256SUMS.txt from the same [GitHub release](https://github.com/whoisnavneet/call-a-crawl/releases). Match the full filename and digest. On Windows use Get-FileHash -Algorithm SHA256 .\filename.zip. On Linux use sha256sum filename.zip. On macOS use shasum -a 256 filename.zip. Stop if the hashes differ.
- Extract to a new writable folder on a local filesystem supporting hard links, such as NTFS, APFS or ext4. Keep the old installation and a separate backup. Allow space for extraction, three database sizes plus 64 MiB and temporary SQLite files.
- Standalone includes Node.js. Standard needs Node.js 22.13+ and npm. In the new folder run npm ci --omit=dev before first use. Install matching Playwright Chromium separately if needed.
- Complete or stop all crawls. Close the old server, service, scheduled launchers, MCP clients and database editors. Pause automatic restarts. A preflight check cannot detect every open reader or idle service.
- Record the current database path, service arguments, environment variables and port. Back up data, snapshots, config.env, service settings and downloaded files to protected storage. Settings and backups can contain credentials. Do not share them in support reports.

## Upgrade

Run both commands from the **new** folder. Replace the example path with the old folder containing package.json. First inspect the paths, version and counts. Only proceed if they match your workspace.

### Windows PowerShell

```powershell
.\upgrade.cmd --check "C:\Apps\Call-a-Crawl-old"
.\upgrade.cmd "C:\Apps\Call-a-Crawl-old"
```

### Linux and macOS

```sh
sh upgrade.sh --check "$HOME/Call-a-Crawl-old"
sh upgrade.sh "$HOME/Call-a-Crawl-old"
```

The default source is data/webcrawler.db in the old folder. For a custom file, unset WEBCRAWLER_DB in this terminal and add --db "/absolute/path/old.db" to both commands. The destination is always data/webcrawler.db **in the new folder**. For a new install with no database, skip migration and use the start script.

The helper checks the source read-only, creates a consistent SQLite backup in upgrade-backup-*/original.db inside the new installation, applies the target schema to a separate copy, pauses schedules and verifies database integrity and record counts. It publishes the copy only after verification. It never downloads software, edits the old installation or starts a service. Snapshots, .env files, exported reports, external server data and downloaded assets remain in their original locations.

## Verify before switching

1. Wait for “Upgrade complete” and exit code 0. Run .\start.cmd on Windows or sh start.sh on macOS/Linux. Keep the previous app stopped.
2. Open http://127.0.0.1:3001/api/health and confirm the version. Compare history, pages, a report and settings. Verify the saved network policy, database and webhook destinations before using them.
3. Reapply reviewed custom configuration. Point services, shortcuts and MCP clients at the new executable and new database. Check the working directory. An old --db or WEBCRAWLER_DB override can reopen the original database. Keep the API local.
4. Test a small authorized crawl, then re-enable only required schedules in one installation. Keep the previous copy and backup until acceptance.

## Failure and rollback

Any nonzero exit means stop. Keep the original and any backup. Retry from a fresh extraction. Never delete an existing data folder to force migration.

| Symptom | Recovery |
| --- | --- |
| Node missing, SQLite unavailable or module missing | Use the correct Standalone ZIP or check node --version and reinstall Standard dependencies. |
| Wrong folder or empty history | Check package.json and the actual old database path. Use --db for a custom source. |
| Active, busy or changed database | Stop all writers. If an old crash left a running job, reopen the old app, resolve the job and close it normally. |
| Destination exists or downgrade refused | Extract separately. For rollback use the previous installation and its own database. |
| Permission, hard-link or disk error | Use a writable local volume, free space and retry. Keep the backup private. |
| Corruption, missing tables or count mismatch | Do not edit the source. Recover a verified backup with the matching old release. |
| Port 3001 in use or incorrect version | Stop the other instance and verify the launcher path and port. |
| Missing browser | Run node node_modules/playwright/cli.js install chromium with the new package's runtime. |

**Rollback** — Stop the new service and clients. Preserve any new work separately. Restore the original shortcuts, service paths, environment and old database. Start the old copy and check health and history. If necessary, use a separate copy of original.db with the source version. Never open the migrated database in an older release. New crawls, remote writes, downloads and webhooks are not undone or merged automatically.
