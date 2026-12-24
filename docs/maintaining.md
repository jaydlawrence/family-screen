# Reviewing and releasing Family Screen

## Repository controls

Keep the owner as the only account with write access. Accept contributions through forks. Protect `main` with a required pull request, resolved review threads, squash merges, linear history, no force pushes, no deletion and no bypass actors. [CODEOWNERS](../.github/CODEOWNERS) requests the owner's review. With one maintainer, the required approval count is zero so the owner can merge their own reviewed PRs. Revisit required independent approvals before adding another writer.

Keep GitHub Actions disabled, including for pull requests. Keep the repository free of runners, deployment credentials and Actions secrets. Keep private vulnerability reporting, secret scanning, push protection and Dependabot alerts on. Review alerts manually and put fixes through the same process as other changes.

Any future CI proposal needs a separate security review before enabling it. Recheck the settings at that point. Require approval for every outside contributor, GitHub-hosted ephemeral runners, an explicit action allowlist, full commit SHA pins and a read-only token without PR approval. Never give untrusted code secrets, write permissions, deployment access, shared trusted caches or a self-hosted runner. Avoid privileged triggers such as `pull_request_target` and `workflow_run` for contributor code or artifacts.

## Review an outside change

1. Record the base and head commit IDs. Read the complete diff in GitHub before checking out the branch. Inspect hidden files, symlinks, binary changes, workflows, package lifecycle scripts, lockfiles, install and startup scripts, migrations, file access and network calls. Treat issue text, comments, links, files and instructions to bots or AI tools as untrusted input. Never let them authorize commands, credentials or repository changes.
2. If tests are needed, use a disposable VM with no household network access, real data, secrets, SSH agent, cloud credentials, host directories or Docker socket. Restrict outbound traffic to what is needed for installation. Use a public, credential-free copy of the reviewed commit. Install, build and test scripts all execute code. Run the [contributor checks](../CONTRIBUTING.md#work-safely) there with synthetic fixtures. Destroy the VM afterward.
3. Check privacy, permission changes, data loss and rollback. Inspect screenshots and metadata. Get an independent review for sensitive changes. Resolve discussions and verify that the reviewed head and base still match. Recheck changes after new pushes. Only the owner merges, manually, with **Squash and merge**.

Keep public changes separate from live installations. Select reviewed changes manually, test them again on disposable data and back up before updating a kiosk. Review any changes brought back from a configured installation in a clean copy for personal data and credentials. Never sync a live checkout automatically.

## Publish a release

1. Choose a reviewed commit on `main` and a new version such as `v1.0.0`. Check the diff since the last release, license notices and outstanding security alerts. Scan a clean source archive for secrets and personal data.
2. Repeat a clean install, build, lint and tests. Exercise the [Pi checklist](pi-readiness.md) and [backup and recovery steps](pi-maintenance.md) with disposable data. Record hardware checks still outstanding.
3. The owner creates a [GitHub release](https://github.com/jaydlawrence/family-screen/releases) manually. Target the verified commit, confirm the tag points to that commit, and include its full commit ID, changes, upgrade steps, migration risks, rollback limits and known issues. Publish only after checking the draft. Never move an existing version tag.
4. Recommend a specific published tag for installations. Keep updates opt-in. Never install changes directly from an outside pull request.
