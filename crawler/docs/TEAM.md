# Personal and team workspaces

Choose **Personal** for a single trusted computer. Choose **Team** for several people sharing a server. Each team account gets a separate SQLite file, scan history, reports, settings, assets and scheduler. Accounts share one process and RAM budget. Use a dedicated VM or container per trust boundary. Local filesystem administrators can access all data.

## Set up the first workspace

1. Extract the beta into a new directory. Start with `start.cmd` on Windows or `sh start.sh` on Linux and macOS. For Standard, install Node.js 22.13+ and run `npm ci --omit=dev` first.
2. Open http://127.0.0.1:3001 on the server. For a headless server, use `ssh -N -L 3001:127.0.0.1:3001 user@server` from your computer and open that same address. Finish setup before connecting any proxy. Never forward the setup port on a shared machine.
3. Choose a mode. Enter a display name and RAM budget between 512 and 16384 MiB. The budget checks process RSS before starting or resuming crawls. It does not reserve RAM, include all child processes or stop jobs already running. Leave headroom for the OS, Chromium and other instances. Use service or container limits for a hard ceiling.
4. For Team, enter the private HTTPS hostname without a scheme or port, or leave it empty for local testing. Set the first administrator username and a unique password of at least 15 characters. Save it in a password manager. There is no default password or email recovery.
5. Optionally expand **External database**. Enter a PostgreSQL, MySQL or MariaDB connection URI with a username and database name. Use a dedicated account and a trusted TLS certificate. Setup runs SELECT 1 and saves the connection in the personal or first administrator workspace only. It does not migrate scan history or enable automatic uploads. The local file contains connection credentials. Protect it and its backups.
6. Select **Save and continue**. Sign in as administrator and choose **Manage team**.

An existing personal database opens normally. To create an independent team alongside it, stop the app and start once with `sh start.sh --setup` or `start.cmd --setup`. Keep the same --db option if one was used. Existing personal history stays in the original file. Once configured, normal startup opens the team. Use a separate installation and a backup copy for continued personal access. Never share a live SQLite file between services.

## Manage accounts

- **Create member** asks for a username, temporary password and your administrator password. Give each person their own login and deliver the temporary password privately. They must change it and sign in again before opening scans.
- **Reset password** invalidates the member session and requires a new password at the next sign-in. **Disable access** revokes login and stops the workspace. **Enable access** restores the saved data. Review overdue schedules before re-enabling a member.
- **Edit server settings** updates the name, HTTPS hostname and shared RAM budget. After a hostname change, update DNS and the proxy, then sign in at the new address.
- **My account** lets members change their own password or sign out. Signing in again replaces the previous session. Sessions expire after eight hours or when the service restarts. Use separate browser profiles for different users.
- The administrator manages access, not a combined scan history. A password reset allows account takeover by the administrator. Limit this role to a trusted operator. Keep shell access, raw SQLite files, MCP and CLI commands restricted to trusted operators. They operate outside dashboard authentication.

## Give the team a private URL

Point a dedicated private DNS name at a trusted HTTPS reverse proxy on the same server. Restrict access to your LAN or VPN. Keep the application on 127.0.0.1. The proxy must preserve the configured Host, replace X-Forwarded-Proto with https and reject unknown names. Do not rewrite Host to localhost. For example, with Caddy and a trusted internal CA:

```caddyfile
crawl.example.org {
    tls internal
    reverse_proxy 127.0.0.1:3001 {
        header_up Host crawl.example.org
        header_up X-Forwarded-Proto https
    }
}
```

Replace the example name everywhere. Have your IT administrator configure certificate trust. Keep HTTPS verification enabled. Set request limits at the proxy, isolate the service from sensitive network resources and restrict outbound network access. This beta is intended for trusted teams. Do not provide public signup or public access.

Check that a signed-out browser sees a login and cannot read /api/crawls. Create a test member in another browser profile, start an authorized scan and confirm the administrator cannot list or open that scan. Sign out and test disabled access before inviting the team.

## Run independent instances

Use different ports and separate data **directories** for each server. Each has its own setup, accounts, settings and RAM budget. From the Standard folder run these commands in separate terminals:

```sh
node dist/cli.js serve --port 3001 --db ./data/design/webcrawler.db
node dist/cli.js serve --port 3002 --db ./data/content/webcrawler.db
```

Standalone accepts the same --port and --db arguments after the start script. Use one private hostname per team instance. Reuse the same arguments on restart. A different path can open a new empty workspace.

## Back up and recover

For a path ending in webcrawler.db, the team directory is webcrawler.db.instance alongside it. It holds accounts.db and a workspace.db under each account ID. Stop the service and back up the entire parent directory, including its hidden files, with restricted permissions. Restore it as one unit. The personal upgrade helper does not migrate teams. Test upgrades on an isolated copy with schedules paused and network access restricted. Keep the previous application and matching data together for rollback.

If a member cannot sign in, check the username and disabled state, wait five minutes after repeated failures or reset their password. For a 403, check DNS, exact Host, HTTPS and proxy headers. A 401 means the session is missing, expired or waiting for a password change. For a startup lock, stop the other process or choose a separate folder and port. Never delete locks or SQLite files to force startup.
