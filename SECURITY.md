# Security policy

## Report a vulnerability privately

Use [Report a vulnerability on GitHub](https://github.com/jaydlawrence/family-screen/security/advisories/new). Avoid public issues, pull requests and discussions for security reports.

Include the affected version or commit, device and OS, the access needed, the impact and the smallest steps that reproduce the problem using fictional data. Leave out real keys, account and board IDs, private URLs, calendars, screenshots of real records, databases and logs. If a credential was exposed, revoke or rotate it at the provider immediately, even if the post or commit has been removed.

The maintainer will investigate privately, coordinate a fix with the reporter and publish guidance when it is safe to do so. Please allow time for a fix before sharing details publicly.

## Supported versions

Security fixes target the current `main` branch and the next release. Until the first release, use the latest reviewed revision on `main`. After that, keep your installation on the latest stable [release](https://github.com/jaydlawrence/family-screen/releases). Older releases have no separate maintenance branch.

## Protect a screen

- Use a dedicated, trusted device. Keep the API on loopback. Never expose the kiosk through a public port, reverse proxy or tunnel. Anyone with access to the session can use its controls.
- Give each integration only the access it needs. Keep credentials outside Git, restrict file permissions and protect backups. See [Privacy](PRIVACY.md).
- Review updates and [back up before installing](docs/pi-maintenance.md). Never run a contributor branch, attachment or suggested command on a configured kiosk.
