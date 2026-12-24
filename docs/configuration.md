# Set up your household

[Family Screen](../README.md) · [Pi installation](pi-install.md) · [Maintenance](pi-maintenance.md)

Start with a working screen and blank credentials. Add one source at a time so you can tell which change worked. The [template](../server/.env.template) lists the settings. Replace each existing value once. Use one assignment per line and put comments on their own lines.

| Where you run the app | File to edit | Apply a change |
| --- | --- | --- |
| Installed Pi | `~/.config/family-screen/kiosk.env` with default XDG paths | `systemctl --user restart family-screen.service`, then reload Chromium |
| Development checkout | `server/.env` copied from the template | Restart the server from the repository root with `npm run start -w server` after building |

On the Pi, edit the private file and restart the service after saving. Use **Ctrl+O**, **Enter**, then **Ctrl+X** in nano.

```bash
nano "${XDG_CONFIG_HOME:-$HOME/.config}/family-screen/kiosk.env"
systemctl --user restart family-screen.service
```

Keep credentials and key files readable only by the kiosk user. Never put tokens in the client, screenshots, Git or issue reports. Use **System Settings** to check Trello and Google Calendar. **Force Sync** runs both providers and can trigger enabled chore rotation. For weather and meals, “Configured” means settings are present. Check the actual screen to confirm the data loads.

## Name, clock and storage

- Set `FAMILY_DISPLAY_NAME="Sky Family"` to show that text above every screen. The default is **Our Family**.
- Set the Pi’s timezone to match the household. The browser uses the device clock. The server uses local time for calendar days and chore rotation. If you set `TZ` in the environment, use the same IANA zone as the desktop.
- Keep the installed `DATABASE_URL` at the absolute `file:` path created during setup. In development, `file:./dev.db` resolves under `server/`. If you change `PORT`, use a plain decimal assignment such as `PORT=3005` and restart both the service and launcher.

## Choose sidebar tabs

Open the top-right menu and select **System Settings → Sidebar tabs**. Turn off **Money**, for example, and its button disappears immediately. Turn it back on in the same place. All tabs start visible. Home and the settings menu stay available. Each browser profile remembers its own choices.

Hiding a button changes navigation only. Home cards, configured sync jobs, chore rotation and the automatic photo slideshow keep working. Anyone using the screen can restore a tab. Leave unused integrations unconfigured.

## Photos and display

Put a few JPG, JPEG, PNG, GIF or WebP files directly inside `PHOTOS_DIR`. The Pi guide uses `~/.local/state/family-screen/photos` by default. Enter the full absolute path in the environment file. An empty setting uses `client/photos/`. Subdirectories, hidden files and symbolic links are skipped.

Tap **Photos**, then tap to dismiss the slideshow. Set the idle timeout and slide interval in **System Settings**. Chromium stores these choices in its local profile.

## Weather and dark mode

Set `OPENWEATHER_API_KEY` and `WEATHER_CITY` for the forecast. The default query is `Austin,TX,US`. Temperatures use Fahrenheit. Verify the forecast on Home.

**Auto** switches to light at sunrise and dark one hour after sunset. It reuses the last known sunrise and sunset when offline. Before the first successful forecast it switches at 7 am and 7 pm local time. Select **Light** or **Dark** to override it.

## Google Calendar and Sheets

For Meals or Money, [download the example spreadsheets and connect your copies](../examples/spreadsheets/README.md). The Money example includes an optional weekly allowance script.

1. Enable the Google Calendar API, Google Sheets API, or both for a Google Cloud project. Create a service account and obtain its JSON key.
2. Save the key outside the checkout, for example in the Pi’s private `family-screen/keys` configuration directory. Set mode `600` on the file. Set `GOOGLE_APPLICATION_CREDENTIALS` to its absolute path.
3. Share each calendar or spreadsheet with the service account’s email address. Give it read access to event details or spreadsheet contents. The app reads these sources only.
4. Fill in just the IDs you use. Restart the server and check each screen.

| Setting | Expected input | Check |
| --- | --- | --- |
| `GOOGLE_CALENDAR_IDS` | Comma-separated calendar IDs | Add a test event this week and find it on Calendar. Sync covers Monday of the current week through about 30 days ahead. |
| `GOOGLE_MEAL_PLAN_SHEET_ID` | Spreadsheet ID for the meal plan | On a tab named `Sheet1`, put Date, Breakfast, Lunch, Dinner, Snack in columns A–E. Use dates displayed as `YYYY-MM-DD`. Today’s row appears on Home. |
| `GOOGLE_POCKET_MONEY_SHEET_ID` | Spreadsheet ID for balances | On a tab named `Summary`, put names in B1–G1 and corresponding amounts in B2–G2. Check Money. |

The spreadsheet ID is the part between `/d/` and `/edit` in the sheet URL. Keep keys and personal exports outside the checkout. Git ignores new JSON and spreadsheet files by default, with exceptions for project files and examples. **Edit a copy of each template.** Git still tracks edits to the originals.

### Remove a calendar

Remove its ID from `GOOGLE_CALENDAR_IDS`, restart the server and reload each open screen. Home and Calendar show cached events only for the remaining IDs, even offline. Clear the entire ID list to hide all calendars. Clearing `GOOGLE_APPLICATION_CREDENTIALS` also hides them and disables Sheets. A network failure or revoking access at Google can leave the last synced events visible until you remove the ID locally.

Removing a calendar keeps its SQLite rows. Adding the ID back can show the cached events again before the next sync. The screen no longer requests event descriptions or locations. Older copies of those fields are cleared as individual events refresh successfully. Treat the database and backups as private. Use a fresh database and browser profile for demos.

## Trello boards

**Start with a disposable board.** The server reads configured boards on startup and refreshes them automatically. Moving, editing or checking off a card writes back to Trello. Before remote edits the server checks current ownership. If that check fails, the write is blocked.

Use [Trello’s API key management](https://trello.com/power-ups/admin) to obtain credentials. Set `TRELLO_API_KEY` and `TRELLO_API_TOKEN` for an account with access to the intended boards. Supply the board ID for each screen you want to enable. Leave unused IDs blank.

| Screen | Setting | First check |
| --- | --- | --- |
| TO DO | `TRELLO_BOARD_TODO_ID` | Add a card to a list named `Doing` and look for it on Home. |
| Shopping | `TRELLO_BOARD_SHOPPING_LIST_ID` | Drag a test card to another list and check Trello. |
| School | `TRELLO_BOARD_HOMESCHOOL_ID` | Complete a test card and check Trello. |
| Chores | `TRELLO_BOARD_CHORES_ID` | Check off a card with rotation still disabled. |

### Optional daily chore rotation

Leave `TRELLO_CHORE_ROTATION_ENABLED=false` until you have tested a full rotation on a disposable board. **Rotation clears completed chores and deletes and recreates rotating cards.** This includes cards starting with 🔄 or `[Rotating]` and cards named exactly like a configured chore.

1. Create one open list per assignee on the chores board. Use unique names.
2. Replace the empty `CHORE_ROTATION_JSON` setting with the single-line example in the [template](../server/.env.template). See the [same schedule formatted by day](../examples/chore-rotation.example.json). Adapt the chore names and all seven weekdays. Every assignee for today must match exactly one open list, ignoring case.
3. Only on the test board, set `TRELLO_CHORE_ROTATION_ENABLED=true` and restart. Confirm the new card appears in today’s list. Run **Force Sync** again and check that no duplicate appears.

Startup, scheduled sync and manual sync can start the day’s rotation. Missing or invalid settings pause rotation. If a write is uncertain, check the board before changing anything. Keep the rotation reference on its own line in card descriptions so a restart can recognize a confirmed creation. A saved plan uses its original steps. Disable rotation before editing a schedule and avoid switching boards while a plan is pending. An upgrade from the older UTC record may skip the first local day to prevent a duplicate reset.
