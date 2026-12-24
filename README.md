# Family Screen

Family Screen turns a Raspberry Pi and a touchscreen into a shared kitchen calendar. See today’s plans, check off chores, move shopping cards between lists, or leave the display showing photos.

**[Install on a Raspberry Pi](docs/pi-install.md)** · [Try it on a computer](#try-it-on-a-computer) · [Connect your accounts](docs/configuration.md) · [Back up or update](docs/pi-maintenance.md)

I wrote about [how I built this family calendar and organizer with a Raspberry Pi](https://jaydlawrence.dev/diy-family-calendar-raspberry-pi/).

![Family Screen Home showing a four-day forecast, today’s schedule, meals and tasks](docs/images/home.png)

*Home with fictional household data and sample weather.*

The Pi runs the app and opens it in Chromium. You can explore the screens without an account. A physical Pi cold boot, touch alignment and overnight operation are still on the [hardware checklist](docs/pi-readiness.md).

## What each screen uses

| Screen | What you can do | Data source |
| --- | --- | --- |
| Home and Calendar | See today, browse the week and check what’s in progress | Read-only Google Calendar and the **Doing** list on the TO DO board |
| TO DO and Shopping | Add, edit and drag cards | Trello, with changes written back |
| Chores and School | Check off tasks and optionally rotate chores daily | Trello, with changes written back |
| Meals and Money | See the meal plan and pocket money balances | Two read-only Google Sheets |
| Weather | See the forecast and schedule automatic dark mode | OpenWeather |
| Photos | Start the slideshow or let it appear when the screen is idle | A local folder on the device |

Calendar and board data are cached in SQLite. Check **System Settings** for the last successful sync when a warning appears. Sheets and weather need a connection to refresh. Display preferences stay in the browser profile.

Start with the [meal planner and pocket money workbooks](examples/spreadsheets/README.md). The guide includes an optional weekly allowance script. To hide screens you don’t use, open **System Settings → Sidebar tabs**.

## Try it on a computer

Use a **fresh checkout** with [Node.js 24.23.0](https://nodejs.org/en/download/archive/v24.23.0) and npm. Leave port 3005 free. A configured checkout can sync real boards on startup.

Run these commands in Bash. If you already have a fresh clone, start in its root directory and skip the clone and `cd` lines. With nvm, run `nvm install` and `nvm use` inside the clone before `npm ci`.

```bash
(
  set -e
  git clone https://github.com/jaydlawrence/family-screen.git
  cd family-screen
  test ! -e server/.env && test ! -e server/dev.db || {
    echo 'Use a fresh checkout for this preview.' >&2
    exit 1
  }
  npm ci
  npm run build
  (cd server && env -u RUST_LOG DATABASE_URL=file:./dev.db ../node_modules/.bin/prisma migrate deploy)
  env -i PATH="$PATH" HOME="$HOME" DATABASE_URL=file:./dev.db npm run start -w server
)
```

Open [Family Screen](http://127.0.0.1:3005/) on the same computer. **Our Family** should appear above Home. Try Calendar and open the top-right menu for System Settings. Empty lists and unavailable feeds are expected. Press **Ctrl+C** in the terminal to stop the preview.

## Household configuration

Start with the [configuration guide](docs/configuration.md) and [environment template](server/.env.template). Add one integration at a time. **Trello edits change real cards** even when automatic rotation is off. Test on disposable boards first.

Keep the app on a trusted device. It listens on `127.0.0.1` and has no sign-in screen. Anyone with access to the session can see the household data and use the controls. Keep credentials, databases, backups and photos outside version control.

## Development

The [React client](client/README.md) and Express API share a root npm lockfile. The server build generates Prisma Client for SQLite. After the preview build and migration, stop the preview and run `npm run dev -w server` and `npm run dev -w client` in separate terminals. Use the URL Vite prints, normally [localhost:5173](http://localhost:5173/). Vite proxies `/api` and `/photos` to the API. Set the same `PORT` in both terminals if you change the API port.

Run checks from the root of an unconfigured checkout.

```bash
npm run build
npm run lint -w client
node --test server/test/*.test.cjs client/test/*.test.mjs
```

See the [Pi readiness plan](docs/pi-readiness.md) for hardware checks and [legacy database recovery](docs/pi-readiness.md#database-upgrade-and-recovery) before importing an older installation.

## Contributing and security

Start with the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). Use fictional data in issues and pull requests. Read [what the screen stores and shares](PRIVACY.md) before connecting accounts. [Report vulnerabilities privately](SECURITY.md).

The maintainer reviews and publishes [versioned releases](https://github.com/jaydlawrence/family-screen/releases) manually. Until the first release, the installation guide uses the current main branch. See the [review and release process](docs/maintaining.md).

## License

Family Screen is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.
