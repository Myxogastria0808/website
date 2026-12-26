# Dependency updates and deployment

Dependency updates are merged automatically, and every merge to `main` is deployed to <https://yukiosada.work> without approval.

## Flow

1. [Renovate](../renovate.json) opens a pull request for an update.
2. The required checks run. `build` also runs the smoke test ([`smoke-test.ts`](../scripts/smoke-test.ts)): it starts the production build, checks that every page responds, and checks in a browser that the lambda rain is drawn, a link opens the next page with the transition, and the search on `/works` filters the works.
3. Renovate merges the pull request if all checks pass. This includes major updates.
4. Cloudflare Workers Builds deploys `main`.

## When updates are merged

| Update                                             | Waits for                | Merged on |
| -------------------------------------------------- | ------------------------ | --------- |
| npm packages, Bun and GitHub Actions               | 7 days after publication | Saturday  |
| Weekly refresh of `bun.lock` (transitive packages) | 3 days after publication | Saturday  |
| Security fix                                       | Nothing                  | Any day   |

Exceptions:

- `wrangler` and `@cloudflare/vite-plugin` are updated in one pull request. A newer `wrangler` with an older plugin makes pages return 500 in `vike preview`.
- `@cloudflare/vite-plugin` stays on v1 until [Vike supports v2](https://github.com/vikejs/vike/issues/3902).
- If only the commit behind the same GitHub Actions version changes, the pull request is merged by hand. A moved tag can mean tampering.

If a check fails, the pull request stays open and is handled by hand. The [Dependency Dashboard](https://github.com/Myxogastria0808/website/issues/30) lists all pending updates.

## Updates of `flake.lock`

The [`flake-update` workflow](workflows/flake-update.yaml) runs `nix flake update` every Wednesday, separately from Renovate. It pushes the update to the branch `flake-update`, runs all checks inside the updated dev shell, and moves `main` to that commit only if they pass. There is no pull request. If it fails, `main` stays as it is and the next run tries again.

- The 7 day wait does not apply: the inputs are updated to their latest commits. `flake.lock` affects the local dev shell and the smoke test, which takes Bun, agent-browser and Chromium from it. The deployed site is built without Nix.
- If a required check of `main` is added or renamed, change the `test` and `publish` jobs too.
- GitHub stops the schedule after 60 days without activity in the repository. Enable it again on the Actions page.

## What Bun rejects

[`bunfig.toml`](../bunfig.toml) makes Bun refuse versions younger than 3 days when it resolves them, including transitive packages. Renovate cannot add exceptions for Bun, so a security fix younger than 3 days fails. Retry the pull request from the Dependency Dashboard once the version is old enough. If it is urgent, check the release and add `<package>@<version>` to `minimumReleaseAgeExcludes`.

## What the checks do not catch

- Broken layout, and interactions which the smoke test does not try.
- Malicious code nobody has reported within the waiting period. Security fixes skip that period.

## If a bad update is deployed

Run `bunx wrangler rollback` to restore the previous version, then revert the pull request on `main`. Otherwise the next deployment brings the update back.

## Setup

**Ruleset `main: required checks`.** Requires `build`, `typecheck`, `lint`, `fmt`, `gitleaks` and `Workers Builds: website` on an up-to-date branch, and forbids force pushes and deletion. Repository admins can bypass it.

**Dependabot alerts.** Enabled, because Renovate reads them to find security fixes. Dependabot itself does not open pull requests.

**Bun version.** `packageManager` in `package.json` pins the version used in GitHub Actions, except inside the dev shell (the smoke test and `flake-update`). Without it, the newest release would be used without any waiting period.
