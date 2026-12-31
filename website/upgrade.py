upgrade_link = '<p><a href="/upgrade/">Upgrading an existing installation? View the steps and rollback guide →</a></p>'

upgrade = r'''
<div class="migration">
<p class="availability"><strong>The v0.9.3-beta.3 ZIP includes the upgrade helper.</strong> Use this guide when the new package includes <code>upgrade.cmd</code> or <code>upgrade.sh</code>. v0.9.2 and v0.9.3-beta.1 can supply the original database but neither includes the helper. If the script is missing, keep your current installation.</p>
<ol class="route" aria-label="Desktop upgrade workflow">
<li><a href="#prepare">Prepare</a>Back up the old folder</li>
<li><a href="#check">Check</a>Confirm paths and counts</li>
<li><a href="#copy">Migrate</a>Work on a copy</li>
<li><a href="#verify">Verify</a>Test before switching</li>
</ol>
<div class="decision"><a href="#switch">✓ Checks passed · Switch over</a><a href="#recover">! Check failed · Stop and recover</a></div>
<h2 id="prepare">1. Prepare a separate installation</h2>
<ul>
<li>Choose the <a href="/download/">ZIP for your OS and CPU</a>. Match its SHA-256 digest against the same build’s <code>SHA256SUMS.txt</code>. Stop on a mismatch. Use <code>Get-FileHash -Algorithm SHA256</code> on Windows, <code>shasum -a 256</code> on macOS or <code>sha256sum</code> on Linux followed by the ZIP path.</li>
<li>Extract to a fresh, writable local folder with hard-link support. Allow space for extraction, three times the database size, another 64 MiB and temporary SQLite files. Leave the new app closed.</li>
<li>Standalone includes Node.js. For Standard, install Node.js 22.13 or later and npm, then run <code>npm ci --omit=dev</code> in the new folder.</li>
<li>Finish or stop crawls. Close the old server, services, database editors and MCP clients. Pause automatic restarts. Record the port, database path and launch settings. Keep a private backup of the old folder and any external files.</li>
</ul>
<h2 id="check">2. Check the source</h2>
<p>Open a terminal in the <strong>new folder</strong>. Replace the example with the old folder containing <code>package.json</code>. For a custom database, unset <code>WEBCRAWLER_DB</code> in that terminal and append <code>--db "absolute-path-to-old.db"</code> to both commands.</p>
<h3>Windows · PowerShell</h3>
<pre><code>.\upgrade.cmd --check "C:\Apps\Call-a-Crawl-old"</code></pre>
<h3>Linux or macOS · Terminal</h3>
<pre><code>sh upgrade.sh --check "$HOME/Call-a-Crawl-old"</code></pre>
<p>Confirm the source version, paths and record counts. If anything looks wrong, <a href="#recover">stop here</a>.</p>
<h2 id="copy">3. Migrate the database</h2>
<p>Run the matching command without <code>--check</code>. Wait for “Upgrade complete” and exit code 0.</p>
<h3>Windows · PowerShell</h3>
<pre><code>.\upgrade.cmd "C:\Apps\Call-a-Crawl-old"</code></pre>
<h3>Linux or macOS · Terminal</h3>
<pre><code>sh upgrade.sh "$HOME/Call-a-Crawl-old"</code></pre>
<div class="copies">
<div><strong>Old folder</strong><p>The original database stays in place for rollback. Keep snapshots, downloaded files, exports and configuration here until you transfer them manually.</p></div>
<div><strong>New folder</strong><p>The helper saves <code>upgrade-backup-*/original.db</code>, migrates a copy and verifies integrity and counts before creating <code>data/webcrawler.db</code>. Schedules start paused.</p></div>
</div>
<h2 id="verify">4. Verify the new installation</h2>
<p>Keep the old app stopped. Start the new copy with <code>.\start.cmd</code> or <code>sh start.sh</code>. Check the version at <code>http://127.0.0.1:3001/api/health</code>, adjusting the port if needed. Compare history, page counts, a saved report and settings. Review network rules, webhook URLs and external database destinations before a small test crawl on a site you control.</p>
<h2 id="switch">Switch over after checks pass</h2>
<p>Reapply reviewed settings. Update shortcuts, services and MCP clients to use the new folder and database. Remove stale <code>--db</code> or <code>WEBCRAWLER_DB</code> overrides. Enable schedules in just one installation. Keep the original and backup until you accept the upgrade.</p>
<h2 id="recover">If a check fails</h2>
<p>Stop on any nonzero exit. Keep the original and backups. Retry in a fresh folder after resolving the error.</p>
<details><summary>Wrong history, busy database or missing tables</summary><p>Check the source path and custom database option. Close all writers. Resolve interrupted jobs in the old app and shut it down cleanly. For corruption or count mismatches, recover a verified backup with the matching old version.</p></details>
<details><summary>Destination exists, insufficient space or permission denied</summary><p>Choose an empty folder on a writable local volume such as NTFS, APFS or ext4. Check available space. Never delete an existing data folder to force migration.</p></details>
<details><summary>Missing runtime, module or browser</summary><p>Check <code>node --version</code> and reinstall Standard dependencies or choose Standalone. For browser rendering, install the matching Chromium version using the <a href="/get-started/">installation guide</a>.</p></details>
<details><summary>Wrong version or port already in use</summary><p>Stop the other instance. Check the launch path, working directory and configured port. For a blocked downgrade, follow the rollback steps below.</p></details>
<h2 id="rollback">Roll back to the original</h2>
<ol><li>Stop the new app and clients. Save new work separately.</li>
<li>Restore the old shortcuts, services, environment and original database. If needed, use a separate copy of <code>original.db</code> with the matching old version.</li>
<li>Start the old app. Check health and history before resuming schedules.</li></ol>
<p><strong>Never open the migrated database with an older version.</strong> Rollback cannot merge new crawls or reverse remote writes, downloads or webhooks.</p>
<p><a href="https://github.com/whoisnavneet/call-a-crawl/blob/main/crawler/UPGRADE.md">Technical reference on GitHub ↗</a> · <a href="/docs/">Back to documentation</a></p>
</div>'''
