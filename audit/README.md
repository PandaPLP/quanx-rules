# QuanX public resource audit (pilot)

This scheduled GitHub Actions workflow checks the **enabled remote filters, rewrites and resource parser** of `quanx/Lei-Lite.conf`. Disabled fallback resources, node subscriptions, certificates, private device logs and Loon are intentionally out of scope. It only reads approved public HTTPS resources. It never executes downloaded JavaScript, adds a certificate, or modifies any configuration.

- Schedule: daily at 09:17 China time (01:17 UTC), plus relevant pushes to main and manual dispatch.
- First run establishes an observed baseline, **not** a security or device-effectiveness certification. Later runs compare against the most recent retained artifact; failed fetches preserve last good observations and retry transient network errors.
- Checks: inaccessible/empty/HTML or incompatible content; newly detected MITM hostnames, removed exclusions, explicit new script dependencies, script SHA-256 changes, and rule count changes of both at least 20 rows and 20%.
- Reports: Actions run summary and downloadable `quanx-audit-state` artifact, containing `report.md` and `state.json` (30-day retention). A completed job can report `needs_review`; workflow success only means the check ran. Persistent failures are distinguished from new failures and recovery. No automatic issue creation or notification or configuration writes. For a periodic review, read all unseen runs since the last review, not only the last report.
- Static extraction of conventional plaintext directives is best-effort. It cannot guarantee parser-transformed or obfuscated hostnames, dynamic script loading, correct rule precedence, security of unchanged scripts, device access to a resource, ad blocking or battery consumption. Unsupported dependency URLs are reported without fetching. An upstream outage need not mean the phone's cached resources stopped working.
- GitHub can disable scheduled workflows in public repositories after 60 days of inactivity. A human/weekly health check should notice a stale run rather than assume it ran. Do not create artificial keepalive commits.

[View workflow runs](https://github.com/PandaPLP/quanx-rules/actions/workflows/quanx-resource-audit.yml)
