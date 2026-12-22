# Security policy

## Report privately

Email info@webline.cloud with the subject “Call-a-Crawl security report”. Do not post possible vulnerabilities, sensitive logs or exploit details in public issues or pull requests.

Include the affected release or commit, component, platform, impact and minimal steps using dummy data in an environment you control. Remove secrets, private URLs and customer content. Never attach production databases, HAR files or credentials. If sensitive information is necessary, arrange a secure transfer first.

## Scope and response

Identify whether the issue affects the current stable desktop app, a tagged beta, the website or release packaging. Include the original version for older builds and indicate whether a current release is affected if known. Beta features are experimental. No fixed response time or backport commitment is implied.

Maintainers should acknowledge privately, assess impact, reproduce safely, prepare a fix with a regression test and coordinate release and disclosure with the reporter. Revoke exposed credentials promptly. Avoid disclosing sensitive details in commit messages before a fix is available.

## Safe operation

Keep the unauthenticated dashboard on loopback. Use authorized sites only. Protect saved crawls, exports and settings as private data. Use a trusted MCP client and keep write permissions off unless needed. Verify downloads against the matching release checksums.

For ordinary errors see [support](SUPPORT.md).
