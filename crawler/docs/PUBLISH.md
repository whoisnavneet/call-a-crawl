# Release checklist

1. Prepare a build branch from the intended source. Use one release version (X.Y.Z or X.Y.Z-beta.N) across package.json, package-lock.json, startup, health, MCP, UI, tests and notes. Document compatibility and any manual actions. Never replace an existing release.
2. Run the Build and verify upgrade-ready ZIPs workflow. Test all six editions from clean checkouts. The workflow validates version metadata, packages only distribution files, extracts the ZIPs, exercises the included upgrader and checks server startup. Inspect the verified-packages artifact and SHA256SUMS.txt.
3. Test an upgrade from the previous stable and beta workspaces using disposable copies, including a custom path. Verify rollback, schedules, user data and optional integrations. Migrations belong in Store. Extend upgrade checks and fixtures whenever tables change.
4. For an approved release, create the matching v-prefixed tag at the tested commit. Run the release workflow on that tag with publish enabled. Ordinary pushes and test builds never publish. Beta tags create prereleases and leave the latest stable release alone.
5. Verify the public ZIPs using verify-downloads.yml on the same tag. Update download links, checksums, changelog and technical guide. Promote a stable version only after project acceptance criteria pass.
