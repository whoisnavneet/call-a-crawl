# Contributing

Search existing issues first. Describe the problem, affected release and expected result. Report potential vulnerabilities [privately](SECURITY.md). Follow the [code of conduct](CODE_OF_CONDUCT.md).

Review the [license](crawler/LICENSE.txt) before sharing code. Redistribution of original or modified application code requires prior written permission. Contact info@webline.cloud before publishing a fork or distributing builds. Submit only material you have permission to share.

## Prepare a change

Use a focused branch from main. Keep stable and beta behavior separate. Include a regression test for a bug and update the relevant guide for user-visible changes. Never commit local databases, credentials, personal data or customer crawl results.

- Desktop developers need Node.js 22.13 or later. In crawler/ run `npm ci`, `npm run check` and `npm test`. Install Chromium with `npx playwright install chromium` for browser checks. Set TEST_PDF=1 for PDF coverage.
- For the website, edit the Python sources and run `python pages.py` in website/. Commit regenerated public pages together with their sources. Run `node --test test.mjs secure-egress/fetch.test.mjs` and `node browser.mjs` after installing the crawler dependencies and Chromium.
- For documentation, verify example commands against the intended release, check links and test mobile and desktop layouts.

In the pull request, state the impact, tests run and remaining limitations. Use sanitized screenshots. Review [release checks](COMPLIANCE.md) when applicable.
