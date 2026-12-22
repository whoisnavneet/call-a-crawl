Call-a-Crawl by Webline Cloud · Created by Navneet Kumar (https://whoisnavneet.com)

# Private server deployment

For a shared server follow the [team setup guide](TEAM.md). Complete first-run setup over loopback before connecting a private HTTPS proxy. Personal mode is local and unauthenticated. Keep the scanner isolated from sensitive LAN services.

## Ubuntu VM / Proxmox
Create an Ubuntu 24.04 x64 VM, update OS, enable SSH with keys, install unzip and curl. Copy portable ZIP and deploy:
```bash
sudo apt update && sudo apt install -y unzip curl
sudo useradd --system --create-home --home-dir /var/lib/call-a-crawl --shell /usr/sbin/nologin callcrawl
sudo mkdir -p /opt/call-a-crawl /var/lib/call-a-crawl/data
sudo unzip Call-a-Crawl-0.9.3-beta.2-Linux-x64-Standalone.zip -d /opt/call-a-crawl
sudo chmod +x /opt/call-a-crawl/bin/node
sudo chown -R callcrawl:callcrawl /var/lib/call-a-crawl
sudo cp deploy/call-a-crawl.service /etc/systemd/system/
sudo cp deploy/call-a-crawl.env /etc/default/call-a-crawl
sudo systemctl daemon-reload
sudo systemctl enable --now call-a-crawl
curl -fsS http://127.0.0.1:3001/api/health
```
Run copy commands from the release root containing deploy/. Optional Chromium: `sudo /opt/call-a-crawl/bin/node /opt/call-a-crawl/node_modules/playwright/cli.js install-deps chromium` then `sudo -u callcrawl -H /opt/call-a-crawl/bin/node /opt/call-a-crawl/node_modules/playwright/cli.js install chromium`.

## Remote access
Safest first test from your workstation: `ssh -N -L 3001:127.0.0.1:3001 user@VM_IP` then open http://localhost:3001. No inbound application port required.
For team access configure a dedicated private HTTPS hostname in Manage team. Preserve the original Host and send X-Forwarded-Proto https. Follow the [proxy and verification steps](TEAM.md#give-the-team-a-private-url). Never expose port 3001 directly.

## Windows server
Use dedicated non-admin account with write access to data and read/execute access to application. Task Scheduler: create task at startup, run whether user is logged on or not, program C:\Call-a-Crawl\bin\node.exe, arguments `dist\cli.js serve --host 127.0.0.1 --port 3001`, Start in `C:\Call-a-Crawl`. Enable restart on failure and disable automatic time limit. Install optional Chromium under same account. Use private tunnel with Access or SSH forwarding. No public firewall rule.

## Backup / upgrade
Stop service (`sudo systemctl stop call-a-crawl`), copy entire /var/lib/call-a-crawl/data directory to restricted backup storage, then restart. For Windows stop task/process before copying data directory. Backups may contain cookies and credentials; encrypt and restrict access. Before upgrade back up application and data, test new release against a copy, then replace application files while preserving data and environment. Roll back both code and database together if migration fails.

## Standard edition
Extract the Standard ZIP into /opt/call-a-crawl instead. Install Node.js 22.13+ and npm, run npm ci --omit=dev in that directory, and copy deploy/call-a-crawl-system-node.service to /etc/systemd/system/call-a-crawl.service instead. Verify /usr/bin/node is the correct executable or edit ExecStart. On Windows Server use the absolute path to your installed node.exe instead of the bundled executable.
