# Release and repository checklist

Use this as a review record for each proposed release. Record the tag, commit, reviewer, date, evidence links and any outstanding risks in the release PR. This checklist makes no certification or legal compliance claim.

## Repository settings to verify

- [ ] Check branch rules for main, required reviews, passing checks and force-push restrictions. Confirm the configured check names actually run for each relevant PR.
- [ ] Review collaborator access, Actions token permissions, deployment environments and secret access. Keep release permissions scoped to release jobs.
- [ ] Check Dependabot alerts and security updates separately from scheduled version updates. Review code scanning, secret scanning, push protection and private vulnerability reporting where available.

## Data, license and security

- [ ] Review dependency changes and applicable third-party notices. Preserve copyright, the [application license](crawler/LICENSE.txt), bundled runtime licenses and package notices.
- [ ] Check logs, fixtures, documentation and archives for private URLs, tokens, credentials and crawl data. Verify remote database TLS and least-privilege permissions when affected.
- [ ] Test relevant network limits, robots handling, local access defaults, MCP permissions and transfer destinations with authorized test data. Review any changes to collection, retention or sharing against the published privacy notice.
- [ ] Review unresolved security reports privately under [SECURITY.md](SECURITY.md). Document mitigation and ownership without exposing sensitive evidence.

## Build and recovery

- [ ] Record passing CI, platform smoke tests, clean installation, backup, upgrade, rollback and saved-crawl checks. Document any untested platform.
- [ ] Verify each release archive, checksum and download link. Match version, release notes, installation instructions and known limitations.
- [ ] Label prereleases clearly. Before marking v0.9.3 stable, verify all eight [roadmap items](https://github.com/whoisnavneet/call-a-crawl/issues/2) are implemented, enabled, documented and tested.
