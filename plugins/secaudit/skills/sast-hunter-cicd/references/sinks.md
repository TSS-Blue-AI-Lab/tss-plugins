# CI/CD — Recon

## Files

| Platform | Files |
|---|---|
| GitHub Actions | `.github/workflows/*.yml`, `.github/actions/**/action.yml`, `action.yml` |
| GitLab CI | `.gitlab-ci.yml` and the files it includes |
| Azure Pipelines | `azure-pipelines*.yml` and its templates |

For another system, ask the same three questions and say under **Shallow** that its rules were not checked.

## Who can start it, and what it gets

| Trigger | Started by | Rights |
|---|---|---|
| GitHub `pull_request` from a fork | Anyone | Read-only token, no secrets |
| GitHub `pull_request` from a branch in the same repository | People with write access | Normal rights and secrets |
| GitHub `pull_request_target` | Anyone who opens a pull request, unless a platform policy blocks it | The base repository's token and secrets. Runs the default branch's workflow |
| GitHub `issues`, `issue_comment`, `discussion` | Anyone who can write an issue or comment | Runs on the default branch |
| GitHub `workflow_run` | The end of another workflow, whatever its result | Secrets and write tokens, even if the first workflow had none |
| GitLab merge request from a fork | The author, in the fork | The fork's own variables only |
| The same, started in the parent project by a member | A member | The parent's variables, with the **fork's** pipeline file |
| Azure Pipelines, pull request from a GitHub fork | Depends on settings | No secrets unless "Make secrets available to builds of forks" is on |

## What to search for

- **Outsiders' text in scripts:** `${{ ... }}` inside `run:`, `script:` of `actions/github-script`, or an
  action input that ends up in a shell. Untrusted fields usually end in `body`, `default_branch`, `email`,
  `head_ref`, `label`, `message`, `name`, `page_name`, `ref` or `title`. In Azure, `$(variable)` in a script.
- **Outsiders' code:** `ref:` or `repository:` that points at the pull request, `gh pr checkout`,
  `git fetch` of `refs/pull/`, `allow-unsafe-pr-checkout: true`.
- **Artifacts and caches** passed from an unprivileged run to a privileged one, `$GITHUB_ENV` and
  `$GITHUB_PATH` filled from a file, `cache-mode` set to write.
- **Rights:** `permissions:`, `write-all`, `id-token: write`, `secrets: inherit`, `runs-on: self-hosted`.
- **Changeable dependencies:** `uses:` with a tag or branch, container images without a digest,
  `curl ... | sh`, remote GitLab includes.
- **Secrets shown:** secrets in logs, artifacts or caches.
