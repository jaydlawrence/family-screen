# Privacy on a shared screen

Family Screen runs on your device. There is no Family Screen account or built-in analytics service. The installed API listens on `127.0.0.1` and has no login. Anyone using the kiosk can read the screen, open settings and make enabled changes. Other software on the device can reach the API. Keep the device, user session and browser profile private.

**Hiding a tab only changes navigation.** A hidden screen's data may still appear on Home, sync in the background or show in the slideshow. Anyone using settings can restore a tab.

## What the integrations do

Leave unused integrations unconfigured. Providers receive requests from your device and apply their own data policies.

| Source | What happens when you connect it |
| --- | --- |
| Google Calendar | The server uses your service account to read events for the calendar IDs you specify. SQLite stores event and calendar identifiers, titles, times, all-day status and colors. |
| Google Sheets | The server reads meal rows from `Sheet1!A:E` and names and balances from `Summary!B1:G2`. The app does not write to Sheets. The [optional allowance script](examples/spreadsheets/README.md) runs separately in Google and writes to the workbook on its own schedule. |
| Trello | The server reads configured boards. Even with rotation off, the screen can create, edit, move, complete and permanently delete cards or archive lists in Trello. The local API can also create lists. Optional daily rotation can clear completions and delete and recreate cards, including during startup or manual sync. SQLite keeps lists, card data, assignees, identifiers, sync state and rotation progress. |
| OpenWeather | The server sends the configured city query and API key to OpenWeather for the forecast. |
| Local photos | The app serves image files from the selected folder to the local browser. Filenames and original image metadata can reveal names, dates or locations. Use a dedicated folder of safe copies. |

## What remains on the device

- **Settings and keys.** The Pi's `kiosk.env` or a development `server/.env` may contain your display name, city, source IDs, tokens, file paths and chore schedule. Protect these files and the separate service account key. Follow the [configuration guide](docs/configuration.md).
- **Database and backups.** Cached information may remain visible offline. Revoking access at a provider alone may leave old data on screen. [Removing a calendar ID](docs/configuration.md#remove-a-calendar) and restarting and reloading hides its events but retains the rows. Reconnecting can show them again. Older databases can contain descriptions and locations until individual events refresh. Treat backups, logs and database sidecar files as sensitive too.
- **Browser profile.** Local storage can retain names and colors for money tiles, checklist state, tab choices, theme, solar times and slideshow settings. Browser caches can also hold content. Clearing site data resets browser preferences and leaves the server database intact.

## Before sharing or retiring a screen

For demos, start with a clean checkout, a new database and a fresh browser profile. Use fictional records and no personal photo folder. Never attach your environment, keys, database, exports, logs or household screenshots to a public report.

To disconnect, stop the service, remove the settings and revoke unused provider access. Remove any Google Apps Script triggers separately. Restart and reload each screen to check the result. Before giving away a device, [back up what you need](docs/pi-maintenance.md), then securely erase the device and account for any extra copies, including removable media and backups. Disconnecting the app leaves the original provider records in place.
