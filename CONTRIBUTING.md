# Contributing to Family Screen

Small fixes are welcome. A clearer Pi setup step, a more accessible touch target or a reproducible bug report can make the screen easier for another household to use.

## Pick a change

- For bugs, include the app revision, device, OS and browser. Explain how to reproduce the problem with made-up data and what you expected to happen.
- For a small, self-contained fix, open a pull request directly. Please open an issue first for new features, integrations, dependencies, database changes, authentication, installation scripts, network requests or automation. Describe what leaves the device and how to disable the feature.
- Keep integrations optional. We won't accept telemetry, advertising, hidden network calls, remote access, automatic code updates, embedded credentials, obfuscated changes or unexplained binaries.
- Follow the [code of conduct](CODE_OF_CONDUCT.md). Use [private reporting](SECURITY.md) for vulnerabilities.

## Work safely

Fork the repository and create a branch from `main`. Use a fresh copy with Node.js 24 as pinned in `.nvmrc`. Keep your kiosk installation separate. A configured server can change Trello cards as soon as it starts.

Review code before running it, including install scripts. For your own trusted changes, run the following from the root with no provider credentials or household files present.

```bash
npm ci
npm run build
npm run lint -w client
node --test server/test/*.test.cjs client/test/*.test.mjs
```

Use the [local preview](README.md#try-it-on-a-computer) for manual checks. Use synthetic fixtures, disposable databases and test boards. For documentation, check the rendered instructions and links. Reviewers follow the [isolated review process](docs/maintaining.md) for outside changes.

## Send a pull request

1. Keep the diff focused. Explain new packages, lockfile changes, generated files and any effect on existing installations. Add a regression test for a bug where practical.
2. Inspect the full diff, filenames, commit history and author email before pushing. Use a GitHub noreply address if you want to keep your email private. Check screenshots and their metadata. Keep all real household information, logs, keys, IDs, exports, photos, database files and backups out of Git and GitHub. See [Privacy](PRIVACY.md).
3. Open a pull request against `main`. Describe the before and after, risks, how to try it and the checks you ran. Include a screenshot with fictional data for visible changes. Say what you couldn't verify, especially on real hardware.

The owner reviews and merges changes manually. GitHub Actions is disabled here. Please include reproducible checks even when you have run them locally.

By submitting a contribution you confirm that you have the right to share it under the [MIT License](LICENSE) and agree to license it under those terms. Preserve applicable copyright and license notices.
