# Dependency security

Maintainer: SignalSafeSoftware repository owners. Review this baseline monthly and
when workflows, package managers, default branches or publishing methods change.

## Protection baseline

- Dependabot alerts, dependency graph and automatic security updates are enabled.
- `.github/dependabot.yml` schedules version updates for the repository's owned
  manifests and workflows. Keep documented compatibility ignores; a major upgrade
  requires its normal coordinated migration.
- Every pull request runs `Dependency review`: GitHub dependency review (new high/critical vulnerabilities in runtime, development and unknown scopes).
- The default branch (`main`) uses the `Dependency protection`
  repository ruleset: pull requests, resolved conversations and required checks;
  deletion and force pushes are blocked. No routine bypass is configured.
- Independent review is required where the project's contribution instructions
  require it. The ruleset does not require an unavailable second maintainer's
  approval in this single-maintainer organization.

## Required check contexts

- `Checks (Node 22)`
- `Checks (Node 24)`
- `Dependency review`
- `Packed runtime (Node 19)`
- `Packed runtime (Node 19.0.0)`
- `Packed runtime (Node 20)`
- `Packed runtime (Node 21)`
- `Packed runtime (Node 22)`
- `Packed runtime (Node 23)`
- `Packed runtime (Node 24)`
- `Smoke package (Node 22)`
- `Smoke package (Node 24)`
- `SonarCloud scan`
- `Tests (Node 22)`
- `Tests (Node 24)`

These names match GitHub Actions check contexts. After a workflow/job rename,
update the ruleset in repository Settings → Rules before relying on the new name.
Keep required workflows eligible for every pull request to the protected branch;
workflow-level path filters can otherwise leave required checks pending forever.

## Handling dependency updates

Inspect the release notes and dependency diff. Merge only after the required and
applicable checks pass. Major versions, peer/runtime changes and documented
compatibility exceptions require review and relevant integration verification;
no blanket Dependabot auto-merge is configured. Vulnerability alerts can exist
before a patch is available; enabling protection does not resolve that backlog.
Do not dismiss an alert merely to obtain a passing check.

## npm publishing

Publishing uses the configured GitHub Actions trusted publisher and short-lived
OIDC credentials. A successful tagged OIDC publication was verified during the
November 2026 migration. npm publishing jobs do not read `NPM_TOKEN` or
`NODE_AUTH_TOKEN` secrets. Keep registry-install credentials separate from
publishing and never restore a permanent publish token as a fallback.

## Complete dependency verification

The existing required `SonarCloud scan` context now requires both language matrices
and `Full dependency advisory audit` to succeed. The audit uses npm 11.21.2 at all
severities, includes development, optional and peer scopes, and inventories every
exact registry version in the frozen Yarn lock, including non-host platforms. The
nested `docs/examples/local-apps/package-lock.json` also receives a complete npm
lock audit. The owning audit tests verify fail-closed parsing and scanner failures.
GitHub's existing dependency-review policy remains in force; a local npm result
does not establish Sonar vulnerability, malicious-package or license-risk status.

## Picomatch review evidence — 2026-12-13

The active [CVE-2026-138148](https://github.com/advisories/GHSA-xf29-59h2-f9gj)
affects exclusion globs with attacker-controlled names. The root frozen graph
selects Picomatch 4.0.7 through development Vite 8.3.8, Vitest 5.0.3 and
tinyglobby/fdir; the npm example uses Vite 8.3.8. The registry's latest is still
4.0.7 and no released fix is identified. The normal installed package production
graph contains no Picomatch. Test discovery and builds use checked-in repository
files and static patterns; no imported scenario data becomes filesystem glob
patterns or filesystem names. The gallery binds to `127.0.0.1`; the example's dev
and preview commands also bind to `127.0.0.1`. Vite's file-deny rules do use
Picomatch, so this repo's reachability review must account for the development
servers and their trusted filesystem contents. Development scope alone is
insufficient for disposition. No provider disposition is established by this file.
Re-review on a maintained patch, untrusted filesystem/archive input, server exposure,
changes to file-deny configuration, or runtime dependency changes.

The separate [CVE-2026-112366](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
was withdrawn as not a security issue. Its proposed FalsePositive review is
separate from the active advisory. Preserve historical fixed risks and the
existing license policy; final Sonar/SCA and authorized disposition verification
remain required for the exact revision.
